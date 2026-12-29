#include "MbBandGroups.h"
#include "ColorPalette.h"
#include <Arduino.h>
#include <string.h>
#include <stdlib.h>

struct GradStop {
  uint8_t from;
  uint8_t pal;
};

struct GradTable {
  uint8_t id;
  uint8_t count;
  GradStop stops[10];
};

// Palette indices match the firmware colour names in the gradient findings.
static const GradTable kGradients[] = {
  { 0x80, 7, { {0, 0x15}, {38, 0x14}, {74, 0x12}, {110, 0x19}, {148, 0x17}, {184, 0x04}, {220, 0x08} } },
  { 0x81, 4, { {0, 0x0a}, {64, 0x05}, {128, 0x06}, {192, 0x0e} } },
  { 0x82, 3, { {0, 0x04}, {86, 0x02}, {172, 0x14} } },
  { 0x83, 10, { {0, 0x15}, {26, 0x1d}, {51, 0x0d}, {77, 0x1d}, {102, 0x04}, {128, 0x1d}, {154, 0x19}, {179, 0x1d}, {205, 0x14}, {230, 0x1d} } },
  { 0x84, 4, { {0, 0x0f}, {64, 0x13}, {128, 0x10}, {192, 0x11} } },
  { 0x85, 7, { {0, 0x15}, {38, 0x14}, {74, 0x12}, {110, 0x19}, {148, 0x16}, {184, 0x04}, {220, 0x0d} } },
  { 0x86, 3, { {0, 0x15}, {86, 0x1c}, {172, 0x04} } },
  { 0x87, 3, { {0, 0x19}, {86, 0x1c}, {172, 0x15} } },
  { 0x88, 2, { {0, 0x0c}, {128, 0x17} } },
  { 0x89, 4, { {0, 0x08}, {64, 0x07}, {128, 0x06}, {192, 0x05} } },
  { 0x8A, 3, { {0, 0x14}, {86, 0x0d}, {172, 0x15} } },
  { 0x8B, 3, { {0, 0x15}, {86, 0x16}, {172, 0x12} } },
  { 0x8C, 3, { {0, 0x15}, {64, 0x04}, {128, 0x1d} } },
  { 0x8D, 3, { {0, 0x1c}, {64, 0x16}, {128, 0x1d} } },
  { 0x8E, 3, { {0, 0x0d}, {64, 0x15}, {128, 0x1d} } },
  { 0x8F, 3, { {0, 0x14}, {86, 0x04}, {172, 0x0d} } },
  { 0x90, 3, { {0, 0x15}, {86, 0x19}, {172, 0x04} } },
  { 0x91, 3, { {0, 0x0d}, {86, 0x16}, {172, 0x04} } },
  { 0x92, 3, { {0, 0x0d}, {86, 0x12}, {172, 0x15} } },
  { 0x93, 3, { {0, 0x0d}, {86, 0x14}, {172, 0x12} } },
  { 0x94, 3, { {0, 0x0d}, {86, 0x06}, {172, 0x13} } },
  { 0x95, 3, { {0, 0x0e}, {86, 0x03}, {172, 0x14} } },
  { 0x96, 3, { {0, 0x12}, {86, 0x14}, {172, 0x08} } },
  { 0x97, 3, { {0, 0x03}, {86, 0x16}, {172, 0x06} } },
  { 0x98, 3, { {0, 0x08}, {86, 0x0d}, {172, 0x04} } },
  { 0x99, 3, { {0, 0x16}, {86, 0x19}, {172, 0x04} } },
  { 0x9A, 3, { {0, 0x04}, {86, 0x01}, {172, 0x06} } },
  { 0x9B, 2, { {0, 0x14}, {128, 0x0d} } },
  { 0x9C, 2, { {0, 0x0e}, {128, 0x12} } },
  { 0x9D, 2, { {0, 0x0d}, {128, 0x12} } },
  { 0x9E, 2, { {0, 0x14}, {128, 0x04} } },
  { 0x9F, 2, { {0, 0x15}, {128, 0x0d} } },
  { 0xA0, 2, { {0, 0x04}, {128, 0x16} } },
  { 0xA1, 2, { {0, 0x08}, {128, 0x15} } },
  { 0xA2, 2, { {0, 0x0d}, {128, 0x03} } },
  { 0xA3, 2, { {0, 0x17}, {128, 0x08} } },
};

