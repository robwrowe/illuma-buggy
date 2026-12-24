#include "MbPacketDecode.h"
#include "DisneyBleFilter.h"
#include <Arduino.h>
#include <string.h>

uint8_t decodeE905MaskByte(const uint8_t* payload) {
  uint8_t b6 = payload[6];
  if (b6 != 0x0E && b6 != 0x0F) return b6;
  return (payload[7] >> 5) & 0x07;
}

uint8_t decodeE905Palette(const uint8_t* payload) {
  return payload[7] & 0x1F;
}

bool e90cIsPaletteSubMode(const uint8_t* payload, size_t plen) {
  if (plen < 12) return false;
  if (payload[6] != 0x0F) return false;
  for (int i = 7; i <= 11; i++) {
    if (((payload[i] >> 5) & 0x07) != 0x05) return false;
  }
  return true;
}

bool e909UsesPatternSlots(const uint8_t* payload) {
  for (int i = 7; i <= 11; i++) {
    if ((payload[i] & 0xE0) != 0xA0) return true;
  }
  return false;
}

uint8_t scale6To8(uint8_t v) {
  v &= 0x3F;
  return (uint8_t)((v << 2) | (v >> 4));
}

static uint8_t scale7To8(uint8_t v) {
  if (v == 0xF6) return 0;
  uint16_t n = (uint16_t)(v & 0x7F) * 2;
  return n > 255 ? 255 : (uint8_t)n;
}

static void copyRaw(ParsedDisneyPacket& pkt, const uint8_t* payload, size_t plen) {
  if (!payload || plen == 0) return;
  size_t n = plen < PARSED_PACKET_RAW_MAX ? plen : PARSED_PACKET_RAW_MAX;
  memcpy(pkt.rawPayload, payload, n);
  pkt.rawLen = (uint8_t)n;
}

static void markUndecodable(ParsedDisneyPacket& pkt, const uint8_t* payload, size_t plen) {
  copyRaw(pkt, payload, plen);
  pkt.hasRawFallback = 1;
}

static ParsedDisneyPacket makeBase(unsigned long capturedAtMs) {
  ParsedDisneyPacket pkt = {};
  pkt.kind = DisneyPacketKind::UNKNOWN;
  pkt.capturedAtMs = (uint32_t)capturedAtMs;
  return pkt;
}

struct TlvView {
  const uint8_t* body;
  size_t bodyLen;
  uint8_t marker;
  bool hasMarker;
};

static TlvView tlvView(const uint8_t* payload, size_t plen) {
  TlvView v = { payload, plen, 0, false };
  if (plen >= 2 && isMbEnvelopeByte(payload[0]) && payload[1] == 0x00) {
    v.body = payload + 2;
    v.bodyLen = plen - 2;
    v.marker = payload[0];
    v.hasMarker = true;
  }
  return v;
}

static bool findTag(const TlvView& v, uint8_t tag, const uint8_t*& recBody, uint8_t& recLen) {
  size_t i = 0;
  while (i + 1 < v.bodyLen) {
    uint8_t t = v.body[i];
    uint8_t len = v.body[i + 1] & 0x1F;
    if (i + 2 + len > v.bodyLen) return false;
    if (t == tag) {
      recBody = v.body + i + 2;
      recLen = len;
      return true;
    }
    i += 2 + len;
  }
  return false;
}

