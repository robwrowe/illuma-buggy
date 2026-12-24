/**
 * MagicBand+ E9xx broadcast packet parser (Tier 1 confirmed decodes + Tier 2 fallback).
 * Decode/display only — WLED decisions live in firmware MbRuleEngine.
 */

import { mbPaletteLabel } from './mbConfig';
import { findRecord, scale7To8 } from './mbTlv';

/** 0E all-LED select is E0; 00 and A0 write color slot 0, which every LED shows. */
export const STANDARD_COLOR_MASK = 0b111;

export type E9Tier = 1 | 2;

/** Decode-time class label for capture display (not a mapping system). */
export type E9AnimationClass =
  | 'singleColor'
  | 'dualColor'
  | 'sixBitColor'
  | 'fivePositionPalette'
  | 'fivePositionFlash'
  | 'unclassified';

export type E909Position = 'topLeft' | 'bottomLeft' | 'bottomRight' | 'topRight' | 'center';
export type E90EPosition = 'center' | 'upperRight' | 'bottomRight' | 'bottomLeft' | 'upperLeft';

export interface E9ColorByte {
  raw: number;
  mask: number;
  paletteIndex: number;
  maskUnusual: boolean;
}

export interface E9TimingByte {
  raw: number;
  alwaysOn: boolean;
  scaler: boolean;
  fadeOut: number;
  timeValue: number;
}

export interface ParsedE9Base {
  tier: E9Tier;
  opcode: number;
  opcodeHex: string;
  animationClass: E9AnimationClass;
  rawHex: string;
  payloadLen: number;
  /** Tier 2 signature for per-packet mapping */
  signature: string;
  decodeQuality: 'full' | 'partial' | 'preset_only';
}

export interface ParsedE905 extends ParsedE9Base {
  kind: 'E905';
  tier: 1;
  color: E9ColorByte;
  mask8: number;
  timing?: E9TimingByte;
  vibration?: number;
}

export interface ParsedE906 extends ParsedE9Base {
  kind: 'E906';
  tier: 1;
  inner: E9ColorByte;
  outer: E9ColorByte;
  timing?: E9TimingByte;
  vibration?: number;
}

/** Per-channel byte for E908 true-RGB (flash + 6-bit value + unk bit0). */
export interface E908Channel {
  raw: number;
  flash: boolean;
  value6: number;
  unkBit0: boolean;
}

export interface ParsedE908 extends ParsedE9Base {
  kind: 'E908';
  tier: 1;
  channels: { r: E908Channel; g: E908Channel; b: E908Channel };
  /** scale6To8() per channel; flash/unkBit0 ignored */
  rgb: [number, number, number];
  /** Full-frame idx 8/9 (payload 6/7) — opaque; seen as 0xd2/0x55 in lab samples */
  opaqueBytes: { b8?: number; b9?: number };
  timing?: E9TimingByte;
  vibration?: number;
}

export interface ParsedE909 extends ParsedE9Base {
  kind: 'E909';
  tier: 1;
  colors: Record<E909Position, E9ColorByte>;
  timing?: E9TimingByte;
  vibration?: number;
}

export interface ParsedE90CPalette extends ParsedE9Base {
  kind: 'E90C_palette';
  tier: 1;
  subMode: 'palette5';
  colors: Record<E909Position, E9ColorByte>;
  timing?: E9TimingByte;
  vibration?: number;
}

export interface E90EPatternInfo {
  patternId: number;
  label: string;
  animate: boolean;
  cadence: number;
  sentinelDisable: boolean;
}

export interface ParsedE90E extends ParsedE9Base {
  kind: 'E90E';
  tier: 1;
  colors: Record<E90EPosition, E9ColorByte>;
  pattern: E90EPatternInfo;
  opaqueBytes: { b14?: number; b15?: number; b16?: number };
  vibration?: number;
}

export interface ParsedE9Tier2 extends ParsedE9Base {
  kind: 'tier2';
  tier: 2;
  reason: string;
}

export type ParsedE9 =
  | ParsedE905
  | ParsedE906
  | ParsedE908
  | ParsedE909
  | ParsedE90CPalette
  | ParsedE90E
  | ParsedE9Tier2;

