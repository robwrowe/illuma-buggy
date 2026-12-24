/**
 * WandSimulator — ESP32 BLE broadcaster for Disney park packet testing.
 *
 * Targets:
 *   - IllumaBuggy StrollerController (receiver / scanner)
 *   - Physical MagicBand+ bands (listen for 0x8301 manufacturer data)
 *   - Starlight wand pairing experiments
 *
 * Protocol: Adafruit CLUE_BLE_Beacon_Remote / magicband_protocol.py
 * Flash any ESP32 DevKit, NimBLE 2.x, USB Serial @ 115200.
 *
 * Keep the board ~0.5–2 m from bands / stroller controller.
 */

#include <NimBLEDevice.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <ArduinoJson.h>
#include <vector>
#if CONFIG_IDF_TARGET_ESP32S3
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"
#endif

static const uint8_t WAND_CAST_SIG[6] = { 0xCF, 0x0B, 0x00, 0xC4, 0x20, 0x22 };
static const uint8_t IDLE_PAYLOAD[19] = {
  0x0F, 0x11, 0x01, 0x4B, 0x72, 0x99, 0x08, 0x83, 0x0A, 0x66,
  0xD4, 0x85, 0xCD, 0x9F, 0x95, 0x75, 0xA8, 0xA3, 0x21
};

NimBLEAdvertising* adv = nullptr;
static bool bleReady = false;

void handleLine(String line);
bool ensureBleReady();
size_t parseHexBytes(const String& hexStr, uint8_t* out, size_t maxLen);

enum LoopMode { LOOP_NONE,
                LOOP_WAND_CAST,
                LOOP_MB_SWEEP,
                LOOP_MB_PALETTE,
                LOOP_SW_FX };
LoopMode loopMode = LOOP_NONE;
uint8_t loopPalette = 4;
uint8_t mbSweepIdx = 0;
uint8_t swFxLoopIdx = 0;
unsigned long loopNextMs = 0;

// Periodic bench CC wake so nearby bands stay listening. Default on.
bool wakeHeartbeat = true;
uint8_t wakeMarker = 0xE0;
uint8_t mbMarker = 0xE0;
bool wakeAdvertActive = false;
unsigned long wakeAdvertUntilMs = 0;
unsigned long wakeNextMs = 0;
static const uint32_t WAKE_HOLD_MS = 500;
static const uint32_t WAKE_PERIOD_MS = 2000;
bool showActive = false;

void stopWakeAdvert();
void serviceWakeHeartbeat();
uint8_t takeMbMarker();

// Named park/show payloads (Adafruit command_library.py — wands hear E9 commands too)
struct HexPreset {
  const char* name;
  const char* desc;
  const uint8_t* data;
  size_t len;
  bool pingFirst;
};

static const uint8_t PRESET_RAINBOW[] = {
  0xE1, 0x00, 0xE9, 0x0C, 0x00, 0x0F, 0x0F, 0x5D, 0x46, 0x5B, 0xF0, 0x05, 0x32, 0x37, 0x48, 0xB0
};
static const uint8_t PRESET_BLINK[] = {
  0xE1, 0x00, 0xE9, 0x0C, 0x00, 0x0F, 0x0F, 0x5D, 0x46, 0x5B, 0xF0, 0x05, 0x32, 0x37, 0x48, 0x95
};
static const uint8_t PRESET_PALETTE5[] = {
  0xE1, 0x00, 0xE9, 0x0C, 0x00, 0x0F, 0x0F, 0xB1, 0xB9, 0xB5, 0xB1, 0xA2, 0x30, 0x7B, 0x7D, 0xB0
};
static const uint8_t PRESET_FLASH[] = {
  0xE1, 0x00, 0xE9, 0x0E, 0x00, 0x01, 0x0F, 0xBD, 0xA0, 0xA0, 0xBD, 0xA0, 0x59, 0x07, 0x00, 0x48, 0xAE, 0xB5
};
static const uint8_t PRESET_SPARKLE[] = {
  0xE1, 0x00, 0xE9, 0x10, 0x00, 0x13, 0x48, 0x97, 0xD0, 0x0E, 0xA0, 0xD1, 0x46, 0x06, 0x0F, 0x30, 0xD0, 0x4E, 0x07, 0xB0
};
static const uint8_t PRESET_PULSE[] = {
  0xE1, 0x00, 0xE9, 0x13, 0x00, 0x02, 0xD0, 0x37, 0xF0, 0xD2, 0x3D, 0x05, 0x05, 0x00, 0x0E, 0xFA, 0x89, 0x83, 0x51, 0x0E, 0xE7, 0xA0, 0xB0
};
static const uint8_t PRESET_CIRCLE[] = {
  0xE2, 0x00, 0xE9, 0x12, 0x00, 0x03, 0x0F, 0xA2, 0xA2, 0xA4, 0xA4, 0xA2, 0x30, 0xD0, 0x37, 0xF4, 0xD2, 0x46, 0x00, 0x64, 0xFC, 0xB8
};
static const uint8_t PRESET_FADE[] = {
  0xE1, 0x00, 0xE9, 0x11, 0x00, 0x6F, 0x0F, 0x56, 0x48, 0x58, 0xF4, 0x48, 0x82, 0xD1, 0x46, 0x02, 0x08, 0xD0, 0x65, 0x00, 0xB0
};
static const uint8_t PRESET_FADE2[] = {
  0xE1, 0x00, 0xE9, 0x11, 0x00, 0x0F, 0x0F, 0x48, 0x59, 0x58, 0xF4, 0x48, 0x82, 0xD1, 0x46, 0x02, 0x0D, 0xD0, 0x65, 0x05, 0xB0
};

