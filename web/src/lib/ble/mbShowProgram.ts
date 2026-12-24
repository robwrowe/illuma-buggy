/**
 * MagicBand+ show-program builders from the remote advertisements findings.
 * Payloads omit the 8301 company ID (WandSimulator /send prepends it).
 */

export const MARKERS = [0xe0, 0xe1, 0xe2, 0xe3] as const;

export const HOLD_SECS = [0, 0.5, 1, 2] as const;
export const FADE_SECS = [0, 0.5, 1, 2] as const;
export const FRAME_MS = [50, 100, 250, 500] as const;

export const LED_MASKS = [
  { id: 'all', label: 'All LEDs', bits: 0xe0 },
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
  { id: 'five', label: 'Five palette (0F ×5)' },
  { id: 'rgb', label: 'Exact RGB (D2 55)' },
  { id: 'fiveRgb', label: 'Five RGB (77 DE 55)' },
  { id: 'builtin', label: 'Built-in (48)' },
  { id: 'breathe', label: 'Breathe' },
  { id: 'crossfade', label: 'Cross-fade' },
  { id: 'spin', label: 'Gradient spin' },
  { id: 'twinkle', label: 'Twinkle' },
  { id: 'blink', label: 'Blink loop' },
  { id: 'stop', label: 'Black stop (0E FD)' },
  { id: 'custom', label: 'Custom program' },
] as const;

export type ShowTypeId = (typeof SHOW_TYPES)[number]['id'];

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
] as const;