const E909_POSITIONS: E909Position[] = ['topLeft', 'bottomLeft', 'bottomRight', 'topRight', 'center'];
const E90E_POSITIONS: E90EPosition[] = ['center', 'upperRight', 'bottomRight', 'bottomLeft', 'upperLeft'];

const E90E_PATTERN_LABELS: Record<number, string> = {
  0: 'Off / minimal',
  1: 'Off / minimal',
  2: 'Off / minimal',
  3: 'Off / minimal',
  4: 'Upper left, upper right, bottom left',
  5: 'All 5 LEDs',
  6: 'Upper right only',
  7: 'Upper left + upper right',
  8: 'Upper left, upper right, bottom right (fallback)',
};

const PERMANENT_TIER2_OPCODES = new Set([0xe910, 0xe913]);
const UNINVESTIGATED_TIER2 = new Set([0xe90f, 0xe911, 0xe912, 0xe914, 0xe91b]);

// ── Shared helpers ───────────────────────────────────────────────────────────

export function hexToBytes(hex: string): number[] {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const out: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  return out;
}

export function bytesToHex(bytes: number[]): string {
  return bytes.map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Payload after optional 8301 CID prefix */
export function disneyPayload(bytes: number[]): number[] {
  if (bytes.length >= 2 && bytes[0] === 0x83 && bytes[1] === 0x01) return bytes.slice(2);
  return bytes;
}

export function extractE9Opcode(payload: number[]): number | null {
  const p = Array.from(payload || []);
  let i = 0;
  if (p.length >= 2 && p[0] >= 0xe0 && p[0] <= 0xe3 && p[1] === 0x00) i = 2;
  while (i + 1 < p.length) {
    const tag = p[i];
    const len = p[i + 1] & 0x1f;
    if (tag === 0xe9) return (0xe9 << 8) | len;
    if (i + 2 + len > p.length) break;
    i += 2 + len;
  }
  if (payload.length >= 2 && payload[0] === 0xe9) return (payload[0] << 8) | payload[1];
  return null;
}

/**
 * Display opcode for Sheets / capture UI.
 * Recognizes packets after optional 8301 CID:
 *   8301 e1/e2 … e9 xx  → E9XX
 *   8301 e9 xx          → E9XX
 *   8301 cd 07 …        → CD07 (parade / starlight beacon family)
 *   8301 cf 0b/9b …     → CF0B / CF9B (wand cast)
 */
export function deriveDisneyOpcodeHex(hex: string): string {
  const payload = disneyPayload(hexToBytes(hex));
  if (payload.length < 2) return '';
  const e9 = extractE9Opcode(payload);
  if (e9 != null) {
    return e9.toString(16).toUpperCase().padStart(4, '0');
  }
  // CD## (parade beacon / starlight) and CF## (wand cast) — first two payload bytes
  if (payload[0] === 0xcd || payload[0] === 0xcf) {
    return ((payload[0] << 8) | payload[1]).toString(16).toUpperCase().padStart(4, '0');
  }
  return '';
}

export function opcodeToHex(op: number): string {
  return op.toString(16).toUpperCase().padStart(4, '0');
}

/** 6-bit channel (bits 6-1) → 8-bit via bit replication (not naive ×4). */
export function scale6To8(v: number): number {
  const x = v & 0x3f;
  return (x << 2) | (x >> 4);
}

export function decode6BitChannel(byte: number): number {
  return scale6To8((byte >> 1) & 0x3f);
}

export function decode908Channel(b: number): E908Channel {
  return {
    raw: b,
    flash: (b & 0x80) !== 0,
    value6: (b >> 1) & 0x3f,
    unkBit0: (b & 0x01) !== 0,
  };
}

export function looksLikePaletteByte(b: number): boolean {
  return (b & 0x1f) <= 0x1f;
}

export function decodeColorByte(b: number): E9ColorByte {
  const mask = (b >> 5) & 0x07;
  const allLeds = mask === 0 || mask === 5 || mask === 7;
  return {
    raw: b,
    mask,
    paletteIndex: b & 0x1f,
    maskUnusual: !allLeds,
  };
}

const BUILTIN_LOOKS: Record<number, string> = {
  0x82: 'configurable LED ramps',
  0x88: 'gradient flash',
  0x8b: 'center/ring pulse',
  0x8d: 'center/ring cross-fade',
  0x8f: 'two-color sparkle',
  0x90: 'yellow chase',
  0x92: 'white flashes',
  0x94: 'heartbeat / pulse',
  0x95: 'white dimming',
  0x96: 'gradient LED chase',
  0x97: 'rainbow cycle',
  0xa5: 'red/white alternate',
  0xab: 'ring shimmer',
  0xae: 'twinkle',
  0xb1: 'solid red',
  0xb2: 'solid green',
  0xb3: 'solid blue',
  0xb4: 'solid cyan',
  0xb5: 'solid pink',
  0xb6: 'solid yellow',
  0xb7: 'solid purple',
  0xb8: 'solid orange',
  0xb9: 'solid white',
};

function paletteColor(idx: number): E9ColorByte {
  return { raw: idx & 0x1f, mask: 7, paletteIndex: idx & 0x1f, maskUnusual: false };
}

function fiveColorsFromProgram(prog: number[], count: number): Record<E909Position, E9ColorByte> {
  const pals = [prog[1] & 0x1f];
  for (let i = 1; i < count && 1 + i < prog.length; i++) pals.push(prog[1 + i] & 0x1f);
  while (pals.length < 5) pals.push(pals[pals.length - 1] ?? 0);
  return {
    center: paletteColor(pals[0]),
    topRight: paletteColor(pals[1]),
    bottomRight: paletteColor(pals[2]),
    bottomLeft: paletteColor(pals[3]),
    topLeft: paletteColor(pals[4]),
  };
}

function decodeFindingsShow(bytes: number[]): ParsedE9 | null {
  const rec = findRecord(bytes, 0xe9) || (bytes[0] === 0xe9
    ? { tag: 0xe9, len: bytes[1] & 0x1f, body: bytes.slice(2), truncated: false }
    : null);
  if (!rec || rec.body.length < 3) return null;
  const opcode = (0xe9 << 8) | rec.len;
  const prog = rec.body.slice(2);
  const op = prog[0];
  const timing = decodeTimingByte(rec.body[1]);

  if (op === 0x0e && prog.length >= 2) {
    const color = decodeColorByte(prog[1]);
    return {
      ...baseFields(bytes, opcode, 1, 'singleColor', 'full'),
      kind: 'E905',
      tier: 1,
      color,
      mask8: color.mask,
      timing,
      vibration: prog.length > 2 ? prog[2] : undefined,
    };
  }

  if (op === 0x0f && prog.length >= 2) {
    const count = (prog[1] >> 5) & 0x07;
    if (count === 1) {
      const color = paletteColor(prog[1]);
      return {
        ...baseFields(bytes, opcode, 1, 'singleColor', 'full'),
        kind: 'E905',
        tier: 1,
        color,
        mask8: 0,
        timing,
        vibration: prog.length > 2 ? prog[2] : undefined,
      };
    }
    if (count === 2 && prog.length >= 3) {
      return {
        ...baseFields(bytes, opcode, 1, 'dualColor', 'full'),
        kind: 'E906',
        tier: 1,
        inner: paletteColor(prog[1]),
        outer: paletteColor(prog[2]),
        timing,
        vibration: prog.length > 3 ? prog[3] : undefined,
      };
    }
    if (count >= 3 && count <= 5 && prog.length >= 1 + count) {
      return {
        ...baseFields(bytes, opcode, 1, 'fivePositionPalette', count === 5 ? 'full' : 'partial'),
        kind: 'E909',
        tier: 1,
        colors: fiveColorsFromProgram(prog, count),
        timing,
        vibration: prog.length > 1 + count ? prog[1 + count] : undefined,
      };
    }
  }

  if (op === 0xd2 && prog.length >= 5 && prog[1] === 0x55) {
    const channels = {
      r: { raw: prog[2], flash: prog[2] === 0xf6, value6: prog[2] & 0x7f, unkBit0: false },
      g: { raw: prog[3], flash: prog[3] === 0xf6, value6: prog[3] & 0x7f, unkBit0: false },
      b: { raw: prog[4], flash: prog[4] === 0xf6, value6: prog[4] & 0x7f, unkBit0: false },
    };
    return {
      ...baseFields(bytes, opcode, 1, 'sixBitColor', 'full'),
      kind: 'E908',
      tier: 1,
      channels,
      rgb: [scale7To8(prog[2]), scale7To8(prog[3]), scale7To8(prog[4])],
      opaqueBytes: { b8: prog[0], b9: prog[1] },
      timing,
      vibration: prog.length > 5 ? prog[5] : undefined,
    };
  }

  if (op === 0x24) return tier2(bytes, opcode, 'Opcode 24 blanks the LEDs');
  if (op === 0x48 && prog.length >= 2) {
    const look = BUILTIN_LOOKS[prog[1]] || `built-in ${prog[1].toString(16).toUpperCase()}`;
    return tier2(bytes, opcode, `Built-in 48 ${prog[1].toString(16).toUpperCase().padStart(2, '0')}: ${look}`);
  }
  if (prog.includes(0x78)) return tier2(bytes, opcode, 'Opcode 78: center slot 0, ring slot 1');
  if (prog.includes(0x89)) return tier2(bytes, opcode, 'Opcode 89: continue only if the unit-number test passes');
  if (op === 0x77) return tier2(bytes, opcode, 'Per-LED exact RGB (77 DE 55)');
  return null;
}

export function decodeTimingByte(b: number): E9TimingByte {
  return {
    raw: b,
    alwaysOn: (b & 0x80) !== 0,
    scaler: (b & 0x40) !== 0,
    fadeOut: (b >> 4) & 0x03,
    timeValue: b & 0x0f,
  };
}

export function decodeE905MaskByte(payload: number[]): number {
  const b6 = payload[6];
  if (b6 !== 0x0e && b6 !== 0x0f) return b6;
  return (payload[7] >> 5) & 0x07;
}

export function e90cIsPaletteSubMode(payload: number[]): boolean {
  if (payload.length < 12) return false;
  if (payload[6] !== 0x0f) return false;
  for (let i = 7; i <= 11; i++) {
    if (!looksLikePaletteByte(payload[i])) return false;
  }
  return true;
}

export function e90eStructuralValid(payload: number[]): boolean {
  return payload.length >= 12 && payload[6] === 0x0f;
}

export function extractCandidatePalettes(payload: number[], startIdx: number, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx >= payload.length) break;
    out.push(payload[idx] & 0x1f);
  }
  return out;
}