static const HexPreset SW_FX_PRESETS[] = {
  { "rainbow", "E90C Taste the Rainbow", PRESET_RAINBOW, sizeof(PRESET_RAINBOW), false },
  { "blink", "E90C white blink", PRESET_BLINK, sizeof(PRESET_BLINK), false },
  { "palette5", "E90C five-palette cycle", PRESET_PALETTE5, sizeof(PRESET_PALETTE5), false },
  { "flash", "E90E purple/white flash", PRESET_FLASH, sizeof(PRESET_FLASH), false },
  { "sparkle", "E910 blue sparkle", PRESET_SPARKLE, sizeof(PRESET_SPARKLE), true },
  { "pulse", "E913 purple pulse", PRESET_PULSE, sizeof(PRESET_PULSE), false },
  { "circle", "E912 blue circle + vibe", PRESET_CIRCLE, sizeof(PRESET_CIRCLE), true },
  { "fade", "E911 cyan to pink", PRESET_FADE, sizeof(PRESET_FADE), true },
  { "fade2", "E911 pink to green", PRESET_FADE2, sizeof(PRESET_FADE2), false },
};
static const size_t SW_FX_PRESET_COUNT = sizeof(SW_FX_PRESETS) / sizeof(SW_FX_PRESETS[0]);

#if CONFIG_IDF_TARGET_ESP32S3
// IDF 5 arms brownout before setup(); disable as early as possible on S3 USB builds.
void wandSimDisableBrownoutEarly() __attribute__((constructor));
void wandSimDisableBrownoutEarly() {
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);
}
#endif

// ── Adafruit magicband_protocol.py builders ────────────────────────────────

static uint8_t mbVibByte(uint8_t vibration = 0) {
  return (uint8_t)(0xB0 | (vibration & 0x0F));
}

uint8_t takeMbMarker() {
  uint8_t m = mbMarker;
  mbMarker = (mbMarker >= 0xE3) ? 0xE0 : (uint8_t)(mbMarker + 1);
  return m;
}

static uint8_t paletteColorByte(uint8_t paletteIdx, uint8_t maskBits = 0xE0) {
  return (uint8_t)((maskBits & 0xE0) | (paletteIdx & 0x1F));
}

static uint8_t clamp7(uint8_t v) {
  return v > 0x7F ? 0x7F : v;
}

// Solid palette: marker + E9 len=4/5, v0=00, v1=timing, 0E + color, optional vibe.
static size_t buildMbSingle(uint8_t* out, uint8_t paletteIdx, uint8_t mask = 0,
                            uint8_t timing = 0x09, uint8_t vibration = 0) {
  uint8_t maskBits = 0xE0;
  if (mask == 1) maskBits = 0x20;
  else if (mask == 2) maskBits = 0x40;
  else if (mask == 3) maskBits = 0x60;
  else if (mask == 4) maskBits = 0x80;
  out[0] = takeMbMarker();
  out[1] = 0x00;
  out[2] = 0xE9;
  out[3] = vibration ? 0x05 : 0x04;
  out[4] = 0x00;
  out[5] = timing;
  out[6] = 0x0E;
  out[7] = paletteColorByte(paletteIdx, maskBits);
  if (vibration) {
    out[8] = mbVibByte(vibration);
    return 9;
  }
  return 8;
}

// Dual center+ring: 0F count=2, center palette, one ring color.
static size_t buildMbDual(uint8_t* out, uint8_t innerIdx, uint8_t outerIdx,
                          uint8_t timing = 0x09, uint8_t vibration = 0) {
  out[0] = takeMbMarker();
  out[1] = 0x00;
  out[2] = 0xE9;
  out[3] = vibration ? 0x06 : 0x05;
  out[4] = 0x00;
  out[5] = timing;
  out[6] = 0x0F;
  out[7] = (uint8_t)(0x40 | (innerIdx & 0x1F));
  out[8] = (uint8_t)(outerIdx & 0x1F);
  if (vibration) {
    out[9] = mbVibByte(vibration);
    return 10;
  }
  return 9;
}

// Exact RGB: D2 55 + 7-bit channels 00–7F.
static size_t buildMbRgb(uint8_t* out, uint8_t red, uint8_t green, uint8_t blue,
                         uint8_t timing = 0x09, uint8_t vibration = 0) {
  out[0] = takeMbMarker();
  out[1] = 0x00;
  out[2] = 0xE9;
  out[3] = vibration ? 0x08 : 0x07;
  out[4] = 0x00;
  out[5] = timing;
  out[6] = 0xD2;
  out[7] = 0x55;
  out[8] = clamp7(red);
  out[9] = clamp7(green);
  out[10] = clamp7(blue);
  if (vibration) {
    out[11] = mbVibByte(vibration);
    return 12;
  }
  return 11;
}

// Five palette: first color byte is count=5 + center, then TR, BR, BL, TL.
static size_t buildMbFiveWire(uint8_t* out, uint8_t bandTopLeft, uint8_t bandBottomLeft,
                              uint8_t bandBottomRight, uint8_t bandTopRight, uint8_t bandCenter,
                              uint8_t timing = 0x09, uint8_t vibration = 0) {
  out[0] = takeMbMarker();
  out[1] = 0x00;
  out[2] = 0xE9;
  out[3] = vibration ? 0x09 : 0x08;
  out[4] = 0x00;
  out[5] = timing;
  out[6] = 0x0F;
  out[7] = (uint8_t)(0xA0 | (bandCenter & 0x1F));
  out[8] = (uint8_t)(bandTopRight & 0x1F);
  out[9] = (uint8_t)(bandBottomRight & 0x1F);
  out[10] = (uint8_t)(bandBottomLeft & 0x1F);
  out[11] = (uint8_t)(bandTopLeft & 0x1F);
  if (vibration) {
    out[12] = mbVibByte(vibration);
    return 13;
  }
  return 12;
}

// User/stroller corner order: TL, BL, BR, TR, center.
static size_t buildMbFive(uint8_t* out, uint8_t topLeft, uint8_t bottomLeft,
                          uint8_t bottomRight, uint8_t topRight, uint8_t center,
                          uint8_t timing = 0x09, uint8_t vibration = 0) {
  return buildMbFiveWire(out, topLeft, bottomLeft, bottomRight, topRight, center,
                         timing, vibration);
}

static size_t buildMbFiveUniform(uint8_t* out, uint8_t paletteIdx, uint8_t patternNibble) {
  (void)patternNibble;
  return buildMbFive(out, paletteIdx, paletteIdx, paletteIdx, paletteIdx, paletteIdx);
}

// Bench wake: marker + CC 05 01 01 00 A6 00
static size_t buildBenchWake(uint8_t* out, uint8_t marker) {
  out[0] = marker;
  out[1] = 0x00;
  out[2] = 0xCC;
  out[3] = 0x05;
  out[4] = 0x01;
  out[5] = 0x01;
  out[6] = 0x00;
  out[7] = 0xA6;
  out[8] = 0x00;
  return 9;
}

