/**
 * MagicBand+ show-program builders from the remote advertisements findings.
 * Payloads omit the 8301 company ID (WandSimulator /send prepends it).
 */
import { comparePaletteRainbow } from './mbConstants';
import { waitBytesForMs } from './mbInstructions';
import { GRADIENTS as GRADIENT_TABLES } from './mbGradients';

export const MARKERS = [0xe0, 0xe1, 0xe2, 0xe3] as const;

export const HOLD_SECS = [0, 0.5, 1, 2] as const;
export const FADE_SECS = [0, 0.5, 1, 2] as const;
export const FRAME_MS = [50, 100, 250, 500] as const;

export const LED_MASKS = [
  { id: 'all', label: 'All LEDs', bits: 0xe0 },
  { id: 'slot0', label: 'Color slot 0 (all LEDs)', bits: 0x00 },
  { id: 'tr', label: 'Top right only', bits: 0x20 },
  { id: 'br', label: 'Bottom right only', bits: 0x40 },
  { id: 'bl', label: 'Bottom left only', bits: 0x60 },
  { id: 'tl', label: 'Top left only', bits: 0x80 },
] as const;

export type LedMaskId = (typeof LED_MASKS)[number]['id'];

export const CC_MODES = [
  { id: 'off', label: 'No wake' },
  { id: 'park', label: 'Park CC 03' },
  { id: 'show', label: 'Show keep-alive CC 03 00 01 00' },
  { id: 'bench', label: 'Bench CC 05' },
] as const;

export type CcMode = (typeof CC_MODES)[number]['id'];

export const SHOW_TYPES = [
  { id: 'solid', label: 'Solid palette (0E)' },
  { id: 'dual', label: 'Dual center + ring (0F ×2)' },
  { id: 'five', label: 'Palette LEDs (0F ×1–5)' },
  { id: 'chase', label: 'Chase / rotate picture (30)' },
  { id: 'ramp', label: 'Fade / circle ramp (58 F4 48 82)' },
  { id: 'rgb', label: 'Exact RGB (D2 55)' },
  { id: 'fiveRgb', label: 'Five RGB (77 DE 55)' },
  { id: 'builtin', label: 'Built-in (48)' },
  { id: 'bandPulse', label: 'Band-position pulse' },
  { id: 'breathe', label: 'Breathe' },
  { id: 'crossfade', label: 'Cross-fade' },
  { id: 'spin', label: 'Gradient spin' },
  { id: 'twinkle', label: 'Twinkle' },
  { id: 'blink', label: 'Blink loop' },
  { id: 'stop', label: 'Black stop (0E FD)' },
  { id: 'custom', label: 'Custom program' },
  { id: 'instructions', label: 'Instruction list' },
] as const;

export type ShowTypeId = (typeof SHOW_TYPES)[number]['id'];

export type ColorMode = 'palette' | 'rgb';

export const COLOR_MODES = [
  { id: 'palette', label: 'Internal palette' },
  { id: 'rgb', label: 'Exact RGB' },
] as const;

export function defaultColorMode(showType: ShowTypeId): ColorMode {
  if (showType === 'rgb' || showType === 'fiveRgb' || showType === 'breathe' || showType === 'crossfade') {
    return 'rgb';
  }
  return 'palette';
}

export function showTypeHasColorMode(showType: ShowTypeId, builtinId = 0) {
  if (['solid', 'dual', 'five', 'rgb', 'fiveRgb', 'breathe', 'crossfade', 'blink', 'twinkle'].includes(showType)) {
    return true;
  }
  return showType === 'builtin' && [0x82, 0x8b, 0x8d, 0x8f, 0x94, 0x95, 0xa5, 0xab, 0xae].includes(builtinId & 0xff);
}

export const TARGET_MODES = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'band', label: 'One pool band' },
  { id: 'group', label: 'Group' },
  { id: 'party', label: 'Party' },
  { id: 'e4', label: 'E4 32-bit ID' },
] as const;

export type TargetMode = (typeof TARGET_MODES)[number]['id'];

function formatDurationSec(durationMs: number) {
  return `${durationMs / 1000} s`;
}

function v1Preset(value: string, detail: string) {
  const timing = decodeShowTiming(0, parseInt(value, 16));
  return {
    value,
    durationMs: timing.durationMs,
    label: `${formatDurationSec(timing.durationMs)} — ${value} ${detail}`,
  };
}

export const V1_PRESETS = [
  v1Preset('01', '(50 ms × 1)'),
  v1Preset('04', '(50 ms × 4)'),
  v1Preset('09', '(50 ms × 9)'),
  v1Preset('0F', '(50 ms × 15)'),
  v1Preset('41', '(100 ms × 1)'),
  v1Preset('47', '(100 ms × 7)'),
  v1Preset('48', '(100 ms × 8)'),
  v1Preset('4F', '(100 ms × 15)'),
  v1Preset('81', '(250 ms × 1)'),
  v1Preset('C1', '(500 ms × 1)'),
  v1Preset('CF', '(500 ms × 15)'),
  v1Preset('31', '(50 ms × 1, 2 s fade)'),
  v1Preset('00', 'special'),
  v1Preset('15', 'twinkle (50 ms × 5, 0.5 s fade)'),
].sort((a, b) => a.durationMs - b.durationMs || a.value.localeCompare(b.value));

export const BUILTIN_EFFECTS = [
  { id: 0xb1, label: 'B1 — solid red' },
  { id: 0xb2, label: 'B2 — solid green' },
  { id: 0xb3, label: 'B3 — solid blue' },
  { id: 0xb4, label: 'B4 — solid cyan' },
  { id: 0xb5, label: 'B5 — solid pink' },
  { id: 0xb6, label: 'B6 — solid yellow' },
  { id: 0xb7, label: 'B7 — solid purple' },
  { id: 0xb8, label: 'B8 — solid orange' },
  { id: 0xb9, label: 'B9 — solid white' },
  { id: 0x90, label: '90 — yellow chase' },
  { id: 0x92, label: '92 — white flashes' },
  { id: 0x88, label: '88 — gradient flash' },
  { id: 0xae, label: 'AE — twinkle' },
  { id: 0x82, label: '82 — configurable LED ramps' },
  { id: 0x8b, label: '8B — center/ring pulse' },
  { id: 0x8d, label: '8D — center/ring cross-fade' },
  { id: 0x8f, label: '8F — two-color sparkle' },
  { id: 0x94, label: '94 — heartbeat / pulse' },
  { id: 0x95, label: '95 — dim to black' },
  { id: 0x96, label: '96 — gradient LED chase' },
  { id: 0x97, label: '97 — rainbow cycle' },
  { id: 0xa5, label: 'A5 — red/white alternate' },
  { id: 0xab, label: 'AB — ring shimmer' },
] as const;

export const GRADIENTS = GRADIENT_TABLES;

export const VIBRATION_PATTERNS = [
  { id: 0, label: 'B0 — stop' },
  { id: 1, label: 'B1 — one short buzz' },
  { id: 2, label: 'B2 — two short buzzes' },
  { id: 3, label: 'B3 — three short buzzes' },
  { id: 4, label: 'B4 — short, medium, long' },
  { id: 5, label: 'B5 — six quick buzzes' },
  { id: 6, label: 'B6 — SOS' },
  { id: 7, label: 'B7 — swelling wave' },
  { id: 8, label: 'B8 — rumble' },
  { id: 9, label: 'B9 — ~150 ms buzz' },
  { id: 10, label: 'BA — ~350 ms buzz' },
  { id: 11, label: 'BB — one long buzz' },
] as const;

