import { disneyPayload, e9ShowProgram, hexToBytes } from './e9Decode';
import { wrapShowPacket } from './mbShowProgram';
import { bandGroupForUnit, findBandColorSplit } from './mbBandGroups';
import { DIRECT_SHOW_MAPPING } from './mbDirectShowTable';
import { DEFAULT_MB_WLED_COLORS } from './mbConstants';
import type { ShowWledFireMode } from './showWledFire';

const OFF = '#000000';
const LED_COUNT = 5;

function paletteHex(colors: string[] | null | undefined, index: number) {
  const pal = index & 0x1f;
  if (pal === 0x1d) return OFF;
  const hex = Array.isArray(colors) && colors[pal] ? colors[pal] : DEFAULT_MB_WLED_COLORS[pal];
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : OFF;
}

function rgb7Hex(r: number, g: number, b: number) {
  const scale = (n: number) => {
    const v = n === 0xf6 ? 0 : n & 0x7f;
    return Math.round((v * 255) / 127);
  };
  return `#${[scale(r), scale(g), scale(b)].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function payloadBytes(hexOrBytes) {
  const raw = typeof hexOrBytes === 'string' ? hexToBytes(hexOrBytes) : Array.from(hexOrBytes || []);
  const bytes = disneyPayload(raw);
  if (!bytes.length) return [];
  if (e9ShowProgram(bytes)) return bytes;
  return wrapShowPacket({
    marker: 0xe0,
    cc: 'off',
    target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
    v0: 0,
    v1: 0,
    program: bytes,
  });
}

function fiveCount(byte: number) {
  const count = (byte >> 5) & 0x07;
  return count >= 1 && count <= 5 ? count : 0;
}

function applyMask(leds: string[], maskBits: number, hex: string) {
  if (maskBits === 0xe0 || maskBits === 0x00 || maskBits === 0xa0) {
    return [hex, hex, hex, hex, hex];
  }
  const next = [...leds];
  if (maskBits === 0x20) next[1] = hex;
  else if (maskBits === 0x40) next[2] = hex;
  else if (maskBits === 0x60) next[3] = hex;
  else if (maskBits === 0x80) next[4] = hex;
  else return [hex, hex, hex, hex, hex];
  return next;
}

function applyFivePalette(leds: string[], bytes: number[], colors: string[] | null | undefined) {
  const count = fiveCount(bytes[0] ?? 0);
  if (!count) return leds;
  const next = [...leds];
  const pals = [];
  for (let n = 0; n < count; n += 1) pals.push((bytes[n] ?? 0) & 0x1f);
  while (pals.length < LED_COUNT) pals.push(pals[pals.length - 1] ?? 0x1d);
  if (count === 2) {
    const ring = paletteHex(colors, pals[1]);
    return [paletteHex(colors, pals[0]), ring, ring, ring, ring];
  }
  for (let n = 0; n < LED_COUNT; n += 1) next[n] = paletteHex(colors, pals[n]);
  return next;
}

function readFivePalette(prog: number[], i: number) {
  const count = fiveCount(prog[i] ?? 0);
  if (!count || i + count > prog.length) return null;
  return { count, bytes: prog.slice(i, i + count), next: i + count };
}

/** Snapshot the five MagicBand LEDs this show program would paint. */
export function fiveMagicBandLeds(program: number[], colors?: string[] | null, bandUnit = 0) {
  const prog = (program || []).map((b) => b & 0xff);
  const split = findBandColorSplit(prog);
  const chosen = bandGroupForUnit(split, bandUnit);
  if (chosen) {
    const hex = chosen.hex.toUpperCase();
    return [hex, hex, hex, hex, hex];
  }

  let leds = [OFF, OFF, OFF, OFF, OFF];
  let i = 0;
  while (i < prog.length) {
    if (prog[i] === 0x0e && prog[i + 1] != null) {
      if (prog[i + 1] === 0xfd) leds = [OFF, OFF, OFF, OFF, OFF];
      else leds = applyMask(leds, prog[i + 1] & 0xe0, paletteHex(colors, prog[i + 1]));
      i += 2;
      continue;
    }
    if (prog[i] === 0x0f) {
      const block = readFivePalette(prog, i + 1);
      if (block) {
        leds = applyFivePalette(leds, block.bytes, colors);
        i = block.next;
        continue;
      }
    }
    if (prog[i] === 0x77 && prog[i + 1] === 0xde && prog[i + 2] === 0x55 && prog[i + 17] != null) {
      leds = [0, 1, 2, 3, 4].map((n) => rgb7Hex(prog[i + 3 + n * 3], prog[i + 4 + n * 3], prog[i + 5 + n * 3]));
      i += 18;
      continue;
    }
    if (prog[i] === 0xd2 && prog[i + 1] === 0x55 && prog[i + 4] != null) {
      const hex = rgb7Hex(prog[i + 2], prog[i + 3], prog[i + 4]);
      leds = [hex, hex, hex, hex, hex];
      i += 5;
      continue;
    }
    if (prog[i] === 0xd5 && prog[i + 1] === 0x55 && prog[i + 7] != null) {
      const centre = rgb7Hex(prog[i + 2], prog[i + 3], prog[i + 4]);
      const ring = rgb7Hex(prog[i + 5], prog[i + 6], prog[i + 7]);
      leds = [centre, ring, ring, ring, ring];
      i += prog[i + 8] === 0x78 ? 9 : 8;
      continue;
    }
    if (prog[i] === 0xd2 && prog[i + 1] === 0x0f) {
      const block = readFivePalette(prog, i + 2);
      if (block) {
        leds = applyFivePalette(leds, block.bytes, colors);
        i = block.next;
        continue;
      }
    }
    if (prog[i] >= 0x48 && prog[i] <= 0x4b && prog[i + 1] != null) {
      const after = i + ((prog[i] & 2) ? 3 : 2);
      const block = readFivePalette(prog, after);
      if (block) {
        leds = applyFivePalette(leds, block.bytes, colors);
        i = block.next;
        continue;
      }
      i = after;
      continue;
    }
    if (prog[i] === 0x29 && prog[i + 1] != null) {
      const pals = [];
      const end = Math.min(prog.length, i + 2 + (prog[i + 1] & 0x0f));
      for (let at = i + 2; at + 1 < end; at += 1) {
        if (prog[at] !== 0x0e && prog[at] !== 0x0f) continue;
        pals.push(prog[at + 1] & 0x1f);
        at += 1;
      }
      if (pals.length) {
        const a = paletteHex(colors, pals[0]);
        const b = paletteHex(colors, pals[1] ?? pals[0]);
        leds = [a, b, a, b, a];
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return leds;
}

function mappingColors(mode: ShowWledFireMode, mapping) {
  if (mode === 'direct') return DIRECT_SHOW_MAPPING.colors;
  return mapping?.colors || DEFAULT_MB_WLED_COLORS;
}

export function previewShowCommand(hex, mode: ShowWledFireMode, mapping, bandUnit = 0) {
  try {
    const bytes = payloadBytes(hex);
    const program = e9ShowProgram(bytes);
    if (!program?.length) return { leds: [OFF, OFF, OFF, OFF, OFF] };
    return { leds: fiveMagicBandLeds(program, mappingColors(mode, mapping), bandUnit) };
  } catch {
    return { leds: [OFF, OFF, OFF, OFF, OFF] };
  }
}

export const MB_LED_OFF = OFF;
export const MB_LED_COUNT = LED_COUNT;