// Park ping CC 03 00 00 00 (no marker)
static size_t buildPing(uint8_t* out) {
  out[0] = 0xCC;
  out[1] = 0x03;
  out[2] = 0x00;
  out[3] = 0x00;
  out[4] = 0x00;
  return 5;
}

// ── BLE TX ─────────────────────────────────────────────────────────────────

bool ensureBleReady() {
  if (bleReady && adv) return true;
  Serial.println("[WandSim] Bringing up BLE radio…");
#if CONFIG_IDF_TARGET_ESP32S3
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);
#endif
  setCpuFrequencyMhz(80);
  delay(500);
  NimBLEDevice::init("WandSim");
  NimBLEDevice::setPower(ESP_PWR_LVL_N12);
  adv = NimBLEDevice::getAdvertising();
  if (!adv) {
    Serial.println("[WandSim] BLE init failed");
    return false;
  }
  adv->setMinInterval(0x20);
  adv->setMaxInterval(0x30);
  setCpuFrequencyMhz(160);
  bleReady = true;
  Serial.println("[WandSim] BLE ready");
  return true;
}

void mfrHex(const uint8_t* data, size_t len) {
  for (size_t i = 0; i < len; i++) {
    if (data[i] < 0x10) Serial.print('0');
    Serial.print(data[i], HEX);
  }
  Serial.println();
}

void startMfrAdvert(const uint8_t* mfr, size_t mfrLen) {
  if (!adv) return;
  NimBLEAdvertisementData advData;
  advData.setManufacturerData(std::string((char*)mfr, mfrLen));
  adv->stop();
  adv->setAdvertisementData(advData);
  adv->setScanResponseData(NimBLEAdvertisementData());
  adv->start();
}

void stopWakeAdvert() {
  if (!wakeAdvertActive) return;
  if (adv) adv->stop();
  wakeAdvertActive = false;
  wakeMarker = (wakeMarker >= 0xE3) ? 0xE0 : (uint8_t)(wakeMarker + 1);
}

// Hold one continuous advert (Adafruit CLUE pattern) — stop/start every 200ms caused bands to miss packets
void broadcastMfr(const uint8_t* payload, size_t plen, uint32_t durationMs) {
  if (plen > 27) {
    Serial.println("[TX] payload too long");
    return;
  }
  if (!ensureBleReady()) return;
  stopWakeAdvert();

  uint8_t mfr[29];
  mfr[0] = 0x83;
  mfr[1] = 0x01;
  memcpy(mfr + 2, payload, plen);
  size_t mfrLen = plen + 2;

  Serial.printf("[TX] Broadcasting %ums (%u bytes): ", durationMs, (unsigned)mfrLen);
  mfrHex(mfr, mfrLen);

  startMfrAdvert(mfr, mfrLen);
  unsigned long end = millis() + durationMs;
  while ((long)(millis() - end) < 0) {
    if (Serial.available()) {
      adv->stop();
      Serial.println("[TX] Interrupted");
      return;
    }
    delay(25);
  }
  adv->stop();
  Serial.println("[TX] Done");
}

// Same hold/interrupt behavior as broadcastMfr, but `mfr` is already the full
// manufacturer-data payload (company ID included) — for replaying exact
// captured bytes without re-wrapping them in another 0x8301 prefix.
void broadcastRawMfr(const uint8_t* mfr, size_t mfrLen, uint32_t durationMs) {
  if (mfrLen > 31) {
    Serial.println("[TX] payload too long");
    return;
  }
  if (!ensureBleReady()) return;
  stopWakeAdvert();

  Serial.printf("[TX] Broadcasting raw %ums (%u bytes): ", durationMs, (unsigned)mfrLen);
  mfrHex(mfr, mfrLen);

  startMfrAdvert(mfr, mfrLen);
  unsigned long end = millis() + durationMs;
  while ((long)(millis() - end) < 0) {
    if (Serial.available()) {
      adv->stop();
      Serial.println("[TX] Interrupted");
      return;
    }
    delay(25);
  }
  adv->stop();
  Serial.println("[TX] Done");
}

void broadcastPayload(const uint8_t* payload, size_t plen, uint32_t durationMs = 4000) {
  broadcastMfr(payload, plen, durationMs);
}

// Heartbeat already keeps bands awake. When it is off, send a short bench wake first.
void broadcastMbPayload(const uint8_t* payload, size_t plen, uint32_t durationMs = 4000) {
  if (!wakeHeartbeat) {
    uint8_t wake[12];
    size_t wn = buildBenchWake(wake, takeMbMarker());
    broadcastMfr(wake, wn, 600);
  }
  broadcastMfr(payload, plen, durationMs);
}

// ── High-level broadcasts ───────────────────────────────────────────────────

void broadcastWandCast(uint8_t palette) {
  uint8_t payload[13];
  memcpy(payload, WAND_CAST_SIG, 6);
  for (int i = 6; i < 12; i++) payload[i] = (uint8_t)random(0, 256);
  payload[12] = palette & 0x1F;
  broadcastPayload(payload, 13, 3000);
}

void broadcastLegacyCast(uint8_t palette) {
  uint8_t payload[12] = {
    0xCF, 0x9B, 0x00, 0xC4, 0x29, 0x22, 0xEF, 0xD8, 0x19, 0xF2, 0x2A, 0x00
  };
  payload[11] = palette & 0x1F;
  broadcastPayload(payload, 12, 3000);
}

void broadcastMbSingle(uint8_t palette, uint8_t mask = 0) {
  uint8_t payload[16];
  size_t n = buildMbSingle(payload, palette, mask);
  broadcastMbPayload(payload, n, 4000);
}

void broadcastMbDual(uint8_t inner, uint8_t outer) {
  uint8_t payload[16];
  size_t n = buildMbDual(payload, inner, outer);
  broadcastMbPayload(payload, n, 4000);
}

void broadcastMbRgb(uint8_t r, uint8_t g, uint8_t b) {
  uint8_t payload[16];
  size_t n = buildMbRgb(payload, r, g, b);
  broadcastMbPayload(payload, n, 4000);
}

