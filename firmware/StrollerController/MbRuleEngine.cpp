#include "MbRuleEngine.h"
#include "Globals.h"
#include "ColorPalette.h"
#include "MbMapping.h"
#include "MbPacketDecode.h"
#include "OverrideManager.h"
#include "PresetStore.h"
#include "SegmentResolve.h"
#include "WledClient.h"
#include "BlePeripheral.h"
#include "DebugLog.h"
#include "DisneyBleFilter.h"
#include "JsonPsram.h"
#include "Config.h"
#include "MbRulesStore.h"
#include "SdRuleLogger.h"
#include "StatusDisplay.h"
#include "MbEffects.h"
#include "MbBandGroups.h"
#include "PayloadTransport.h"
#include "WledSendQueue.h"
#include <math.h>
#include <string.h>
#include <stdlib.h>
#include <ctype.h>

/** Apply per-channel LUT to raw BLE RGB (not palette-indexed colors). */
static inline void applyMbRgbCalibration(uint8_t& r, uint8_t& g, uint8_t& b) {
  if (!mbCalibrationEnabled) return;
  r = mbCalCurveR[r];
  g = mbCalCurveG[g];
  b = mbCalCurveB[b];
}

// Cached rules document — refreshed by applyMbRulesJson / loadMbRulesFromJson.
// Lives in PSRAM so a ~128KB rules tree does not compete with BLE/WiFi/ESP-NOW on internal SRAM.
#if ARDUINOJSON_VERSION_MAJOR >= 7
static SpiRamAllocator gRulesAlloc;
static JsonDocument gRulesDoc(&gRulesAlloc);
#else
static PsramJsonDocument gRulesDoc(BLE_JSON_DOC_SIZE);
#endif

static void logRulesHeap(const char* tag) {
  Serial.printf("[Rules] %s freeHeap=%u maxAlloc=%u psramFree=%u\n",
                tag,
                (unsigned)ESP.getFreeHeap(),
                (unsigned)ESP.getMaxAllocHeap(),
                ESP.getPsramSize() ? (unsigned)ESP.getFreePsram() : 0u);
}

static JsonArray rulesArray() {
  return gRulesDoc["rules"].as<JsonArray>();
}

// ── Bit / curve primitives ──────────────────────────────────────────────

uint32_t extractBits(const uint8_t* payload, size_t plen, uint8_t byteOffset,
                     uint8_t bitStart, uint8_t bitCount) {
  if (!payload || byteOffset >= plen || bitCount == 0 || bitCount > 32 || bitStart > 7) return 0;
  uint8_t byte = payload[byteOffset];
  uint8_t avail = (uint8_t)(8 - bitStart);
  if (bitCount > avail) bitCount = avail;
  uint32_t mask = (bitCount == 32) ? 0xFFFFFFFFu : ((1u << bitCount) - 1u);
  return (uint32_t)((byte >> bitStart) & mask);
}

float applyCurve(float rawValue, float inMin, float inMax,
                 float outMin, float outMax, CurveType type, float exponent,
                 float outScale) {
  if (fabsf(inMax - inMin) < 1e-6f) return outMin;
  float v = rawValue;
  if (v < inMin) v = inMin;
  if (v > inMax) v = inMax;

  if (type == CurveType::RECIPROCAL) {
    // rawValue is a rate/frequency (e.g. Hz); inMin/inMax clamp it.
    // out = outMax - outScale/hz  (WLED Strobe: sx = 255 - 50/hz when outScale=50).
    float hz = v;
    if (hz <= 0.01f) return outMax;
    float scale = (outScale > 0.0f) ? outScale : 50.0f;
    float out = outMax - (scale / hz);
    if (out < outMin) out = outMin;
    if (out > outMax) out = outMax;
    return out;
  }

  float t = (v - inMin) / (inMax - inMin);
  if (type == CurveType::EXPONENTIAL) {
    if (exponent <= 0.0f) exponent = 2.0f;
    t = powf(t, exponent);
  }
  return outMin + t * (outMax - outMin);
}

// ── Condition matching ──────────────────────────────────────────────────

static int hexNibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

static int e9ShowTimingOffset(const uint8_t* payload, size_t plen);
static int resolveInstructionOffset(const uint8_t* payload, size_t plen, const char* prefix, int byteIndex);

// ── Anchor-relative offset resolution ───────────────────────────────────

static bool parseCompactAnchor(const char* spec, uint8_t& target, long& delta) {
  if (!spec) return false;
  while (*spec == ' ') spec++;
  int hi = hexNibble(spec[0]);
  int lo = hexNibble(spec[1]);
  if (hi < 0 || lo < 0) return false;
  target = (uint8_t)((hi << 4) | lo);
  spec += 2;
  if (*spec == 0) {
    delta = 0;
    return true;
  }
  if (*spec != '+' && *spec != '-') return false;
  char* end = nullptr;
  delta = strtol(spec, &end, 10);
  return end && *end == 0;
}

// Returns -1 (not found) or a valid index < plen.
static int resolveAnchorOffset(const uint8_t* payload, size_t plen, JsonVariantConst anchorVar) {
  if (anchorVar.isNull() || !payload) return -1;

  uint8_t target = 0;
  int occurrence = 1;
  size_t start = 0;
  int searchLen = 0;
  bool fromEnd = false;
  long delta = 0;

  if (anchorVar.is<const char*>()) {
    if (!parseCompactAnchor(anchorVar.as<const char*>(), target, delta)) return -1;
  } else {
    JsonObjectConst anchor = anchorVar.as<JsonObjectConst>();
    if (anchor.isNull()) return -1;
    const char* byteHex = anchor["byte"] | "";
    if (!byteHex || strlen(byteHex) < 2) return -1;
    int hi = hexNibble(byteHex[0]);
    int lo = hexNibble(byteHex[1]);
    if (hi < 0 || lo < 0) return -1;
    target = (uint8_t)((hi << 4) | lo);
    occurrence = anchor["occurrence"] | 1;
    if (occurrence < 1) occurrence = 1;
    start = (size_t)(anchor["searchFrom"] | 0);
    searchLen = anchor["searchLen"] | 0;
    fromEnd = (anchor["fromEnd"] | false) || (anchor["reverse"] | false);
    delta = (long)(anchor["deltaBytes"] | 0);
  }

  if (start > plen) start = plen;
  size_t end = (searchLen > 0) ? min(plen, start + (size_t)searchLen) : plen;

  auto finish = [&](size_t i) -> int {
    long result = (long)i + delta;
    if (result < 0 || (size_t)result >= plen) return -1;
    return (int)result;
  };

  int count = 0;
  if (!fromEnd) {
    for (size_t i = start; i < end; i++) {
      if (payload[i] == target) {
        count++;
        if (count == occurrence) return finish(i);
      }
    }
  } else if (end > start) {
    for (size_t i = end; i > start; ) {
      i--;
      if (payload[i] == target) {
        count++;
        if (count == occurrence) return finish(i);
      }
    }
  }
  return -1;
}

// True only for a real anchor object with a 2-char hex marker.
// JSON null, missing key, or empty `{}` must NOT be treated as anchors — those
// fall through to absolute `offset` (editor stores `"anchor": null` on fixed leaves).
// Uses JsonObjectConst: node["anchor"] on a const JsonObject is JsonVariantConst,
// which cannot convert to mutable JsonObject (ArduinoJson InvalidConversion).
static bool isUsableAnchor(JsonVariantConst av) {
  if (av.isNull()) return false;
  if (av.is<const char*>()) {
    uint8_t target = 0;
    long delta = 0;
    return parseCompactAnchor(av.as<const char*>(), target, delta);
  }
  JsonObjectConst anchor = av.as<JsonObjectConst>();
  if (anchor.isNull()) return false;
  const char* byteHex = anchor["byte"] | "";
  return byteHex && strlen(byteHex) >= 2;
}

static bool nodeUsesE9ShowTiming(const JsonObject& node) {
  const char* source = node["source"] | "";
  return strcmp(source, "e9Show") == 0;
}

static const char* nodeInstructionPrefix(const JsonObject& node) {
  const char* prefix = node["instruction"] | "";
  return (prefix && prefix[0]) ? prefix : nullptr;
}

// Resolves offset from instruction, E9 show timing, anchor, or node["offset"].
// Returns -1 when a required marker/instruction is missing — callers must treat
// -1 as "value unavailable", NOT as offset 0. Use node["fallbackValue"] for extract
// defaults; if node["requireAnchor"] is true, findMatchingRule skips the rule.
static int resolveOffsetOrAnchor(const uint8_t* payload, size_t plen, const JsonObject& node,
                                 int fallbackOffset) {
  if (nodeUsesE9ShowTiming(node)) return e9ShowTimingOffset(payload, plen);
  const char* prefix = nodeInstructionPrefix(node);
  if (prefix) return resolveInstructionOffset(payload, plen, prefix, node["offset"] | 0);
  if (isUsableAnchor(node["anchor"])) {
    return resolveAnchorOffset(payload, plen, node["anchor"]);
  }
  return node["offset"] | fallbackOffset;
}

static bool nodeRequiresUnresolvedAnchor(const uint8_t* payload, size_t plen,
                                         const JsonObject& node) {
  if (node.isNull()) return false;
  if (!(node["requireAnchor"] | false)) return false;
  if (nodeUsesE9ShowTiming(node) || nodeInstructionPrefix(node) || isUsableAnchor(node["anchor"])) {
    return resolveOffsetOrAnchor(payload, plen, node, 0) < 0;
  }
  return false;
}

static bool channelGroupRequiresUnresolvedAnchor(const uint8_t* payload, size_t plen,
                                                 const JsonObject& channelGroup) {
  if (channelGroup.isNull()) return false;
  static const char* keys[] = { "r", "g", "b" };
  for (const char* key : keys) {
    JsonObject ch = channelGroup[key].as<JsonObject>();
    if (nodeRequiresUnresolvedAnchor(payload, plen, ch)) return true;
  }
  return false;
}

/** True when every requireAnchor=true extract/colorSource can resolve its marker. */
static bool ruleRequiredAnchorsOk(const JsonObject& rule, const uint8_t* payload, size_t plen) {
  JsonArray colorSources = rule["colorSources"].as<JsonArray>();
  if (!colorSources.isNull()) {
    for (JsonVariant v : colorSources) {
      if (!v.is<JsonObject>()) continue;
      JsonObject src = v.as<JsonObject>();
      if (nodeRequiresUnresolvedAnchor(payload, plen, src)) return false;
      JsonObject cg = src["channelGroup"].as<JsonObject>();
      if (channelGroupRequiresUnresolvedAnchor(payload, plen, cg)) return false;
    }
  }

  JsonArray extracts = rule["extract"].as<JsonArray>();
  if (!extracts.isNull()) {
    for (JsonVariant v : extracts) {
      if (!v.is<JsonObject>()) continue;
      JsonObject ex = v.as<JsonObject>();
      if (nodeRequiresUnresolvedAnchor(payload, plen, ex)) return false;
      JsonObject cg = ex["channelGroup"].as<JsonObject>();
      if (channelGroupRequiresUnresolvedAnchor(payload, plen, cg)) return false;
      JsonObject blend = ex["colorBlend"].as<JsonObject>();
      if (!blend.isNull()) {
        if (nodeRequiresUnresolvedAnchor(payload, plen, blend["a"].as<JsonObject>())) return false;
        if (nodeRequiresUnresolvedAnchor(payload, plen, blend["b"].as<JsonObject>())) return false;
        JsonObject aCg = blend["a"]["channelGroup"].as<JsonObject>();
        JsonObject bCg = blend["b"]["channelGroup"].as<JsonObject>();
        if (channelGroupRequiresUnresolvedAnchor(payload, plen, aCg)) return false;
        if (channelGroupRequiresUnresolvedAnchor(payload, plen, bCg)) return false;
        JsonObject ratio = blend["ratio"].as<JsonObject>();
        if (!ratio.isNull() && strcmp(ratio["mode"] | "", "extract") == 0) {
          if (nodeRequiresUnresolvedAnchor(payload, plen, ratio)) return false;
        }
      }
    }
  }

  JsonObject timing = rule["timing"].as<JsonObject>();
  if (!timing.isNull() && (timing["enabled"] | false)) {
    if (nodeRequiresUnresolvedAnchor(payload, plen, timing)) return false;
  }
  return true;
}

// Cached MagicBand ids from GET /json/info. Rules store an effect offset and a
// palette flag; the numeric fx/pal are filled in at apply time.
static int gMbFirstFx = -1;
static int gMbPal = -1;
static unsigned long gMbIdsFetchedMs = 0;

static bool refreshMagicBandIds() {
  const unsigned long now = millis();
  if (gMbFirstFx >= 0 && gMbPal >= 0 && (now - gMbIdsFetchedMs) < 60000UL) return true;
  String body = getFromWLED("/json/info", 800);
  if (body.length() == 0) return gMbFirstFx >= 0 && gMbPal >= 0;
#if ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument info;
#else
  DynamicJsonDocument info(12288);
#endif
  if (deserializeJson(info, body)) return gMbFirstFx >= 0 && gMbPal >= 0;
  JsonObject mb = info["magicband"].as<JsonObject>();
  if (mb.isNull()) return false;
  int firstFx = mb["firstFx"] | -1;
  int pal = mb["pal"] | -1;
  if (firstFx < 0 || pal < 0) return false;
  gMbFirstFx = firstFx;
  gMbPal = pal;
  gMbIdsFetchedMs = now;
  Serial.printf("[Rule] magicband.firstFx=%d magicband.pal=%d\n", gMbFirstFx, gMbPal);
  return true;
}

static uint32_t fallbackValueOrZero(const JsonObject& node) {
  if (node.isNull()) return 0;
  JsonVariant v = node["fallbackValue"];
  if (v.isNull()) return 0;
  // Color strings are handled by tryFallbackColor — numeric path returns 0 for them.
  if (v.is<const char*>()) {
    const char* s = v.as<const char*>();
    if (s && s[0] == '#') return 0;
    // Allow numeric strings
    return (uint32_t)atoi(s);
  }
  return (uint32_t)(v | 0);
}

/** If fallbackValue is #rrggbb, parse into r/g/b and return true. */
static bool tryFallbackColor(const JsonObject& node, uint8_t& r, uint8_t& g, uint8_t& b) {
  r = g = b = 0;
  if (node.isNull()) return false;
  JsonVariant v = node["fallbackValue"];
  if (!v.is<const char*>()) return false;
  const char* s = v.as<const char*>();
  if (!s || s[0] != '#') return false;
  parseHexColor(s, r, g, b);
  return true;
}

static bool matchHexPrefix(const uint8_t* payload, size_t plen, const char* hex) {
  if (!hex || !payload) return false;
  size_t hexLen = strlen(hex);
  if (hexLen == 0 || (hexLen & 1)) return false;
  size_t need = hexLen / 2;
  if (need > plen) return false;
  for (size_t i = 0; i < need; i++) {
    int hi = hexNibble(hex[i * 2]);
    int lo = hexNibble(hex[i * 2 + 1]);
    if (hi < 0 || lo < 0) return false;
    if (payload[i] != (uint8_t)((hi << 4) | lo)) return false;
  }
  return true;
}

/** True when `hex` is even-length and every nibble is 0-9a-fA-F. */
static bool hexStringValid(const char* hex, size_t hexLen) {
  if (!hex || hexLen == 0 || (hexLen & 1)) return false;
  for (size_t i = 0; i < hexLen; i++) {
    if (hexNibble(hex[i]) < 0) return false;
  }
  return true;
}

/** Literal match of `need` bytes parsed from `hex` starting at `offset`. */
static bool hexBytesMatchAt(const uint8_t* payload, size_t plen, size_t offset,
                            const char* hex, size_t need) {
  if (!payload || !hex || offset + need > plen) return false;
  for (size_t i = 0; i < need; i++) {
    int hi = hexNibble(hex[i * 2]);
    int lo = hexNibble(hex[i * 2 + 1]);
    if (hi < 0 || lo < 0) return false;
    if (payload[offset + i] != (uint8_t)((hi << 4) | lo)) return false;
  }
  return true;
}