/** Firmware palette from the remote advertisements doc. */
export const MB_FIRMWARE_PALETTE = [
  { idx: 0x00, name: 'sky blue', hex: '#64C8FF' },
  { idx: 0x01, name: 'cornflower blue', hex: '#4489FF' },
  { idx: 0x02, name: 'royal blue', hex: '#1050FD' },
  { idx: 0x03, name: 'indigo', hex: '#2800FF' },
  { idx: 0x04, name: 'blue', hex: '#0000FF' },
  { idx: 0x05, name: 'lavender', hex: '#B74DFF' },
  { idx: 0x06, name: 'light lavender', hex: '#D799FF' },
  { idx: 0x07, name: 'violet', hex: '#6009E3' },
  { idx: 0x08, name: 'purple', hex: '#AF00FF' },
  { idx: 0x09, name: 'light pink-purple', hex: '#F361F3' },
  { idx: 0x0a, name: 'orchid', hex: '#C336C3' },
  { idx: 0x0b, name: 'magenta', hex: '#C10BC1' },
  { idx: 0x0c, name: 'hot pink', hex: '#FF00E8' },
  { idx: 0x0d, name: 'pink', hex: '#FF00C8' },
  { idx: 0x0e, name: 'crimson', hex: '#FF000A' },
  { idx: 0x0f, name: 'amber', hex: '#FF8205' },
  { idx: 0x10, name: 'light orange', hex: '#FFA020' },
  { idx: 0x11, name: 'amber', hex: '#FF8C05' },
  { idx: 0x12, name: 'yellow', hex: '#FFFF00' },
  { idx: 0x13, name: 'dark orange', hex: '#FF6400' },
  { idx: 0x14, name: 'orange', hex: '#FF3200' },
  { idx: 0x15, name: 'red', hex: '#FF0000' },
  { idx: 0x16, name: 'cyan', hex: '#00FFFF' },
  { idx: 0x17, name: 'mint', hex: '#32FFC8' },
  { idx: 0x18, name: 'teal green', hex: '#00C878' },
  { idx: 0x19, name: 'green', hex: '#00FF00' },
  { idx: 0x1a, name: 'lime', hex: '#6EFF00' },
  { idx: 0x1b, name: 'cool white', hex: '#E6E6FF' },
  { idx: 0x1c, name: 'white', hex: '#FFFFFF' },
  { idx: 0x1d, name: 'black (off)', hex: '#000000' },
  { idx: 0x1e, name: 'personal color', hex: '#FF9933' },
  { idx: 0x1f, name: 'random', hex: '#FF00FF' },
] as const;

export function firmwarePaletteOptions() {
  return [...MB_FIRMWARE_PALETTE]
    .sort((a, b) => comparePaletteRainbow(
      a.hex,
      b.hex,
      a.idx === 0x1f ? 1 : 0,
      b.idx === 0x1f ? 1 : 0,
    ) || a.idx - b.idx)
    .map((p) => {
      const label = `${p.idx.toString(16).toUpperCase().padStart(2, '0')} — ${p.name}`;
      return { value: String(p.idx), label, searchText: label };
    });
}

export function clampByte(n: number) {
  return Math.max(0, Math.min(255, n | 0)) & 0xff;
}

export function clamp7(n: number) {
  return Math.max(0, Math.min(0x7f, n | 0)) & 0x7f;
}

export type RampTailOrder = 'd0-d1' | 'd1-d0';

export interface ParsedRampTail {
  order: RampTailOrder;
  colorOffset: number;
  oscMode: number;
  oscPeriod: number;
}

export const COLOR_OFFSET_PRESETS = [
  { id: 'none', label: 'None', byte: 0x00 },
  { id: 'slight', label: 'Slight', byte: 0x11 },
  { id: 'quarter', label: 'Quarter', byte: 0x20 },
  { id: 'half', label: 'Half', byte: 0x40 },
] as const;

export const MOVEMENT_PRESETS = [
  { byte: 0x02, label: 'Smooth fade' },
  { byte: 0x05, label: 'Smooth fade, shifted' },
  { byte: 0x04, label: 'Rise and fall' },
  { byte: 0x06, label: 'Sweep, then jump back' },
  { byte: 0x09, label: 'Even back-and-forth' },
  { byte: 0x0a, label: 'Slow drift (random)' },
  { byte: 0x2a, label: 'Flicker' },
  { byte: 0x57, label: 'Hold, then switch' },
] as const;

const OSC_PERIOD_LINKED_NAMES: Record<number, string> = {
  0x85: 'r05',
  0xc8: 'osc3_min',
  0xed: 'ramp5',
  0xf6: 'random',
  0xfa: 'not_chance',
};