void broadcastMbFive(uint8_t tl, uint8_t bl, uint8_t br, uint8_t tr, uint8_t c) {
  uint8_t payload[16];
  size_t n = buildMbFive(payload, tl, bl, br, tr, c);
  broadcastMbPayload(payload, n, 4000);
}

void broadcastMbRainbowFive() {
  // Classic park-style five-corner rainbow
  broadcastMbFive(0, 2, 21, 8, 19);  // cyan, blue, red, pink, orange
}

void broadcastPing() {
  uint8_t payload[8];
  size_t n = buildPing(payload);
  Serial.println("[TX] CC03 park ping — bands may blink/respond");
  broadcastPayload(payload, n, 5000);
}

void broadcastWake() {
  uint8_t payload[12];
  size_t n = buildBenchWake(payload, takeMbMarker());
  Serial.println("[TX] Bench CC05 wake");
  broadcastPayload(payload, n, 2000);
}

void serviceWakeHeartbeat() {
  if (!wakeHeartbeat) {
    stopWakeAdvert();
    return;
  }
  if (loopMode != LOOP_NONE || showActive) {
    stopWakeAdvert();
    return;
  }
  unsigned long now = millis();
  if (wakeAdvertActive) {
    if ((long)(now - wakeAdvertUntilMs) >= 0) {
      stopWakeAdvert();
      wakeNextMs = now + WAKE_PERIOD_MS;
    }
    return;
  }
  if ((long)(now - wakeNextMs) < 0) return;
  if (!ensureBleReady()) return;
  uint8_t payload[12];
  size_t n = buildBenchWake(payload, wakeMarker);
  uint8_t mfr[14];
  mfr[0] = 0x83;
  mfr[1] = 0x01;
  memcpy(mfr + 2, payload, n);
  startMfrAdvert(mfr, n + 2);
  wakeAdvertActive = true;
  wakeAdvertUntilMs = now + WAKE_HOLD_MS;
}

void broadcastIdle() {
  broadcastPayload(IDLE_PAYLOAD, sizeof(IDLE_PAYLOAD), 5000);
}

const HexPreset* findSwFx(const String& name) {
  for (size_t i = 0; i < SW_FX_PRESET_COUNT; i++) {
    if (name.equalsIgnoreCase(SW_FX_PRESETS[i].name)) return &SW_FX_PRESETS[i];
  }
  return nullptr;
}

void broadcastHexPreset(const HexPreset& fx) {
  Serial.printf("[SW] %s — %s\n", fx.name, fx.desc);
  if (fx.pingFirst) {
    uint8_t ping[8];
    size_t pn = buildPing(ping);
    broadcastPayload(ping, pn, 800);
  }
  broadcastPayload(fx.data, fx.len, 4000);
}

// Color + pattern (E909) — wands/MB+ treat pattern nibble as LED animation mode
void broadcastSwPattern(uint8_t palette, uint8_t patternNibble) {
  uint8_t payload[16];
  size_t n = buildMbFiveUniform(payload, palette, patternNibble);
  Serial.printf("[SW] pattern=%u palette=%u (E909)\n", patternNibble, palette);
  broadcastMbPayload(payload, n, 4000);
}

// Wand-to-wand color cast + optional follow-up animation on same color
void broadcastSwCombo(uint8_t palette, const char* fxName) {
  stopLoops();
  broadcastWandCast(palette);
  const HexPreset* fx = findSwFx(String(fxName));
  if (fx) {
    delay(400);
    broadcastHexPreset(*fx);
  } else {
    Serial.printf("[SW] unknown fx '%s' — cast only\n", fxName);
  }
}

void printSwFxList() {
  Serial.println("[SW] Named animation presets (E9 show codes):");
  for (size_t i = 0; i < SW_FX_PRESET_COUNT; i++) {
    Serial.printf("  %-10s %s%s\n", SW_FX_PRESETS[i].name, SW_FX_PRESETS[i].desc,
                  SW_FX_PRESETS[i].pingFirst ? " (+ping)" : "");
  }
  Serial.println("[SW] Pattern modes (E909 color+pattern): solid spin all corners");
}

// ── Show playback (sequence of raw captured/hand-built packets with hold times) ────

struct ShowStep {
  uint8_t data[31];
  uint8_t len;
  uint32_t holdMs;
};

std::vector<ShowStep> showSteps;
size_t showIndex = 0;
unsigned long showNextMs = 0;

void stopShow() {
  showActive = false;
  showSteps.clear();
  showIndex = 0;
}

void serviceShow() {
  if (!showActive) return;
  unsigned long now = millis();
  if (now < showNextMs) return;

  if (showIndex >= showSteps.size()) {
    showActive = false;
    if (adv) adv->stop();
    Serial.println("[Show] done");
    return;
  }
  if (!ensureBleReady()) {
    showActive = false;
    return;
  }
  const ShowStep& step = showSteps[showIndex];
  startMfrAdvert(step.data, step.len);
  Serial.printf("[Show] step %u/%u hold=%lums\n", (unsigned)(showIndex + 1),
                (unsigned)showSteps.size(), (unsigned long)step.holdMs);
  showIndex++;
  showNextMs = now + step.holdMs;
}

// ── Serial parsing ──────────────────────────────────────────────────────────

int splitWords(const String& line, String out[], int maxOut) {
  int n = 0;
  int start = 0;
  while (start < (int)line.length() && n < maxOut) {
    while (start < (int)line.length() && line[start] == ' ') start++;
    if (start >= (int)line.length()) break;
    int end = start;
    while (end < (int)line.length() && line[end] != ' ') end++;
    out[n++] = line.substring(start, end);
    start = end + 1;
  }
  return n;
}