static void decodeE9Program(ParsedDisneyPacket& pkt, const uint8_t* rec, uint8_t recLen,
                            const uint8_t* payload, size_t plen) {
  pkt.opcode = (uint16_t)((0xE9 << 8) | recLen);
  copyRaw(pkt, payload, plen);
  if (recLen < 2) {
    pkt.hasRawFallback = 1;
    pkt.kind = DisneyPacketKind::E9_UNCLASSIFIED;
    return;
  }
  const uint8_t* prog = rec + 2;
  uint8_t progLen = (uint8_t)(recLen - 2);
  if (progLen == 0) {
    pkt.hasRawFallback = 1;
    pkt.kind = DisneyPacketKind::E9_UNCLASSIFIED;
    return;
  }

  uint8_t op = prog[0];
  if (op == 0x0E && progLen >= 2) {
    pkt.kind = DisneyPacketKind::E905_SINGLE;
    pkt.maskByte = (prog[1] >> 5) & 0x07;
    pkt.palettes[0] = prog[1] & 0x1F;
    pkt.paletteCount = 1;
    return;
  }
  if (op == 0x0F && progLen >= 2) {
    uint8_t countBits = (prog[1] >> 5) & 0x07;
    if (countBits >= 1 && countBits <= 5 && progLen >= (uint8_t)(1 + countBits)) {
      pkt.palettes[0] = prog[1] & 0x1F;
      for (uint8_t i = 1; i < countBits; i++) pkt.palettes[i] = prog[1 + i] & 0x1F;
      pkt.paletteCount = countBits;
      if (countBits == 1) pkt.kind = DisneyPacketKind::E905_SINGLE;
      else if (countBits == 2) pkt.kind = DisneyPacketKind::E906_DUAL;
      else pkt.kind = DisneyPacketKind::E909_FIVE_PALETTE;
      return;
    }
  }
  if (op == 0xD2 && progLen >= 5 && prog[1] == 0x55) {
    pkt.kind = DisneyPacketKind::E908_RGB;
    pkt.palettes[0] = scale7To8(prog[2]);
    pkt.palettes[1] = scale7To8(prog[3]);
    pkt.palettes[2] = scale7To8(prog[4]);
    pkt.paletteCount = 3;
    return;
  }
  if (op == 0x77 && progLen >= 18 && prog[1] == 0xDE && prog[2] == 0x55) {
    pkt.kind = DisneyPacketKind::E908_RGB;
    pkt.palettes[0] = scale7To8(prog[3]);
    pkt.palettes[1] = scale7To8(prog[4]);
    pkt.palettes[2] = scale7To8(prog[5]);
    pkt.paletteCount = 3;
    return;
  }
  if (op == 0x48 && progLen >= 2) {
    pkt.kind = DisneyPacketKind::E90E_FLASH;
    return;
  }
  if (op == 0x24) {
    pkt.kind = DisneyPacketKind::E905_SINGLE;
    pkt.palettes[0] = 0x1D;
    pkt.paletteCount = 1;
    return;
  }
  for (uint8_t i = 0; i + 10 < progLen; i++) {
    if (prog[i] == 0xD2 && prog[i + 1] == 0x55 && prog[i + 5] == 0xD2 && prog[i + 6] == 0x58) {
      pkt.kind = DisneyPacketKind::E908_RGB;
      pkt.palettes[0] = scale7To8(prog[i + 2]);
      pkt.palettes[1] = scale7To8(prog[i + 3]);
      pkt.palettes[2] = scale7To8(prog[i + 4]);
      pkt.paletteCount = 3;
      return;
    }
  }

  pkt.hasRawFallback = 1;
  pkt.kind = DisneyPacketKind::E9_UNCLASSIFIED;
}