function simpleStructuralHash(payload: number[], opcode: number): string {
  const head = payload.slice(0, Math.min(6, payload.length));
  return bytesToHex(head) + (payload.length > 6 ? `:${payload.length}` : '');
}

export function tier2Signature(payload: number[], opcode: number): string {
  return `${opcodeToHex(opcode)}:${payload.length}:${simpleStructuralHash(payload, opcode)}`;
}

function baseFields(payload: number[], opcode: number, tier: E9Tier, animClass: E9AnimationClass, quality: ParsedE9Base['decodeQuality'], reason?: string): ParsedE9Base {
  const hex = bytesToHex(payload);
  return {
    tier,
    opcode,
    opcodeHex: opcodeToHex(opcode),
    animationClass: animClass,
    rawHex: hex,
    payloadLen: payload.length,
    signature: tier2Signature(payload, opcode),
    decodeQuality: quality,
    ...(reason ? {} : {}),
  };
}

function tier2(payload: number[], opcode: number, reason: string): ParsedE9Tier2 {
  return {
    ...baseFields(payload, opcode, 2, 'unclassified', 'preset_only'),
    kind: 'tier2',
    tier: 2,
    reason,
  };
}

function decodeE909Colors(payload: number[]): Record<E909Position, E9ColorByte> {
  const colors = {} as Record<E909Position, E9ColorByte>;
  E909_POSITIONS.forEach((pos, i) => {
    colors[pos] = decodeColorByte(payload[7 + i]);
  });
  return colors;
}

