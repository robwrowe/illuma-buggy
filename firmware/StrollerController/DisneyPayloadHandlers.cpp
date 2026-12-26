#include "DisneyPayloadHandlers.h"
#include "Globals.h"
#include "DisneyBleFilter.h"
#include "MbPacketDecode.h"
#include "MbRuleEngine.h"
#include "SwEffects.h"
#include "OverrideManager.h"
#include "BlePeripheral.h"
#include "DebugLog.h"
#include "PresetStore.h"
#include "SdRuleLogger.h"
#include <string.h>

static const uint8_t* pktRaw(const ParsedDisneyPacket& pkt) {
  return pkt.rawLen > 0 ? pkt.rawPayload : nullptr;
}

static size_t pktRawLen(const ParsedDisneyPacket& pkt) {
  return pkt.rawLen;
}

static bool looksLikeWandPayload(const uint8_t* payload, size_t plen) {
  if (!payload || plen < 6) return false;
  if (memcmp(payload, WAND_CAST_SIG, 6) == 0) return true;
  if (plen >= 2 && payload[0] == 0xCF && payload[1] == 0x9B) return true;
  return false;
}

// E9-family check: 8301EX00E9 (envelope) or bare 8301E9.
// payload[] here is already the raw mfr-data buffer starting at the
// Disney envelope byte (same convention hexPrefix rules match against;
// the 8301 two-byte BLE header is stripped before this point).
static void stripMbMarker(const uint8_t* payload, size_t plen,
                          const uint8_t*& body, size_t& bodyLen) {
  body = payload;
  bodyLen = plen;
  if (payload && plen >= 2 && isMbEnvelopeByte(payload[0]) && payload[1] == 0x00) {
    body = payload + 2;
    bodyLen = plen - 2;
  }
}

static bool tlvHasE9(const uint8_t* payload, size_t plen) {
  if (!payload || plen == 0) return false;
  if (payload[0] == 0xE9) return true;
  const uint8_t* body;
  size_t bodyLen;
  stripMbMarker(payload, plen, body, bodyLen);
  size_t i = 0;
  while (i + 1 < bodyLen) {
    uint8_t tag = body[i];
    uint8_t len = body[i + 1] & 0x1F;
    if (tag == 0xE9) return true;
    if (i + 2 + len > bodyLen) break;
    i += 2 + len;
  }
  return false;
}

static bool isE9FamilyPayload(const uint8_t* payload, size_t plen) {
  return tlvHasE9(payload, plen);
}

static bool isInfraOrReplyKind(DisneyPacketKind kind) {
  switch (kind) {
    case DisneyPacketKind::CC_WAKE:
    case DisneyPacketKind::C0_BAND_REPLY:
    case DisneyPacketKind::C1_FILTER:
    case DisneyPacketKind::C3_EXPERIENCE:
    case DisneyPacketKind::C4_EXPERIENCE:
    case DisneyPacketKind::C5_EXPERIENCE:
    case DisneyPacketKind::E4_FILTER:
    case DisneyPacketKind::E5_FILTER:
    case DisneyPacketKind::E6_PARTY:
      return true;
    default:
      return false;
  }
}

bool mbEffectIsRepeatAdvert(const uint8_t* payload, size_t plen) {
  if (plen == 0 || lastMbEffectLen == 0) return false;
  const uint8_t* a;
  const uint8_t* b;
  size_t an, bn;
  stripMbMarker(payload, plen, a, an);
  stripMbMarker(lastMbEffectPayload, lastMbEffectLen, b, bn);
  size_t n = an < sizeof(lastMbEffectPayload) ? an : sizeof(lastMbEffectPayload);
  if (n != bn) return false;
  if (memcmp(a, b, n) != 0) return false;
  return currentOverride == BLE_EFFECT;
}

void rememberMbEffect(const uint8_t* payload, size_t plen) {
  if (plen > sizeof(lastMbEffectPayload)) plen = sizeof(lastMbEffectPayload);
  memcpy(lastMbEffectPayload, payload, plen);
  lastMbEffectLen = plen;
}

void notifyMbE9ToApp(const uint8_t* payload, size_t plen) {
  if (!bleConnected) return;
  bleNotify("{\"type\":\"ble_e9\",\"hex\":\"" + mfrToHexFull(payload, plen, 64) +
            "\",\"len\":" + String(plen) +
            ",\"ts\":" + String(millis()) + "}");
}

