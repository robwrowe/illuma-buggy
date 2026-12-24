export function mbVibByte(vibration = 0) {
  return (0xB0 | (vibration & 0x0F)) & 0xFF;
}

export function mbFiveSlotByte(paletteIdx) {
  return (0xA0 | (paletteIdx & 0x1F)) & 0xFF;
}

export function mbColorByte(paletteIdx, patternNibble) {
  return ((patternNibble << 5) | (paletteIdx & 0x1F)) & 0xFF;
}

/** Decode E905-style mask (top 3 bits) + palette (bottom 5 bits) from one byte. */
export function decodeMbColorMaskByte(byte) {
  const b = Number(byte) & 0xff;
  return { mask: (b >> 5) & 0x07, palette: b & 0x1F };
}

/** Encode E905-style mask + palette into one byte. */
export function encodeMbColorMaskByte(paletteIdx, mask = 0) {
  return mbColorByte(paletteIdx & 0x1f, mask & 0x07);
}

/** Decode E908-style 6-bit color channel (bits[6:1]) → 0–63. */
export function decodeMb6BitChannel(byte) {
  return (Number(byte) >> 1) & 0x3f;
}

/** Full decode: 6-bit channel plus the two spare bits outside the pack. */
export function decodeMb6BitChannelFields(byte) {
  const b = Number(byte) & 0xff;
  return {
    ch: (b >> 1) & 0x3f,
    bit0: !!(b & 0x01),
    bit7: !!(b & 0x80),
  };
}

/**
 * Encode 0–63 into E908 packed form `(ch & 0x3F) << 1`.
 * Optional `bit0` / `bit7` set the spare bits that are not part of the 6-bit color.
 */
export function encodeMb6BitChannel(ch0to63, extras: any = {}) {
  let v = ((Number(ch0to63) & 0x3f) << 1) & 0xfe;
  if (extras.bit0) v |= 0x01;
  if (extras.bit7) v |= 0x80;
  return v & 0xff;
}

export function buildMbSingle(paletteIdx, mask = 0, timing = 0x09, vibration = 0, marker = 0xE0) {
  const maskBits = mask === 1 ? 0x20 : mask === 2 ? 0x40 : mask === 3 ? 0x60 : mask === 4 ? 0x80 : 0xE0;
  const program = [0x0E, ((maskBits & 0xE0) | (paletteIdx & 0x1F)) & 0xFF];
  if (vibration) program.push(mbVibByte(vibration));
  return [marker & 0xff, 0x00, 0xE9, 2 + program.length, 0x00, timing & 0xff, ...program];
}

export function buildMbDual(innerIdx, outerIdx, timing = 0x09, vibration = 0, marker = 0xE0) {
  const program = [0x0F, (0x40 | (innerIdx & 0x1F)) & 0xFF, (0xE0 | (outerIdx & 0x1F)) & 0xFF];
  if (vibration) program.push(mbVibByte(vibration));
  return [marker & 0xff, 0x00, 0xE9, 2 + program.length, 0x00, timing & 0xff, ...program];
}

export function buildMbRgb(red, green, blue, timing = 0x09, vibration = 0, marker = 0xE0) {
  const clamp7 = (n) => Math.max(0, Math.min(0x7F, Number(n) || 0));
  const program = [0xD2, 0x55, clamp7(red), clamp7(green), clamp7(blue)];
  if (vibration) program.push(mbVibByte(vibration));
  return [marker & 0xff, 0x00, 0xE9, 2 + program.length, 0x00, timing & 0xff, ...program];
}

export function buildMbFive(tl, bl, br, tr, center, timing = 0x09, vibration = 0, patternNibble = null, marker = 0xE0) {
  const slot = (pal) => (patternNibble == null
    ? ((0xE0 | (pal & 0x1F)) & 0xFF)
    : mbColorByte(pal, patternNibble));
  const program = [
    0x0F,
    (0xA0 | (center & 0x1F)) & 0xFF,
    slot(tr),
    slot(br),
    slot(bl),
    slot(tl),
  ];
  if (vibration) program.push(mbVibByte(vibration));
  return [marker & 0xff, 0x00, 0xE9, 2 + program.length, 0x00, timing & 0xff, ...program];
}

export function buildMbPing() {
  return [0xCC, 0x03, 0x00, 0x00, 0x00];
}

export function buildMbBenchWake(marker = 0xE0) {
  return [marker & 0xff, 0x00, 0xCC, 0x05, 0x01, 0x01, 0x00, 0xA6, 0x00];
}
