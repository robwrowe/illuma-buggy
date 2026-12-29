/**
 * Band-dependent MagicBand+ colour groups.
 * Each band holds a unit number 0-255 (register 03).
 */
import { disneyPayload, e9ShowProgram, e9ShowRecord, hexToBytes } from './e9Decode';
import { splitShowInstructions } from './mbInstructions';
import { gradientStopAt, gradientTable } from './mbGradients';

const PALETTE_NAMES = [
  'sky blue', 'cornflower blue', 'royal blue', 'indigo', 'blue', 'lavender',
  'light lavender', 'violet', 'purple', 'light pink-purple', 'orchid', 'magenta',
  'hot pink', 'pink', 'crimson', 'amber', 'light orange', 'amber 11', 'yellow',
  'dark orange', 'orange', 'red', 'cyan', 'mint', 'teal green', 'green', 'lime',
  'cool white', 'white', 'black (off)', 'personal color', 'random',
];
const PALETTE_HEX = [
  '#64C8FF', '#4489FF', '#1050FD', '#2800FF', '#0000FF', '#B74DFF', '#D799FF', '#6009E3',
  '#AF00FF', '#F361F3', '#C336C3', '#C10BC1', '#FF00E8', '#FF00C8', '#FF000A', '#FF8205',
  '#FFA020', '#FF8C05', '#FFFF00', '#FF6400', '#FF3200', '#FF0000', '#00FFFF', '#32FFC8',
  '#00C878', '#00FF00', '#6EFF00', '#E6E6FF', '#FFFFFF', '#000000', '#FF9933', '#FF00FF',
];

export interface BandColorGroup {
  index: number;
  from: number;
  to: number;
  name: string;
  pal: number;
  hex: string;
}

export interface BandColorSplit {
  cause: 'unit-condition' | 'gradient-position';
  groups: BandColorGroup[];
  sentence: string;
}

function palName(pal: number) {
  return PALETTE_NAMES[pal & 0x1f] || 'unknown';
}

function palHex(pal: number) {
  return PALETTE_HEX[pal & 0x1f] || '#000000';
}

function group(index: number, from: number, to: number, pal: number, name?: string): BandColorGroup {
  return {
    index,
    from,
    to,
    pal: pal & 0x1f,
    name: name || palName(pal),
    hex: palHex(pal),
  };
}

export function conditionThreshold(value: number) {
  const v = value & 0xff;
  return v < 0x80 ? v * 2 : v;
}

function pct(from: number, to: number) {
  return Math.round(((to - from + 1) / 256) * 100);
}

function describeGroups(groups: BandColorGroup[]) {
  if (groups.length === 2) {
    const a = groups[0];
    const b = groups[1];
    return `About ${pct(a.from, a.to)}% of bands show ${a.name}, the rest ${b.name}`;
  }
  return groups
    .map((g) => `${g.name} (${g.from}-${g.to})`)
    .join(', ');
}

function paletteFrom0E(byte: number) {
  return byte & 0x1f;
}

export function findBandColorSplit(program: number[] | null | undefined): BandColorSplit | null {
  const prog = (program || []).map((b) => b & 0xff);
  if (!prog.length) return null;
  const instructions = splitShowInstructions(prog);

  const condAt = instructions.findIndex((ins) => ins.bytes[0] === 0x89 && ins.bytes[1] === 0x83);
  if (condAt >= 0) {
    const cond = instructions[condAt];
    const threshold = conditionThreshold(cond.bytes[2] ?? 0);
    const before = [...instructions.slice(0, condAt)].reverse().find((ins) => ins.bytes[0] === 0x0e && ins.bytes[1] !== 0xfd);
    const after = instructions.slice(condAt + 1).find((ins) => ins.bytes[0] === 0x0e && ins.bytes[1] !== 0xfd);
    if (before && after && threshold > 0 && threshold < 256) {
      const continuePal = paletteFrom0E(after.bytes[1]);
      const stopPal = paletteFrom0E(before.bytes[1]);
      const groups = [
        group(0, 0, threshold - 1, continuePal),
        group(1, threshold, 255, stopPal),
      ];
      return { cause: 'unit-condition', groups, sentence: describeGroups(groups) };
    }
  }

  const gradSet = instructions.find((ins) => ins.bytes[0] === 0xd0 && ins.bytes[1] === 0x0e);
  const posFromUnit = instructions.some((ins) => ins.bytes[0] === 0xd0 && ins.bytes[1] === 0x4d && ins.bytes[2] === 0x83);
  if (gradSet && posFromUnit) {
    const tableId = gradSet.bytes[2] ?? 0;
    const tableRow = gradientTable(tableId);
    if (tableRow && !tableRow.custom && tableRow.stops.length) {
      const groups = tableRow.stops.map((s, i) => group(i, s.from, s.to, s.pal, s.name));
      return {
        cause: 'gradient-position',
        groups,
        sentence: `Bands split by unit number: ${describeGroups(groups)}`,
      };
    }
  }
  return null;
}