ParsedDisneyPacket decodeDisneyPayload(const uint8_t* payload, size_t plen, unsigned long capturedAtMs) {
  ParsedDisneyPacket pkt = makeBase(capturedAtMs);
  if (!payload || plen == 0) return pkt;

  if (isWandCast(payload, plen)) {
    pkt.kind = DisneyPacketKind::WAND_CAST;
    pkt.palettes[0] = payload[12] & 0x1F;
    pkt.paletteCount = 1;
    copyRaw(pkt, payload, plen);
    return pkt;
  }

  if (isLegacyCf9bCast(payload, plen)) {
    pkt.kind = DisneyPacketKind::WAND_CF9B_LEGACY;
    pkt.palettes[0] = payload[plen - 1] & 0x1F;
    pkt.paletteCount = 1;
    copyRaw(pkt, payload, plen);
    return pkt;
  }

  if (isWandIdleBeacon(payload, plen)) {
    copyRaw(pkt, payload, plen);
    return pkt;
  }

  TlvView view = tlvView(payload, plen);
  const uint8_t* rec = nullptr;
  uint8_t recLen = 0;

  if (findTag(view, 0xE9, rec, recLen) || (plen >= 2 && payload[0] == 0xE9)) {
    if (!rec && plen >= 2 && payload[0] == 0xE9) {
      rec = payload + 2;
      recLen = payload[1] & 0x1F;
      if ((size_t)recLen + 2 > plen) recLen = (uint8_t)(plen - 2);
    }
    decodeE9Program(pkt, rec, recLen, payload, plen);
    return pkt;
  }

  if (findTag(view, 0xCC, rec, recLen) || (view.bodyLen >= 1 && view.body[0] == 0xCC) ||
      (plen >= 1 && payload[0] == 0xCC)) {
    pkt.kind = DisneyPacketKind::CC_WAKE;
    copyRaw(pkt, payload, plen);
    return pkt;
  }

  if (findTag(view, 0xC0, rec, recLen) || (plen >= 1 && payload[0] == 0xC0)) {
    pkt.kind = DisneyPacketKind::C0_BAND_REPLY;
    pkt.opcode = 0xC000 | (recLen);
    markUndecodable(pkt, payload, plen);
    return pkt;
  }

  if (findTag(view, 0xC4, rec, recLen) || (plen >= 1 && payload[0] == 0xC4)) {
    pkt.kind = DisneyPacketKind::C4_EXPERIENCE;
    pkt.opcode = (plen >= 2) ? (((uint16_t)payload[0] << 8) | payload[1])
                              : ((uint16_t)0xC4 << 8);
    markUndecodable(pkt, payload, plen);
    return pkt;
  }

  if (findTag(view, 0xC3, rec, recLen) || (plen >= 1 && payload[0] == 0xC3)) {
    pkt.kind = DisneyPacketKind::C3_EXPERIENCE;
    markUndecodable(pkt, payload, plen);
    return pkt;
  }
  if (findTag(view, 0xC5, rec, recLen) || (plen >= 1 && payload[0] == 0xC5)) {
    pkt.kind = DisneyPacketKind::C5_EXPERIENCE;
    markUndecodable(pkt, payload, plen);
    return pkt;
  }
  if (findTag(view, 0xC1, rec, recLen) || (plen >= 1 && payload[0] == 0xC1)) {
    pkt.kind = DisneyPacketKind::C1_FILTER;
    markUndecodable(pkt, payload, plen);
    return pkt;
  }
  if (findTag(view, 0xE4, rec, recLen) || (plen >= 1 && payload[0] == 0xE4)) {
    pkt.kind = DisneyPacketKind::E4_FILTER;
    markUndecodable(pkt, payload, plen);
    return pkt;
  }
  if (findTag(view, 0xE5, rec, recLen) || (plen >= 1 && payload[0] == 0xE5)) {
    pkt.kind = DisneyPacketKind::E5_FILTER;
    markUndecodable(pkt, payload, plen);
    return pkt;
  }
  if (findTag(view, 0xE6, rec, recLen) || (plen >= 1 && payload[0] == 0xE6)) {
    pkt.kind = DisneyPacketKind::E6_PARTY;
    markUndecodable(pkt, payload, plen);
    return pkt;
  }

  if (plen >= 2 && payload[0] == 0xCD) {
    pkt.opcode = ((uint16_t)payload[0] << 8) | payload[1];
    markUndecodable(pkt, payload, plen);
    pkt.kind = DisneyPacketKind::E9_UNCLASSIFIED;
    return pkt;
  }

  copyRaw(pkt, payload, plen);
  return pkt;
}