static int instructionLength(const uint8_t* p, size_t plen, size_t i) {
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

static bool e9Program(const uint8_t* payload, size_t plen, const uint8_t*& prog, size_t& progLen) {
  prog = nullptr;
  progLen = 0;
  if (!payload || plen < 4) return false;
  size_t i = 0;
  if (plen >= 2 && payload[0] >= 0xe0 && payload[0] <= 0xe3 && payload[1] == 0x00) i = 2;
  while (i + 1 < plen) {
    const uint8_t tag = payload[i];
    const size_t len = payload[i + 1] & 0x1f;
    const size_t end = i + 2 + len;
    if (end > plen) break;
    if (tag == 0xe9 && len >= 2) {
      prog = payload + i + 4;
      progLen = len - 2;
      return true;
    }
    i = end;
  }
  return false;
}

static uint8_t gradientPal(uint8_t tableId, uint8_t pos) {
  for (const GradTable& t : kGradients) {
    if (t.id != tableId) continue;
    uint8_t pal = t.stops[0].pal;
    for (uint8_t i = 0; i < t.count; i++) {
      if (pos >= t.stops[i].from) pal = t.stops[i].pal;
    }
    return pal;
  }
  return 0x1d;
}

static uint8_t conditionThreshold(uint8_t v) {
  return v < 0x80 ? (uint8_t)(v * 2) : v;
}

static bool isKnownGradient(uint8_t tableId) {
  for (const GradTable& t : kGradients) {
    if (t.id == tableId) return true;
  }
  return false;
}

static bool colorForUnit(const uint8_t* prog, size_t progLen, uint8_t unit, uint8_t& pal,
                         bool knownOnly) {
  uint8_t last0e = 0xff;
  bool have0e = false;
  uint8_t gradTable = 0xff;
  bool posFromUnit = false;
  size_t i = 0;
  while (i < progLen) {
    const int n = instructionLength(prog, progLen, i);
    const size_t take = (n <= 0 || i + (size_t)n > progLen) ? (progLen - i) : (size_t)n;
    const uint8_t o = prog[i];
    if (o == 0x0e && take >= 2 && prog[i + 1] != 0xfd) {
      last0e = prog[i + 1] & 0x1f;
      have0e = true;
    } else if (o == 0x89 && take >= 3 && prog[i + 1] == 0x83 && have0e) {
      const uint8_t threshold = conditionThreshold(prog[i + 2]);
      const uint8_t stopPal = last0e;
      uint8_t continuePal = stopPal;
      size_t j = i + take;
      while (j < progLen) {
        const int m = instructionLength(prog, progLen, j);
        const size_t t2 = (m <= 0 || j + (size_t)m > progLen) ? (progLen - j) : (size_t)m;
        if (prog[j] == 0x0e && t2 >= 2 && prog[j + 1] != 0xfd) {
          continuePal = prog[j + 1] & 0x1f;
          break;
        }
        if (m <= 0 || j + (size_t)m > progLen) break;
        j += (size_t)m;
      }
      pal = (unit < threshold) ? continuePal : stopPal;
      return true;
    } else if (o == 0xd0 && take >= 3 && prog[i + 1] == 0x0e) {
      gradTable = prog[i + 2];
    } else if (o == 0xd0 && take >= 3 && prog[i + 1] == 0x4d && prog[i + 2] == 0x83) {
      posFromUnit = true;
    }
    if (n <= 0 || i + (size_t)n > progLen) break;
    i += (size_t)n;
  }
  if (posFromUnit && gradTable != 0xff) {
    if (knownOnly && !isKnownGradient(gradTable)) return false;
    pal = gradientPal(gradTable, unit);
    return true;
  }
  return false;
}

static uint8_t unitForGroup(const uint8_t* prog, size_t progLen, uint8_t groupIndex) {
  uint8_t last0e = 0;
  bool have0e = false;
  uint8_t gradTable = 0xff;
  bool posFromUnit = false;
  size_t i = 0;
  while (i < progLen) {
    const int n = instructionLength(prog, progLen, i);
    const size_t take = (n <= 0 || i + (size_t)n > progLen) ? (progLen - i) : (size_t)n;
    const uint8_t o = prog[i];
    if (o == 0x0e && take >= 2 && prog[i + 1] != 0xfd) {
      last0e = prog[i + 1];
      have0e = true;
    } else if (o == 0x89 && take >= 3 && prog[i + 1] == 0x83 && have0e) {
      const uint8_t threshold = conditionThreshold(prog[i + 2]);
      (void)last0e;
      return groupIndex == 0 ? 0 : threshold;
    } else if (o == 0xd0 && take >= 3 && prog[i + 1] == 0x0e) {
      gradTable = prog[i + 2];
    } else if (o == 0xd0 && take >= 3 && prog[i + 1] == 0x4d && prog[i + 2] == 0x83) {
      posFromUnit = true;
    }
    if (n <= 0 || i + (size_t)n > progLen) break;
    i += (size_t)n;
  }
  if (posFromUnit && gradTable != 0xff) {
    for (const GradTable& t : kGradients) {
      if (t.id != gradTable) continue;
      const uint8_t idx = groupIndex < t.count ? groupIndex : 0;
      return t.stops[idx].from;
    }
  }
  return 0;
}

static bool resolveBandPal(const JsonObject& rule, const uint8_t* payload, size_t plen,
                           uint8_t unitNumber, bool knownOnly, uint8_t& pal) {
  JsonObject band = rule["bandGroup"].as<JsonObject>();
  const char* mode = band.isNull() ? "extract" : (band["mode"] | "extract");
  if (!mode[0] || strcmp(mode, "extract") == 0) return false;

  const uint8_t* prog = nullptr;
  size_t progLen = 0;
  if (!e9Program(payload, plen, prog, progLen) || !progLen) return false;

  uint8_t unit = unitNumber;
  if (strcmp(mode, "random") == 0) {
    unit = (uint8_t)random(0, 256);
  } else if (strcmp(mode, "fixed") == 0) {
    unit = unitForGroup(prog, progLen, (uint8_t)(band["group"] | 0));
  } else if (strcmp(mode, "unit") != 0) {
    return false;
  }

  return colorForUnit(prog, progLen, unit, pal, knownOnly);
}

bool resolveBandGroupPal(const JsonObject& rule, const uint8_t* payload, size_t plen,
                         uint8_t unitNumber, uint8_t& pal) {
  return resolveBandPal(rule, payload, plen, unitNumber, true, pal);
}

bool resolveBandGroupRgb(const JsonObject& rule, const uint8_t* payload, size_t plen,
                         uint8_t unitNumber, uint8_t& r, uint8_t& g, uint8_t& b) {
  uint8_t pal = 0;
  if (!resolveBandPal(rule, payload, plen, unitNumber, false, pal)) return false;
  paletteToRGBDirect(pal, r, g, b);
  return true;
}