/** True if `hex` occurs anywhere in payload[offset .. plen). */
static bool hexBytesFoundFrom(const uint8_t* payload, size_t plen, size_t offset,
                              const char* hex, size_t need) {
  if (need == 0 || offset + need > plen) return false;
  for (size_t start = offset; start + need <= plen; start++) {
    if (hexBytesMatchAt(payload, plen, start, hex, need)) return true;
  }
  return false;
}

static bool compareOp(uint32_t lhs, const char* op, uint32_t rhs) {
  if (!op) return false;
  if (strcmp(op, "eq") == 0)  return lhs == rhs;
  if (strcmp(op, "neq") == 0) return lhs != rhs;
  if (strcmp(op, "gt") == 0)  return lhs > rhs;
  if (strcmp(op, "gte") == 0) return lhs >= rhs;
  if (strcmp(op, "lt") == 0)  return lhs < rhs;
  if (strcmp(op, "lte") == 0)  return lhs <= rhs;
  return false;
}

static int showInstructionLength(const uint8_t* p, size_t plen, size_t i) {
  if (!p || i >= plen) return 0;
  const uint8_t o = p[i];
  const uint8_t a = (i + 1 < plen) ? p[i + 1] : 0;
  if (o >= 0xc0 && o <= 0xdf) return (o & 15) + 3;
  if (o >= 0x50 && o <= 0x5f) return (o & 7) + 2;
  if (o >= 0x80 && o <= 0x8f) return (o & 7) == 4 ? 4 : 3;
  if (o >= 0x48 && o <= 0x4b) return (o & 2) ? 3 : 2;
  if (o >= 0xf0 || (o >= 0xa0 && o <= 0xbf) || (o >= 0x60 && o <= 0x6f)) return 1;
  if (o == 0x0f) return ((a >> 5) >= 1 && (a >> 5) <= 5) ? 1 + (a >> 5) : 0;
  if (o == 0x0a) {
    const int extra = ((i + 2 < plen) ? p[i + 2] : 0) & 15;
    return 3 + (extra < 8 ? extra : 8);
  }
  if (o == 0x12 || o == 0x28 || o == 0x29) return 2 + (a & 15);
  if (o == 0x14) return (int)(plen - i);
  if (o == 0x01 || o == 0x0b || o == 0x0c || o == 0x0e || o == 0x11 || o == 0x2a || o == 0x2b
      || o == 0x44 || o == 0x45 || o == 0x46 || o == 0x47 || o == 0x7a || o == 0x7b) return 2;
  if (o == 0x02 || o == 0x06 || o == 0x2e || o == 0x2f || o == 0x33) return 3;
  if (o == 0x22) return 4;
  if (o == 0x23 || o == 0x32) return 5;
  if (o == 0x10 || o == 0x13) return 6;
  if (o == 0x00 || o == 0x09 || o == 0x0d || o == 0x20 || o == 0x21 || o == 0x24 || o == 0x25
      || o == 0x26 || o == 0x27 || o == 0x2c || o == 0x2d || o == 0x30 || o == 0x31
      || o == 0x34 || o == 0x35 || (o >= 0x70 && o <= 0x7f)) return 1;
  return 0;
}

static bool e9ShowRecord(const uint8_t* payload, size_t plen, size_t& rec, size_t& recLen) {
  rec = 0;
  recLen = 0;
  if (!payload || plen < 4) return false;
  size_t i = 0;
  if (plen >= 2 && payload[0] >= 0xe0 && payload[0] <= 0xe3 && payload[1] == 0x00) i = 2;
  while (i + 1 < plen) {
    const uint8_t tag = payload[i];
    const size_t len = payload[i + 1] & 0x1f;
    const size_t start = i + 2;
    const size_t end = start + len;
    if (end > plen) break;
    if (tag == 0xe9 && len >= 2) {
      rec = i;
      recLen = len;
      return true;
    }
    i = end;
  }
  return false;
}

static bool e9ShowProgram(const uint8_t* payload, size_t plen, const uint8_t*& prog, size_t& progLen) {
  prog = nullptr;
  progLen = 0;
  size_t rec = 0;
  size_t recLen = 0;
  if (!e9ShowRecord(payload, plen, rec, recLen)) return false;
  prog = payload + rec + 4;
  progLen = recLen - 2;
  return true;
}

/** v1 index inside the E9 record (v0 is the previous byte). */
static int e9ShowTimingOffset(const uint8_t* payload, size_t plen) {
  size_t rec = 0;
  size_t recLen = 0;
  if (!e9ShowRecord(payload, plen, rec, recLen) || recLen < 2) return -1;
  const size_t v1 = rec + 3;
  if (v1 >= plen) return -1;
  return (int)v1;
}

/**
 * On-time for WLED magicband.duration: 30 × frame period × plays + hold.
 * v1 0 is 100 ms frames, 1 play, no fade, so 3000 ms plus hold.
 * Delay and fade are posted as their own fields and are not part of this number.
 */
static int mbShowOnTimeMs(uint8_t v0, uint8_t v1) {
  static const int HOLD_MS[4] = { 0, 500, 1000, 2000 };
  static const int FRAME_MS_LOCAL[4] = { 50, 100, 250, 500 };
  const int holdMs = HOLD_MS[(v0 >> 6) & 0x03];
  if (v1 == 0) return 3000 + holdMs;
  const int frameMs = FRAME_MS_LOCAL[(v1 >> 6) & 0x03];
  int plays = v1 & 0x0F;
  if (plays == 0) plays = 1;
  return 30 * frameMs * plays + holdMs;
}

/** Always send duration on a MagicBand WLED post that has E9 show timing. */
static void attachMbShowDuration(JsonObject wled, const uint8_t* payload, size_t plen) {
  if (wled.isNull() || !payload) return;
  const int v1Off = e9ShowTimingOffset(payload, plen);
  if (v1Off < 1) return;
  const uint8_t v0 = payload[v1Off - 1];
  const uint8_t v1 = payload[v1Off];
  JsonObject mb = wled["magicband"].as<JsonObject>();
  if (mb.isNull()) mb = wled.createNestedObject("magicband");
  mb["duration"] = mbShowOnTimeMs(v0, v1);
  mb["fade"] = (v1 == 0) ? 0 : ((v1 >> 4) & 0x03);
  mb["delay"] = v0 & 0x3F;
  mb["frame"] = (v1 == 0) ? 1 : ((v1 >> 6) & 0x03);
  mb["hold"] = (v0 >> 6) & 0x03;
  int plays = v1 & 0x0F;
  if (v1 == 0 || plays == 0) plays = 1;
  mb["plays"] = plays;
}

static bool instructionPrefixMatch(const uint8_t* prog, size_t take, const char* hex, size_t need) {
  return take >= need && hexBytesMatchAt(prog, take, 0, hex, need);
}

static bool findShowInstruction(const uint8_t* prog, size_t progLen, const char* hex, size_t need,
                                size_t& instOff, size_t& instLen) {
  instOff = 0;
  instLen = 0;
  if (!prog || !hex || need == 0) return false;
  size_t i = 0;
  while (i < progLen) {
    const int n = showInstructionLength(prog, progLen, i);
    const size_t take = (n <= 0 || i + (size_t)n > progLen) ? (progLen - i) : (size_t)n;
    if (instructionPrefixMatch(prog + i, take, hex, need)) {
      instOff = i;
      instLen = take;
      return true;
    }
    if (n <= 0 || i + (size_t)n > progLen) break;
    i += (size_t)n;
  }
  return false;
}

static bool mbPendingCustomGradient = false;
static uint8_t mbPendingCustomCount = 0;
static uint8_t mbPendingCustomRgb[3][3] = {};

static bool isCustomGradientId(uint8_t id) {
  return id == 0x7F || id == 0xFE || id == 0xFF;
}

static uint8_t readCustomGradientColors(const uint8_t* payload, size_t plen,
                                        uint8_t out[3][3]) {
  const uint8_t* prog = nullptr;
  size_t progLen = 0;
  if (!e9ShowProgram(payload, plen, prog, progLen) || !prog) return 0;
  size_t i = 0;
  while (i < progLen) {
    const int n = showInstructionLength(prog, progLen, i);
    const size_t take = (n <= 0 || i + (size_t)n > progLen) ? (progLen - i) : (size_t)n;
    const uint8_t op = prog[i];
    if (op == 0x29 || op == 0x28) {
      uint8_t count = 0;
      if (op == 0x29) {
        for (size_t at = 2; at + 1 < take && count < 3; at++) {
          if (prog[i + at] != 0x0E && prog[i + at] != 0x0F) continue;
          paletteToRGB((uint8_t)(prog[i + at + 1] & 0x1F), out[count][0], out[count][1], out[count][2]);
          count++;
          at++;
        }
      } else {
        const uint8_t bytes = prog[i + 1];
        for (uint8_t c = 0; c < 3 && (uint8_t)((c + 1) * 3) <= bytes && (size_t)(2 + c * 3 + 2) < take; c++) {
          const size_t at = i + 2 + (size_t)c * 3;
          out[count][0] = prog[at];
          out[count][1] = prog[at + 1];
          out[count][2] = prog[at + 2];
          applyMbRgbCalibration(out[count][0], out[count][1], out[count][2]);
          count++;
        }
      }
      return count;
    }
    if (n <= 0 || i + (size_t)n > progLen) break;
    i += (size_t)n;
  }
  return 0;
}

void noteMbCustomGradientSetup(const uint8_t* payload, size_t plen) {
  uint8_t colors[3][3] = {};
  const uint8_t count = readCustomGradientColors(payload, plen, colors);
  if (!count) return;
  memcpy(mbPendingCustomRgb, colors, sizeof(mbPendingCustomRgb));
  mbPendingCustomCount = count;
  mbPendingCustomGradient = true;
}

static int resolveInstructionOffset(const uint8_t* payload, size_t plen, const char* prefix, int byteIndex) {
  if (!prefix || !prefix[0] || byteIndex < 0) return -1;
  size_t hexLen = strlen(prefix);
  // Allow odd cleaned length only after stripping non-hex; require even.
  char clean[17];
  size_t n = 0;
  for (size_t i = 0; prefix[i] && n + 1 < sizeof(clean); i++) {
    char c = prefix[i];
    if (c >= 'a' && c <= 'f') c = (char)(c - 'a' + 'A');
    if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'F')) clean[n++] = c;
  }
  clean[n] = 0;
  if (!hexStringValid(clean, n)) return -1;
  const uint8_t* prog = nullptr;
  size_t progLen = 0;
  if (!e9ShowProgram(payload, plen, prog, progLen)) return -1;
  size_t instOff = 0;
  size_t instLen = 0;
  if (!findShowInstruction(prog, progLen, clean, n / 2, instOff, instLen)) return -1;
  if ((size_t)byteIndex >= instLen) return -1;
  return (int)((prog - payload) + instOff + (size_t)byteIndex);
}

static uint32_t countShowInstructions(const uint8_t* prog, size_t progLen) {
  uint32_t count = 0;
  size_t i = 0;
  while (i < progLen) {
    const int n = showInstructionLength(prog, progLen, i);
    count += 1;
    if (n <= 0 || i + (size_t)n > progLen) break;
    i += (size_t)n;
  }
  return count;
}

static bool showProgramContainsInstruction(const uint8_t* prog, size_t progLen, const char* hex, size_t need) {
  if (!prog || !hex || need == 0) return false;
  size_t i = 0;
  while (i < progLen) {
    const int n = showInstructionLength(prog, progLen, i);
    const size_t take = (n <= 0 || i + (size_t)n > progLen) ? (progLen - i) : (size_t)n;
    if (take >= need && hexBytesMatchAt(prog, progLen, i, hex, need)) return true;
    if (n <= 0 || i + (size_t)n > progLen) break;
    i += (size_t)n;
  }
  return false;
}

static bool evaluateLeaf(const uint8_t* payload, size_t plen, const JsonObject& leaf) {
  const char* type = leaf["type"] | "";
  bool isWandPkt = (plen >= 2 && payload && payload[0] == 0xCF &&
                    (payload[1] == 0x0B || payload[1] == 0x9B));
  if (isWandPkt) {
    Serial.printf("[RuleDbg] evaluateLeaf type=%s value=%s plen=%u p0=%02X p1=%02X\n",
                  type, leaf["value"] | "(none)", (unsigned)plen,
                  plen > 0 ? payload[0] : 0, plen > 1 ? payload[1] : 0);
  }
  if (strcmp(type, "hexPrefix") == 0) {
    return matchHexPrefix(payload, plen, leaf["value"] | "");
  }
  if (strcmp(type, "length") == 0) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, leaf, 0);
    if (offsetResolved < 0 || (size_t)offsetResolved > plen) return false;
    uint32_t remaining = (uint32_t)(plen - (size_t)offsetResolved);
    return compareOp(remaining, leaf["op"] | "eq", (uint32_t)(leaf["value"] | 0));
  }
  if (strcmp(type, "byte") == 0) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, leaf, 0);
    if (offsetResolved < 0) return false;
    uint8_t offset = (uint8_t)offsetResolved;
    const char* op = leaf["op"] | "eq";
    if (strcmp(op, "maskEq") == 0) {
      if (offset >= plen) return false;
      uint8_t mask = (uint8_t)(leaf["mask"] | 0xFF);
      uint8_t want = (uint8_t)(leaf["value"] | 0);
      return (uint8_t)(payload[offset] & mask) == want;
    }
    // Whole-byte convenience → extractBits path
    uint32_t v = extractBits(payload, plen, offset, 0, 8);
    return compareOp(v, op, (uint32_t)(leaf["value"] | 0));
  }
  if (strcmp(type, "bits") == 0) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, leaf, 0);
    if (offsetResolved < 0) return false;
    uint8_t offset = (uint8_t)offsetResolved;
    uint8_t bitStart = (uint8_t)(leaf["bitStart"] | 0);
    uint8_t bitCount = (uint8_t)(leaf["bitCount"] | 1);
    uint32_t v = extractBits(payload, plen, offset, bitStart, bitCount);
    return compareOp(v, leaf["op"] | "eq", (uint32_t)(leaf["value"] | 0));
  }
  if (strcmp(type, "byteCompare") == 0) {
    JsonObject left = leaf["left"].as<JsonObject>();
    JsonObject right = leaf["right"].as<JsonObject>();
    if (left.isNull() || right.isNull()) return false;
    int lResolved = resolveOffsetOrAnchor(payload, plen, left, 0);
    int rResolved = resolveOffsetOrAnchor(payload, plen, right, 0);
    if (lResolved < 0 || rResolved < 0) return false;
    uint8_t lOffset = (uint8_t)lResolved;
    uint8_t lBitStart = (uint8_t)(left["bitStart"] | 0);
    uint8_t lBitCount = (uint8_t)(left["bitCount"] | 8);
    uint8_t rOffset = (uint8_t)rResolved;
    uint8_t rBitStart = (uint8_t)(right["bitStart"] | 0);
    uint8_t rBitCount = (uint8_t)(right["bitCount"] | 8);
    uint32_t lv = extractBits(payload, plen, lOffset, lBitStart, lBitCount);
    uint32_t rv = extractBits(payload, plen, rOffset, rBitStart, rBitCount);
    return compareOp(lv, leaf["op"] | "eq", rv);
  }
  if (strcmp(type, "bytesAtOffset") == 0) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, leaf, 0);
    if (offsetResolved < 0) return false;
    size_t offset = (size_t)offsetResolved;

    const char* hex = leaf["value"] | "";
    size_t hexLen = strlen(hex);
    if (!hexStringValid(hex, hexLen)) return false;
    size_t need = hexLen / 2;

    bool scan = (leaf["scan"] | false) || (leaf["contains"] | false);
    bool found = scan
      ? hexBytesFoundFrom(payload, plen, offset, hex, need)
      : hexBytesMatchAt(payload, plen, offset, hex, need);
    const char* op = leaf["op"] | "eq";
    return (strcmp(op, "neq") == 0) ? !found : found;
  }
  if (strcmp(type, "containsInstruction") == 0 || strcmp(type, "instructionCount") == 0) {
    const uint8_t* prog = nullptr;
    size_t progLen = 0;
    if (!e9ShowProgram(payload, plen, prog, progLen)) return false;
    if (strcmp(type, "instructionCount") == 0) {
      return compareOp(countShowInstructions(prog, progLen), leaf["op"] | "eq", (uint32_t)(leaf["value"] | 0));
    }
    const char* hex = leaf["value"] | "";
    size_t hexLen = strlen(hex);
    if (!hexStringValid(hex, hexLen)) return false;
    bool found = showProgramContainsInstruction(prog, progLen, hex, hexLen / 2);
    const char* op = leaf["op"] | "eq";
    return (strcmp(op, "neq") == 0) ? !found : found;
  }
  if (strcmp(type, "instructionByte") == 0) {
    const char* prefix = leaf["instruction"] | "";
    int offsetResolved = resolveInstructionOffset(payload, plen, prefix, leaf["offset"] | 0);
    if (offsetResolved < 0) return false;
    uint8_t offset = (uint8_t)offsetResolved;
    const char* op = leaf["op"] | "eq";
    if (leaf.containsKey("bitCount")) {
      uint8_t bitStart = (uint8_t)(leaf["bitStart"] | 0);
      uint8_t bitCount = (uint8_t)(leaf["bitCount"] | 1);
      uint32_t v = extractBits(payload, plen, offset, bitStart, bitCount);
      return compareOp(v, op, (uint32_t)(leaf["value"] | 0));
    }
    if (strcmp(op, "maskEq") == 0) {
      if (offset >= plen) return false;
      uint8_t mask = (uint8_t)(leaf["mask"] | 0xFF);
      uint8_t want = (uint8_t)(leaf["value"] | 0);
      return (uint8_t)(payload[offset] & mask) == want;
    }
    uint32_t v = extractBits(payload, plen, offset, 0, 8);
    return compareOp(v, op, (uint32_t)(leaf["value"] | 0));
  }
  return false;
}