export function hexByte(n: number) {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function colorOffsetIsLinked(byte: number) {
  return (byte & 0xff) >= 0x80;
}

export function colorOffsetPresetId(byte: number) {
  const b = byte & 0xff;
  if (colorOffsetIsLinked(b)) return 'linked';
  const preset = COLOR_OFFSET_PRESETS.find((p) => p.byte === b);
  return preset ? preset.id : 'custom';
}

export function colorOffsetLabel(byte: number) {
  const b = byte & 0xff;
  if (colorOffsetIsLinked(b)) return `Linked (${hexByte(b)})`;
  const preset = COLOR_OFFSET_PRESETS.find((p) => p.byte === b);
  return preset ? preset.label : 'Custom';
}

export function colorOffsetPercent(byte: number) {
  return Math.round(((byte & 0x7f) / 128) * 100);
}

export function colorOffsetFromPercent(pct: number) {
  return Math.max(0, Math.min(0x7f, Math.round(Number(pct) * 1.28)));
}

export function movementIsFlicker(byte: number) {
  return (byte & 0xff) === 0x2a;
}

export function movementLabel(byte: number, chase = false) {
  const b = byte & 0xff;
  if (chase && b === 0x00) return 'Hold still';
  const preset = MOVEMENT_PRESETS.find((p) => p.byte === b);
  return preset ? preset.label : `Custom (${hexByte(b)})`;
}

export function movementOptions(current: number, chase = false) {
  const named = [
    ...(chase ? [{ byte: 0x00, label: 'Hold still' }] : []),
    ...MOVEMENT_PRESETS,
  ];
  const b = current & 0xff;
  const values = named.some((p) => p.byte === b) ? named : [...named, { byte: b, label: movementLabel(b, chase) }];
  return values.map((p) => ({ value: String(p.byte), label: p.label, searchText: p.label }));
}

export function cycleTimeUsesMs(mode: number) {
  return ((mode & 0xff) & 0x20) !== 0;
}

export function cycleTimeIsLinked(period: number) {
  const b = period & 0xff;
  return b >= 0x80 && b <= 0xfe;
}

export function cycleTimeSeconds(mode: number, period: number): number | null {
  const pp = period & 0xff;
  if (pp === 0x00 || cycleTimeIsLinked(pp)) return null;
  if (pp === 0xff) return cycleTimeUsesMs(mode) ? 0.255 : 25.5;
  return cycleTimeUsesMs(mode) ? pp * 0.002 : pp * 0.2;
}

export function cycleTimeLabel(mode: number, period: number) {
  const pp = period & 0xff;
  if (pp === 0x00) return 'Invalid';
  if (cycleTimeIsLinked(pp)) return `Linked: ${OSC_PERIOD_LINKED_NAMES[pp] || hexByte(pp)}`;
  if (cycleTimeUsesMs(mode)) {
    const ms = pp === 0xff ? 255 : pp * 2;
    return `${ms} ms`;
  }
  const seconds = cycleTimeSeconds(mode, pp);
  return seconds == null ? 'Invalid' : `${seconds.toFixed(1)} s`;
}

export function cycleTimeFromSeconds(seconds: number) {
  return Math.max(1, Math.min(0x7f, Math.round(Number(seconds) / 0.2)));
}

export function mixFloorIsLinked(byte: number) {
  return (byte & 0xff) >= 0x80;
}

export function mixFloorLabel(byte: number) {
  const b = byte & 0xff;
  return mixFloorIsLinked(b) ? `Linked (${hexByte(b)})` : String(b);
}

export function parseRampTail(tail: number[] | undefined): ParsedRampTail | null {
  const t = (tail || []).map((b) => b & 0xff);
  if (t.length === 7 && t[0] === 0xd0 && t[1] === 0x65 && t[3] === 0xd1 && t[4] === 0x46) {
    return { order: 'd0-d1', colorOffset: t[2], oscMode: t[5], oscPeriod: t[6] };
  }
  if (t.length === 7 && t[0] === 0xd1 && t[1] === 0x46 && t[4] === 0xd0 && t[5] === 0x65) {
    return { order: 'd1-d0', oscMode: t[2], oscPeriod: t[3], colorOffset: t[6] };
  }
  return null;
}

export function buildRampTail(parsed: ParsedRampTail): number[] {
  const colorOffset = clampByte(parsed.colorOffset);
  const oscMode = clampByte(parsed.oscMode);
  const oscPeriod = clampByte(parsed.oscPeriod);
  if (parsed.order === 'd1-d0') return [0xd1, 0x46, oscMode, oscPeriod, 0xd0, 0x65, colorOffset];
  return [0xd0, 0x65, colorOffset, 0xd1, 0x46, oscMode, oscPeriod];
}

export function nextMarker(prev: number) {
  const i = MARKERS.indexOf((prev & 0xff) as (typeof MARKERS)[number]);
  return MARKERS[(i + 1) % MARKERS.length];
}

export function isMarker(tag: number) {
  return tag >= 0xe0 && tag <= 0xe3;
}

export function encodeV0(holdSec = 0, delayMs = 0) {
  const holdBits = holdSec >= 2 ? 3 : holdSec >= 1 ? 2 : holdSec >= 0.5 ? 1 : 0;
  const delaySteps = Math.max(0, Math.min(63, Math.round(Number(delayMs) / 20)));
  return ((holdBits & 3) << 6) | delaySteps;
}

export function encodeV1(frameMs = 50, fadeSec = 0, plays = 1) {
  const frameBits = frameMs >= 500 ? 3 : frameMs >= 250 ? 2 : frameMs >= 100 ? 1 : 0;
  const fadeBits = fadeSec >= 2 ? 3 : fadeSec >= 1 ? 2 : fadeSec >= 0.5 ? 1 : 0;
  const p = Math.max(0, Math.min(15, plays | 0));
  return ((frameBits & 3) << 6) | ((fadeBits & 3) << 4) | p;
}

export function decodeShowTiming(v0: number, v1: number) {
  const holdSec = HOLD_SECS[(v0 >> 6) & 3];
  const delayMs = (v0 & 0x3f) * 20;
  if ((v1 & 0xff) === 0) {
    return {
      holdSec,
      delayMs,
      frameMs: 100,
      fadeSec: 0,
      plays: 1,
      special: true,
      durationMs: delayMs + 3000 + holdSec * 1000,
    };
  }
  const frameMs = FRAME_MS[(v1 >> 6) & 3];
  const fadeSec = FADE_SECS[(v1 >> 4) & 3];
  const playsNibble = v1 & 0x0f;
  const plays = playsNibble === 0 ? 1 : playsNibble;
  const durationMs = delayMs + 30 * frameMs * plays + holdSec * 1000 + fadeSec * 1000;
  return { holdSec, delayMs, frameMs, fadeSec, plays, special: false, durationMs };
}

export function paletteColorByte(paletteIdx: number, maskBits = 0xe0) {
  return ((maskBits & 0xe0) | (paletteIdx & 0x1f)) & 0xff;
}

export function vibrationByte(pattern = 0) {
  return (0xb0 | (pattern & 0x0f)) & 0xff;
}

export function fiveColorCountByte(count: number, centerPal: number) {
  const n = Math.max(1, Math.min(5, count | 0));
  return (((n & 0x07) << 5) | (centerPal & 0x1f)) & 0xff;
}

export function parseHexBytes(raw: string, expectedLen?: number) {
  const clean = String(raw || '').replace(/[^0-9a-fA-F]/g, '');
  if (!clean.length) return [];
  if (clean.length % 2) return [];
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  if (expectedLen != null && out.length !== expectedLen) return [];
  return out;
}

export function bytesToSpacedHex(bytes: number[]) {
  return (bytes || []).map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

export function ccRecord(mode: CcMode): number[] {
  if (mode === 'park') return [0xcc, 0x03, 0x00, 0x00, 0x00];
  if (mode === 'show') return [0xcc, 0x03, 0x00, 0x01, 0x00];
  if (mode === 'bench') return [0xcc, 0x05, 0x01, 0x01, 0x00, 0xa6, 0x00];
  return [];
}

/** Marker + CC wake. `off` falls back to the bench CC so a dedicated wake send still goes out. */
export function buildWakePacket(marker: number, mode: CcMode = 'bench') {
  const cc = ccRecord(mode === 'off' ? 'bench' : mode);
  return [marker & 0xff, 0x00, ...cc];
}

export function buildE9(v0: number, v1: number, program: number[]) {
  const body = [v0 & 0xff, v1 & 0xff, ...program.map((b) => b & 0xff)];
  return [0xe9, body.length & 0x1f, ...body];
}

export function c1Filter(id8: number[], anim = 0, nv = 0) {
  const id = padBytes(id8, 8);
  return [0xc1, 0x0b, 0x00, ...id, anim & 0xff, nv & 0xff];
}

export function e4Filter32(e4IdHex: string) {
  const id = parseHexBytes(e4IdHex, 4);
  if (id.length !== 4) return [];
  return [0xe4, 0x09, 0xff, 0xff, 0xff, 0xff, ...id, 0x00];
}

export function e5GroupFilter(group: number) {
  return [0xe5, 0x01, group & 0xff];
}

export function partyIdBytes(partyHex: string) {
  return parseHexBytes(partyHex, 4);
}

export function c1PartyFilter(partyHex: string) {
  const party = partyIdBytes(partyHex);
  if (party.length !== 4) return [];
  return c1Filter([0xff, 0xff, 0xff, 0xff, ...party], 0, 0);
}

export function assignGroupPacket(marker: number, id8: number[], group: number) {
  return [
    marker & 0xff,
    0x00,
    ...c1Filter(id8, 0, 0),
    0xe4,
    0x07,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    group & 0xff,
  ];
}

export function resetGroupsPacket(marker: number) {
  return [marker & 0xff, 0x00, 0xe5, 0x01, 0x00];
}

export function setPartyPacket(marker: number, id8: number[] | null, partyHex: string) {
  const party = partyIdBytes(partyHex);
  if (party.length !== 4) return [];
  const id = id8 && id8.length === 8 ? id8 : [0, 0, 0, 0, 0, 0, 0, 0];
  return [marker & 0xff, 0x00, 0xe6, 0x0d, 0x00, ...id, ...party];
}

export function clearPartyPacket(marker: number, id8: number[] | null = null) {
  return setPartyPacket(marker, id8, '00000000');
}

function padBytes(bytes: number[], len: number) {
  const out = (bytes || []).slice(0, len).map((b) => b & 0xff);
  while (out.length < len) out.push(0);
  return out;
}

export interface Rgb7 {
  r: number;
  g: number;
  b: number;
  flicker?: boolean;
  flickerG?: boolean;
  flickerB?: boolean;
}

export interface ShowBuildInput {
  showType: ShowTypeId;
  colorMode?: ColorMode;
  palette: number;
  mask: LedMaskId;
  dualCenter: number;
  dualRing: number;
  five: { c: number; tr: number; br: number; bl: number; tl: number };
  fiveCount: 1 | 2 | 3 | 4 | 5;
  fiveHighBits: boolean;
  fiveRaw: number[];
  twinkleRaw: number[];
  waitBeforeMs: number;
  chaseDir: 0x30 | 0x31;
  chaseStepTime: number | null;
  chaseBrightness: 'full' | 'breathe' | 'hold';
  chaseOscMode: number;
  chaseOscPeriod: number;
  chaseOscMin: number;
  rampColors: number[];
  rampTail: number[];
  rampRotate: boolean;
  rgb: Rgb7;
  fiveRgb: { c: Rgb7; tr: Rgb7; br: Rgb7; bl: Rgb7; tl: Rgb7 };
  builtinId: number;
  builtinColorA: number;
  builtinColorB: number;
  builtinGradient: number;
  builtinSpread: number;
  builtinPeriod: number;
  builtinOscMode: number;
  builtinOscPeriod: number;
  builtinHasOsc: boolean;
  builtinRotate: boolean;
  builtinStep: number | null;
  builtinTailExplicit: boolean;
  builtinColorRaw: number[];
  inlineGradientSetup: number[];
  bandPulseOscMode: number;
  bandPulseOscPeriod: number;
  periodSteps: number;
  fadeA: Rgb7;
  fadeB: Rgb7;
  gradientId: number;
  spinDir: 0x20 | 0x60;
  spinColorA: Rgb7;
  spinColorB: Rgb7;
  twinkleColor: number;
  twinkleAltColor: number;
  twinkleAlternate: boolean;
  twinkleChance: number;
  twinkleFade: number;
  blinkA: number;
  blinkB: number;
  blinkRgbA: Rgb7;
  blinkRgbB: Rgb7;
  twinkleRgb: Rgb7;
  builtinRgbA: Rgb7;
  builtinRgbB: Rgb7;
  fadePalA: number;
  fadePalB: number;
  customProgram: number[];
  vibration: number | null;
  partyProgramPrefix: boolean;
  partyHex: string;
}

export const DEFAULT_SHOW_INPUT: ShowBuildInput = {
  showType: 'solid',
  palette: 0x15,
  mask: 'all',
  dualCenter: 0x15,
  dualRing: 0x04,
  five: { c: 0x15, tr: 0x19, br: 0x04, bl: 0x12, tl: 0x1c },
  fiveCount: 5,
  fiveHighBits: false,
  fiveRaw: [],
  twinkleRaw: [],
  waitBeforeMs: 0,
  chaseDir: 0x30,
  chaseStepTime: 0x7f,
  chaseBrightness: 'full',
  chaseOscMode: 0x00,
  chaseOscPeriod: 0x13,
  chaseOscMin: 0x40,
  rampColors: [0x51, 0x5d],
  rampTail: [0xd0, 0x65, 0x00, 0xd1, 0x46, 0x57, 0xff],
  rampRotate: true,
  rgb: { r: 0x7f, g: 0x28, b: 0x00 },
  fiveRgb: {
    c: { r: 0x7f, g: 0x7f, b: 0x7f },
    tr: { r: 0x7f, g: 0x00, b: 0x00 },
    br: { r: 0x00, g: 0x7f, b: 0x00 },
    bl: { r: 0x00, g: 0x00, b: 0x7f },
    tl: { r: 0x7f, g: 0x7f, b: 0x00 },
  },
  builtinId: 0x90,
  builtinColorA: 0x15,
  builtinColorB: 0x04,
  builtinGradient: 0x80,
  builtinSpread: 0x40,
  builtinPeriod: 0x03,
  builtinOscMode: 0x06,
  builtinOscPeriod: 0x37,
  builtinHasOsc: true,
  builtinRotate: true,
  builtinStep: 0x25,
  builtinTailExplicit: false,
  builtinColorRaw: [],
  inlineGradientSetup: [],
  bandPulseOscMode: 0x05,
  bandPulseOscPeriod: 0x04,
  periodSteps: 0x0f,
  fadeA: { r: 0x00, g: 0x6f, b: 0x66 },
  fadeB: { r: 0x7f, g: 0x00, b: 0x40 },
  gradientId: 0x88,
  spinDir: 0x20,
  spinColorA: { r: 0xff, g: 0x00, b: 0x00 },
  spinColorB: { r: 0x00, g: 0x00, b: 0xff },
  twinkleColor: 0x1b,
  twinkleAltColor: 0x00,
  twinkleAlternate: false,
  twinkleChance: 0x19,
  twinkleFade: 0x02,
  blinkA: 0x15,
  blinkB: 0x04,
  blinkRgbA: { r: 0x7f, g: 0x00, b: 0x00 },
  blinkRgbB: { r: 0x00, g: 0x00, b: 0x7f },
  twinkleRgb: { r: 0x7f, g: 0x7f, b: 0x7f },
  builtinRgbA: { r: 0x7f, g: 0x00, b: 0x00 },
  builtinRgbB: { r: 0x00, g: 0x00, b: 0x7f },
  fadePalA: 0x18,
  fadePalB: 0x0d,
  customProgram: [],
  vibration: null,
  partyProgramPrefix: false,
  partyHex: '',
};

function rgbBytes(c: Rgb7) {
  return [
    c.flicker ? 0xf6 : clamp7(c.r),
    c.flickerG ? 0xf6 : clamp7(c.g),
    c.flickerB ? 0xf6 : clamp7(c.b),
  ];
}

function maskBits(mask: LedMaskId) {
  return LED_MASKS.find((m) => m.id === mask)?.bits ?? 0xe0;
}

function paletteSlots(center: number, rest: number[]) {
  return [0x0f, fiveColorCountByte(1 + rest.length, center), ...rest.map((pal) => pal & 0x1f)];
}

function twinkleColorBytes(input: ShowBuildInput) {
  if (input.twinkleRaw?.length === 5) {
    return [0x0f, ...input.twinkleRaw.map((b) => b & 0xff)];
  }
  const a = input.twinkleColor & 0x1f;
  const b = input.twinkleAltColor & 0x1f;
  if (!input.twinkleAlternate) {
    // Hardware recipe repeats A0|palette on every slot.
    const slot = (0xa0 | a) & 0xff;
    return [0x0f, slot, slot, slot, slot, slot];
  }
  return paletteSlots(a, [b, a, b, a]);
}

function clamp8(n: number) {
  return Math.max(0, Math.min(255, n | 0)) & 0xff;
}

function rgb8(c: Rgb7) {
  return [clamp8(c.r), clamp8(c.g), clamp8(c.b)];
}

function customGradientBytes(input: ShowBuildInput) {
  return [0x28, 0x06, ...rgb8(input.spinColorA), ...rgb8(input.spinColorB)];
}

export function isCustomGradientId(id: number) {
  const g = id & 0xff;
  return g === 0x7f || g === 0xfe || g === 0xff;
}

export function usesCustomGradient(input: ShowBuildInput) {
  if (input.showType === 'spin') return isCustomGradientId(input.gradientId);
  if (input.inlineGradientSetup?.length) return false;
  return input.showType === 'builtin'
    && builtinNeedsGradient(input.builtinId)
    && isCustomGradientId(input.builtinGradient);
}

export function resolveColorMode(input: ShowBuildInput): ColorMode {
  if (input.colorMode === 'palette' || input.colorMode === 'rgb') return input.colorMode;
  return defaultColorMode(input.showType);
}

function paletteToRgb7(idx: number): Rgb7 {
  const hex = MB_FIRMWARE_PALETTE.find((p) => p.idx === (idx & 0x1f))?.hex || '#000000';
  const n = parseInt(hex.slice(1), 16);
  return {
    r: Math.round(((n >> 16) & 0xff) / 2),
    g: Math.round(((n >> 8) & 0xff) / 2),
    b: Math.round((n & 0xff) / 2),
  };
}

function solidColorBytes(input: ShowBuildInput) {
  if (resolveColorMode(input) === 'rgb') return [0xd2, 0x55, ...rgbBytes(input.rgb)];
  return [0x0e, paletteColorByte(input.palette, maskBits(input.mask))];
}

function fivePaletteBytes(input: ShowBuildInput) {
  const count = Math.max(1, Math.min(5, input.fiveCount || 5));
  if (input.fiveRaw?.length === count) {
    return [0x0f, ...input.fiveRaw.map((b) => b & 0xff)];
  }
  const rest = [input.five.tr, input.five.br, input.five.bl, input.five.tl]
    .slice(0, count - 1)
    .map((pal) => (input.fiveHighBits ? 0xa0 : 0) | (pal & 0x1f));
  return [0x0f, fiveColorCountByte(count, input.five.c), ...rest];
}

function fiveRgbBytes(input: ShowBuildInput) {
  const order = [input.fiveRgb.c, input.fiveRgb.tr, input.fiveRgb.br, input.fiveRgb.bl, input.fiveRgb.tl];
  return [0x77, 0xde, 0x55, ...order.flatMap(rgbBytes)];
}

export function builtinNeedsColors(id: number) {
  return [0x82, 0x8b, 0x8d, 0x8f, 0x94, 0x95, 0xa5, 0xab, 0xae].includes(id & 0xff);
}

export function builtinNeedsGradient(id: number) {
  return [0x88, 0x96, 0x97].includes(id & 0xff);
}

function builtinColorSetup(input: ShowBuildInput) {
  const id = input.builtinId & 0xff;
  const rgb = resolveColorMode(input) === 'rgb';
  if (id === 0x95 || id === 0xab || id === 0xae) {
    if (id === 0xae) {
      return rgb ? [0xd2, 0x55, ...rgbBytes(input.twinkleRgb)] : twinkleColorBytes(input);
    }
    if (rgb) return [0xd2, 0x55, ...rgbBytes(input.builtinRgbA)];
    if (id === 0xab) return [0x0e, paletteColorByte(input.builtinColorA)];
    return paletteSlots(input.builtinColorA, [input.builtinColorA]);
  }
  if (rgb) return [0xd5, 0x55, ...rgbBytes(input.builtinRgbA), ...rgbBytes(input.builtinRgbB), 0x78];
  if (input.builtinColorRaw?.length >= 2) return [0x0f, ...input.builtinColorRaw.map((b) => b & 0xff)];
  return paletteSlots(input.builtinColorA, [input.builtinColorB]);
}

function builtinGradientTail(input: ShowBuildInput, id: number) {
  const explicit = !!input.builtinTailExplicit;
  const mode = explicit ? input.builtinOscMode : (id === 0x97 ? 0x05 : 0x06);
  const period = explicit ? input.builtinOscPeriod : (id === 0x97 ? 0x20 : 0x37);
  const step = explicit ? input.builtinStep : (id === 0x97 ? 0x00 : 0x25);
  const hasOsc = explicit ? input.builtinHasOsc !== false : true;
  const rotate = explicit ? input.builtinRotate !== false : true;
  const bytes: number[] = [];
  if (hasOsc) bytes.push(0xd1, 0x46, mode & 0xff, period & 0xff);
  if (rotate) bytes.push(0x30);
  if (step != null) bytes.push(0xd0, 0x4e, step & 0xff);
  return bytes;
}

function buildBuiltinProgram(input: ShowBuildInput, vib: number[]) {
  const id = input.builtinId & 0xff;
  const setup = builtinNeedsColors(id) ? builtinColorSetup(input) : [];
  if (id === 0x82) return [...setup, 0x58, 0xf4, 0x48, 0x82, 0xd1, 0x46, 0x06, 0x07, 0xd0, 0x65, 0x36, ...vib];
  if (id === 0x8b) return [...setup, 0x5a, 0x94, 0x07, 0x40, 0x48, 0x8b, ...vib];
  if (id === 0x8d) return [...setup, 0x58, 0x0f, 0x48, 0x8d, 0xd2, 0x46, 0x02, 0x0f, 0x55, ...vib];
  if (id === 0x8f) return [...setup, 0x48, 0x8f, 0xd1, 0x41, 0x2a, 0xc8, 0xd1, 0x46, 0x07, 0x01];
  if (id === 0x94) return [...setup, 0x5b, 0xf0, 0x31, 0x34, 0x37, 0x48, 0x94, 0xd1, 0x3d, 0x05, 0x07, ...vib];
  if (id === 0x95) return [...setup, 0x5b, 0xf0, 0x00, 0xfc, 0x37, 0x48, 0x95];
  if (id === 0xa5) return [...setup, 0x48, 0xa5, 0xd1, 0x65, input.builtinSpread & 0xff, input.builtinPeriod & 0xff, ...vib];
  if (id === 0xab) return [...setup, 0x7a, 0xec, 0x5c, 0x02, 0x28, 0x14, 0x28, 0x14, 0x48, 0xab, ...vib];
  if (id === 0xae) {
    return [
      ...setup,
      0x59,
      input.twinkleChance & 0xff,
      input.twinkleFade & 0xff,
      0x48,
      0xae,
      ...(input.vibration == null ? [0xb0] : vib),
    ];
  }
  const gradient = input.builtinGradient & 0xff;
  if (id === 0x88) return [0xd0, 0x0e, gradient, 0xd0, 0x4e, 0x1a, 0x48, 0x88, ...vib];
  if (id === 0x96 || id === 0x97) {
    const body = [0x48, id, 0xd0, 0x0e, gradient, ...builtinGradientTail(input, id), ...vib];
    return input.inlineGradientSetup?.length ? [...input.inlineGradientSetup.map((b) => b & 0xff), ...body] : body;
  }
  return [0x48, id, ...vib];
}

export function buildShowProgram(input: ShowBuildInput): number[] {
  const vib = input.vibration == null ? [] : [vibrationByte(input.vibration)];
  let program: number[] = [];
  const colorMode = resolveColorMode(input);
  switch (input.showType) {
    case 'solid':
    case 'rgb':
      program = [...solidColorBytes(input), ...vib];
      break;
    case 'dual':
      program = colorMode === 'rgb'
        ? [0xd5, 0x55, ...rgbBytes(input.fadeA), ...rgbBytes(input.fadeB), 0x78, ...vib]
        : input.fiveRaw?.length === 2
          ? [0x0f, ...input.fiveRaw.map((b) => b & 0xff), ...vib]
          : [0x0f, fiveColorCountByte(2, input.dualCenter), (input.fiveHighBits ? 0xa0 : 0) | (input.dualRing & 0x1f), ...vib];
      break;
    case 'five':
    case 'fiveRgb':
      program = colorMode === 'rgb'
        ? fiveRgbBytes(input)
        : [...fivePaletteBytes(input), ...vib];
      break;
    case 'chase':
      program = [
        ...fivePaletteBytes({ ...input, fiveCount: Math.max(2, Math.min(5, input.fiveCount || 5)) as 1 | 2 | 3 | 4 | 5 }),
        input.chaseDir === 0x31 ? 0x31 : 0x30,
        ...(input.chaseStepTime == null ? [] : [0x7b, input.chaseStepTime & 0xff]),
        ...(input.chaseBrightness === 'full' ? [] : [0xd0, 0x37, 0xf4]),
        ...(input.chaseBrightness === 'hold'
          ? [0xd2, 0x46, input.chaseOscMode & 0xff, input.chaseOscPeriod & 0xff, input.chaseOscMin & 0xff]
          : []),
        ...vib,
      ];
      break;
    case 'ramp': {
      const count = Math.max(1, Math.min(5, input.fiveCount || input.rampColors.length || 2));
      const colors = (input.rampColors?.length === count
        ? input.rampColors
        : fivePaletteBytes({ ...input, fiveCount: count as 1 | 2 | 3 | 4 | 5 }).slice(1)
      ).map((b) => b & 0xff);
      program = [
        0x0f,
        ...colors,
        0x58,
        0xf4,
        0x48,
        0x82,
        ...(input.rampTail || []).map((b) => b & 0xff),
        ...(input.rampRotate
          ? [
            input.chaseDir === 0x31 ? 0x31 : 0x30,
            ...(input.chaseStepTime == null ? [] : [0x7b, input.chaseStepTime & 0xff]),
          ]
          : []),
        ...vib,
      ];
      break;
    }
    case 'builtin':
      program = buildBuiltinProgram(input, vib);
      break;
    case 'bandPulse':
      program = [
        0x48, 0x96, 0xd0, 0x0e, input.builtinGradient & 0xff,
        0xd0, 0x4d, 0x83,
        0xd0, 0x37, 0xf0,
        0xd1, 0x3d, input.bandPulseOscMode & 0xff, input.bandPulseOscPeriod & 0xff,
        ...vib,
      ];
      break;
    case 'breathe':
      program = [
        ...(colorMode === 'palette'
          ? [0x0e, paletteColorByte(input.palette)]
          : [0xd2, 0x55, ...rgbBytes(input.rgb)]),
        0xd0,
        0x47,
        input.periodSteps & 0xff,
        0xd0,
        0x38,
        0xf4,
        ...vib,
      ];
      break;
    case 'crossfade': {
      const a = colorMode === 'palette' ? paletteToRgb7(input.fadePalA) : input.fadeA;
      const b = colorMode === 'palette' ? paletteToRgb7(input.fadePalB) : input.fadeB;
      program = [
        0xd5,
        0x55,
        ...rgbBytes(a),
        ...rgbBytes(b),
        0xd0,
        0x47,
        input.periodSteps & 0xff,
        0xd0,
        0x64,
        0xf4,
        0x58,
        0x0a,
        0x48,
        0xad,
        ...vib,
      ];
      break;
    }
    case 'spin':
      program = [
        0xd0,
        0x0e,
        input.gradientId & 0xff,
        0xd0,
        0x3e,
        input.periodSteps & 0xff,
        0xd1,
        0x4d,
        0xf0,
        input.spinDir,
        0x58,
        0x0d,
        0x48,
        0xad,
        ...vib,
      ];
      break;
    case 'twinkle':
      program = [
        ...(colorMode === 'rgb' ? [0xd2, 0x55, ...rgbBytes(input.twinkleRgb)] : twinkleColorBytes(input)),
        0x59,
        input.twinkleChance & 0xff,
        input.twinkleFade & 0xff,
        0x48,
        0xae,
        ...(input.vibration == null ? [0xb0] : vib),
      ];
      break;
    case 'blink':
      program = colorMode === 'rgb'
        ? [
          0xa0,
          0xd2, 0x55, ...rgbBytes(input.blinkRgbA),
          0xf3,
          0xd2, 0x55, ...rgbBytes(input.blinkRgbB),
          0xf3,
          0x45,
          0x02,
          ...vib,
        ]
        : [
          0xa0,
          0x0e,
          paletteColorByte(input.blinkA),
          0xf3,
          0x0e,
          paletteColorByte(input.blinkB),
          0xf3,
          0x45,
          0x02,
          ...vib,
        ];
      break;
    case 'stop':
      program = [0x0e, 0xfd];
      break;
    case 'custom':
    case 'instructions':
      program = [...(input.customProgram || [])];
      break;
    default:
      program = [];
  }
  if (input.waitBeforeMs) {
    program = [...waitBytesForMs(input.waitBeforeMs), ...program];
  }
  if (input.partyProgramPrefix) {
    const party = partyIdBytes(input.partyHex);
    if (party.length === 4) program = [0x32, ...party, ...program];
  }
  return program;
}

export function buildShowPrograms(input: ShowBuildInput): number[][] {
  const show = buildShowProgram(input);
  if (!usesCustomGradient(input)) return [show];
  return [customGradientBytes(input), show];
}

export function showStepInput(
  step: Partial<ShowBuildInput> | null | undefined,
  extras: Partial<ShowBuildInput> = {},
): ShowBuildInput {
  const showType = SHOW_TYPES.some((t) => t.id === step?.showType) ? step!.showType! : 'solid';
  return {
    ...DEFAULT_SHOW_INPUT,
    ...step,
    ...extras,
    showType,
    colorMode: step?.colorMode || extras.colorMode || defaultColorMode(showType),
  };
}

function sameGradientSetup(a: ShowBuildInput, b: ShowBuildInput) {
  return usesCustomGradient(a)
    && usesCustomGradient(b)
    && a.spinColorA.r === b.spinColorA.r
    && a.spinColorA.g === b.spinColorA.g
    && a.spinColorA.b === b.spinColorA.b
    && a.spinColorB.r === b.spinColorB.r
    && a.spinColorB.g === b.spinColorB.g
    && a.spinColorB.b === b.spinColorB.b;
}

/** Concatenate effect steps into one E9 program. Custom-gradient setup stays its own packet. */
export function buildShowProgramsFromSteps(
  steps: Array<Partial<ShowBuildInput>>,
  opts: {
    programLimit?: number;
    partyProgramPrefix?: boolean;
    partyHex?: string;
  } = {},
): number[][] {
  const inputs = (steps.length ? steps : [DEFAULT_SHOW_INPUT]).map((step) => showStepInput(step, {
    partyProgramPrefix: false,
    partyHex: opts.partyHex || step.partyHex || '',
  }));
  const programs: number[][] = [];
  let current: number[] = [];
  let lastGradient: ShowBuildInput | null = null;
  let partyUsed = false;

  const flush = () => {
    if (!current.length) return;
    programs.push(current);
    current = [];
  };

  for (const input of inputs) {
    if (usesCustomGradient(input) && !(lastGradient && sameGradientSetup(lastGradient, input))) {
      flush();
      programs.push(customGradientBytes(input));
      lastGradient = input;
    }
    let bytes = buildShowProgram(input);
    if (opts.partyProgramPrefix && !partyUsed) {
      const party = partyIdBytes(opts.partyHex || input.partyHex);
      if (party.length === 4) bytes = [0x32, ...party, ...bytes];
      partyUsed = true;
    }
    current.push(...bytes);
  }
  flush();
  return programs.length ? programs : [[]];
}

export const SHOW_PROGRAM_LIMIT = 18;

export function showProgramTooLong(programs: number[][], limit = SHOW_PROGRAM_LIMIT) {
  return programs.some((prog) => prog[0] !== 0x28 && prog.length > limit);
}

export interface TargetBuildInput {
  mode: TargetMode;
  bandId: number[];
  group: number;
  partyHex: string;
  e4IdHex: string;
}

export function buildTargetFilters(target: TargetBuildInput): number[] {
  switch (target.mode) {
    case 'band':
      return target.bandId.length === 8 ? c1Filter(target.bandId, 0, 0) : [];
    case 'group':
      return e5GroupFilter(target.group);
    case 'party':
      return c1PartyFilter(target.partyHex);
    case 'e4':
      return e4Filter32(target.e4IdHex);
    default:
      return [];
  }
}

export interface PacketBuildInput {
  marker: number | null;
  cc: CcMode;
  target: TargetBuildInput;
  v0: number;
  v1: number;
  program: number[];
}

export function wrapShowPacket(input: PacketBuildInput) {
  const out: number[] = [];
  if (input.marker != null) out.push(input.marker & 0xff, 0x00);
  out.push(...ccRecord(input.cc));
  out.push(...buildTargetFilters(input.target));
  if (input.program.length) out.push(...buildE9(input.v0, input.v1, input.program));
  return out;
}

export function packetBudget(payload: number[], programLen: number, hasCc: boolean) {
  const mfr = 2 + payload.length;
  return {
    programLen,
    programLimit: hasCc ? 11 : 18,
    mfrLen: mfr,
    mfrLimitFlags: 26,
    mfrLimitNoFlags: 29,
    overProgram: programLen > (hasCc ? 11 : 18),
    overMfr: mfr > 26,
  };
}

export function closeEnoughWled(showType: ShowTypeId, program: number[]) {
  if (program.includes(0xf6)) return 'Flicker';
  switch (showType) {
    case 'solid':
    case 'dual':
    case 'five':
    case 'rgb':
    case 'fiveRgb':
      return 'Solid';
    case 'builtin': {
      const at = program.indexOf(0x48);
      const id = at >= 0 ? program[at + 1] : program[1];
      if (program.some((b, i) => b === 0xd0 && program[i + 1] === 0x4d && program[i + 2] === 0x83)) return 'Pulse';
      if (id === 0x90 || id === 0x96) return 'Chase';
      if (id === 0xae || id === 0x8f || id === 0xab) return 'Twinkle';
      if (id === 0x88 || id === 0x97) return 'Colorloop';
      if (id === 0x92) return 'Strobe';
      if (id === 0x8b || id === 0x94 || id === 0x95) return 'Breathe';
      if (id === 0x8d) return 'Fade';
      return 'Solid';
    }
    case 'bandPulse':
      return 'Pulse';
    case 'breathe':
      return 'Breathe';
    case 'crossfade':
      return 'Fade';
    case 'chase':
    case 'spin':
      return 'Chase';
    case 'ramp':
      return program.includes(0x30) || program.includes(0x31) ? 'Chase' : 'Fade';
    case 'twinkle':
      return 'Twinkle';
    case 'blink':
      return 'Blink';
    case 'stop':
      return 'Fade to black';
    default:
      return 'Solid';
  }
}

export interface ShowRecipe {
  id: string;
  label: string;
  payload: number[];
  form?: Partial<ShowBuildInput> & { v0?: number; v1?: number; cc?: CcMode };
}

function recipePayload(hex: string) {
  return parseHexBytes(hex);
}

/** Section 14 recipes. Payload starts with marker E0; UI rotates it on send. */
export const SHOW_RECIPES: ShowRecipe[] = [
  {
    id: 'solid-red',
    label: 'Solid red, 13.5 s',
    payload: recipePayload('E000E90400090EF5'),
    form: { showType: 'solid', palette: 0x15, mask: 'all', v0: 0x00, v1: 0x09 },
  },
  {
    id: 'pink-buzz',
    label: 'Pink + long buzz',
    payload: recipePayload('E000E90500010EEDBB'),
    form: { showType: 'solid', palette: 0x0d, mask: 'all', vibration: 11, v0: 0x00, v1: 0x01 },
  },
  {
    id: 'rgb-orange',
    label: 'Exact RGB (orange)',
    payload: recipePayload('E000E9070009D2557F2800'),
    form: { showType: 'rgb', colorMode: 'rgb', rgb: { r: 0x7f, g: 0x28, b: 0x00 }, v0: 0x00, v1: 0x09 },
  },
  {
    id: 'five-palette',
    label: 'Five palette colors',
    payload: recipePayload('E000E90800090FB51904121C'),
    form: {
      showType: 'five',
      fiveCount: 5,
      five: { c: 0x15, tr: 0x19, br: 0x04, bl: 0x12, tl: 0x1c },
      v0: 0x00,
      v1: 0x09,
    },
  },
  {
    id: 'five-rgb',
    label: 'Five exact colors',
    payload: recipePayload('E000E914000F77DE557F7F7F7F0000007F0000007F7F7F00'),
    form: { showType: 'fiveRgb', colorMode: 'rgb', v0: 0x00, v1: 0x0f },
  },
  {
    id: 'blink',
    label: 'Red/blue blink',
    payload: recipePayload('E000E90B0041A00EF5F30EE4F34502'),
    form: { showType: 'blink', blinkA: 0x15, blinkB: 0x04, v0: 0x00, v1: 0x41 },
  },
  {
    id: 'breathe',
    label: 'Breathing orange',
    payload: recipePayload('E000E90D0047D2557F2800D0470FD038F4'),
    form: {
      showType: 'breathe',
      colorMode: 'rgb',
      rgb: { r: 0x7f, g: 0x28, b: 0x00 },
      periodSteps: 0x0f,
      v0: 0x00,
      v1: 0x47,
    },
  },
  {
    id: 'crossfade',
    label: 'Teal/magenta cross-fade',
    payload: recipePayload('E000E9140047D555006F667F0040D0470FD064F4580A48AD'),
    form: { showType: 'crossfade', colorMode: 'rgb', periodSteps: 0x0f, v0: 0x00, v1: 0x47 },
  },
  {
    id: 'spin-ccw',
    label: 'Rotating pink/mint, CCW',
    payload: recipePayload('E000E9100047D00E88D03E0FD14DF020580D48AD'),
    form: { showType: 'spin', gradientId: 0x88, spinDir: 0x20, periodSteps: 0x0f, v0: 0x00, v1: 0x47 },
  },
  {
    id: 'spin-cw',
    label: 'Rotating pink/mint, CW',
    payload: recipePayload('E000E9100047D00E88D03E0FD14DF060580D48AD'),
    form: { showType: 'spin', gradientId: 0x88, spinDir: 0x60, periodSteps: 0x0f, v0: 0x00, v1: 0x47 },
  },
  {
    id: 'spin-fast',
    label: 'Fast blue/cyan spin',
    payload: recipePayload('E000E9100047D00EA0D03E05D14DF060580D48AD'),
    form: { showType: 'spin', gradientId: 0xa0, spinDir: 0x60, periodSteps: 0x05, v0: 0x00, v1: 0x47 },
  },
  {
    id: 'rainbow-spin',
    label: 'Rainbow spin',
    payload: recipePayload('E000E90A0041D00E80D04E1A4888'),
    form: {
      showType: 'custom',
      customProgram: recipePayload('D00E80D04E1A4888'),
      v0: 0x00,
      v1: 0x41,
    },
  },
  {
    id: 'twinkle',
    label: 'White twinkle',
    payload: recipePayload('E000E90E00150FBBBBBBBBBB59190248AEB0'),
    form: { showType: 'twinkle', twinkleChance: 0x19, twinkleFade: 0x02, v0: 0x00, v1: 0x15 },
  },
  {
    id: 'red-dot',
    label: 'Red dot rotating around',
    payload: recipePayload('E000E90800470F5504307B7F'),
    form: {
      showType: 'chase',
      fiveCount: 2,
      five: { c: 0x15, tr: 0x04, br: 0x04, bl: 0x04, tl: 0x04 },
      chaseDir: 0x30,
      chaseStepTime: 0x7f,
      chaseBrightness: 'full',
      v0: 0x00,
      v1: 0x47,
    },
  },
  {
    id: 'yellow-outer-circle',
    label: 'Yellow outer circle, inner blink',
    payload: recipePayload('E100E914004C0F515D58F44882D06500D14657FF307B00B0'),
    form: {
      showType: 'ramp',
      fiveCount: 2,
      five: { c: 0x11, tr: 0x1d, br: 0x1d, bl: 0x1d, tl: 0x1d },
      rampColors: [0x51, 0x5d],
      rampTail: [0xd0, 0x65, 0x00, 0xd1, 0x46, 0x57, 0xff],
      rampRotate: true,
      chaseDir: 0x30,
      chaseStepTime: 0x00,
      vibration: 0,
      v0: 0x00,
      v1: 0x4c,
    },
  },
  {
    id: 'luminous-rwb-chase',
    label: 'Luminous red/white/blue chase, half brightness',
    payload: recipePayload('E100E91200480FBBB5A4B5A430D037F4D246001340B0'),
    form: {
      showType: 'chase',
      fiveCount: 5,
      five: { c: 0x1b, tr: 0x15, br: 0x04, bl: 0x15, tl: 0x04 },
      fiveHighBits: true,
      chaseDir: 0x30,
      chaseStepTime: null,
      chaseBrightness: 'hold',
      chaseOscMode: 0x00,
      chaseOscPeriod: 0x13,
      chaseOscMin: 0x40,
      vibration: 0,
      v0: 0x00,
      v1: 0x48,
    },
  },
  {
    id: 'green-ring',
    label: 'Green ring, center off',
    payload: recipePayload('E000E90600470EF97A1E'),
    form: {
      showType: 'custom',
      customProgram: recipePayload('0EF97A1E'),
      v0: 0x00,
      v1: 0x47,
    },
  },
  {
    id: 'stop',
    label: 'Stop (go dark)',
    payload: recipePayload('E000E90400040EFD'),
    form: { showType: 'stop', v0: 0x00, v1: 0x04 },
  },
];

export function applyRecipeMarker(payload: number[], marker: number) {
  const out = [...payload];
  if (out.length >= 2 && isMarker(out[0]) && out[1] === 0x00) out[0] = marker & 0xff;
  return out;
}

export function bandTargetId(band: {
  longRangeId?: string;
  advertisedId?: string;
} | null | undefined) {
  if (!band) return [];
  const lr = parseHexBytes(band.longRangeId || '', 8);
  if (lr.length === 8) return lr;
  return parseHexBytes(band.advertisedId || '', 8);
}

export interface MagicBandPoolEntry {
  id: string;
  name: string;
  longRangeId: string;
  advertisedId: string;
  firmware: string;
  batteryPct: number | null;
  lastSeenAt: number | null;
  lastRssi: number | null;
  group: number;
  party: string;
  notes: string;
}

export function normalizeMagicBand(raw: any, fallbackId: string): MagicBandPoolEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id ? raw.id : fallbackId;
  const hex8 = (v: unknown) => {
    const bytes = parseHexBytes(String(v || ''), 8);
    return bytes.length === 8 ? bytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase() : '';
  };
  const partyBytes = parseHexBytes(String(raw.party || ''), 4);
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Band',
    longRangeId: hex8(raw.longRangeId),
    advertisedId: hex8(raw.advertisedId),
    firmware: typeof raw.firmware === 'string' ? raw.firmware : String(raw.firmware ?? ''),
    batteryPct: Number.isFinite(Number(raw.batteryPct)) ? Number(raw.batteryPct) : null,
    lastSeenAt: Number.isFinite(Number(raw.lastSeenAt)) ? Number(raw.lastSeenAt) : null,
    lastRssi: Number.isFinite(Number(raw.lastRssi)) ? Number(raw.lastRssi) : null,
    group: Math.max(0, Math.min(255, Number(raw.group) || 0)),
    party: partyBytes.length === 4
      ? partyBytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
      : '',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
  };
}

export function normalizeMagicBands(raw: unknown): MagicBandPoolEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row, i) => normalizeMagicBand(row, `band-${i}`))
    .filter((row): row is MagicBandPoolEntry => !!row);
}