uint8_t parsePaletteWord(const String& w) {
  String s = w;
  s.toLowerCase();
  s.replace(' ', '-');

  // Full MB+ palette (0–31) — hyphenated names
  if (s == "cyan") return 0;
  if (s == "purple") return 1;
  if (s == "blue") return 2;
  if (s == "midnight-blue") return 3;
  if (s == "blue-2") return 4;
  if (s == "bright-purple") return 5;
  if (s == "lavender") return 6;
  if (s == "purple-2") return 7;
  if (s == "pink") return 8;
  if (s == "pink-2") return 9;
  if (s == "pink-3") return 10;
  if (s == "pink-4") return 11;
  if (s == "pink-5") return 12;
  if (s == "pink-6") return 13;
  if (s == "pink-7") return 14;
  if (s == "yellow-orange") return 15;
  if (s == "off-yellow") return 16;
  if (s == "yellow-orange-2") return 17;
  if (s == "lime") return 18;
  if (s == "orange") return 19;
  if (s == "red-orange") return 20;
  if (s == "red") return 21;
  if (s == "cyan-2") return 22;
  if (s == "cyan-3") return 23;
  if (s == "cyan-4") return 24;
  if (s == "green") return 25;
  if (s == "lime-green") return 26;
  if (s == "white") return 27;
  if (s == "white-2") return 28;
  if (s == "off") return 29;
  if (s == "unique") return 30;
  if (s == "random") return 31;

  // Short aliases (backward compatible)
  if (s == "yellow") return 15;

  return (uint8_t)s.toInt();
}

uint8_t parsePatternWord(const String& w) {
  String s = w;
  s.toLowerCase();
  if (s == "solid") return 0x04;
  if (s == "spin") return 0x03;
  if (s == "all") return 0x0B;
  if (s == "corners") return 0x08;
  if (s == "middle") return 0x02;
  return (uint8_t)s.toInt();
}

void stopLoops() {
  loopMode = LOOP_NONE;
  stopShow();
}

static void normalizeSegKey(String& s) {
  s.toLowerCase();
  s.replace("-", "");
}

static const uint8_t PAL_WHITE = 27;
static const uint8_t PAL_OFF = 29;

// Highlight one MB-mapped region on the stroller (white vs off); tests mapping + packet path.
void handleSegmentTest(const String& rawSeg) {
  String seg = rawSeg;
  normalizeSegKey(seg);
  stopLoops();

  if (seg == "all") {
    broadcastMbSingle(PAL_WHITE);
  } else if (seg == "inner") {
    broadcastMbDual(PAL_WHITE, PAL_OFF);
  } else if (seg == "outer") {
    broadcastMbDual(PAL_OFF, PAL_WHITE);
  } else if (seg == "five") {
    broadcastMbFive(21, 25, 2, PAL_WHITE, 15);
  } else if (seg == "topleft") {
    broadcastMbFive(PAL_WHITE, PAL_OFF, PAL_OFF, PAL_OFF, PAL_OFF);
  } else if (seg == "topright") {
    broadcastMbFive(PAL_OFF, PAL_OFF, PAL_OFF, PAL_WHITE, PAL_OFF);
  } else if (seg == "bottomleft") {
    broadcastMbFive(PAL_OFF, PAL_WHITE, PAL_OFF, PAL_OFF, PAL_OFF);
  } else if (seg == "bottomright") {
    broadcastMbFive(PAL_OFF, PAL_OFF, PAL_WHITE, PAL_OFF, PAL_OFF);
  } else if (seg == "center") {
    broadcastMbFive(PAL_OFF, PAL_OFF, PAL_OFF, PAL_OFF, PAL_WHITE);
  } else if (seg == "band0") {
    broadcastMbSingle(PAL_WHITE, 1);
  } else if (seg == "band1") {
    broadcastMbSingle(PAL_WHITE, 2);
  } else if (seg == "band2") {
    broadcastMbSingle(PAL_WHITE, 4);
  } else if (seg == "band3") {
    broadcastMbSingle(PAL_WHITE, 8);
  } else if (seg == "band4") {
    broadcastMbSingle(PAL_WHITE, 16);
  } else if (seg == "band5") {
    broadcastMbSingle(PAL_WHITE, 32);
  } else if (seg == "band6") {
    broadcastMbSingle(PAL_WHITE, 64);
  } else if (seg == "band7") {
    broadcastMbSingle(PAL_WHITE, 128);
  } else {
    Serial.printf("[WandSim] Unknown segment '%s' — try: all inner outer topLeft five band0\n", rawSeg.c_str());
    return;
  }
  Serial.printf("[WandSim] test %s\n", rawSeg.c_str());
}

void printHelp() {
  Serial.println("[WandSim] Commands:");
  Serial.println("  --- Starlight wand ---");
  Serial.println("  cast <color>             CF0B wand-to-wand color cast");
  Serial.println("  legacy <color>           CF9B wiki color cast");
  Serial.println("  idle                     0F11 idle beacon");
  Serial.println("  loop <color>             repeat wand cast every 5s");
  Serial.println("  --- Starlight effects (color + pattern / animation) ---");
  Serial.println("  sw list                  list named animation presets");
  Serial.println("  sw solid <color>         E905 solid (wands hear MB codes)");
  Serial.println("  sw pattern <mode> <color> E909 — mode: solid|spin|all|corners");
  Serial.println("  sw fx <name>             park animation (rainbow|flash|sparkle|…)");
  Serial.println("  sw combo <color> <fx>    CF0B cast then animation");
  Serial.println("  swfxloop                 cycle all sw fx presets every 4s");
  Serial.println("  --- MagicBand+ (Adafruit E9 builders) ---");
  Serial.println("  mb <0-31|name>           E905 single color (all LEDs)");
  Serial.println("  mb <pal> mask <0-255>    E905 LED bitmask (bit N = band N, 0 = all)");
  Serial.println("  mb dual <in> <out>       E906 inner + outer ring colors");
  Serial.println("  mb rgb <r> <g> <b>       E908 6-bit RGB (0-63 each)");
  Serial.println("  mb five <tl bl br tr c>  E909 corners (TL BL BR TR center)");
  Serial.println("  mb rainbow               E909 preset rainbow corners");
  Serial.println("  ping                     CC03000000 park ping");
  Serial.println("  wake                     bench CC05 wake once");
  Serial.println("  wake on|off              heartbeat wake (default on)");
  Serial.println("  raw <hex>                broadcast exact bytes as-is (company ID included) — for replaying captures");
  Serial.println("  mbsweep                  cycle palettes 0-31 every 3s (both bands)");
  Serial.println("  mbloop <0-31|name>       repeat single MB color every 3s");
  Serial.println("  stop                     cancel loop / mbsweep / mbloop");
  Serial.println("  --- Segment layout test (white highlight on stroller) ---");
  Serial.println("  test all|inner|outer|topLeft|bottomLeft|bottomRight|topRight|center");
  Serial.println("  test five                all 5 corners R/G/B/W/Y");
  Serial.println("  test band0|band1|…|band7   E905 mask bit test (white)");
  Serial.println("  wifi <ssid> <password>   — HTTP /send for Wand Lab (SSID may contain spaces)");
  Serial.println("  wifi \"KyLan Ren\" mypass  — quoted SSID/password also work");
  Serial.println("  wifi off                — disconnect WiFi / HTTP");
  Serial.println("  help");
  Serial.println("  HTTP: GET /status, POST /send {line|hex}, POST /show (batch playback), POST /stop");
  Serial.println("  mDNS: illuma-wandsim.local (once WiFi is connected)");
  Serial.println("  Names: 0-31, or hyphenated MB palette names");
  Serial.println("         e.g. red midnight-blue yellow-orange lime-green pink-3");
  Serial.println("         Short: cyan purple blue pink yellow lime orange red green white");
}

