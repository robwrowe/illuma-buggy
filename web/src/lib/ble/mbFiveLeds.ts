import { disneyPayload, e9ShowProgram, e9ShowRecord, hexToBytes } from './e9Decode';
import { splitShowInstructions } from './mbInstructions';
import { wrapShowPacket } from './mbShowProgram';
import { findBandColorSplit, packetAudienceInfo } from './mbBandGroups';
import { DIRECT_SHOW_MAPPING } from './mbDirectShowTable';
import { DEFAULT_MB_WLED_COLORS } from './mbConstants';
import {
  customGradientColorsFromProgram,
  gradientTable,
  lookupGradientMap,
} from './mbGradients';
import { decodeShowTiming } from './mbTlv';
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

function applyMask(maskBits: number, hex: string) {
  if (maskBits === 0xe0 || maskBits === 0x00 || maskBits === 0xa0) {
    return [hex, hex, hex, hex, hex];
  }
  return [hex];
}

function applyFivePalette(bytes: number[], colors: string[] | null | undefined) {
  const count = fiveCount(bytes[0] ?? 0);
  if (!count) return [];
  const leds = [];
  for (let n = 0; n < count; n += 1) leds.push(paletteHex(colors, bytes[n] ?? 0));
  return leds;
}

function readFivePalette(prog: number[], i: number) {
  const count = fiveCount(prog[i] ?? 0);
  if (!count || i + count > prog.length) return null;
  return { count, bytes: prog.slice(i, i + count), next: i + count };
}

function formatDuration(durationMs: number | null) {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs <= 0) return '';
  const sec = durationMs / 1000;
  return `${sec >= 10 ? sec.toFixed(1) : sec.toFixed(1)} s`;
}

function timingFromPayload(bytes: number[]) {
  const rec = e9ShowRecord(bytes);
  if (!rec || rec.len < 2) return { durationMs: null, durationLabel: '' };
  const v0 = bytes[rec.index + 2] ?? 0;
  const v1 = bytes[rec.index + 3] ?? 0;
  const durationMs = decodeShowTiming(v0, v1).durationMs;
  return { durationMs, durationLabel: formatDuration(durationMs) };
}

function gradientIdFromProgram(prog: number[]) {
  for (let i = 0; i + 2 < prog.length; i += 1) {
    if (prog[i] === 0xd0 && prog[i + 1] === 0x0e) return prog[i + 2] & 0xff;
  }
  return null;
}

function gradientStops(prog: number[], colors: string[] | null | undefined, mapping) {
  const custom = customGradientColorsFromProgram(prog, colors);
  if (custom?.length) return custom.map((hex) => hex.toUpperCase());

  const split = findBandColorSplit(prog);
  if (split?.cause === 'gradient-position' && split.groups.length) {
    return split.groups.map((g) => g.hex.toUpperCase());
  }

  const id = gradientIdFromProgram(prog);
  if (id == null) return null;
  const mapped = lookupGradientMap(mapping?.gradients, id);
  if (mapped?.colors?.length) return mapped.colors.map((hex) => hex.toUpperCase());
  const table = gradientTable(id);
  if (table?.stops?.length) return table.stops.map((stop) => paletteHex(colors, stop.pal));
  if (table?.custom) return custom || [];
  return null;
}

/** Snapshot the MagicBand LEDs or gradient stops this show program would paint. */
export function previewMagicBandLook(program: number[], colors?: string[] | null, mapping = null) {
  const prog = (program || []).map((b) => b & 0xff);
  const stops = gradientStops(prog, colors, mapping);
  if (stops) {
    return { kind: 'gradient' as const, leds: [], stops };
  }

  let leds: string[] = [];
  for (const ins of splitShowInstructions(prog)) {
    const b = ins.bytes;
    if (b[0] === 0x0e && b[1] != null) {
      leds = b[1] === 0xfd ? [OFF, OFF, OFF, OFF, OFF] : applyMask(b[1] & 0xe0, paletteHex(colors, b[1]));
      continue;
    }
    if (b[0] === 0x0f) {
      const block = readFivePalette(b, 1);
      if (block) leds = applyFivePalette(block.bytes, colors);
      continue;
    }
    if (b[0] === 0x77 && b[1] === 0xde && b[2] === 0x55 && b[17] != null) {
      leds = [0, 1, 2, 3, 4].map((n) => rgb7Hex(b[3 + n * 3], b[4 + n * 3], b[5 + n * 3]));
      continue;
    }
    if (b[0] === 0xd2 && b[1] === 0x55 && b[4] != null) {
      const hex = rgb7Hex(b[2], b[3], b[4]);
      leds = [hex, hex, hex, hex, hex];
      continue;
    }
    if (b[0] === 0xd5 && b[1] === 0x55 && b[7] != null) {
      leds = [rgb7Hex(b[2], b[3], b[4]), rgb7Hex(b[5], b[6], b[7])];
      continue;
    }
    if (b[0] === 0xd2 && b[1] === 0x0f) {
      const block = readFivePalette(b, 2);
      if (block) leds = applyFivePalette(block.bytes, colors);
    }
  }
  return { kind: 'leds' as const, leds, stops: [] };
}

function mappingColors(mode: ShowWledFireMode, mapping) {
  if (mode === 'direct') return DIRECT_SHOW_MAPPING.colors;
  return mapping?.colors || DEFAULT_MB_WLED_COLORS;
}

export function previewShowCommand(hex, mode: ShowWledFireMode, mapping, _bandUnit = 0) {
  try {
    const bytes = payloadBytes(hex);
    const program = e9ShowProgram(bytes);
    const timing = timingFromPayload(bytes);
    if (!program?.length) {
      return { kind: 'leds' as const, leds: [], stops: [], audience: null, ...timing };
    }
    const audience = packetAudienceInfo(bytes, _bandUnit);
    return {
      ...previewMagicBandLook(program, mappingColors(mode, mapping), mode === 'direct' ? DIRECT_SHOW_MAPPING : mapping),
      audience,
      ...timing,
    };
  } catch {
    return { kind: 'leds' as const, leds: [], stops: [], audience: null, durationMs: null, durationLabel: '' };
  }
}

export const MB_LED_OFF = OFF;
export const MB_LED_COUNT = LED_COUNT;