function decodeE90EColors(payload: number[]): Record<E90EPosition, E9ColorByte> {
  const colors = {} as Record<E90EPosition, E9ColorByte>;
  E90E_POSITIONS.forEach((pos, i) => {
    colors[pos] = decodeColorByte(payload[7 + i]);
  });
  return colors;
}

function decodeE90EPattern(payload: number[]): E90EPatternInfo {
  if (payload.length >= 14 && payload[12] === 0xff && payload[13] === 0xff) {
    return { patternId: -1, label: 'Disable timing/vibration (FFFF)', animate: false, cadence: 0, sentinelDisable: true };
  }
  const b12 = payload[12];
  const patternId = (b12 >> 4) & 0x0f;
  const lowNibble = b12 & 0x0f;
  const animate = lowNibble !== 0x03;
  let label = E90E_PATTERN_LABELS[patternId] ?? `Pattern ${patternId}`;
  if (patternId >= 8) label = E90E_PATTERN_LABELS[8];
  if (!animate) label += ' (static)';
  return {
    patternId,
    label,
    animate,
    cadence: payload.length > 13 ? payload[13] : 0,
    sentinelDisable: false,
  };
}

/** Gated heuristic — only runs when opcode/sub-mode already validated as Tier 1 palette frame. */
export function applyUnknownE9Heuristic(payload: number[], opcode: number): number[] | null {
  if (opcode === 0xe909 || (opcode === 0xe90c && e90cIsPaletteSubMode(payload))) {
    if (payload.length < 12) return null;
    return extractCandidatePalettes(payload, 7, 5);
  }
  if (opcode === 0xe90e && e90eStructuralValid(payload)) {
    return extractCandidatePalettes(payload, 7, 5);
  }
  if (opcode === 0xe905 && payload.length >= 8) {
    return [decodeE905MaskByte(payload) ? decodeColorByte(payload[7]).paletteIndex : payload[7] & 0x1f];
  }
  if (opcode === 0xe906 && payload.length >= 9) {
    return [payload[7] & 0x1f, payload[8] & 0x1f];
  }
  return null;
}