// WiFi HTTP API — lazy-init after `wifi` command (keeps BLE-only boot stable)
WebServer* simServer = nullptr;
bool simWifiConnected = false;
bool simWifiConnecting = false;
unsigned long wifiConnectStartMs = 0;
unsigned long wifiLastRetryMs = 0;
String wifiSsid;
String wifiPass;

void startSimWifiConnect();
void stopSimWifi();
bool parseWifiCredentials(const String& rest, String& ssidOut, String& passOut);

bool parseWifiCredentials(const String& rest, String& ssidOut, String& passOut) {
  String s = rest;
  s.trim();
  if (s.length() == 0) return false;

  if (s.charAt(0) == '"') {
    int end = s.indexOf('"', 1);
    if (end < 0) return false;
    ssidOut = s.substring(1, end);
    String remainder = s.substring(end + 1);
    remainder.trim();
    if (remainder.length() > 0 && remainder.charAt(0) == '"') {
      int end2 = remainder.indexOf('"', 1);
      if (end2 < 0) return false;
      passOut = remainder.substring(1, end2);
    } else {
      passOut = remainder;
      passOut.trim();
    }
  } else {
    int lastSp = s.lastIndexOf(' ');
    if (lastSp <= 0) return false;
    ssidOut = s.substring(0, lastSp);
    passOut = s.substring(lastSp + 1);
    ssidOut.trim();
    passOut.trim();
  }
  return ssidOut.length() > 0 && passOut.length() > 0;
}

void handleLine(String line) {
  line.trim();
  if (line.length() == 0) return;

  String lower = line;
  lower.toLowerCase();

  if (lower == "help") {
    printHelp();
    return;
  }
  if (lower.startsWith("wifi ")) {
    stopLoops();
    String rest = line.substring(5);
    rest.trim();
    if (rest.equalsIgnoreCase("off")) {
      stopSimWifi();
      Serial.println("[WandSim] WiFi off");
      return;
    }
    String ssid, pass;
    if (parseWifiCredentials(rest, ssid, pass)) {
      wifiSsid = ssid;
      wifiPass = pass;
      startSimWifiConnect();
      Serial.printf("[WandSim] Connecting to \"%s\"…\n", wifiSsid.c_str());
    } else {
      Serial.println("[WandSim] Usage: wifi <ssid> <password>  (password = last token; quotes optional)");
    }
    return;
  }
  if (lower == "stop") {
    stopLoops();
    if (bleReady && adv) adv->stop();
    Serial.println("[WandSim] Loops stopped");
    return;
  }
  if (lower == "idle") {
    stopLoops();
    broadcastIdle();
    return;
  }
  if (lower == "ping") {
    stopLoops();
    broadcastPing();
    return;
  }
  if (lower == "wake") {
    stopLoops();
    broadcastWake();
    return;
  }
  if (lower == "wake on") {
    wakeHeartbeat = true;
    wakeNextMs = 0;
    Serial.println("[WandSim] Heartbeat wake on");
    return;
  }
  if (lower == "wake off") {
    wakeHeartbeat = false;
    stopWakeAdvert();
    Serial.println("[WandSim] Heartbeat wake off");
    return;
  }
  if (lower == "mb rainbow") {
    stopLoops();
    broadcastMbRainbowFive();
    return;
  }
  if (lower.startsWith("raw ")) {
    stopLoops();
    String hexStr = line.substring(4);
    hexStr.trim();
    uint8_t payload[31];
    size_t n = parseHexBytes(hexStr, payload, sizeof(payload));
    if (n == 0) {
      Serial.println("[WandSim] raw: no valid hex bytes");
      return;
    }
    broadcastRawMfr(payload, n, 4000);
    return;
  }
  if (lower == "mbsweep") {
    loopMode = LOOP_MB_SWEEP;
    mbSweepIdx = 0;
    loopNextMs = 0;
    Serial.println("[WandSim] MB sweep — cycling palettes (stop to cancel)");
    return;
  }
  if (lower == "sw list" || lower == "swlist") {
    printSwFxList();
    return;
  }
  if (lower == "swfxloop") {
    loopMode = LOOP_SW_FX;
    swFxLoopIdx = 0;
    loopNextMs = 0;
    Serial.println("[WandSim] SW fx loop — stop to cancel");
    return;
  }

  String parts[8];
  int n = splitWords(lower, parts, 8);

  if (n >= 2 && parts[0] == "test") {
    handleSegmentTest(parts[1]);
    return;
  }

  // sw fx <name>
  if (n >= 3 && parts[0] == "sw" && parts[1] == "fx") {
    stopLoops();
    const HexPreset* fx = findSwFx(parts[2]);
    if (fx) broadcastHexPreset(*fx);
    else Serial.printf("[SW] Unknown fx '%s' — try 'sw list'\n", parts[2].c_str());
    return;
  }
  // sw combo <color> <fx>
  if (n >= 4 && parts[0] == "sw" && parts[1] == "combo") {
    broadcastSwCombo(parsePaletteWord(parts[2]), parts[3].c_str());
    return;
  }
  // sw pattern <mode> <color>
  if (n >= 4 && parts[0] == "sw" && parts[1] == "pattern") {
    stopLoops();
    broadcastSwPattern(parsePaletteWord(parts[3]), parsePatternWord(parts[2]));
    return;
  }
  // sw solid <color>
  if (n >= 3 && parts[0] == "sw" && parts[1] == "solid") {
    stopLoops();
    broadcastMbSingle(parsePaletteWord(parts[2]));
    return;
  }
  // sw cast <color> — alias
  if (n >= 3 && parts[0] == "sw" && parts[1] == "cast") {
    stopLoops();
    broadcastWandCast(parsePaletteWord(parts[2]));
    return;
  }

  if (n >= 2 && parts[0] == "cast") {
    stopLoops();
    broadcastWandCast(parsePaletteWord(parts[1]));
    return;
  }
  if (n >= 2 && parts[0] == "legacy") {
    stopLoops();
    broadcastLegacyCast(parsePaletteWord(parts[1]));
    return;
  }
  if (n >= 2 && parts[0] == "loop") {
    loopPalette = parsePaletteWord(parts[1]);
    loopMode = LOOP_WAND_CAST;
    loopNextMs = 0;
    Serial.printf("[WandSim] Wand cast loop palette %u\n", loopPalette);
    return;
  }
  if (n >= 2 && parts[0] == "mbloop") {
    loopPalette = parsePaletteWord(parts[1]);
    loopMode = LOOP_MB_PALETTE;
    loopNextMs = 0;
    Serial.printf("[WandSim] MB loop palette %u\n", loopPalette);
    return;
  }
  if (n >= 2 && parts[0] == "mb" && parts[1] == "dual" && n >= 4) {
    stopLoops();
    broadcastMbDual(parsePaletteWord(parts[2]), parsePaletteWord(parts[3]));
    return;
  }
  if (n >= 5 && parts[0] == "mb" && parts[1] == "rgb") {
    stopLoops();
    broadcastMbRgb((uint8_t)parts[2].toInt(), (uint8_t)parts[3].toInt(), (uint8_t)parts[4].toInt());
    return;
  }
  if (n >= 7 && parts[0] == "mb" && parts[1] == "five") {
    stopLoops();
    broadcastMbFive(parsePaletteWord(parts[2]), parsePaletteWord(parts[3]),
                    parsePaletteWord(parts[4]), parsePaletteWord(parts[5]),
                    parsePaletteWord(parts[6]));
    return;
  }
  if (n >= 4 && parts[0] == "mb" && parts[2] == "mask") {
    stopLoops();
    broadcastMbSingle(parsePaletteWord(parts[1]), (uint8_t)parts[3].toInt());
    return;
  }
  if (n >= 2 && parts[0] == "mb") {
    stopLoops();
    broadcastMbSingle(parsePaletteWord(parts[1]));
    return;
  }

  Serial.printf("[WandSim] Unknown: %s\n", line.c_str());
  printHelp();
}