export function findBandColorSplitFromPayload(payload: number[] | string): BandColorSplit | null {
  const bytes = typeof payload === 'string' ? disneyPayload(hexToBytes(payload)) : disneyPayload(payload);
  const program = e9ShowProgram(bytes);
  return findBandColorSplit(Array.isArray(program) ? program.map((b) => Number(b) & 0xff) : null);
}

/**
 * Collapse `89 83 xx` into the colour this one band would keep.
 * Test MB / WLED is a single MagicBand, so the other branch and the
 * condition itself have to come out before the nine-look table can match.
 */
export function resolveUnitConditionProgram(program: number[] | null | undefined, unit = 0): number[] | null {
  const prog = (program || []).map((b) => b & 0xff);
  if (!prog.length) return null;
  const instructions = splitShowInstructions(prog);
  const condAt = instructions.findIndex((ins) => ins.bytes[0] === 0x89 && ins.bytes[1] === 0x83);
  if (condAt < 0) return null;
  const threshold = conditionThreshold(instructions[condAt].bytes[2] ?? 0);
  if (threshold <= 0 || threshold >= 256) return null;
  let beforeAt = -1;
  for (let i = condAt - 1; i >= 0; i -= 1) {
    if (instructions[i].bytes[0] === 0x0e && instructions[i].bytes[1] !== 0xfd) {
      beforeAt = i;
      break;
    }
  }
  const afterAt = instructions.findIndex((ins, i) => (
    i > condAt && ins.bytes[0] === 0x0e && ins.bytes[1] !== 0xfd
  ));
  if (beforeAt < 0 || afterAt < 0) return null;
  const dropColorAt = (unit & 0xff) < threshold ? beforeAt : afterAt;
  return instructions
    .filter((_, i) => i !== condAt && i !== dropColorAt)
    .flatMap((ins) => ins.bytes);
}

function rewriteE9Program(payloadBytes, nextProgram: number[]) {
  const bytes = Array.from(payloadBytes || []).map((b) => Number(b) & 0xff);
  const rec = e9ShowRecord(bytes);
  if (!rec) return bytes;
  const bodyLen = 2 + nextProgram.length;
  if (bodyLen > 0x1f) return bytes;
  return [
    ...bytes.slice(0, rec.index),
    0xe9,
    bodyLen,
    bytes[rec.index + 2] ?? 0,
    bytes[rec.index + 3] ?? 0,
    ...nextProgram,
    ...bytes.slice(rec.index + 2 + rec.len),
  ];
}

/** Rewrite an E9 payload so direct fire sees one band's colour, not both branches. */
export function resolveUnitConditionPayload(payloadBytes, unit = 0) {
  const bytes = Array.from(payloadBytes || []).map((b) => Number(b) & 0xff);
  const program = e9ShowProgram(bytes);
  const nextProgram = resolveUnitConditionProgram(program, unit);
  if (!nextProgram) return bytes;
  return rewriteE9Program(bytes, nextProgram);
}

/**
 * Collapse `D0 4D 83` (gradient position from unit number) into the one
 * stop this band would show, as a solid `0E` colour.
 */