bool evaluateConditionGroup(const uint8_t* payload, size_t plen, const JsonObject& groupNode) {
  if (groupNode.isNull()) return false;

  // Leaf nodes have a string "type"; groups have "mode" + "children".
  // Do not use containsKey("type") — a JSON null type would force the leaf path
  // and always fail (evaluateLeaf sees type="").
  if (groupNode["type"].is<const char*>()) {
    return evaluateLeaf(payload, plen, groupNode);
  }

  const char* mode = groupNode["mode"] | "all";
  JsonArray children = groupNode["children"].as<JsonArray>();
  bool isWandPkt = (plen >= 2 && payload && payload[0] == 0xCF &&
                    (payload[1] == 0x0B || payload[1] == 0x9B));
  if (isWandPkt) {
    Serial.printf("[RuleDbg] group mode=%s childCount=%u\n",
                  mode, children.isNull() ? 0u : (unsigned)children.size());
  }
  if (children.isNull() || children.size() == 0) return false;

  bool isAll = (strcmp(mode, "all") == 0);
  int considered = 0;
  for (JsonVariant v : children) {
    if (!v.is<JsonObject>()) continue;
    JsonObject child = v.as<JsonObject>();
    if (!(child["enabled"] | true)) continue;
    considered++;
    bool ok = evaluateConditionGroup(payload, plen, child);
    if (isAll && !ok) return false;
    if (!isAll && ok) return true;
  }
  if (considered == 0) return false;
  return isAll;
}

/** Root match tree: disabled match (or missing) never fires the rule. */
static bool evaluateMatchRoot(const uint8_t* payload, size_t plen, const JsonObject& match) {
  if (match.isNull()) return false;
  if (!(match["enabled"] | true)) return false;
  return evaluateConditionGroup(payload, plen, match);
}

int findMatchingRule(const uint8_t* payload, size_t plen, const JsonArray& rules) {
  if (!payload || plen == 0 || rules.isNull()) return -1;

  // Collect enabled rule indices sorted by priority (lower first), then array order.
  const int MAX_RULES = 96;
  int idxs[MAX_RULES];
  int prios[MAX_RULES];
  int n = 0;
  int i = 0;
  for (JsonVariant v : rules) {
    if (n >= MAX_RULES) break;
    if (!v.is<JsonObject>()) { i++; continue; }
    JsonObject rule = v.as<JsonObject>();
    if (!(rule["enabled"] | true)) { i++; continue; }
    idxs[n] = i;
    prios[n] = rule["priority"] | 100;
    n++;
    i++;
  }
  for (int a = 0; a < n; a++) {
    for (int b = a + 1; b < n; b++) {
      if (prios[b] < prios[a] || (prios[b] == prios[a] && idxs[b] < idxs[a])) {
        int tp = prios[a]; prios[a] = prios[b]; prios[b] = tp;
        int ti = idxs[a]; idxs[a] = idxs[b]; idxs[b] = ti;
      }
    }
  }

  static unsigned long lastRuleDumpMs = 0;
  if (millis() - lastRuleDumpMs > 5000) {
    lastRuleDumpMs = millis();
    Serial.printf("[RuleDbg] findMatchingRule: %d enabled rules loaded\n", n);
    for (int k = 0; k < n; k++) {
      JsonObject r = rules[idxs[k]].as<JsonObject>();
      JsonObject m = r["match"].as<JsonObject>();
      Serial.printf("[RuleDbg]   idx=%d prio=%d name=%s hasMatch=%d mode=%s\n",
                    idxs[k], prios[k], r["name"] | "(no name)",
                    !m.isNull(), m["mode"] | "(leaf/none)");
    }
  }

  for (int k = 0; k < n; k++) {
    JsonObject rule = rules[idxs[k]].as<JsonObject>();
    JsonObject match = rule["match"].as<JsonObject>();
    if (match.isNull()) continue;
    if (!evaluateMatchRoot(payload, plen, match)) continue;
    if (!ruleRequiredAnchorsOk(rule, payload, plen)) {
      Serial.printf("[Rule] skip idx=%d id=%s — required anchor not found\n",
                    idxs[k], rule["id"] | "(no id)");
      continue;
    }
    return idxs[k];
  }

  // CD-family miss: dump payload + which cd-07 rules failed (rate-limited).
  bool looksCd = plen >= 2 && (payload[0] == 0xCD || (plen >= 3 && payload[2] == 0xCD));
  if (looksCd) {
    static unsigned long lastCdMissMs = 0;
    if ((long)(millis() - lastCdMissMs) > 2000) {
      lastCdMissMs = millis();
      Serial.printf("[RuleDbg] CD miss plen=%u hex=", (unsigned)plen);
      size_t dumpN = plen < 16 ? plen : 16;
      for (size_t i = 0; i < dumpN; i++) Serial.printf("%02X", payload[i]);
      Serial.println();
      for (int k = 0; k < n; k++) {
        JsonObject rule = rules[idxs[k]].as<JsonObject>();
        const char* name = rule["name"] | "";
        if (strncmp(name, "cd-07", 5) != 0) continue;
        JsonObject match = rule["match"].as<JsonObject>();
        JsonArray kids = match["children"].as<JsonArray>();
        bool ok = evaluateMatchRoot(payload, plen, match);
        Serial.printf("[RuleDbg]   %s match=%d childCount=%u\n",
                      name, ok ? 1 : 0,
                      kids.isNull() ? 0u : (unsigned)kids.size());
      }
    }
  }
  return -1;
}

// ── Apply matched rule ──────────────────────────────────────────────────

static bool looksLikeWand(const uint8_t* payload, size_t plen) {
  if (!payload || plen < 6) return false;
  if (memcmp(payload, WAND_CAST_SIG, 6) == 0) return true;
  if (plen >= 2 && payload[0] == 0xCF && payload[1] == 0x9B) return true;
  return false;
}

// Lab-confirmed timing-byte decode (docs/ble-packets-details/timing-byte.md).
// bit7 is a misnamed "always-on" — it is extended timeout, not indefinite hold.
// onTimeMs includes final-cycle stretch; stretchMs is the FTB duration for that last cycle
// (not a separate post-on fade phase).
struct TimingDecode {
  unsigned long onTimeMs;
  unsigned long stretchMs;
  bool extended;
  bool scaler;
};

static JsonObject findTimingModelById(const char* modelId) {
  JsonObject empty;
  if (!modelId || !modelId[0]) return empty;
  JsonArray models = gRulesDoc["timingModels"].as<JsonArray>();
  if (models.isNull()) {
    Serial.printf("[Rule] WARNING: timingModelId '%s' not found in timingModels\n", modelId);
    return empty;
  }
  for (JsonVariant v : models) {
    if (!v.is<JsonObject>()) continue;
    JsonObject m = v.as<JsonObject>();
    if (strcmp(m["id"] | "", modelId) == 0) return m;
  }
  Serial.printf("[Rule] WARNING: timingModelId '%s' not found in timingModels\n", modelId);
  return empty;
}

static TimingDecode decodeShowTimingBytes(uint8_t v0, uint8_t v1) {
  static const float HOLD_SECS[4] = { 0.0f, 0.5f, 1.0f, 2.0f };
  static const float FADE_SECS[4] = { 0.0f, 0.5f, 1.0f, 2.0f };
  static const int FRAME_MS[4] = { 50, 100, 250, 500 };
  float holdSec = HOLD_SECS[(v0 >> 6) & 0x03];
  float delaySec = ((v0 & 0x3F) * 20) / 1000.0f;
  float fadeSec;
  float onSec;
  if (v1 == 0) {
    fadeSec = 0.0f;
    onSec = delaySec + 3.0f + holdSec;
  } else {
    int frameMs = FRAME_MS[(v1 >> 6) & 0x03];
    fadeSec = FADE_SECS[(v1 >> 4) & 0x03];
    uint8_t playsNibble = v1 & 0x0F;
    uint8_t plays = playsNibble == 0 ? 1 : playsNibble;
    onSec = delaySec + (30.0f * (float)frameMs * (float)plays) / 1000.0f + holdSec;
  }
  TimingDecode out;
  out.onTimeMs = (unsigned long)(onSec * 1000.0f + 0.5f);
  out.stretchMs = (unsigned long)(fadeSec * 1000.0f + 0.5f);
  out.extended = false;
  out.scaler = false;
  return out;
}

static TimingDecode decodeTimingByte(uint8_t b, JsonObject model, uint8_t v0 = 0) {
  const char* kind = model.isNull() ? "v0v1" : (model["kind"] | "v0v1");
  if (strcmp(kind, "legacy") != 0) {
    return decodeShowTimingBytes(v0, b);
  }
  uint8_t t = b & 0x0F;
  bool scaler = (b >> 6) & 1;
  bool extended = (b >> 7) & 1;
  uint8_t fadeBits = (b >> 4) & 0x03;
  float multNormal   = model.isNull() ? MB_TIMING_MULT_NORMAL
                                      : (float)(model["multNormal"] | MB_TIMING_MULT_NORMAL);
  float multScaler   = model.isNull() ? MB_TIMING_MULT_SCALER
                                      : (float)(model["multScaler"] | MB_TIMING_MULT_SCALER);
  float multExtended = model.isNull() ? MB_TIMING_MULT_EXTENDED
                                      : (float)(model["multExtended"] | MB_TIMING_MULT_EXTENDED);
  float t0Fallback   = model.isNull() ? MB_TIMING_T0_FALLBACK_SEC
                                      : (float)(model["t0FallbackSec"] | MB_TIMING_T0_FALLBACK_SEC);

  // fadeBits stretches the final flash cycle — folded into on-time, not a separate fade
  // phase. Null model (firmware defaults) has no stretch — matches E9 05/09 where stretch
  // has not been observed. Prefer fadeBitsStretchSec[]; fall back to deprecated fadeStepSec.
  float stretchSec = 0.0f;
  if (!model.isNull()) {
    bool stretchAppliesToExtended = model["fadeBitsStretchAppliesToExtended"] | false;
    if (model["fadeBitsStretchSec"].is<JsonArray>()) {
      JsonArray stretchArr = model["fadeBitsStretchSec"].as<JsonArray>();
      if (fadeBits < stretchArr.size()) {
        if (!extended || stretchAppliesToExtended) {
          stretchSec = stretchArr[fadeBits].as<float>();
          if (stretchSec < 0.0f) stretchSec = 0.0f;
        }
      }
    } else if (model.containsKey("fadeStepSec") && (!extended || stretchAppliesToExtended)) {
      // Deprecated: old fadeBits * fadeStepSec → treat as stretch amount.
      float fadeStepSec = (float)(model["fadeStepSec"] | 0.0);
      if (fadeStepSec > 0.0f) stretchSec = (float)fadeBits * fadeStepSec;
    }
  }

  float onSec;
  if (extended) {
    onSec = (t == 0) ? t0Fallback : (multExtended * (float)t);
  } else if (scaler) {
    onSec = (t == 0) ? t0Fallback : (multScaler * (float)t);
  } else {
    onSec = (t == 0) ? t0Fallback : (multNormal * (float)t);
  }
  onSec += stretchSec;

  TimingDecode out;
  out.onTimeMs = (unsigned long)(onSec * 1000.0f + 0.5f);
  out.stretchMs = (unsigned long)(stretchSec * 1000.0f + 0.5f);
  out.extended = extended;
  out.scaler = scaler;
  return out;
}

/** WLED Strobe: cycleTime_ms = (255 - sx) * 20 → sx = 255 - 50/hz. */
static int strobeSxFromHz(float hz) {
  if (hz <= 0.01f) return 128;
  int sx = (int)lroundf(255.0f - (50.0f / hz));
  if (sx < 0) sx = 0;
  if (sx > 255) sx = 255;
  return sx;
}

/**
 * WLED Chase (FX_MODE_CHASE_COLOR / fx=28) in FX.cpp:
 *   counter = strip.now * ((SEGMENT.speed >> 2) + 1);
 *   a = (counter * SEGLEN) >> 16;
 * Full lap when counter advances 65536 → T_ms = 65536 / ((sx >> 2) + 1).
 * Inverse used to map Disney on_time (or on_time/5 × 5 zones) onto sx.
 */
static int chaseSxFromCycleMs(unsigned long cycleMs) {
  if (cycleMs == 0) return 255;
  float rate = 65536.0f / (float)cycleMs;
  if (rate < 1.0f) rate = 1.0f;
  if (rate > 64.0f) rate = 64.0f;  // sx=255 → (255>>2)+1 = 64
  int sx = (int)lroundf((rate - 1.0f) * 4.0f);
  if (sx < 0) sx = 0;
  if (sx > 255) sx = 255;
  return sx;
}

/** Shared by applyStrobeFromTimingModel + timing* extract sources. */
static float resolveFlashRateHz(const JsonObject& rule, const uint8_t* payload, size_t plen) {
  JsonObject timingObj = rule["timing"].as<JsonObject>();
  if (timingObj.isNull() || !(timingObj["enabled"] | false)) return 0.0f;
  const char* tmId = timingObj["timingModelId"] | "";
  JsonObject tm = findTimingModelById(tmId);
  int tOffResolved = resolveOffsetOrAnchor(payload, plen, timingObj, 5);
  uint8_t tByte;
  if (tOffResolved < 0) {
    tByte = (uint8_t)fallbackValueOrZero(timingObj);
  } else {
    uint8_t tOff = (uint8_t)tOffResolved;
    tByte = (payload && tOff < plen) ? payload[tOff] : 0;
  }
  uint8_t v0 = 0;
  if (tOffResolved > 0 && payload && (size_t)(tOffResolved - 1) < plen) v0 = payload[tOffResolved - 1];
  TimingDecode td = decodeTimingByte(tByte, tm, v0);
  JsonObject strobe = tm.isNull() ? JsonObject() : tm["strobeEffect"].as<JsonObject>();
  float hz = strobe.isNull() ? 2.0f : (float)(strobe["flashRateNormalHz"] | 2.0);
  if (td.extended) hz = strobe.isNull() ? 0.35f : (float)(strobe["flashRateExtendedHz"] | 0.35);
  else if (td.scaler) hz = strobe.isNull() ? 1.0f : (float)(strobe["flashRateScalerHz"] | 1.0);
  return hz;
}