// ── Main parser ──────────────────────────────────────────────────────────────

export function parseE9Packet(input: number[] | string): ParsedE9 | null {
  const bytes = typeof input === 'string' ? disneyPayload(hexToBytes(input)) : disneyPayload(input);
  const findings = decodeFindingsShow(bytes);
  if (findings) return findings;
  const opcode = extractE9Opcode(bytes);
  if (opcode === null) return null;

  switch (opcode) {
    case 0xe905: {
      if (bytes.length < 9) return tier2(bytes, opcode, 'E905 frame too short');
      const color = decodeColorByte(bytes[7]);
      return {
        ...baseFields(bytes, opcode, 1, 'singleColor', 'full'),
        kind: 'E905',
        tier: 1,
        color,
        mask8: decodeE905MaskByte(bytes),
        timing: bytes.length > 6 ? decodeTimingByte(bytes[6]) : undefined,
        vibration: bytes.length > 8 ? bytes[8] : undefined,
      };
    }
    case 0xe906: {
      if (bytes.length < 10) return tier2(bytes, opcode, 'E906 frame too short');
      return {
        ...baseFields(bytes, opcode, 1, 'dualColor', 'full'),
        kind: 'E906',
        tier: 1,
        inner: decodeColorByte(bytes[7]),
        outer: decodeColorByte(bytes[8]),
        timing: bytes.length > 6 ? decodeTimingByte(bytes[6]) : undefined,
        vibration: bytes.length > 9 ? bytes[9] : undefined,
      };
    }
    case 0xe908: {
      // Payload after 8301 strip: e1/e2 00 e9 08 00 [TIMING] [opaque] [opaque] [R] [G] [B] [VIB]
      if (bytes.length < 12) return tier2(bytes, opcode, 'E908 frame too short');
      const channels = {
        r: decode908Channel(bytes[8]),
        g: decode908Channel(bytes[9]),
        b: decode908Channel(bytes[10]),
      };
      return {
        ...baseFields(bytes, opcode, 1, 'sixBitColor', 'full'),
        kind: 'E908',
        tier: 1,
        channels,
        rgb: [
          scale6To8(channels.r.value6),
          scale6To8(channels.g.value6),
          scale6To8(channels.b.value6),
        ],
        opaqueBytes: { b8: bytes[6], b9: bytes[7] },
        timing: decodeTimingByte(bytes[5]),
        vibration: bytes[11],
      };
    }
    case 0xe909: {
      if (bytes.length < 13) return tier2(bytes, opcode, 'E909 frame too short');
      const colors = decodeE909Colors(bytes);
      const hasUnusualMask = Object.values(colors).some(c => c.maskUnusual);
      return {
        ...baseFields(bytes, opcode, 1, 'fivePositionPalette', hasUnusualMask ? 'partial' : 'full'),
        kind: 'E909',
        tier: 1,
        colors,
        timing: bytes.length > 6 ? decodeTimingByte(bytes[6]) : undefined,
        vibration: bytes.length > 12 ? bytes[12] : undefined,
      };
    }
    case 0xe90c: {
      if (e90cIsPaletteSubMode(bytes)) {
        const colors = decodeE909Colors(bytes);
        return {
          ...baseFields(bytes, opcode, 1, 'fivePositionPalette', 'full'),
          kind: 'E90C_palette',
          tier: 1,
          subMode: 'palette5',
          colors,
          timing: bytes.length > 6 ? decodeTimingByte(bytes[6]) : undefined,
          vibration: bytes.length > 12 ? bytes[bytes.length - 1] : undefined,
        };
      }
      return tier2(bytes, opcode, 'E90C sub-mode B (animation/unknown)');
    }
    case 0xe90e: {
      if (!e90eStructuralValid(bytes)) return tier2(bytes, opcode, 'E90E byte 6 != 0x0f');
      if (bytes.length < 14) return tier2(bytes, opcode, 'E90E frame too short');
      const colors = decodeE90EColors(bytes);
      const hasUnusualMask = Object.values(colors).some(c => c.maskUnusual);
      return {
        ...baseFields(bytes, opcode, 1, 'fivePositionFlash', hasUnusualMask ? 'partial' : 'partial'),
        kind: 'E90E',
        tier: 1,
        colors,
        pattern: decodeE90EPattern(bytes),
        opaqueBytes: {
          b14: bytes.length > 14 ? bytes[14] : undefined,
          b15: bytes.length > 15 ? bytes[15] : undefined,
          b16: bytes.length > 16 ? bytes[16] : undefined,
        },
        vibration: bytes.length > 17 ? bytes[17] : bytes[bytes.length - 1],
      };
    }
    default: {
      if (PERMANENT_TIER2_OPCODES.has(opcode)) {
        return tier2(bytes, opcode, `${opcodeToHex(opcode)} permanently Tier 2 (parametric animation)`);
      }
      if (UNINVESTIGATED_TIER2.has(opcode)) {
        return tier2(bytes, opcode, `${opcodeToHex(opcode)} uninvestigated`);
      }
      if (opcode >= 0xe900 && opcode <= 0xe9ff) {
        return tier2(bytes, opcode, `Unhandled E9 opcode ${opcodeToHex(opcode)}`);
      }
      return tier2(bytes, opcode, 'Not an E9 show opcode');
    }
  }
}