// ── WiFi HTTP API (byte-stepper for web Wand Lab) ─────────────────────────

size_t parseHexBytes(const String& hexStr, uint8_t* out, size_t maxLen) {
  size_t n = 0;
  int i = 0;
  while (i < (int)hexStr.length() && n < maxLen) {
    while (i < (int)hexStr.length() && hexStr[i] == ' ') i++;
    if (i + 1 >= (int)hexStr.length()) break;
    out[n++] = (uint8_t)strtol(hexStr.substring(i, i + 2).c_str(), nullptr, 16);
    i += 2;
  }
  return n;
}

void addSimCors() {
  if (!simServer) return;
  simServer->sendHeader("Access-Control-Allow-Origin", "*");
  simServer->sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  simServer->sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleSimOptions() {
  addSimCors();
  if (simServer) simServer->send(204);
}

void handleSimStatus() {
  addSimCors();
  if (!simServer) return;
  String ip = simWifiConnected ? WiFi.localIP().toString() : "";
  simServer->send(200, "application/json",
    String("{\"ok\":true,\"device\":\"WandSim\",\"wifi\":") + (simWifiConnected ? "true" : "false") +
    ",\"ip\":\"" + ip + "\",\"showActive\":" + (showActive ? "true" : "false") +
    ",\"showStep\":" + String((unsigned)showIndex) +
    ",\"showTotal\":" + String((unsigned)showSteps.size()) +
    ",\"wakeHeartbeat\":" + (wakeHeartbeat ? "true" : "false") + "}");
}

void handleSimSend() {
  if (!simServer) return;
  addSimCors();
  if (!simServer->hasArg("plain")) {
    simServer->send(400, "application/json", "{\"ok\":false}");
    return;
  }
  DynamicJsonDocument doc(768);
  if (deserializeJson(doc, simServer->arg("plain"))) {
    simServer->send(400, "application/json", "{\"ok\":false}");
    return;
  }
  if (doc.containsKey("line")) {
    handleLine(doc["line"].as<String>());
    simServer->send(200, "application/json", "{\"ok\":true}");
    return;
  }
  if (doc.containsKey("hex")) {
    uint8_t payload[64];
    size_t n = parseHexBytes(doc["hex"].as<String>(), payload, sizeof(payload));
    if (n == 0) {
      simServer->send(400, "application/json", "{\"ok\":false}");
      return;
    }
    stopLoops();
    broadcastPayload(payload, n, 4000);
    simServer->send(200, "application/json", "{\"ok\":true,\"bytes\":" + String(n) + "}");
    return;
  }
  simServer->send(400, "application/json", "{\"ok\":false}");
}

// Batch playback for a full parade/fireworks show. Body is plain text, one step per
// line: "<holdMs> <hex>" where <hex> is the exact manufacturer-data bytes to broadcast
// (company ID included, e.g. straight from a BLE capture) — no JSON, to keep parsing trivial.
void handleSimShow() {
  if (!simServer) return;
  addSimCors();
  if (!simServer->hasArg("plain")) {
    simServer->send(400, "application/json", "{\"ok\":false}");
    return;
  }

  loopMode = LOOP_NONE;  // cancel any active loop mode without clearing `steps` we're about to build
  std::vector<ShowStep> steps;
  String body = simServer->arg("plain");
  int pos = 0;
  int total = body.length();
  while (pos < total) {
    int nl = body.indexOf('\n', pos);
    String stepLine = (nl < 0) ? body.substring(pos) : body.substring(pos, nl);
    pos = (nl < 0) ? total : nl + 1;
    stepLine.trim();
    if (stepLine.length() == 0) continue;

    int sp = stepLine.indexOf(' ');
    if (sp <= 0) continue;
    ShowStep step;
    step.holdMs = (uint32_t)stepLine.substring(0, sp).toInt();
    String hexPart = stepLine.substring(sp + 1);
    hexPart.trim();
    step.len = (uint8_t)parseHexBytes(hexPart, step.data, sizeof(step.data));
    if (step.len == 0) continue;
    steps.push_back(step);
  }

  if (steps.empty()) {
    simServer->send(400, "application/json", "{\"ok\":false,\"error\":\"no steps\"}");
    return;
  }

  showSteps = std::move(steps);
  showIndex = 0;
  showNextMs = 0;
  showActive = true;
  Serial.printf("[Show] queued %u steps\n", (unsigned)showSteps.size());
  simServer->send(200, "application/json", "{\"ok\":true,\"steps\":" + String(showSteps.size()) + "}");
}

void handleSimStop() {
  if (!simServer) return;
  addSimCors();
  stopLoops();
  if (bleReady && adv) adv->stop();
  simServer->send(200, "application/json", "{\"ok\":true}");
}

void stopSimHttpServer() {
  if (simServer) {
    simServer->stop();
    delete simServer;
    simServer = nullptr;
  }
}

static bool simMdnsStarted = false;

void stopSimMdns() {
  if (!simMdnsStarted) return;
  MDNS.end();
  simMdnsStarted = false;
}

void startSimMdns() {
  stopSimMdns();
  if (!MDNS.begin("illuma-wandsim")) {
    Serial.println("[WandSim] mDNS failed to start");
    return;
  }
  MDNS.addService("http", "tcp", 80);
  MDNS.addServiceTxt("http", "tcp", "role", "wandsim");
  simMdnsStarted = true;
  Serial.println("[WandSim] Advertising as illuma-wandsim.local");
}

void startSimHttpServer() {
  stopSimHttpServer();
  simServer = new WebServer(80);
  simServer->on("/status", HTTP_GET, handleSimStatus);
  simServer->on("/send", HTTP_POST, handleSimSend);
  simServer->on("/send", HTTP_OPTIONS, handleSimOptions);
  simServer->on("/show", HTTP_POST, handleSimShow);
  simServer->on("/show", HTTP_OPTIONS, handleSimOptions);
  simServer->on("/stop", HTTP_POST, handleSimStop);
  simServer->on("/stop", HTTP_OPTIONS, handleSimOptions);
  simServer->begin();
  Serial.println("[WandSim] HTTP server on :80 (/status, /send, /show, /stop)");
}

void stopSimWifi() {
  stopSimHttpServer();
  stopSimMdns();
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  simWifiConnected = false;
  simWifiConnecting = false;
  wifiSsid = "";
  wifiPass = "";
}

void startSimWifiConnect() {
  stopSimHttpServer();
  stopSimMdns();
  simWifiConnected = false;
  simWifiConnecting = true;
  wifiConnectStartMs = millis();
  // First WiFi touch — only after user runs `wifi` (never in setup(); that browns out S3 on USB).
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.begin(wifiSsid.c_str(), wifiPass.c_str());
}

void serviceSimWifi() {
  if (simWifiConnecting) {
    if (WiFi.status() == WL_CONNECTED) {
      simWifiConnecting = false;
      simWifiConnected = true;
      Serial.printf("[WandSim] WiFi connected: %s\n", WiFi.localIP().toString().c_str());
      startSimHttpServer();
      startSimMdns();
    } else if (millis() - wifiConnectStartMs > 20000) {
      simWifiConnecting = false;
      Serial.println("[WandSim] WiFi connect timeout");
      WiFi.disconnect(true);
      WiFi.mode(WIFI_OFF);
    }
    return;
  }

  if (simWifiConnected && WiFi.status() != WL_CONNECTED) {
    simWifiConnected = false;
    stopSimHttpServer();
    stopSimMdns();
    Serial.println("[WandSim] WiFi dropped");
  }

  if (!simWifiConnected && !simWifiConnecting && wifiSsid.length() > 0
      && millis() - wifiLastRetryMs > 10000) {
    wifiLastRetryMs = millis();
    startSimWifiConnect();
  }

  if (simServer) simServer->handleClient();
}

void serviceLoops() {
  if (loopMode == LOOP_NONE) return;
  unsigned long now = millis();
  if (now < loopNextMs) return;

  switch (loopMode) {
    case LOOP_WAND_CAST:
      broadcastWandCast(loopPalette);
      loopNextMs = now + 5000;
      break;
    case LOOP_MB_PALETTE:
      broadcastMbSingle(loopPalette);
      loopNextMs = now + 3000;
      break;
    case LOOP_MB_SWEEP:
      {
        Serial.printf("[WandSim] Sweep palette %u\n", mbSweepIdx);
        broadcastMbSingle(mbSweepIdx);
        mbSweepIdx = (uint8_t)((mbSweepIdx + 1) & 0x1F);
        loopNextMs = now + 3000;
        break;
      }
    case LOOP_SW_FX:
      {
        const HexPreset& fx = SW_FX_PRESETS[swFxLoopIdx % SW_FX_PRESET_COUNT];
        broadcastHexPreset(fx);
        swFxLoopIdx = (uint8_t)((swFxLoopIdx + 1) % SW_FX_PRESET_COUNT);
        loopNextMs = now + 4000;
        break;
      }
    default:
      break;
  }
}

void setup() {
  Serial.begin(115200);
  delay(500);
  randomSeed(esp_random());

  Serial.println();
  Serial.println("[WandSim] Starlight wand + MagicBand+ BLE broadcaster");
  Serial.println("[WandSim] Adafruit magicband_protocol.py packet builders");
  Serial.println("[WandSim] WiFi is off until you run: wifi <ssid> <password>");
  Serial.println("[WandSim] BLE starts on first transmit (type help for commands)");
  delay(200);
  while (Serial.available()) Serial.read();
}

void loop() {
  if (Serial.available()) {
    handleLine(Serial.readStringUntil('\n'));
  }
  serviceSimWifi();
  serviceLoops();
  serviceShow();
  serviceWakeHeartbeat();
  delay(10);
}