/** Decoded timing-derived scalar for extract sources (Hz or seconds). */
static float resolveTimingDerivedValue(const JsonObject& rule, const uint8_t* payload,
                                       size_t plen, const char* source) {
  if (!source) return 0.0f;
  if (strcmp(source, "timingFlashRate") == 0) {
    return resolveFlashRateHz(rule, payload, plen);
  }
  JsonObject timingObj = rule["timing"].as<JsonObject>();
  if (timingObj.isNull() || !(timingObj["enabled"] | false)) return 0.0f;
  const char* tmId = timingObj["timingModelId"] | "";
  JsonObject tm = findTimingModelById(tmId);
  int tOffResolved = resolveOffsetOrAnchor(payload, plen, timingObj, 5);
  uint8_t tByte;
  if (tOffResolved < 0) {
    tByte = (uint8_t)fallbackValueOrZero(timingObj);
  } else {
    uint8_t tOff = (uint8_t)tOffResolved;
    tByte = (payload && tOff < plen) ? payload[tOff] : 0;
  }
  uint8_t v0 = 0;
  if (tOffResolved > 0 && payload && (size_t)(tOffResolved - 1) < plen) v0 = payload[tOffResolved - 1];
  TimingDecode td = decodeTimingByte(tByte, tm, v0);
  if (strcmp(source, "timingOnSec") == 0) return td.onTimeMs / 1000.0f;
  if (strcmp(source, "timingFadeSec") == 0) return td.stretchMs / 1000.0f;
  return 0.0f;
}

static bool isTimingDerivedSource(const char* source) {
  if (!source) return false;
  return strcmp(source, "timingFlashRate") == 0
      || strcmp(source, "timingOnSec") == 0
      || strcmp(source, "timingFadeSec") == 0;
}

static void applyStrobeFromTimingModel(JsonObject wled, const JsonObject& rule,
                                       const uint8_t* payload, size_t plen) {
  JsonObject timingObj = rule["timing"].as<JsonObject>();
  if (timingObj.isNull()) return;
  const char* tmId = timingObj["timingModelId"] | "";
  JsonObject model = findTimingModelById(tmId);
  if (model.isNull()) return;
  JsonObject strobe = model["strobeEffect"].as<JsonObject>();
  if (strobe.isNull() || !(strobe["enabled"] | false)) return;

  float hz = resolveFlashRateHz(rule, payload, plen);
  int sx = strobeSxFromHz(hz);
  int fx = strobe["fx"] | 23;

  JsonArray segs = wled["seg"].as<JsonArray>();
  if (segs.isNull() || segs.size() == 0) {
    wled["fx"] = fx;
    wled["sx"] = sx;
    return;
  }
  for (JsonObject seg : segs) {
    int stop = seg["stop"] | 0;
    int start = seg["start"] | 0;
    if (stop <= start) continue;
    seg["fx"] = fx;
    seg["sx"] = sx;
  }
  Serial.printf("[Rule] strobe fx=%d sx=%d (%.2f Hz)\n", fx, sx, hz);
}

/** Author-sized timing→WLED field buckets (optional; mutually exclusive with strobe). */
static bool resolveSpeedBucketValue(JsonObject model, uint8_t timingByte,
                                    int* outValue, const char** outField) {
  if (model.isNull() || !outValue || !outField) return false;
  JsonObject sb = model["speedBuckets"].as<JsonObject>();
  if (sb.isNull() || !(sb["enabled"] | false)) return false;
  JsonArray buckets = sb["buckets"].as<JsonArray>();
  if (buckets.isNull() || buckets.size() == 0) return false;

  uint8_t key = timingByte;
  JsonObject maskBits = sb["maskBits"].as<JsonObject>();
  if (!maskBits.isNull()) {
    uint8_t bitStart = (uint8_t)(maskBits["bitStart"] | 0);
    uint8_t bitCount = (uint8_t)(maskBits["bitCount"] | 8);
    key = (uint8_t)extractBits(&timingByte, 1, 0, bitStart, bitCount);
  }

  JsonObject chosen;
  int chosenMax = 256;
  int fallbackMax = -1;
  JsonObject fallback;
  for (JsonVariant v : buckets) {
    if (!v.is<JsonObject>()) continue;
    JsonObject b = v.as<JsonObject>();
    int maxByte = b["maxByte"] | 255;
    if (maxByte > fallbackMax) { fallbackMax = maxByte; fallback = b; }
    if ((int)key <= maxByte && maxByte < chosenMax) {
      chosenMax = maxByte;
      chosen = b;
    }
  }
  if (chosen.isNull()) chosen = fallback;
  if (chosen.isNull()) return false;

  *outValue = chosen["value"] | 128;
  *outField = sb["field"] | "sx";
  return true;
}

/** Resolve one color source to RGB (fixed hex, palette index, raw gray, or channel group). */
static void resolveColorSource(JsonObject srcObj, const uint8_t* payload, size_t plen,
                               uint8_t& r, uint8_t& g, uint8_t& b) {
  r = g = b = 0;
  if (srcObj.isNull()) return;

  const char* kind = srcObj["kind"] | "";
  // Authored constant — do not apply BLE RGB calibration (display values as written).
  if (strcmp(kind, "fixed") == 0) {
    parseHexColor(srcObj["value"] | "#000000", r, g, b);
    return;
  }

  JsonObject channelGroup = srcObj["channelGroup"].as<JsonObject>();
  // Named sources use kind:"rgb"; legacy colorBlend a/b may embed channelGroup without kind.
  bool useRgb = (strcmp(kind, "rgb") == 0) || (kind[0] == 0 && !channelGroup.isNull());
  if (useRgb) {
    if (channelGroup.isNull()) return;
    auto extractChannel = [&](const char* key) -> uint8_t {
      JsonObject ch = channelGroup[key].as<JsonObject>();
      if (ch.isNull()) return 0;
      int offsetResolved = resolveOffsetOrAnchor(payload, plen, ch, 0);
      uint32_t chRaw;
      if (offsetResolved < 0) {
        uint8_t fr = 0, fg = 0, fb = 0;
        if (tryFallbackColor(ch, fr, fg, fb)) {
          if (key[0] == 'r') return fr;
          if (key[0] == 'g') return fg;
          return fb;
        }
        chRaw = fallbackValueOrZero(ch);
      } else {
        uint8_t offset = (uint8_t)offsetResolved;
        uint8_t bitStart = (uint8_t)(ch["bitStart"] | 0);
        uint8_t bitCount = (uint8_t)(ch["bitCount"] | 6);
        chRaw = extractBits(payload, plen, offset, bitStart, bitCount);
      }
      const char* scale = channelGroup["scale"] | "bitReplicate6to8";
      if (strcmp(scale, "bitReplicate6to8") == 0) return scale6To8((uint8_t)chRaw);
      if (strcmp(scale, "times2") == 0) {
        uint16_t n = (uint16_t)(chRaw & 0x7F) * 2;
        return n > 255 ? 255 : (uint8_t)n;
      }
      // "direct8" / "none" / unrecognized → pass through full extracted value
      return (uint8_t)chRaw;
    };
    r = extractChannel("r");
    g = extractChannel("g");
    b = extractChannel("b");
    applyMbRgbCalibration(r, g, b);
    return;
  }

  int offsetResolved = resolveOffsetOrAnchor(payload, plen, srcObj, 0);
  uint32_t raw;
  if (offsetResolved < 0) {
    if (tryFallbackColor(srcObj, r, g, b)) {
      // Authored constant color — same as kind:"fixed" (no BLE RGB calibration).
      return;
    }
    raw = fallbackValueOrZero(srcObj);
  } else {
    uint8_t offset = (uint8_t)offsetResolved;
    uint8_t bitStart = (uint8_t)(srcObj["bitStart"] | 0);
    uint8_t bitCount = (uint8_t)(srcObj["bitCount"] | 8);
    raw = extractBits(payload, plen, offset, bitStart, bitCount);
  }
  // kind:"palette" always maps; legacy colorBlend a/b uses paletteMap (default true).
  bool asPalette = (strcmp(kind, "palette") == 0) || (srcObj["paletteMap"] | true);
  if (asPalette) {
    paletteToRGB((uint8_t)(raw & 0x1F), r, g, b);
  } else {
    r = g = b = (uint8_t)raw;
  }
}

static float resolveBlendRatio(JsonObject ratioObj, const uint8_t* payload, size_t plen) {
  if (ratioObj.isNull()) return 0.5f;
  const char* mode = ratioObj["mode"] | "fixed";
  if (strcmp(mode, "extract") == 0) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, ratioObj, 0);
    uint32_t raw;
    uint8_t bitCount = (uint8_t)(ratioObj["bitCount"] | 8);
    if (offsetResolved < 0) {
      raw = fallbackValueOrZero(ratioObj);
    } else {
      uint8_t offset = (uint8_t)offsetResolved;
      uint8_t bitStart = (uint8_t)(ratioObj["bitStart"] | 0);
      raw = extractBits(payload, plen, offset, bitStart, bitCount);
    }
    uint32_t maxVal = (bitCount >= 32) ? 0xFFFFFFFFu : ((1u << bitCount) - 1u);
    return maxVal > 0 ? ((float)raw / (float)maxVal) : 0.5f;
  }
  float v = ratioObj["value"] | 0.5f;
  if (v < 0.0f) v = 0.0f;
  if (v > 1.0f) v = 1.0f;
  return v;
}

JsonObject findSegmentMapById(const char* mapId) {
  JsonObject empty;
  if (!mapId || !mapId[0]) return empty;
  JsonArray maps = gRulesDoc["segmentMaps"].as<JsonArray>();
  if (maps.isNull()) return empty;
  for (JsonVariant v : maps) {
    if (!v.is<JsonObject>()) continue;
    JsonObject m = v.as<JsonObject>();
    if (strcmp(m["id"] | "", mapId) == 0) return m;
  }
  return empty;
}

JsonObject findSegmentInMap(JsonObject segMap, const char* segmentId) {
  JsonObject empty;
  if (segMap.isNull() || !segmentId) return empty;
  JsonArray segs = segMap["segments"].as<JsonArray>();
  if (segs.isNull()) return empty;
  for (JsonVariant v : segs) {
    if (!v.is<JsonObject>()) continue;
    JsonObject s = v.as<JsonObject>();
    if (strcmp(s["id"] | "", segmentId) == 0) return s;
  }
  return empty;
}

JsonObject findRuleById(const char* ruleId) {
  JsonObject empty;
  if (!ruleId || !ruleId[0]) return empty;
  JsonArray rules = gRulesDoc["rules"].as<JsonArray>();
  if (rules.isNull()) return empty;
  for (JsonVariant v : rules) {
    if (!v.is<JsonObject>()) continue;
    JsonObject r = v.as<JsonObject>();
    if (strcmp(r["id"] | "", ruleId) == 0) return r;
  }
  return empty;
}

JsonObject mbSegMapForActiveRule() {
  JsonObject empty;
  if (!mbActiveRuleId[0]) return empty;
  JsonObject r = findRuleById(mbActiveRuleId);
  if (r.isNull()) return empty;
  return findSegmentMapById(r["segmentMapId"] | "");
}

bool exclusiveActiveBlocksRule(const JsonObject& candidate) {
  if (mbRulePhase == MB_RULE_IDLE || !mbActiveRuleId[0] || candidate.isNull()) return false;
  const char* cid = candidate["id"] | "";
  if (cid[0] && strcmp(cid, mbActiveRuleId) == 0) return false;

  JsonObject active = findRuleById(mbActiveRuleId);
  if (active.isNull()) return false;

  bool ignoreAll = active["ignoreAllOtherRules"] | active["ignore_all_other_rules"] | false;
  if (ignoreAll) return true;

  bool ignoreLower = active["ignoreLowerPriority"] | active["ignore_lower_priority"] | false;
  if (!ignoreLower) return false;

  int ap = active["priority"] | active["prio"] | 100;
  int cp = candidate["priority"] | candidate["prio"] | 100;
  // Higher number = lower priority (same convention as findMatchingRule).
  return cp > ap;
}

/** Map Illuma start/stop transition type strings → WLED TRANSITION_* (FX.h). */
static int blendingStyleFromTypeString(const char* ttype) {
  if (!ttype) return 0x00;
  if      (strcmp(ttype, "instant") == 0)     return 0;
  else if (strcmp(ttype, "fairyDust") == 0)   return 0x01;
  else if (strcmp(ttype, "swipeRight") == 0)  return 0x02;
  else if (strcmp(ttype, "swipeLeft") == 0)   return 0x03;
  else if (strcmp(ttype, "outsideIn") == 0)   return 0x04;
  else if (strcmp(ttype, "insideOut") == 0)   return 0x05;
  else if (strcmp(ttype, "swipeUp") == 0)     return 0x06;
  else if (strcmp(ttype, "swipeDown") == 0)   return 0x07;
  else if (strcmp(ttype, "openH") == 0)       return 0x08;
  else if (strcmp(ttype, "openV") == 0)       return 0x09;
  else if (strcmp(ttype, "swipeTL") == 0)     return 0x0A;
  else if (strcmp(ttype, "swipeTR") == 0)     return 0x0B;
  else if (strcmp(ttype, "swipeBR") == 0)     return 0x0C;
  else if (strcmp(ttype, "swipeBL") == 0)     return 0x0D;
  else if (strcmp(ttype, "circularOut") == 0) return 0x0E;
  else if (strcmp(ttype, "circularIn") == 0)  return 0x0F;
  else if (strcmp(ttype, "pushRight") == 0)   return 0x10;
  else if (strcmp(ttype, "pushLeft") == 0)    return 0x11;
  else if (strcmp(ttype, "pushUp") == 0)      return 0x12;
  else if (strcmp(ttype, "pushDown") == 0)    return 0x13;
  else if (strcmp(ttype, "pushTL") == 0)      return 0x14;
  else if (strcmp(ttype, "pushTR") == 0)      return 0x15;
  else if (strcmp(ttype, "pushBR") == 0)      return 0x16;
  else if (strcmp(ttype, "pushBL") == 0)      return 0x17;
  return 0x00; // fade
}

// -1 = no bs override on FTB (plain transition); set from stopTransition when enabled.
static int mbRuleStopBlendingStyle = -1;

// Shape-safe FTB swap (runs after DIP has already faded to black on the old shape).
// fadeMs should normally be 0 — the visible fade already happened during DIP.
static void sendMbRuleOffLegacy(unsigned long fadeMs) {
  int bs = mbRuleStopBlendingStyle;  // -1 if no stopTransition configured
  if (mbFadeToBlackPresetId.length() > 0) {
    if (restorePresetWithTransitionStyled(mbFadeToBlackPresetId, fadeMs, bs)) return;
    Serial.printf("[Rule] FTB preset '%s' failed, falling back to on:false\n",
                  mbFadeToBlackPresetId.c_str());
    bleNotify("{\"type\":\"ble_event\",\"event\":\"ftb_fallback\",\"presetId\":\"" +
              mbFadeToBlackPresetId + "\"}");
  }
  wledSendQueueEnqueue(injectWledTransition("{\"on\":false}", fadeMs));
}