export const GRADIENTS = [
  { id: 0x80, label: '80 — rainbow' },
  { id: 0x81, label: '81 — orchid / lavender / crimson' },
  { id: 0x82, label: '82 — blue / royal / orange' },
  { id: 0x83, label: '83 — red / blue / green / orange' },
  { id: 0x84, label: '84 — amber mix' },
  { id: 0x85, label: '85 — red through pink' },
  { id: 0x86, label: '86 — red / white / blue' },
  { id: 0x87, label: '87 — green / white / red' },
  { id: 0x88, label: '88 — hot pink / mint' },
  { id: 0x89, label: '89 — purple mix' },
  { id: 0x9f, label: '9F — red / pink' },
  { id: 0xa0, label: 'A0 — blue / cyan' },
  { id: 0xa1, label: 'A1 — purple / red' },
  { id: 0x7f, label: '7F — custom gradient' },
] as const;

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
  return MB_FIRMWARE_PALETTE.map((p) => {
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

export function fiveColorCountByte(count: 2 | 5, centerPal: number) {
  const top = count === 5 ? 0xa0 : 0x40;
  return (top | (centerPal & 0x1f)) & 0xff;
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
}

export interface ShowBuildInput {
  showType: ShowTypeId;
  palette: number;
  mask: LedMaskId;
  dualCenter: number;
  dualRing: number;
  five: { c: number; tr: number; br: number; bl: number; tl: number };
  rgb: Rgb7;
  fiveRgb: { c: Rgb7; tr: Rgb7; br: Rgb7; bl: Rgb7; tl: Rgb7 };
  builtinId: number;
  periodSteps: number;
  fadeA: Rgb7;
  fadeB: Rgb7;
  gradientId: number;
  spinDir: 0x20 | 0x60;
  twinkleChance: number;
  twinkleFade: number;
  blinkA: number;
  blinkB: number;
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
  rgb: { r: 0x7f, g: 0x28, b: 0x00 },
  fiveRgb: {
    c: { r: 0x7f, g: 0x7f, b: 0x7f },
    tr: { r: 0x7f, g: 0x00, b: 0x00 },
    br: { r: 0x00, g: 0x7f, b: 0x00 },
    bl: { r: 0x00, g: 0x00, b: 0x7f },
    tl: { r: 0x7f, g: 0x7f, b: 0x00 },
  },
  builtinId: 0x90,
  periodSteps: 0x0f,
  fadeA: { r: 0x00, g: 0x6f, b: 0x66 },
  fadeB: { r: 0x7f, g: 0x00, b: 0x40 },
  gradientId: 0x88,
  spinDir: 0x20,
  twinkleChance: 0x19,
  twinkleFade: 0x02,
  blinkA: 0x15,
  blinkB: 0x04,
  customProgram: [],
  vibration: null,
  partyProgramPrefix: false,
  partyHex: '',
};

function rgbBytes(c: Rgb7) {
  if (c.flicker) return [0xf6, clamp7(c.g), clamp7(c.b)];
  return [clamp7(c.r), clamp7(c.g), clamp7(c.b)];
}

function maskBits(mask: LedMaskId) {
  return LED_MASKS.find((m) => m.id === mask)?.bits ?? 0xe0;
}

export function buildShowProgram(input: ShowBuildInput): number[] {
  const vib = input.vibration == null ? [] : [vibrationByte(input.vibration)];
  let program: number[] = [];
  switch (input.showType) {
    case 'solid':
      program = [0x0e, paletteColorByte(input.palette, maskBits(input.mask)), ...vib];
      break;
    case 'dual':
      program = [0x0f, fiveColorCountByte(2, input.dualCenter), input.dualRing & 0x1f, ...vib];
      break;
    case 'five':
      program = [
        0x0f,
        fiveColorCountByte(5, input.five.c),
        input.five.tr & 0x1f,
        input.five.br & 0x1f,
        input.five.bl & 0x1f,
        input.five.tl & 0x1f,
        ...vib,
      ];
      break;
    case 'rgb':
      program = [0xd2, 0x55, ...rgbBytes(input.rgb), ...vib];
      break;
    case 'fiveRgb': {
      const order = [input.fiveRgb.c, input.fiveRgb.tr, input.fiveRgb.br, input.fiveRgb.bl, input.fiveRgb.tl];
      program = [0x77, 0xde, 0x55, ...order.flatMap(rgbBytes)];
      break;
    }
    case 'builtin':
      program = [0x48, input.builtinId & 0xff, ...vib];
      break;
    case 'breathe':
      program = [
        0xd2,
        0x55,
        ...rgbBytes(input.rgb),
        0xd0,
        0x47,
        input.periodSteps & 0xff,
        0xd0,
        0x38,
        0xf4,
        ...vib,
      ];
      break;
    case 'crossfade':
      program = [
        0xd5,
        0x55,
        ...rgbBytes(input.fadeA),
        ...rgbBytes(input.fadeB),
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
        0x0f,
        0xbb,
        0xbb,
        0xbb,
        0xbb,
        0xbb,
        0x59,
        input.twinkleChance & 0xff,
        input.twinkleFade & 0xff,
        0x48,
        0xae,
        ...(input.vibration == null ? [0xb0] : vib),
      ];
      break;
    case 'blink':
      program = [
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
      program = [...(input.customProgram || [])];
      break;
    default:
      program = [];
  }
  if (input.partyProgramPrefix) {
    const party = partyIdBytes(input.partyHex);
    if (party.length === 4) program = [0x32, ...party, ...program];
  }
  return program;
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
  if (program.includes(0xf6) || (showType === 'rgb' && program[2] === 0xf6)) return 'Flicker';
  switch (showType) {
    case 'solid':
    case 'dual':
    case 'five':
    case 'rgb':
    case 'fiveRgb':
      return 'Solid';
    case 'builtin':
      if (program[1] === 0x90) return 'Chase';
      if (program[1] === 0xae) return 'Twinkle';
      if (program[1] === 0x88) return 'Colorloop';
      if (program[1] === 0x92) return 'Strobe';
      return 'Solid';
    case 'breathe':
      return 'Breathe';
    case 'crossfade':
      return 'Fade';
    case 'spin':
      return 'Chase';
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
    form: { showType: 'rgb', rgb: { r: 0x7f, g: 0x28, b: 0x00 }, v0: 0x00, v1: 0x09 },
  },
  {
    id: 'five-palette',
    label: 'Five palette colors',
    payload: recipePayload('E000E90800090FB51904121C'),
    form: {
      showType: 'five',
      five: { c: 0x15, tr: 0x19, br: 0x04, bl: 0x12, tl: 0x1c },
      v0: 0x00,
      v1: 0x09,
    },
  },
  {
    id: 'five-rgb',
    label: 'Five exact colors',
    payload: recipePayload('E000E914000F77DE557F7F7F7F0000007F0000007F7F7F00'),
    form: { showType: 'fiveRgb', v0: 0x00, v1: 0x0f },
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
    form: { showType: 'crossfade', periodSteps: 0x0f, v0: 0x00, v1: 0x47 },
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
      showType: 'custom',
      customProgram: recipePayload('0F5504307B7F'),
      v0: 0x00,
      v1: 0x47,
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
