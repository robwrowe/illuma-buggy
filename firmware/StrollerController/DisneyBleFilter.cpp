#include "DisneyBleFilter.h"
#include "Globals.h"
#include "Config.h"

void disneyPayload(const uint8_t* data, size_t len, const uint8_t*& payload, size_t& plen) {
  if (len >= 2 && data[0] == 0x83 && data[1] == 0x01) {
    payload = data + 2;
    plen = len - 2;
  } else {
    payload = data;
    plen = len;
  }
}

static const uint8_t* tlvBody(const uint8_t* p, size_t pl, size_t& bodyLen) {
  bodyLen = pl;
  if (pl >= 2 && isMbEnvelopeByte(p[0]) && p[1] == 0x00) {
    bodyLen = pl - 2;
    return p + 2;
  }
  return p;
}

static bool tlvHasTag(const uint8_t* p, size_t pl, uint8_t tag) {
  size_t n = 0;
  const uint8_t* body = tlvBody(p, pl, n);
  size_t i = 0;
  while (i + 1 < n) {
    uint8_t t = body[i];
    uint8_t len = body[i + 1] & 0x1F;
    if (t == tag) return true;
    if (i + 2 + len > n) break;
    i += 2 + len;
  }
  return n >= 1 && body[0] == tag;
}

bool isDisneyMfr(const uint8_t* data, size_t len) {
  const uint8_t* p;
  size_t pl;
  disneyPayload(data, len, p, pl);

  if (isWandCast(p, pl) || isLegacyCf9bCast(p, pl) || isWandIdleBeacon(p, pl)) return true;
  if (pl >= 1 && p[0] == 0xCC) return true;
  if (pl >= 4 && isMbEnvelopeByte(p[0]) && p[1] == 0x00) return true;

  if (len >= 2 && data[0] == 0x83 && data[1] == 0x01 && pl >= 2) return true;

  if (pl >= 2 && (p[0] == 0xE9 || p[0] == 0xCD)) return true;
  if (pl >= 1 && (p[0] == 0xC0 || p[0] == 0xC1 || p[0] == 0xC3 || p[0] == 0xC4 || p[0] == 0xC5)) return true;
  if (pl >= 1 && (p[0] == 0xE4 || p[0] == 0xE5 || p[0] == 0xE6)) return true;
  return false;
}

bool isWandCast(const uint8_t* payload, size_t plen) {
  return plen == WAND_CAST_LEN && memcmp(payload, WAND_CAST_SIG, 6) == 0;
}

bool isWandIdleBeacon(const uint8_t* payload, size_t plen) {
  return plen >= 4 && payload[0] == 0x0F && payload[1] == 0x11;
}

bool isLegacyCf9bCast(const uint8_t* payload, size_t plen) {
  return plen >= 8 && payload[0] == 0xCF && payload[1] == 0x9B;
}

const char* classifyScanPacket(const uint8_t* data, size_t len) {
  const uint8_t* p;
  size_t pl;
  disneyPayload(data, len, p, pl);
  if (isWandCast(p, pl)) return "WAND-CAST";
  if (isLegacyCf9bCast(p, pl)) return "WAND-CF9B";
  if (isWandIdleBeacon(p, pl)) return "WAND-IDLE";
  if (tlvHasTag(p, pl, 0xE9) || (pl >= 2 && p[0] == 0xE9)) return "MB+";
  if (tlvHasTag(p, pl, 0xCC) || (pl >= 1 && p[0] == 0xCC)) return "PING";
  if (tlvHasTag(p, pl, 0xC0) || (pl >= 1 && p[0] == 0xC0)) return "C0";
  if (tlvHasTag(p, pl, 0xC4) || (pl >= 1 && p[0] == 0xC4)) return "C4";
  if (tlvHasTag(p, pl, 0xC3) || (pl >= 1 && p[0] == 0xC3)) return "C3";
  if (tlvHasTag(p, pl, 0xC5) || (pl >= 1 && p[0] == 0xC5)) return "C5";
  if (tlvHasTag(p, pl, 0xC1) || (pl >= 1 && p[0] == 0xC1)) return "C1";
  if (tlvHasTag(p, pl, 0xE4) || (pl >= 1 && p[0] == 0xE4)) return "E4";
  if (tlvHasTag(p, pl, 0xE5) || (pl >= 1 && p[0] == 0xE5)) return "E5";
  if (tlvHasTag(p, pl, 0xE6) || (pl >= 1 && p[0] == 0xE6)) return "E6";
  if (pl >= 2 && isMbEnvelopeByte(p[0]) && p[1] == 0x00) return "MARKER";
  return "DISNEY";
}

bool scanDedupIsNew(const uint8_t* data, size_t len) {
  size_t cmpLen = len < 48 ? len : 48;
  bool same = (cmpLen == lastLogLen && memcmp(data, lastLogBytes, cmpLen) == 0);
  if (same) {
    scanRepeatCount++;
    return false;
  }
  if (scanRepeatCount > 0) scanRepeatCount = 0;
  memcpy(lastLogBytes, data, cmpLen);
  lastLogLen = cmpLen;
  return true;
}

String mfrToHex(const uint8_t* data, size_t len) {
  String hex = "";
  for (size_t i = 0; i < len && i < 32; i++) {
    if (data[i] < 0x10) hex += "0";
    hex += String(data[i], HEX);
  }
  return hex;
}

String mfrToHexFull(const uint8_t* data, size_t len, size_t maxLen) {
  String hex = "";
  size_t n = len < maxLen ? len : maxLen;
  for (size_t i = 0; i < n; i++) {
    if (data[i] < 0x10) hex += "0";
    hex += String(data[i], HEX);
  }
  if (len > maxLen) hex += "…";
  return hex;
}