static void beginMbRuleDip(unsigned long fadeMs) {
  // Drop frames already queued from the cast that just ended — otherwise they
  // drain into DIP/FADE/COOLDOWN and restart the BLE look mid-FTB.
  flushParsedPacketQueue();
  // Quiet baseline for trailing vs intentional matches during DIP/FADE.
  mbEventTimestamp = millis();

  JsonObject segMap = mbSegMapForActiveRule();
  if (segMap.isNull()) {
    // No known shape to hold — fall back to old behavior (root on:false / FTB
    // preset directly). Preserves current behavior for rules with no segmentMapId.
    sendMbRuleOffLegacy(fadeMs);
    mbRulePhase = MB_RULE_FADE;
    mbRulePhaseDeadlineMs = millis() + (fadeMs > 0 ? fadeMs : 1);
    return;
  }
  int ledmapId = (int)(segMap["ledmap"] | 0);
  String body = buildSolidBlackPayloadForSegMap(segMap, ledmapId);
  wledSendQueueEnqueue(injectWledTransition(body, fadeMs));
  mbRulePhase = MB_RULE_DIP;
  mbRulePhaseDeadlineMs = millis() + (fadeMs > 0 ? fadeMs : 1);
  sdRuleLoggerWrite("lifecycle", "\"transition\":\"ON_TO_DIP\"");
}

// Decodes the rule's timing byte from `payload` and returns the fade-out
// duration + blending style that should apply if the rule stops now.
// Does not touch onTimeMs/onHoldMs/mbRulePhaseDeadlineMs.
struct FadeOutDecode {
  unsigned long fadeMs;
  int stopBlendingStyle;
};

static FadeOutDecode decodeRuleFadeOut(const JsonObject& rule,
                                        const uint8_t* payload, size_t plen) {
  JsonObject timing = rule["timing"].as<JsonObject>();
  bool timingActive = !timing.isNull() && (timing["enabled"] | false);

  unsigned long stretchMs = 0;
  if (timingActive) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, timing, 5);
    uint8_t offset = offsetResolved < 0 ? 5 : (uint8_t)offsetResolved;
    uint8_t timingByte = (offsetResolved >= 0 && payload && offset < plen)
      ? payload[offset]
      : (uint8_t)fallbackValueOrZero(timing);
    const char* timingModelId = timing["timingModelId"] | "";
    JsonObject timingModel = findTimingModelById(timingModelId);
    uint8_t v0 = 0;
    if (offsetResolved > 0 && payload && (size_t)(offset - 1) < plen) v0 = payload[offset - 1];
    TimingDecode td = decodeTimingByte(timingByte, timingModel, v0);
    stretchMs = td.stretchMs;
  } else {
    JsonObject fb = rule["fallbackDuration"].as<JsonObject>();
    if (!fb.isNull() && (fb["enabled"] | false)) {
      float fadeSec = fb["fadeSec"] | 0.0f;
      if (fadeSec < 0) fadeSec = 0;
      stretchMs = (unsigned long)(fadeSec * 1000.0f + 0.5f);
    }
  }

  long fadeOverride = -1;
  if (!timing.isNull() && timing.containsKey("fadeOverrideMs") && !timing["fadeOverrideMs"].isNull()) {
    fadeOverride = (long)(timing["fadeOverrideMs"] | -1);
  }

  FadeOutDecode out;
  out.fadeMs = (fadeOverride >= 0) ? (unsigned long)fadeOverride : stretchMs;
  out.stopBlendingStyle = -1;

  JsonObject stopTr = rule["stopTransition"].as<JsonObject>();
  if (!stopTr.isNull() && (stopTr["enabled"] | false)) {
    const char* stype = stopTr["type"] | "fade";
    const char* durMode = stopTr["durationMode"] | "timingFade";
    if (strcmp(stype, "instant") == 0) {
      out.fadeMs = 0;
    } else if (strcmp(durMode, "custom") == 0 && stopTr.containsKey("timeMs")
               && !stopTr["timeMs"].isNull()) {
      out.fadeMs = (unsigned long)(stopTr["timeMs"] | out.fadeMs);
    }
    out.stopBlendingStyle = blendingStyleFromTypeString(stype);
  }
  return out;
}

static void beginTimedRuleOnPhase(const JsonObject& rule, const uint8_t* payload, size_t plen) {
  JsonObject timing = rule["timing"].as<JsonObject>();
  bool timingActive = !timing.isNull() && (timing["enabled"] | false);

  TimingDecode td = {};
  int cooldownSec = 2;
  bool haveSchedule = false;
  uint8_t timingByte = 0;
  const char* timingModelId = "";

  if (timingActive) {
    int offsetResolved = resolveOffsetOrAnchor(payload, plen, timing, 5);
    uint8_t offset = offsetResolved < 0 ? 5 : (uint8_t)offsetResolved;
    // If anchor not found, use timing.fallbackValue (default 0)
    timingByte = (offsetResolved >= 0 && payload && offset < plen)
      ? payload[offset]
      : (uint8_t)fallbackValueOrZero(timing);
    timingModelId = timing["timingModelId"] | "";
    JsonObject timingModel = findTimingModelById(timingModelId);
    uint8_t v0 = 0;
    if (offsetResolved > 0 && payload && (size_t)(offset - 1) < plen) v0 = payload[offset - 1];
    td = decodeTimingByte(timingByte, timingModel, v0);
    cooldownSec = timing["cooldownSec"] | 2;
    haveSchedule = true;
  } else {
    JsonObject fb = rule["fallbackDuration"].as<JsonObject>();
    if (!fb.isNull() && (fb["enabled"] | false)) {
      float onSec = fb["onSec"] | 10.0f;
      float fadeSec = fb["fadeSec"] | 0.0f;
      if (onSec < 0) onSec = 0;
      if (fadeSec < 0) fadeSec = 0;
      td.onTimeMs = (unsigned long)(onSec * 1000.0f + 0.5f);
      td.stretchMs = (unsigned long)(fadeSec * 1000.0f + 0.5f);
      td.extended = false;
      td.scaler = false;
      // cooldownSec: fallback's own value, else inherit timing block's (even if disabled), else 2.
      if (fb.containsKey("cooldownSec") && !fb["cooldownSec"].isNull()) {
        cooldownSec = fb["cooldownSec"] | 2;
      } else if (!timing.isNull() && timing.containsKey("cooldownSec")) {
        cooldownSec = timing["cooldownSec"] | 2;
      } else {
        cooldownSec = 2;
      }
      haveSchedule = true;
    }
  }

  if (!haveSchedule) {
    resetMbRuleLifecycle();
    return;
  }
  if (cooldownSec < 0) cooldownSec = 0;

  const char* mode = timing.isNull() ? "onMatch" : (timing["cooldownResetMode"] | "onMatch");

  strncpy(mbActiveRuleId, rule["id"] | "", MB_RULE_ID_LEN - 1);
  mbActiveRuleId[MB_RULE_ID_LEN - 1] = '\0';
  mbActiveRuleCooldownMode =
    (strcmp(mode, "fixed") == 0) ? MB_COOLDOWN_FIXED : MB_COOLDOWN_ON_MATCH;

  // stretchMs drives the FTB transition during the final flash cycle (timingFade mode).
  FadeOutDecode fo = decodeRuleFadeOut(rule, payload, plen);
  mbRuleFadeMs = fo.fadeMs;
  mbRuleStopBlendingStyle = fo.stopBlendingStyle;

  mbRuleCooldownMs = (unsigned long)cooldownSec * 1000UL;
  mbRulePhase = MB_RULE_ON;
  // onTimeMs already includes stretch. Start FTB stretchMs before the end so total
  // lit+fading time matches onTimeMs (fade IS the last cycle, not appended after).
  unsigned long onHoldMs = td.onTimeMs;
  if (mbRuleFadeMs > 0 && mbRuleFadeMs < onHoldMs) {
    onHoldMs -= mbRuleFadeMs;
  } else if (mbRuleFadeMs >= onHoldMs && onHoldMs > 0) {
    onHoldMs = 1;
  }
  mbRulePhaseDeadlineMs = millis() + (onHoldMs > 0 ? onHoldMs : 1);
  if (timingActive) {
    Serial.printf("[Rule] timing ON hold=%lums (totalOn=%lums) stretch/fade=%lums blackHold=%lums mode=%s model=%s byte=0x%02X stopBs=%d\n",
                  onHoldMs, td.onTimeMs, mbRuleFadeMs, mbRuleCooldownMs,
                  mbActiveRuleCooldownMode == MB_COOLDOWN_FIXED ? "fixed" : "onMatch",
                  timingModelId[0] ? timingModelId : "(default)", timingByte, mbRuleStopBlendingStyle);
  } else {
    Serial.printf("[Rule] fallbackDuration ON hold=%lums (totalOn=%lums) stretch/fade=%lums blackHold=%lums mode=%s stopBs=%d\n",
                  onHoldMs, td.onTimeMs, mbRuleFadeMs, mbRuleCooldownMs,
                  mbActiveRuleCooldownMode == MB_COOLDOWN_FIXED ? "fixed" : "onMatch",
                  mbRuleStopBlendingStyle);
  }
}

void resetMbRuleLifecycle() {
  mbRulePhase = MB_RULE_IDLE;
  mbRulePhaseDeadlineMs = 0;
  mbRuleFadeMs = 0;
  mbRuleCooldownMs = 2000;
  mbRuleStopBlendingStyle = -1;
  mbActiveRuleCooldownMode = MB_COOLDOWN_ON_MATCH;
  mbActiveRuleId[0] = '\0';
}

void forceRuleLifecycleRestore() {
  if (mbRulePhase == MB_RULE_IDLE) return;
  Serial.println("[Rule] force restore (rule disabled mid-lifecycle)");
  if (mbRulePhase == MB_RULE_ON || mbRulePhase == MB_RULE_DIP || mbRulePhase == MB_RULE_FADE) {
    sendMbRuleOffLegacy(0);
  }
  unsigned long savedFade = bleEffectTransitionMs;
  bleEffectTransitionMs = 0;
  resetMbRuleLifecycle();
  clearOverride();
  bleEffectTransitionMs = savedFade;
  bleNotify("{\"type\":\"ble_event\",\"event\":\"rule_disabled\"}");
}

void serviceMbRuleLifecycle() {
  if (mbRulePhase == MB_RULE_IDLE) return;
  if (currentOverride != BLE_EFFECT) {
    resetMbRuleLifecycle();
    return;
  }
  if ((long)(millis() - mbRulePhaseDeadlineMs) < 0) return;

  if (mbRulePhase == MB_RULE_ON) {
    Serial.printf("[Rule] ON→DIP fadeMs=%lu\n", mbRuleFadeMs);
    beginMbRuleDip(mbRuleFadeMs);
    return;
  }
  if (mbRulePhase == MB_RULE_DIP) {
    // Already black on the OLD shape. Swap shape + apply FTB/resume look now —
    // geometry changes while color is 0,0,0 so no crossfade artifact is visible.
    Serial.println("[Rule] DIP→FADE (shape swap at black)");
    sdRuleLoggerWrite("lifecycle", "\"transition\":\"DIP_TO_FADE\"");
    sendMbRuleOffLegacy(0);
    mbRulePhase = MB_RULE_FADE;
    // FADE is a brief settle window before COOLDOWN — visible fade was during DIP.
    mbRulePhaseDeadlineMs = millis() + 1;
    return;
  }
  if (mbRulePhase == MB_RULE_FADE) {
    Serial.printf("[Rule] FADE→BLACK_HOLD holdMs=%lu\n", mbRuleCooldownMs);
    sdRuleLoggerWrite("lifecycle", "\"transition\":\"FADE_TO_BLACK_HOLD\"");
    mbRulePhase = MB_RULE_COOLDOWN;
    mbRulePhaseDeadlineMs = millis() + (mbRuleCooldownMs > 0 ? mbRuleCooldownMs : 1);
    // Quiet gate for onMatch re-apply starts at black-hold entry — not from the
    // last ON advert (a long DIP would otherwise make the first COOLDOWN frame
    // look "quiet enough" and flash the effect back on).
    mbEventTimestamp = millis();
    return;
  }
  if (mbRulePhase == MB_RULE_COOLDOWN) {
    Serial.println("[Rule] BLACK_HOLD→restore");
    sdRuleLoggerWrite("lifecycle", "\"transition\":\"BLACK_HOLD_TO_RESTORE\"");
    // Already black from DIP/FADE — restore without a second dip-to-black.
    unsigned long savedFade = bleEffectTransitionMs;
    bleEffectTransitionMs = 0;
    resetMbRuleLifecycle();
    clearOverride();
    bleEffectTransitionMs = savedFade;
    bleNotify("{\"type\":\"ble_event\",\"event\":\"rule_timeout\"}");
  }
}

bool onTimedRuleRepeatMatch(const JsonObject& rule, const uint8_t* payload, size_t plen) {
  const char* ruleId = rule["id"] | "";
  if (!ruleId[0] || strcmp(mbActiveRuleId, ruleId) != 0) return false;

  // DIP / FADE: trailing ads from the cast that just ended are ignored (queue is
  // also flushed on ON→DIP). After a quiet gap, abort FTB and apply immediately
  // (Disney-like — new cast cuts off the fade-to-black).
  if (mbRulePhase == MB_RULE_DIP || mbRulePhase == MB_RULE_FADE) {
    if ((long)(millis() - mbEventTimestamp) < (long)MB_RULE_RETRIGGER_QUIET_MS) {
      static unsigned long lastIgnoreLogMs = 0;
      if ((long)(millis() - lastIgnoreLogMs) > 1000) {
        lastIgnoreLogMs = millis();
        Serial.printf("[Rule] ignore trailing match during %s id=%s\n",
                      mbRulePhase == MB_RULE_DIP ? "DIP" : "FADE", ruleId);
      }
      return false;
    }
    Serial.printf("[Rule] abort FTB — re-apply id=%s\n", ruleId);
    applyMatchedRule(rule, payload, plen);
    return true;
  }

  // COOLDOWN / black hold: onMatch may start a new cast after the original burst has
  // been quiet long enough. Do not touch the idle timer on rejects — that would
  // forever reset the quiet gap while trailing ads drain. Fixed mode never re-applies.
  if (mbRulePhase == MB_RULE_COOLDOWN) {
    if (mbActiveRuleCooldownMode == MB_COOLDOWN_FIXED) return false;
    if ((long)(millis() - mbEventTimestamp) < (long)MB_RULE_RETRIGGER_QUIET_MS) {
      static unsigned long lastQuietLogMs = 0;
      if ((long)(millis() - lastQuietLogMs) > 1000) {
        lastQuietLogMs = millis();
        Serial.printf("[Rule] ignore match during black hold (quiet %lums < %lums) id=%s\n",
                      (unsigned long)(millis() - mbEventTimestamp),
                      (unsigned long)MB_RULE_RETRIGGER_QUIET_MS, ruleId);
      }
      return false;
    }
    Serial.printf("[Rule] new cast during black hold — re-apply id=%s\n", ruleId);
    applyMatchedRule(rule, payload, plen);
    return true;
  }

  // ON: keep alive with a short slack window — do not rebuild WLED on every advert.
  if (mbRulePhase == MB_RULE_ON) {
    unsigned long slackDeadline = millis() + MB_RULE_REPEAT_SLACK_MS;
    if ((long)(slackDeadline - mbRulePhaseDeadlineMs) > 0) {
      mbRulePhaseDeadlineMs = slackDeadline;
    }
    // Refresh fade-out timing from this (repeat) packet — Disney devices vary
    // fadeBits packet-to-packet even when the rest of the payload repeats, and
    // the fade that plays when the burst finally goes quiet should reflect the
    // most recently seen packet, not the one that first triggered the rule.
    FadeOutDecode fo = decodeRuleFadeOut(rule, payload, plen);
    if (fo.fadeMs != mbRuleFadeMs || fo.stopBlendingStyle != mbRuleStopBlendingStyle) {
      Serial.printf("[Rule] refresh fade on repeat: %lums -> %lums (bs %d -> %d) id=%s\n",
                    mbRuleFadeMs, fo.fadeMs, mbRuleStopBlendingStyle, fo.stopBlendingStyle,
                    rule["id"] | "");
    }
    mbRuleFadeMs = fo.fadeMs;
    mbRuleStopBlendingStyle = fo.stopBlendingStyle;
    return true;
  }
  return false;
}