void applyParsedDisneyPacket(const ParsedDisneyPacket& pkt) {
  const uint8_t* payload = pktRaw(pkt);
  size_t plen = pktRawLen(pkt);
  int rssi = (int)pkt.rssi;

  // Parade beacon detection runs for any payload (including otherwise-unmapped frames).
  if (payload && plen > 0) {
    checkParadeBeacon(payload, plen, rssi);
  }

  if (!payload || plen == 0) return;

  noteMbCustomGradientSetup(payload, plen);

  if (pkt.kind == DisneyPacketKind::C4_EXPERIENCE) {
    notifySwDebug("c4_experience", payload, plen);
  } else if (pkt.kind == DisneyPacketKind::C0_BAND_REPLY) {
    notifySwDebug("c0_band_reply", payload, plen);
  } else if (pkt.kind == DisneyPacketKind::C3_EXPERIENCE) {
    notifySwDebug("c3_experience", payload, plen);
  } else if (pkt.kind == DisneyPacketKind::C5_EXPERIENCE) {
    notifySwDebug("c5_experience", payload, plen);
  } else if (pkt.kind == DisneyPacketKind::CC_WAKE) {
    notifySwDebug("cc_wake", payload, plen);
  } else if (pkt.kind == DisneyPacketKind::C1_FILTER ||
             pkt.kind == DisneyPacketKind::E4_FILTER ||
             pkt.kind == DisneyPacketKind::E5_FILTER ||
             pkt.kind == DisneyPacketKind::E6_PARTY) {
    notifySwDebug("mb_filter", payload, plen);
  }

  // Wand cast dedupe
  if (looksLikeWandPayload(payload, plen)) {
    if (wandCastIsDuplicateAdvert(payload, plen)) {
      if (starlightEnabled && currentOverride == BLE_EFFECT && lastMatchedRuleWasWand) {
        touchOverrideIdleTimer(BLE_EFFECT);
      }
      return;
    }
    rememberWandCast(payload, plen);
    notifySwDebug(
      (plen >= 2 && payload[0] == 0xCF && payload[1] == 0x9B) ? "wand_cf9b" : "wand_cast",
      payload, plen);
  }

  // MB effect dedupe — while ON, repeat matches only extend the slack deadline
  // (must not rebuild WLED every advert). During DIP/FADE, trailing frames are
  // ignored; COOLDOWN onMatch may re-apply after a quiet gap.
  if (mbEffectIsRepeatAdvert(payload, plen)) {
    if (rulesPaused) return;
    if (mbRulePhase != MB_RULE_IDLE && magicBandEnabled) {
      JsonArray rules = mbRulesJsonArray();
      int matchIdx = findMatchingRule(payload, plen, rules);
      if (matchIdx >= 0) {
        if (onTimedRuleRepeatMatch(rules[matchIdx].as<JsonObject>(), payload, plen)) {
          touchOverrideIdleTimer(BLE_EFFECT);
        }
        return;
      }
    }
    if (magicBandEnabled) touchOverrideIdleTimer(BLE_EFFECT);
    return;
  }

  pendingMbEffectPayload = payload;
  pendingMbEffectPayloadLen = plen;
  struct MbPendingGuard {
    ~MbPendingGuard() {
      pendingMbEffectPayload = nullptr;
      pendingMbEffectPayloadLen = 0;
    }
  } mbPendingGuard;

  if (mbDeferToApp && bleConnected && magicBandEnabled && tlvHasE9(payload, plen)) {
    if (!canTakeOverride(BLE_EFFECT)) return;
    rememberMbEffect(payload, plen);
    notifyMbE9ToApp(payload, plen);
    touchOverrideIdleTimer(BLE_EFFECT);
    Serial.println("[MB+] defer to app");
    return;
  }

  if (rulesPaused) {
    static unsigned long lastPausedLogMs = 0;
    if ((long)(millis() - lastPausedLogMs) > 5000) {
      lastPausedLogMs = millis();
      Serial.println("[Rules] paused — ignoring BLE Data packet");
    }
    return;
  }

  JsonArray rules = mbRulesJsonArray();
  int matchIdx = findMatchingRule(payload, plen, rules);
  if (matchIdx >= 0) {
    JsonObject rule = rules[matchIdx].as<JsonObject>();
    if (exclusiveActiveBlocksRule(rule)) {
      Serial.printf("[Rule] suppressed by exclusive active id=%s (matched %s)\n",
                    mbActiveRuleId, rule["id"] | "(no id)");
      {
        char detail[160];
        snprintf(detail, sizeof(detail),
                 "\"active\":\"%s\",\"matched\":\"%s\",\"name\":\"%s\"",
                 mbActiveRuleId, rule["id"] | "", rule["name"] | "");
        sdRuleLoggerWrite("suppressed", detail);
      }
      if (magicBandEnabled) touchOverrideIdleTimer(BLE_EFFECT);
      return;
    }
    Serial.printf("[Rule] match idx=%d id=%s name=%s\n",
                  matchIdx, rule["id"] | "(no id)", rule["name"] | "(no name)");
    {
      char detail[128];
      snprintf(detail, sizeof(detail), "\"idx\":%d,\"id\":\"%s\",\"name\":\"%s\"",
               matchIdx, rule["id"] | "", rule["name"] | "");
      sdRuleLoggerWrite("match", detail);
    }
    applyMatchedRule(rule, payload, plen);
    // Only dedupe after a successful apply (setOverride). Failed/hung applies must be
    // eligible to retry on the next advert.
    if (currentOverride == BLE_EFFECT) {
      rememberMbEffect(payload, plen);
    }
    return;
  }

  // Infrastructure noise (wake pings / wand idle) — don't spam unmatched log or default preset
  bool infraNoise = isInfraOrReplyKind(pkt.kind) ||
                    (plen >= 1 && payload[0] == 0xCC) ||
                    (plen >= 2 && payload[0] == 0x0F && payload[1] == 0x11);
  if (infraNoise) {
    sdRuleLoggerWrite("observe", "\"kind\":\"infra\"");
    return;
  }

  // No rule matched
  Serial.printf("[Rule] no match len=%u rssi=%d\n", (unsigned)plen, rssi);
  {
    char detail[64];
    snprintf(detail, sizeof(detail), "\"len\":%u,\"rssi\":%d", (unsigned)plen, rssi);
    sdRuleLoggerWrite("no_match", detail);
  }
  if (isE9FamilyPayload(payload, plen)) {
    notifyMbUnmatched(payload, plen);
  }

  if (bleDefaultPresetId.length() > 0) {
    bool wand = looksLikeWandPayload(payload, plen);
    if (wand && !starlightEnabled) return;
    if (!wand && !magicBandEnabled) return;
    if (!canTakeOverride(BLE_EFFECT)) return;
    lastMatchedRuleWasWand = wand;
    saveWledStateForOverride();
    if (applyPreset(bleDefaultPresetId)) {
      setOverride(BLE_EFFECT);
      touchOverrideIdleTimer(BLE_EFFECT);
      rememberMbEffect(payload, plen);
      Serial.printf("[Rule] defaultPresetId=%s\n", bleDefaultPresetId.c_str());
    }
    return;
  }

}

void handleDisneyPayload(const uint8_t* payload, size_t plen) {
  ParsedDisneyPacket pkt = decodeDisneyPayload(payload, plen, millis());
  applyParsedDisneyPacket(pkt);
}

void handleWandCast(const uint8_t* payload, size_t plen) {
  ParsedDisneyPacket pkt = decodeDisneyPayload(payload, plen, millis());
  applyParsedDisneyPacket(pkt);
}

void handleLegacyCf9bCast(const uint8_t* payload, size_t plen) {
  ParsedDisneyPacket pkt = decodeDisneyPayload(payload, plen, millis());
  applyParsedDisneyPacket(pkt);
}

void handleE1E2Payload(const uint8_t* payload, size_t plen) {
  ParsedDisneyPacket pkt = decodeDisneyPayload(payload, plen, millis());
  applyParsedDisneyPacket(pkt);
}

void handleShowPayload(const uint8_t* payload, size_t plen) {
  ParsedDisneyPacket pkt = decodeDisneyPayload(payload, plen, millis());
  applyParsedDisneyPacket(pkt);
}