export function paletteIndexToHex(idx: number, colors: string[]): string {
  if (idx < 0 || idx > 31 || !colors[idx]) return '#000000';
  return colors[idx];
}

export function describeParsedE9(parsed: ParsedE9, colors?: string[]): string {
  const palName = (idx: number) => (colors?.[idx] ? mbPaletteLabel(idx) : String(idx));

  switch (parsed.kind) {
    case 'E905':
      return `${parsed.opcodeHex} single mask=${parsed.mask8} pal=${palName(parsed.color.paletteIndex)}`;
    case 'E906':
      return `${parsed.opcodeHex} dual inner=${palName(parsed.inner.paletteIndex)} outer=${palName(parsed.outer.paletteIndex)}`;
    case 'E908':
      return `${parsed.opcodeHex} RGB(${parsed.rgb.join(',')})`;
    case 'E909':
    case 'E90C_palette': {
      const slots = E909_POSITIONS.map(p => `${p[0].toUpperCase()}${p.slice(1)}=${palName(parsed.colors[p].paletteIndex)}`);
      return `${parsed.opcodeHex} five-palette [${slots.join(' ')}]`;
    }
    case 'E90E':
      return `${parsed.opcodeHex} flash pattern=${parsed.pattern.patternId} (${parsed.pattern.label})`;
    case 'tier2':
      return `${parsed.opcodeHex} Tier2: ${parsed.reason}`;
    default:
      return 'E9';
  }
}

export function effectClassBadge(parsed: ParsedE9): 'Fully Decoded' | 'Partially Decoded' | 'Unmapped Bytes — Preset Only' {
  if (parsed.tier === 2) return 'Unmapped Bytes — Preset Only';
  if (parsed.decodeQuality === 'partial') return 'Partially Decoded';
  return 'Fully Decoded';
}