void applyMatchedRule(const JsonObject& rule, const uint8_t* payload, size_t plen) {
  if (!payload || plen == 0) return;

  bool wand = looksLikeWand(payload, plen);
  lastMatchedRuleWasWand = wand;
  if (wand) {
    if (!starlightEnabled) {
      bleNotify("{\"type\":\"sw_event\",\"event\":\"disabled\"}");
      return;
    }
  } else {
    if (!magicBandEnabled) return;
  }

  if (!canTakeOverride(BLE_EFFECT)) {
    if (wand) bleNotify("{\"type\":\"sw_event\",\"event\":\"blocked\"}");
    else bleNotify("{\"type\":\"ble_event\",\"event\":\"blocked\"}");
    return;
  }

  // During DIP/FADE: trailing same-rule matches inside the quiet window are ignored.
  // After quiet — or a different rule — abort FTB and apply now (Disney-like cut).
  bool abortFtb = false;
  if (mbRulePhase == MB_RULE_DIP || mbRulePhase == MB_RULE_FADE) {
    const char* rid = rule["id"] | "";
    bool sameRule = rid[0] && mbActiveRuleId[0] && strcmp(rid, mbActiveRuleId) == 0;
    if (sameRule &&
        (long)(millis() - mbEventTimestamp) < (long)MB_RULE_RETRIGGER_QUIET_MS) {
      static unsigned long lastIgnoreLogMs = 0;
      if ((long)(millis() - lastIgnoreLogMs) > 1000) {
        lastIgnoreLogMs = millis();
        Serial.printf("[Rule] ignore trailing match during %s id=%s\n",
                      mbRulePhase == MB_RULE_DIP ? "DIP" : "FADE", rid);
      }
      return;
    }
    abortFtb = true;
    Serial.printf("[Rule] abort FTB — apply immediately id=%s\n", rid[0] ? rid : "(no id)");
    sdRuleLoggerWrite("lifecycle", "\"transition\":\"ABORT_FTB_APPLY\"");
  }

  JsonObject timing = rule["timing"].as<JsonObject>();
  bool timingEn = !timing.isNull() && (timing["enabled"] | false);

  // Payload-identity dedup already happened in applyParsedDisneyPacket() /
  // mbEffectIsRepeatAdvert() before this function was called. A payload only
  // reaches here if it's new or the first match — never a true byte-identical
  // repeat. Do not short-circuit on mbActiveRuleId alone during ON (that skipped
  // WLED rebuilds when the same rule matched a different packet).

  const char* mapId = rule["segmentMapId"] | "";
  JsonObject segMap = findSegmentMapById(mapId);
  int ledmapId = segMap.isNull() ? -1 : (int)(segMap["ledmap"] | 0);

  String presetId = rule["presetId"] | "";
  JsonArray extracts = rule["extract"].as<JsonArray>();

  // Lightweight rule-level effect (ignored when a preset is set — preset wins).
  JsonObject ruleEffect = rule["effect"].as<JsonObject>();
  bool hasRuleEffect = presetId.length() == 0
                    && !ruleEffect.isNull()
                    && (ruleEffect["enabled"] | false);
  // Default-mode overrides may still reference rule.effect even when a preset is set.
  bool ruleEffectEnabled = !ruleEffect.isNull() && (ruleEffect["enabled"] | false);
  const int mbFxOffset = ruleEffect.isNull() ? -1 : (ruleEffect["mbFxOffset"] | -1);
  const bool mbPalette = !ruleEffect.isNull() && (ruleEffect["mbPalette"] | false);
  int resolvedFx = -1;
  int resolvedPal = -1;
  if (mbFxOffset >= 0 || mbPalette) {
    if (!refreshMagicBandIds()) {
      Serial.println("[Rule] MagicBand ids unavailable from /json/info — abort apply");
      return;
    }
    if (mbFxOffset >= 0) resolvedFx = gMbFirstFx + mbFxOffset;
    if (mbPalette) resolvedPal = gMbPal;
  }
  JsonObject segmentOverrides = rule["segmentOverrides"].as<JsonObject>();

  // startTransition — WLED v16 blending style (`bs`) + duration
  unsigned long startTransMs = bleEffectTransitionMs;
  int blendingStyle = 0; // TRANSITION_FADE
  bool hasStartTr = false;
  JsonObject startTr = rule["startTransition"].as<JsonObject>();
  if (!startTr.isNull()) {
    hasStartTr = true;
    const char* ttype = startTr["type"] | "fade";
    if (strcmp(ttype, "instant") == 0) {
      startTransMs = 0;
      blendingStyle = 0;
    } else {
      if (startTr.containsKey("timeMs")) startTransMs = (unsigned long)(startTr["timeMs"] | 0);
      blendingStyle = blendingStyleFromTypeString(ttype);
    }
  }
  // Aborting fade-to-black: snap to the new look so the FTB transition cannot keep
  // running underneath (matches Disney receiver cut-over).
  if (abortFtb) {
    startTransMs = 0;
    hasStartTr = true;
    blendingStyle = 0;
  }

  saveWledStateForOverride();
  // Use the same cap as restore payloads — segment maps + extracts need headroom.
  // A failed alloc (capacity 0) + setSegColorSlot used to infinite-loop and stall loop().
  DynamicJsonDocument wled(WLED_RESTORE_JSON_CAP);
  if (wled.capacity() < 2048) {
    Serial.println("[Rule] WLED doc alloc failed — abort apply");
    return;
  }
  bool haveWled = false;

  if (presetId.length() > 0) {
    String preset = getPreset(presetId);
    if (preset.length() > 0) {
      DynamicJsonDocument pdoc(12288);
      if (!deserializeJson(pdoc, preset) && buildWledFromPresetDoc(pdoc, wled)) {
        haveWled = true;
        setCurrentPreset(presetId);
      }
    }
  }

  if (!segMap.isNull()) {
    if (!haveWled) {
      // as<JsonObject>() on an empty doc is null — writes are discarded and
      // serializeJson yields "null" (4 bytes). to<JsonObject>() creates the root.
      JsonObject wledObj = wled.to<JsonObject>();
      seedWledFromSegmentMap(wledObj, segMap, ruleEffect, hasRuleEffect);
      haveWled = true;
    } else {
      // Ensure geometry segments from map exist so extract targets can resolve.
      JsonArray defs = segMap["segments"].as<JsonArray>();
      if (!defs.isNull()) {
        for (JsonVariant v : defs) {
          if (!v.is<JsonObject>()) continue;
          ensureWledSegByLocalId(wled.as<JsonObject>(), v.as<JsonObject>());
        }
      }
    }
    // custom/default overrides beat map (and preset geometry); extracts still win later.
    JsonArray emptyLib;
    applySegmentOverridesOntoWled(
      wled.as<JsonObject>(), segMap, ruleEffect, ruleEffectEnabled, segmentOverrides, emptyLib);
  }

  if (!haveWled) {
    wled["on"] = true;
    JsonArray segs = wled.createNestedArray("seg");
    JsonObject seg0 = segs.createNestedObject();
    seg0["id"] = 0;
    seg0["start"] = 0;
    seg0["stop"] = STRIP_LED_COUNT;
    if (hasRuleEffect) {
      int fx = ruleEffect["fx"] | 0;
      seg0["fx"] = fx >= 0 ? fx : 0;
      if (ruleEffect.containsKey("sx")) seg0["sx"] = ruleEffect["sx"];
      if (ruleEffect.containsKey("ix")) seg0["ix"] = ruleEffect["ix"];
      int pal = ruleEffect["pal"] | -1;
      if (pal >= 0) seg0["pal"] = pal;
    } else {
      seg0["fx"] = 0;
    }
    haveWled = true;
  }

  // Runtime MagicBand ids win over the map, the preset borrow, and stored fx/pal.
  if (resolvedFx >= 0 || resolvedPal >= 0) {
    JsonArray segs = wled["seg"].as<JsonArray>();
    if (!segs.isNull()) {
      for (JsonObject seg : segs) {
        if (resolvedFx >= 0) seg["fx"] = resolvedFx;
        if (resolvedPal >= 0) {
          seg["pal"] = resolvedPal;
          // Start from "not given" so a leftover #000000 cannot read as palette 0.
          setSegNumericField(seg, "mb0", 255);
        }
      }
    }
  }

  // Timing-model speed buckets / strobe seed before extracts so packet extracts win
  // last (same precedence as segmentOverrides → extracts). timing.enabled also drives
  // on-time lifecycle; that path is separate (beginTimedRuleOnPhase).
  if (timingEn && payload && plen > 0) {
    JsonObject timingObj = rule["timing"].as<JsonObject>();
    const char* tmId = timingObj.isNull() ? "" : (timingObj["timingModelId"] | "");
    JsonObject tm = findTimingModelById(tmId);
    int tOffResolved = timingObj.isNull()
      ? 5
      : resolveOffsetOrAnchor(payload, plen, timingObj, 5);
    uint8_t tByte;
    if (tOffResolved < 0) {
      tByte = timingObj.isNull() ? 0 : (uint8_t)fallbackValueOrZero(timingObj);
    } else {
      uint8_t tOff = (uint8_t)tOffResolved;
      tByte = (tOff < plen) ? payload[tOff] : 0;
    }

    int bucketValue = 0;
    const char* bucketField = nullptr;
    if (resolveSpeedBucketValue(tm, tByte, &bucketValue, &bucketField)) {
      JsonArray segs = wled["seg"].as<JsonArray>();
      if (!segs.isNull()) {
        for (JsonObject seg : segs) setSegNumericField(seg, bucketField, (float)bucketValue);
      }
      Serial.printf("[Rule] speedBuckets %s=%d (timing=0x%02X)\n",
                    bucketField ? bucketField : "sx", bucketValue, tByte);
    } else {
      applyStrobeFromTimingModel(wled.as<JsonObject>(), rule, payload, plen);
    }
  }

  // Extract → fan-out targets
  // Resolve all named color sources once per apply — avoids re-parsing the same
  // bytes if multiple segment targets reference the same source.
  struct NamedColor { const char* name; uint8_t r, g, b; };
  NamedColor resolvedSources[8];
  int resolvedSourceCount = 0;

  JsonArray colorSources = rule["colorSources"].as<JsonArray>();
  if (!colorSources.isNull()) {
    for (JsonVariant v : colorSources) {
      if (resolvedSourceCount >= 8) break;
      if (!v.is<JsonObject>()) continue;
      JsonObject src = v.as<JsonObject>();
      const char* name = src["name"] | "";
      if (!name[0]) continue;
      uint8_t sr = 0, sg = 0, sb = 0;
      resolveColorSource(src, payload, plen, sr, sg, sb);
      resolvedSources[resolvedSourceCount++] = { name, sr, sg, sb };
      Serial.printf("[Rule] colorSource '%s' rgb=%u,%u,%u\n", name, sr, sg, sb);
    }
  }

  auto findResolvedSource = [&](const char* name) -> const NamedColor* {
    if (!name || !name[0]) return nullptr;
    for (int i = 0; i < resolvedSourceCount; i++) {
      if (strcmp(resolvedSources[i].name, name) == 0) return &resolvedSources[i];
    }
    return nullptr;
  };

  if (!extracts.isNull()) {
    for (JsonVariant ev : extracts) {
      if (!ev.is<JsonObject>()) continue;
      JsonObject ex = ev.as<JsonObject>();
      const char* source = ex["source"] | "payloadBits";
      uint32_t raw = 0;
      float derivedValue = -1.0f;  // sentinel: not a timing-derived extract
      bool paletteMap = ex["paletteMap"] | false;
      bool hasFixedColor = (strcmp(source, "fixedColor") == 0);
      JsonObject channelGroup = ex["channelGroup"].as<JsonObject>();
      bool hasChannelGroup = !hasFixedColor && !channelGroup.isNull();
      JsonObject colorBlend = ex["colorBlend"].as<JsonObject>();
      bool hasColorBlend = !hasFixedColor && !colorBlend.isNull();
      bool hasColorSourceBlend = (strcmp(source, "colorSourceBlend") == 0);
      bool usedColorFallback = false;
      uint8_t r = 0, g = 0, b = 0;
      const bool gradientMap = (ex["gradientMap"] | false) && !hasFixedColor && !hasChannelGroup
        && !hasColorBlend && !hasColorSourceBlend;
      int16_t gradientPal = -1;
      uint8_t gradientColors[3][3] = {};
      uint8_t gradientCount = 0;
      bool gradientMapped = false;

      if (isTimingDerivedSource(source)) {
        derivedValue = resolveTimingDerivedValue(rule, payload, plen, source);
        paletteMap = false;
      } else if (!hasFixedColor && !hasChannelGroup && !hasColorBlend && !hasColorSourceBlend) {
        int offsetResolved = resolveOffsetOrAnchor(payload, plen, ex, 0);
        uint8_t bitStart = (uint8_t)(ex["bitStart"] | 0);
        uint8_t bitCount = (uint8_t)(ex["bitCount"] | 8);
        if (offsetResolved < 0) {
          if (tryFallbackColor(ex, r, g, b)) {
            usedColorFallback = true;
          } else {
            raw = fallbackValueOrZero(ex);
          }
        } else {
          raw = extractBits(payload, plen, (uint8_t)offsetResolved, bitStart, bitCount);
        }
        // A missing instruction must not apply its fallback over a value another
        // instruction already wrote. Color bytes stay at the 255 "not given" fill.
        // A present but short instruction still uses this extract's fallback.
        const char* prefix = nodeInstructionPrefix(ex);
        if (offsetResolved < 0 && prefix && resolveInstructionOffset(payload, plen, prefix, 0) < 0) continue;
      }

      float mapped = (derivedValue >= 0.0f) ? derivedValue : (float)raw;
      if (hasFixedColor) {
        parseHexColor(ex["value"] | "#000000", r, g, b);
        mapped = 0.0f;
        Serial.printf("[Rule] fixedColor rgb=%u,%u,%u\n", r, g, b);
      } else if (usedColorFallback) {
        mapped = 0.0f;
        Serial.printf("[Rule] extract color fallback rgb=%u,%u,%u\n", r, g, b);
      } else if (hasChannelGroup) {
        auto extractChannel = [&](const char* key, bool* flashOut) -> uint8_t {
          JsonObject ch = channelGroup[key].as<JsonObject>();
          if (ch.isNull()) {
            if (flashOut) *flashOut = false;
            return 0;
          }
          int offsetResolved = resolveOffsetOrAnchor(payload, plen, ch, 0);
          uint32_t chRaw;
          if (offsetResolved < 0) {
            if (flashOut) *flashOut = false;
            uint8_t fr = 0, fg = 0, fb = 0;
            if (tryFallbackColor(ch, fr, fg, fb)) {
              if (key[0] == 'r') return fr;
              if (key[0] == 'g') return fg;
              return fb;
            }
            chRaw = fallbackValueOrZero(ch);
          } else {
            uint8_t offset = (uint8_t)offsetResolved;
            uint8_t bitStart = (uint8_t)(ch["bitStart"] | 0);
            uint8_t bitCount = (uint8_t)(ch["bitCount"] | 6);
            chRaw = extractBits(payload, plen, offset, bitStart, bitCount);
            if (flashOut) {
              *flashOut = false;
              JsonObject flashBit = ch["flashBit"].as<JsonObject>();
              if (!flashBit.isNull()) {
                int fOffResolved = resolveOffsetOrAnchor(payload, plen, flashBit, offset);
                if (fOffResolved < 0) {
                  *flashOut = false;
                } else {
                  uint8_t fOff = (uint8_t)fOffResolved;
                  uint8_t fBit = (uint8_t)(flashBit["bit"] | 7);
                  *flashOut = extractBits(payload, plen, fOff, fBit, 1) != 0;
                }
              }
            }
          }
          const char* scale = channelGroup["scale"] | "bitReplicate6to8";
          if (strcmp(scale, "bitReplicate6to8") == 0) return scale6To8((uint8_t)chRaw);
          if (strcmp(scale, "times2") == 0) {
            uint16_t n = (uint16_t)(chRaw & 0x7F) * 2;
            return n > 255 ? 255 : (uint8_t)n;
          }
          if (strcmp(scale, "direct8") == 0) return (uint8_t)chRaw;
          return (uint8_t)chRaw;  // "none" or unrecognized
        };
        bool flashR = false, flashG = false, flashB = false;
        r = extractChannel("r", &flashR);
        g = extractChannel("g", &flashG);
        b = extractChannel("b", &flashB);
        applyMbRgbCalibration(r, g, b);
        mapped = 0.0f;
        Serial.printf("[Rule] channelGroup rgb=%u,%u,%u flash=%u%u%u\n",
                      r, g, b, flashR ? 1u : 0u, flashG ? 1u : 0u, flashB ? 1u : 0u);
      } else if (hasColorBlend) {
        uint8_t ar, ag, ab, br_, bg, bb;
        resolveColorSource(colorBlend["a"].as<JsonObject>(), payload, plen, ar, ag, ab);
        resolveColorSource(colorBlend["b"].as<JsonObject>(), payload, plen, br_, bg, bb);
        float ratio = resolveBlendRatio(colorBlend["ratio"].as<JsonObject>(), payload, plen);
        r = (uint8_t)lroundf((float)ar + ((float)br_ - (float)ar) * ratio);
        g = (uint8_t)lroundf((float)ag + ((float)bg - (float)ag) * ratio);
        b = (uint8_t)lroundf((float)ab + ((float)bb - (float)ab) * ratio);
        mapped = 0.0f;
        Serial.printf("[Rule] colorBlend rgb=%u,%u,%u ratio=%.3f\n", r, g, b, ratio);
      } else if (hasColorSourceBlend) {
        JsonArray blend = ex["blend"].as<JsonArray>();
        float sumWeight = 0.0f;
        if (!blend.isNull()) {
          for (JsonVariant v : blend) {
            if (!v.is<JsonObject>()) continue;
            sumWeight += (float)(v.as<JsonObject>()["weightPct"] | 0.0f);
          }
        }
        if (sumWeight <= 0.0f) sumWeight = 100.0f;

        float rf = 0.0f, gf = 0.0f, bf = 0.0f;
        int used = 0;
        if (!blend.isNull()) {
          for (JsonVariant v : blend) {
            if (!v.is<JsonObject>()) continue;
            JsonObject be = v.as<JsonObject>();
            const char* srcName = be["source"] | "";
            float w = (float)(be["weightPct"] | 0.0f) / sumWeight;
            const NamedColor* nc = findResolvedSource(srcName);
            if (!nc) {
              Serial.printf("[Rule] colorSourceBlend unknown source '%s'\n", srcName);
              continue;
            }
            rf += (float)nc->r * w;
            gf += (float)nc->g * w;
            bf += (float)nc->b * w;
            used++;
          }
        }
        r = (uint8_t)lroundf(rf);
        g = (uint8_t)lroundf(gf);
        b = (uint8_t)lroundf(bf);
        mapped = 0.0f;
        Serial.printf("[Rule] colorSourceBlend rgb=%u,%u,%u (%d/%d entries)\n",
                      r, g, b, used, blend.isNull() ? 0 : (int)blend.size());
      } else if (gradientMap) {
        const uint8_t gradientId = (uint8_t)(raw & 0xFF);
        gradientMapped = lookupMbGradient(gradientId, gradientPal, gradientColors, gradientCount);
        if (isCustomGradientId(gradientId)) {
          uint8_t extracted[3][3] = {};
          uint8_t extractedCount = readCustomGradientColors(payload, plen, extracted);
          if (!extractedCount && mbPendingCustomGradient) {
            memcpy(extracted, mbPendingCustomRgb, sizeof(extracted));
            extractedCount = mbPendingCustomCount;
            mbPendingCustomGradient = false;
            mbPendingCustomCount = 0;
          }
          if (extractedCount) {
            memcpy(gradientColors, extracted, sizeof(gradientColors));
            gradientCount = extractedCount;
            gradientPal = WLED_PAL_COLORS_ONLY;
            gradientMapped = true;
            mbPendingCustomGradient = false;
            mbPendingCustomCount = 0;
          }
        }
        if (gradientMapped && gradientCount > 0) {
          r = gradientColors[0][0];
          g = gradientColors[0][1];
          b = gradientColors[0][2];
        }
        mapped = (float)gradientId;
        paletteMap = false;
        Serial.printf("[Rule] gradientMap id=%u mapped=%d pal=%d colors=%u\n",
                      (unsigned)gradientId, gradientMapped ? 1 : 0, (int)gradientPal, gradientCount);
      } else if (paletteMap) {
        uint8_t pal = (uint8_t)(raw & 0x1F);
        paletteToRGB(pal, r, g, b);
        mapped = (float)pal;
      } else if (ex.containsKey("curve")) {
        JsonObject curve = ex["curve"].as<JsonObject>();
        const char* ctype = curve["type"] | "linear";
        CurveType ct = CurveType::LINEAR;
        if (strcmp(ctype, "exponential") == 0) ct = CurveType::EXPONENTIAL;
        else if (strcmp(ctype, "reciprocal") == 0) ct = CurveType::RECIPROCAL;
        float expv = curve["exponent"] | 2.0f;
        float outScale = curve["outScale"] | 50.0f;
        float curveRaw = (derivedValue >= 0.0f) ? derivedValue : (float)raw;
        mapped = applyCurve(curveRaw,
                            (float)(curve["inMin"] | 0),
                            (float)(curve["inMax"] | 15),
                            (float)(curve["outMin"] | 0),
                            (float)(curve["outMax"] | 255),
                            ct, expv, outScale);
        uint8_t pal = (uint8_t)((uint32_t)lroundf(mapped) & 0x1F);
        paletteToRGB(pal, r, g, b);
      } else if (derivedValue < 0.0f) {
        uint8_t pal = (uint8_t)(raw & 0x1F);
        paletteToRGB(pal, r, g, b);
      }

      if (!gradientMap) {
        uint8_t br = 0, bg = 0, bb = 0;
        const uint8_t unitNumber = (uint8_t)(gRulesDoc["unitNumber"] | 0);
        if (resolveBandGroupRgb(rule, payload, plen, unitNumber, br, bg, bb)) {
          r = br;
          g = bg;
          b = bb;
        }
      }

      JsonArray targets = ex["targets"].as<JsonArray>();

      auto paintExtractColor = [&](JsonObject segObj, int slot) {
        if (gradientMap && gradientMapped) {
          if (gradientPal >= 0) segObj["pal"] = gradientPal;
          else if (gradientCount > 0) segObj["pal"] = WLED_PAL_COLORS_ONLY;
          if (gradientCount == 0) {
            setSegColorSlot(segObj, slot, r, g, b);
            return;
          }
          for (uint8_t i = 0; i < gradientCount && i < 3; i++) {
            setSegColorSlot(segObj, i, gradientColors[i][0], gradientColors[i][1], gradientColors[i][2]);
          }
          return;
        }
        setSegColorSlot(segObj, slot, r, g, b);
        if (!segObj.containsKey("pal")) segObj["pal"] = WLED_PAL_COLORS_ONLY;
      };

      auto applyMaskColor = [&](const char* mask, int slot) {
        if (!mask || !mask[0]) mask = "all";
        if (slot < 0) slot = 0;
        if (slot > 2) slot = 2;
        if (!segMap.isNull()) {
          JsonArray defs = segMap["segments"].as<JsonArray>();
          if (!defs.isNull()) {
            for (JsonVariant v : defs) {
              if (!v.is<JsonObject>()) continue;
              JsonObject def = v.as<JsonObject>();
              const char* assign = def["maskAssignment"] | "";
              if (strcmp(assign, "ignore") == 0) continue;
              if (strcmp(assign, mask) != 0) continue;
              JsonObject segObj = ensureWledSegByLocalId(wled.as<JsonObject>(), def);
              paintExtractColor(segObj, slot);
            }
          }
          return;
        }
        int si = mbSegKeyIndex(mask);
        if (si < 0) return;
        MbSegMap& map = activeMbSegMap(si);
        JsonArray segs = wled["seg"].as<JsonArray>();
        if (segs.isNull()) segs = wled.createNestedArray("seg");
        for (uint8_t i = 0; i < map.count; i++) {
          JsonObject segObj;
          bool found = false;
          for (JsonObject s : segs) {
            if ((int)(s["id"] | -1) == (int)map.refs[i].id) { segObj = s; found = true; break; }
          }
          if (!found) {
            segObj = segs.createNestedObject();
            segObj["id"] = map.refs[i].id;
            segObj["start"] = map.refs[i].start;
            segObj["stop"] = map.refs[i].stop;
            segObj["fx"] = 0;
            segObj["on"] = true;
          }
          paintExtractColor(segObj, slot);
        }
      };

      // Verbose editor: {kind,segmentId,colorSlot,...}
      // Compact wire:   segmentColor → {s|ss,c?} (kind omitted); maskColor → {k,m,c?}
      auto dispatchTarget = [&](JsonObject tgt) {
        const char* kind = tgt["kind"] | "";
        if (!kind[0] && tgt.containsKey("k")) kind = tgt["k"] | "";
        if (!kind[0] && (tgt.containsKey("s") || tgt.containsKey("ss") ||
                         tgt.containsKey("segmentId") || tgt.containsKey("segmentIds"))) {
          kind = "segmentColor";
        }
        if (strcmp(kind, "ignore") == 0) return;
        if (!kind[0]) return;

        if (strcmp(kind, "segmentColor") == 0) {
          int slot = tgt.containsKey("c") ? (tgt["c"] | 0) : (tgt["colorSlot"] | 0);
          JsonArray segIds = tgt.containsKey("ss")
                                 ? tgt["ss"].as<JsonArray>()
                                 : tgt["segmentIds"].as<JsonArray>();
          if (!segIds.isNull() && segIds.size() > 0) {
            for (JsonVariant sv : segIds) {
              const char* segId = sv.as<const char*>();
              if (!segId || !segId[0]) continue;
              JsonObject def = findSegmentInMap(segMap, segId);
              if (def.isNull()) continue;
              JsonObject segObj = ensureWledSegByLocalId(wled.as<JsonObject>(), def);
              paintExtractColor(segObj, slot);
            }
            return;
          }
          const char* segId = tgt.containsKey("s") ? (tgt["s"] | "") : (tgt["segmentId"] | "");
          JsonObject def = findSegmentInMap(segMap, segId);
          if (def.isNull()) return;
          JsonObject segObj = ensureWledSegByLocalId(wled.as<JsonObject>(), def);
          paintExtractColor(segObj, slot);
          return;
        }
        if (strcmp(kind, "maskColor") == 0) {
          const char* mask = tgt.containsKey("m") ? (tgt["m"] | "all") : (tgt["mask"] | "all");
          int slot = tgt.containsKey("c") ? (tgt["c"] | 0) : (tgt["colorSlot"] | 0);
          applyMaskColor(mask, slot);
          return;
        }
        if (strcmp(kind, "segmentField") == 0) {
          const char* segId = tgt.containsKey("s") ? (tgt["s"] | "") : (tgt["segmentId"] | "");
          const char* field = tgt["field"] | "";
          JsonObject def = findSegmentInMap(segMap, segId);
          if (def.isNull()) return;
          JsonObject segObj = ensureWledSegByLocalId(wled.as<JsonObject>(), def);
          setSegNumericField(segObj, field, mapped);
          return;
        }
        if (strcmp(kind, "color") == 0) {
          applyMaskColor(tgt["segment"] | "all", 0);
          return;
        }
        if (strcmp(kind, "wledField") == 0) {
          const char* field = tgt["field"] | "";
          JsonArray segs = wled["seg"].as<JsonArray>();
          if (!segs.isNull()) {
            for (JsonObject seg : segs) setSegNumericField(seg, field, mapped);
          }
          wled[field] = (int)lroundf(mapped);
        }
      };

      if (gradientMap && !gradientMapped) {
        Serial.printf("[Rule] gradientMap id=%u unmapped; leaving segment look unchanged\n",
                      (unsigned)(raw & 0xFF));
      } else if (!targets.isNull() && targets.size() > 0) {
        for (JsonVariant tv : targets) {
          if (tv.is<JsonObject>()) dispatchTarget(tv.as<JsonObject>());
        }
      } else if (ex.containsKey("target") && ex["target"].is<JsonObject>()) {
        dispatchTarget(ex["target"].as<JsonObject>());
      }
    }
  }

  if (wled.overflowed()) {
    Serial.println("[Rule] WLED doc overflowed while building — abort apply");
    return;
  }

  // The MagicBand palette reads palette indexes, so the RGB band colour above cannot reach it.
  // Write the chosen index after extracts, even when the packet has no 0E to extract from.
  if (resolvedPal >= 0) {
    uint8_t bandPal = 0;
    const uint8_t unitNumber = (uint8_t)(gRulesDoc["unitNumber"] | 0);
    if (resolveBandGroupPal(rule, payload, plen, unitNumber, bandPal)) {
      JsonArray segs = wled["seg"].as<JsonArray>();
      if (!segs.isNull()) {
        for (JsonObject seg : segs) {
          if (seg.isNull() || (seg["pal"] | -1) != resolvedPal) continue;
          seg.remove("mb");  // start over so mb1-mb4 repeat this one colour
          setSegNumericField(seg, "mb0", (float)bandPal);
        }
      }
      Serial.printf("[Rule] bandGroup mb0=%u\n", (unsigned)bandPal);
    }
  }

  // Device-global remap — always explicit. Omission left WLED on whatever
  // ledmap was previously active (partial update), not the default.
  wled["ledmap"] = (ledmapId > 0) ? ledmapId : 0;
  // A MagicBand look carries the map roles. A later look with segments and no roles clears them.
  if ((resolvedFx >= 0 || resolvedPal >= 0) && !segMap.isNull()) {
    attachMbRoles(wled.as<JsonObject>(), segMap);
  }
  // D146 with only mode and period leaves Alternate's off side at 0. Effect ix 128 is a live source.
  if (mbFxOffset == 6 && payload && plen > 0) {
    const uint8_t* prog = nullptr;
    size_t progLen = 0;
    size_t instOff = 0, instLen = 0;
    if (e9ShowProgram(payload, plen, prog, progLen)
        && findShowInstruction(prog, progLen, "D146", 2, instOff, instLen)
        && instLen < 5) {
      JsonArray segs = wled["seg"].as<JsonArray>();
      if (!segs.isNull()) {
        for (JsonObject seg : segs) {
          if (!seg.isNull()) seg["ix"] = 0;
        }
      }
    }
  }
  // A gradient program without D04E has no per-LED offset. Replace only the unset default 128,
  // so an offset chosen on the rule still applies.
  if (mbFxOffset == 7 && payload && plen > 0) {
    const uint8_t* prog = nullptr;
    size_t progLen = 0;
    size_t instOff = 0, instLen = 0;
    if (e9ShowProgram(payload, plen, prog, progLen)
        && !findShowInstruction(prog, progLen, "D04E", 2, instOff, instLen)) {
      JsonArray segs = wled["seg"].as<JsonArray>();
      if (!segs.isNull()) {
        for (JsonObject seg : segs) {
          if (!seg.isNull() && (seg["ix"] | 128) == 128) seg["ix"] = 0;
        }
      }
    }
  }
  // Timed show posts always send on-time duration. Stock WLED ignores the field.
  attachMbShowDuration(wled.as<JsonObject>(), payload, plen);
  // 4895 shares the Heartbeat effect. WLED needs this flag to draw the blink or dim instead.
  if (mbFxOffset == 4 && payload && plen > 0) {
    const uint8_t* prog = nullptr;
    size_t progLen = 0;
    size_t instOff = 0, instLen = 0;
    JsonObject mb = wled["magicband"].as<JsonObject>();
    if (!mb.isNull() && e9ShowProgram(payload, plen, prog, progLen)
        && findShowInstruction(prog, progLen, "4895", 2, instOff, instLen)) {
      mb["builtin"] = 0x95;
    }
  }

  String wledJson;
  serializeJson(wled, wledJson);
  if (wledJson.length() < 8 || wledJson == "null") {
    Serial.printf("[Rule] abort apply — empty WLED payload (%u bytes: %s)\n",
                  (unsigned)wledJson.length(), wledJson.c_str());
    return;
  }
  Serial.printf("[Rule] posting WLED (%u bytes) id=%s name=%s\n",
                (unsigned)wledJson.length(),
                rule["id"] | "(no id)", rule["name"] | "(no name)");
  // preparePresetApplyPayload forces on:true in the same POST (GLEDOPTO relay).
  // Do not call ensureWledPowerOn() first — an extra HTTP under scan load often
  // fails silently and is redundant once on is in the apply body.
  String body = preparePresetApplyPayload(wledJson);
  // Fail fast under scan load — long POST timeouts starve bleCmdQueue.
  // TODO(async-wled): this gates setOverride / lifecycle on HTTP success, so it
  // stays synchronous this pass. Convert once apply can complete via callback.
  bool ok = sendToWLED(
    injectWledTransition(body, startTransMs, hasStartTr ? blendingStyle : -1),
    1200, 0);
  if (!ok) {
    Serial.printf("[Rule] WLED apply failed id=%s name=%s\n",
                  rule["id"] | "(no id)", rule["name"] | "(no name)");
    sdRuleLoggerWrite("wled_apply_failed",
                      (String("\"id\":\"") + (rule["id"] | "") + "\",\"name\":\"" + (rule["name"] | "") + "\"").c_str());
    return;
  }

  setOverride(BLE_EFFECT);
  // Fallback duration reuses the timed ON→FADE→COOLDOWN machine when timing is off.
  bool hasFallback = !timingEn && (rule["fallbackDuration"]["enabled"] | false);
  if (timingEn || hasFallback) {
    beginTimedRuleOnPhase(rule, payload, plen);
  } else {
    resetMbRuleLifecycle();
    touchOverrideIdleTimer(BLE_EFFECT);
  }

  const char* appliedName = rule["name"] | "(no name)";
  statusDisplaySetLastRule(appliedName);
  Serial.printf("[Rule] Applied id=%s name=%s preset=%s map=%s wand=%d\n",
                rule["id"] | "(no id)", appliedName,
                presetId.c_str(), mapId, wand ? 1 : 0);
  {
    char detail[192];
    snprintf(detail, sizeof(detail),
             "\"id\":\"%s\",\"name\":\"%s\",\"preset\":\"%s\",\"map\":\"%s\",\"wand\":%d",
             rule["id"] | "", appliedName, presetId.c_str(), mapId, wand ? 1 : 0);
    sdRuleLoggerWrite("applied", detail);
  }
  bleNotify(wand
    ? "{\"type\":\"sw_event\",\"event\":\"rule\"}"
    : "{\"type\":\"ble_event\",\"event\":\"rule\"}");

  bool reportUnmatched = rule["reportAsUnmatched"] | rule["report_as_unmatched"] | false;
  if (reportUnmatched && payload && plen > 0) {
    sdRuleLoggerWrite("unmatched_rule",
                      (String("\"id\":\"") + (rule["id"] | "") + "\",\"name\":\"" + (rule["name"] | "") + "\"").c_str());
    notifyMbUnmatched(payload, plen, true);
  }
}