export function resolveGradientPositionProgram(program: number[] | null | undefined, unit = 0): number[] | null {
  const prog = (program || []).map((b) => b & 0xff);
  if (!prog.length) return null;
  const instructions = splitShowInstructions(prog);
  const gradAt = instructions.findIndex((ins) => ins.bytes[0] === 0xd0 && ins.bytes[1] === 0x0e);
  const posAt = instructions.findIndex((ins) => (
    ins.bytes[0] === 0xd0 && ins.bytes[1] === 0x4d && ins.bytes[2] === 0x83
  ));
  if (gradAt < 0 || posAt < 0) return null;
  const tableId = instructions[gradAt].bytes[2] ?? 0;
  const stop = gradientStopAt(tableId, unit);
  if (!stop) return null;
  const color = [0x0e, 0xe0 | (stop.pal & 0x1f)];
  const out: number[] = [];
  let inserted = false;
  instructions.forEach((ins, i) => {
    if (i === gradAt || i === posAt) return;
    out.push(...ins.bytes);
    if (!inserted && ins.bytes[0] === 0x48) {
      out.push(...color);
      inserted = true;
    }
  });
  if (!inserted) out.unshift(...color);
  return out;
}

export function resolveGradientPositionPayload(payloadBytes, unit = 0) {
  const bytes = Array.from(payloadBytes || []).map((b) => Number(b) & 0xff);
  const program = e9ShowProgram(bytes);
  const nextProgram = resolveGradientPositionProgram(program, unit);
  if (!nextProgram) return bytes;
  return rewriteE9Program(bytes, nextProgram);
}

/** Direct Test MB fire: one band, one colour, then the nine-look table. */
export function resolveDirectShowPayload(payloadBytes, unit = 0) {
  return resolveGradientPositionPayload(resolveUnitConditionPayload(payloadBytes, unit), unit);
}

export function bandGroupForUnit(split: BandColorSplit | null, unit: number): BandColorGroup | null {
  if (!split) return null;
  const n = unit & 0xff;
  return split.groups.find((g) => n >= g.from && n <= g.to) || split.groups[split.groups.length - 1] || null;
}

export interface PacketAudienceInfo {
  kind: BandColorSplit['cause'];
  short: string;
  detail: string;
  forUnit: string | null;
  groups: BandColorGroup[];
}

/** Labels packets whose look depends on band unit / ID. */
export function packetAudienceInfo(payload: number[] | string, unit = 0): PacketAudienceInfo | null {
  const split = findBandColorSplitFromPayload(payload);
  if (!split) return null;
  const chosen = bandGroupForUnit(split, unit);
  const rangeLabel = split.groups
    .map((g) => `ID ${g.from}–${g.to}`)
    .join(' · ');
  const short = split.cause === 'unit-condition'
    ? `Unit split ${rangeLabel}`
    : `Gradient by ID ${rangeLabel}`;
  return {
    kind: split.cause,
    short,
    detail: split.sentence,
    forUnit: chosen ? `${chosen.name} (unit ${unit & 0xff})` : null,
    groups: split.groups,
  };
}

export function unitForBandGroup(split: BandColorSplit | null, groupIndex: number) {
  const g = split?.groups[groupIndex] || split?.groups[0];
  if (!g) return 0;
  return g.from;
}

export function bandGroupSentence(split: BandColorSplit | null, unit?: number | null) {
  if (!split) return '';
  if (unit == null) return split.sentence;
  const chosen = bandGroupForUnit(split, unit);
  if (!chosen) return split.sentence;
  return `${split.sentence}. Band group ${chosen.index}: ${chosen.name}`;
}

export function resolveBandGroupUnit(
  mode: string | undefined,
  groupIndex: number,
  unitNumber: number,
  split: BandColorSplit | null,
  randomUnit = Math.floor(Math.random() * 256),
) {
  if (!split) return null;
  if (mode === 'random') return randomUnit & 0xff;
  if (mode === 'unit') return unitNumber & 0xff;
  if (mode === 'fixed') return unitForBandGroup(split, groupIndex);
  return null;
}

/** Colour group a rule's `bandGroup` picks for this payload, or null when unused. */
export function resolveBandGroup(
  payload,
  bandGroup: { mode?: string; group?: number } | null | undefined,
  unitNumber: number,
): BandColorGroup | null {
  if (!bandGroup?.mode || bandGroup.mode === 'extract') return null;
  const split = findBandColorSplitFromPayload(payload);
  const unit = resolveBandGroupUnit(bandGroup.mode, Number(bandGroup.group) || 0, unitNumber, split);
  return unit == null ? null : bandGroupForUnit(split, unit);
}

export function gradientColorForUnit(tableId: number, unit: number) {
  return gradientStopAt(tableId, unit);
}