// ── Unmatched notify ────────────────────────────────────────────────────

void notifyMbUnmatched(const uint8_t* payload, size_t plen, bool force) {
  if ((!force && !mbUnmatchedLogEnabled) || !bleConnected) return;
  bleNotify("{\"type\":\"mb_unmatched\",\"hex\":\"" + mfrToHexFull(payload, plen, 64) +
            "\",\"len\":" + String(plen) +
            ",\"ts\":" + String(millis()) + "}");
}

// ── Rules JSON load ─────────────────────────────────────────────────────

bool applyMbRulesJson(JsonObject doc) {
  bool cacheOk = true;
  // Reuse colors / segments / randomPool / defaultPresetId via existing mapper
  applyMbMappingJson(doc);

  // Cache rules[] / segmentMaps[] / timingModels[] when any are present —
  // colors-only pushes must not wipe them.
  // Wire may be compact (segmentOverrides bare values / "d"; extract targets {s,c}).
  // Apply/match paths dual-read compact+verbose; we keep compact in gRulesDoc
  // (no expand-to-verbose) so the PSRAM cache stays smaller.
  if (doc.containsKey("rules") || doc.containsKey("segmentMaps") || doc.containsKey("timingModels")) {
    logRulesHeap("before cache write");
    // Maps/models-only: mutate gRulesDoc in place (deep-copy from incoming doc).
    // Avoids a second full-size DynamicJsonDocument while gRulesDoc is live.
    if (!doc.containsKey("rules") && gRulesDoc.containsKey("rules")) {
      if (doc.containsKey("segmentMaps")) {
        gRulesDoc.remove("segmentMaps");
        gRulesDoc["segmentMaps"] = doc["segmentMaps"];
      }
      if (doc.containsKey("timingModels")) {
        gRulesDoc.remove("timingModels");
        gRulesDoc["timingModels"] = doc["timingModels"];
      }
      if (doc.containsKey("paradeDetection")) {
        gRulesDoc["paradeDetection"] = doc["paradeDetection"];
      }
      if (doc.containsKey("defaultPresetId")) {
        gRulesDoc["defaultPresetId"] = doc["defaultPresetId"];
      }
      if (doc.containsKey("unitNumber")) {
        gRulesDoc["unitNumber"] = doc["unitNumber"];
      }
      logRulesHeap("after in-place merge");
    } else {
      // Full replace — parse into a scratch doc first so a failed reparse
      // cannot wipe the last-known-good gRulesDoc.
      String raw;
      serializeJson(doc, raw);
#if ARDUINOJSON_VERSION_MAJOR >= 7
      JsonDocument scratch(&jsonPsramAllocator());
#else
      PsramJsonDocument scratch(BLE_JSON_DOC_SIZE);
#endif
      DeserializationError cacheErr = deserializeJson(scratch, raw, DeserializationOption::NestingLimit(32));
      if (cacheErr) {
        // Transient PSRAM contention at boot — one short retry often succeeds.
        delay(75);
        scratch.clear();
        cacheErr = deserializeJson(scratch, raw, DeserializationOption::NestingLimit(32));
      }
      if (cacheErr) {
        cacheOk = false;
        Serial.printf("[Rules] cache deserialize failed: %s (raw=%u) — keeping previous rules cache\n",
                      cacheErr.c_str(), (unsigned)raw.length());
        logRulesHeap("after failed reparse (cache untouched)");
      } else {
        // Replace only after scratch parsed. If deep-copy into gRulesDoc fails
        // (PSRAM), fall back to deserializing `raw` directly into gRulesDoc.
        gRulesDoc.clear();
        bool setOk = gRulesDoc.set(scratch.as<JsonVariantConst>());
        if (!setOk || gRulesDoc.overflowed()) {
          Serial.printf("[Rules] cache set failed setOk=%d overflowed=%d — trying direct deserialize\n",
                        setOk ? 1 : 0, gRulesDoc.overflowed() ? 1 : 0);
          gRulesDoc.clear();
          DeserializationError restoreErr =
              deserializeJson(gRulesDoc, raw, DeserializationOption::NestingLimit(32));
          if (restoreErr || gRulesDoc.overflowed()) {
            cacheOk = false;
            Serial.printf("[Rules] direct restore failed: %s overflowed=%d\n",
                          restoreErr.c_str(), gRulesDoc.overflowed() ? 1 : 0);
          } else {
            Serial.println("[Rules] recovered via direct deserialize into gRulesDoc");
          }
        }
        logRulesHeap("after full replace");
      }
    }
  } else if (doc.containsKey("paradeDetection") || doc.containsKey("defaultPresetId") ||
             doc.containsKey("colors") || doc.containsKey("segments") || doc.containsKey("randomPool") ||
             doc.containsKey("gradients")) {
    if (doc.containsKey("paradeDetection")) {
      gRulesDoc["paradeDetection"] = doc["paradeDetection"];
    }
    if (doc.containsKey("defaultPresetId")) {
      gRulesDoc["defaultPresetId"] = doc["defaultPresetId"];
    }
  }

  // Persist parade detection settings
  paradeDetectEnabled = false;
  paradeBeaconPrefix[0] = '\0';
  paradeRssiThreshold = -70;
  paradeCooldownMs = 30000;

  if (doc.containsKey("paradeDetection")) {
    JsonObject pd = doc["paradeDetection"].as<JsonObject>();
    paradeDetectEnabled = pd["enabled"] | false;
    const char* prefix = pd["beaconOpcodeHexPrefix"] | "cd07";
    strncpy(paradeBeaconPrefix, prefix, sizeof(paradeBeaconPrefix) - 1);
    paradeBeaconPrefix[sizeof(paradeBeaconPrefix) - 1] = '\0';
    for (char* p = paradeBeaconPrefix; *p; p++) *p = (char)tolower((unsigned char)*p);
    paradeRssiThreshold = pd["rssiThreshold"] | -70;
    int cooldownSec = pd["cooldownSec"] | 30;
    if (cooldownSec < 1) cooldownSec = 1;
    paradeCooldownMs = (unsigned long)cooldownSec * 1000UL;
  } else if (gRulesDoc.containsKey("paradeDetection")) {
    JsonObject pd = gRulesDoc["paradeDetection"].as<JsonObject>();
    paradeDetectEnabled = pd["enabled"] | false;
    const char* prefix = pd["beaconOpcodeHexPrefix"] | "cd07";
    strncpy(paradeBeaconPrefix, prefix, sizeof(paradeBeaconPrefix) - 1);
    paradeBeaconPrefix[sizeof(paradeBeaconPrefix) - 1] = '\0';
    for (char* p = paradeBeaconPrefix; *p; p++) *p = (char)tolower((unsigned char)*p);
    paradeRssiThreshold = pd["rssiThreshold"] | -70;
    int cooldownSec = pd["cooldownSec"] | 30;
    if (cooldownSec < 1) cooldownSec = 1;
    paradeCooldownMs = (unsigned long)cooldownSec * 1000UL;
  }

  JsonArray rules = rulesArray();
  JsonArray maps = gRulesDoc["segmentMaps"].as<JsonArray>();
  JsonArray tms = gRulesDoc["timingModels"].as<JsonArray>();
  Serial.printf("[Rules] loaded rules=%u maps=%u timingModels=%u defaultPreset=%s parade=%d prefix=%s rssi>=%d cooldown=%lums\n",
                rules.isNull() ? 0u : (unsigned)rules.size(),
                maps.isNull() ? 0u : (unsigned)maps.size(),
                tms.isNull() ? 0u : (unsigned)tms.size(),
                bleDefaultPresetId.c_str(), paradeDetectEnabled ? 1 : 0,
                paradeBeaconPrefix, paradeRssiThreshold, paradeCooldownMs);
  return cacheOk;
}

void loadMbRulesFromJson() {
  bleDefaultPresetId = "";
  const String& src = mbRulesJson.length() > 0 ? mbRulesJson : mbMappingJson;
  if (src.length() == 0) return;
  logRulesHeap("loadMbRulesFromJson start");
#if ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc(&jsonPsramAllocator());
#else
  PsramJsonDocument doc(BLE_JSON_DOC_SIZE);
#endif
  DeserializationError err = deserializeJson(doc, src, DeserializationOption::NestingLimit(32));
  if (err) {
    Serial.printf("[Rules] JSON parse failed: %s (%u bytes)\n", err.c_str(), (unsigned)src.length());
    return;
  }
  applyMbRulesJson(doc.as<JsonObject>());
}

bool mbRulesJsonUsable(const String& json) {
  if (json.length() == 0) return false;
#if ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc(&jsonPsramAllocator());
#else
  PsramJsonDocument doc(BLE_JSON_DOC_SIZE);
#endif
  DeserializationError err = deserializeJson(doc, json, DeserializationOption::NestingLimit(32));
  if (err) return false;
  JsonArray rules = doc["rules"].as<JsonArray>();
  return !rules.isNull() && rules.size() > 0;
}

// Public accessor used by DisneyPayloadHandlers
JsonArray mbRulesJsonArray() {
  return rulesArray();
}

JsonArray mbSegmentMapsArray() {
  return gRulesDoc["segmentMaps"].as<JsonArray>();
}

bool mbRulesCacheSerialize(String& out) {
  out = "";
  serializeJson(gRulesDoc, out);
  return out.length() > 0;
}

bool persistMbRulesCache() {
  String updatedJson;
  if (!mbRulesCacheSerialize(updatedJson)) return false;
  mbRulesJson = updatedJson;
  mbMappingJson = updatedJson;
  return mbRulesFsSave(updatedJson);
}

// ── Parade detection ────────────────────────────────────────────────────

static bool hexPrefixMatchCI(const uint8_t* payload, size_t plen, const char* hex) {
  return matchHexPrefix(payload, plen, hex);
}

void checkParadeBeacon(const uint8_t* payload, size_t plen, int rssi) {
  if (!paradeDetectEnabled || !payload || plen == 0) return;
  if (paradeBeaconPrefix[0] == '\0') return;
  if (!hexPrefixMatchCI(payload, plen, paradeBeaconPrefix)) return;
  if (rssi < paradeRssiThreshold) return;

  paradeLastBeaconMs = millis();

  // Fresh crossing into parade: enter LIVE if not already in parade show
  if (showModeType != SHOW_PARADE || showModePhase == PHASE_NONE || showModePhase == PHASE_POST) {
    Serial.printf("[Parade] beacon match rssi=%d — start LIVE\n", rssi);
    if (currentOverride != SHOW_MODE && currentOverride != BLE_EFFECT) {
      saveWledStateForOverride();
    }
    showModeType = SHOW_PARADE;
    showModePhase = PHASE_LIVE;
    setOverride(SHOW_MODE);
    applyShowPhaseLook(SHOW_PARADE, PHASE_LIVE, bleEffectTransitionMs);
    bleNotify("{\"type\":\"ble_event\",\"event\":\"parade_start\"}");
  }
}

void serviceParadeCooldown() {
  if (!paradeDetectEnabled) return;
  if (showModeType != SHOW_PARADE) return;
  if (showModePhase != PHASE_LIVE && showModePhase != PHASE_PRE) return;
  if (paradeLastBeaconMs == 0) return;
  if (millis() - paradeLastBeaconMs < paradeCooldownMs) return;

  Serial.println("[Parade] beacon cooldown — end");
  showModePhase = PHASE_NONE;
  showModeType = SHOW_NONE;
  if (currentOverride == SHOW_MODE) clearOverride();
  paradeLastBeaconMs = 0;
  bleNotify("{\"type\":\"ble_event\",\"event\":\"parade_end\"}");
}

void manualParadeStart() {
  paradeLastBeaconMs = millis();
  showModeType = SHOW_PARADE;
  showModePhase = PHASE_LIVE;
  if (currentOverride != SHOW_MODE) {
    saveWledStateForOverride();
    setOverride(SHOW_MODE);
  }
  applyShowPhaseLook(SHOW_PARADE, PHASE_LIVE, bleEffectTransitionMs);
  bleNotify("{\"type\":\"ble_event\",\"event\":\"parade_start\"}");
}

void manualParadeStop() {
  showModePhase = PHASE_NONE;
  showModeType = SHOW_NONE;
  paradeLastBeaconMs = 0;  // next qualifying beacon can re-trigger
  if (currentOverride == SHOW_MODE) clearOverride();
  bleNotify("{\"type\":\"ble_event\",\"event\":\"parade_end\"}");
}
