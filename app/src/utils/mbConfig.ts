import { withSegRefDefaults } from './configMigration';

export interface WledSegRef {
  id: number;
  start: number;
  stop: number;
  grp?: number;
  spc?: number;
  of?: number;
  rev?: boolean;
  mi?: boolean;
  fx?: number;
  sx?: number;
  ix?: number;
  pal?: number;
}

export type MbSegmentId =
  | 'all'
  | 'inner'
  | 'outer'
  | 'topLeft'
  | 'topRight'
  | 'bottomLeft'
  | 'bottomRight'
  | 'center'
  | 'band0'
  | 'band1'
  | 'band2'
  | 'band3'
  | 'band4'
  | 'band5'
  | 'band6'
  | 'band7';

/** Parade beacon detection — pushed with mb_mapping_config / rules. */
export interface ParadeDetectionConfig {
  enabled: boolean;
  beaconOpcodeHexPrefix: string;
  rssiThreshold: number;
  cooldownSec: number;
}

export const DEFAULT_PARADE_DETECTION: ParadeDetectionConfig = {
  enabled: true,
  beaconOpcodeHexPrefix: 'cd07',
  rssiThreshold: -70,
  cooldownSec: 30,
};

export function normalizeParadeDetection(raw: Partial<ParadeDetectionConfig> | undefined): ParadeDetectionConfig {
  const d = DEFAULT_PARADE_DETECTION;
  const prefix = typeof raw?.beaconOpcodeHexPrefix === 'string'
    ? raw.beaconOpcodeHexPrefix.trim().toLowerCase()
    : d.beaconOpcodeHexPrefix;
  return {
    enabled: raw?.enabled !== undefined ? !!raw.enabled : d.enabled,
    beaconOpcodeHexPrefix: prefix || d.beaconOpcodeHexPrefix,
    rssiThreshold: Number.isFinite(raw?.rssiThreshold) ? Number(raw!.rssiThreshold) : d.rssiThreshold,
    cooldownSec: Number.isFinite(raw?.cooldownSec) ? Math.max(1, Number(raw!.cooldownSec)) : d.cooldownSec,
  };
}

export interface MbMappingConfig {
  version: 1;
  /** Fallback preset when an effect has no presetId — same list as GPS zones */
  defaultPresetId: string;
  /** WLED hex per MB palette index 0–31 */
  colors: string[];
  /** When MB sends palette 31 (random), pick from this pool */
  randomPool: MbRandomPool;
  /** Gradient id → WLED palette and 1–3 hex colours. Authored in the web tool. */
  gradients?: Record<string, { pal: number; colors: string[] }>;
  segments: Record<MbSegmentId, WledSegRef[]>;
  /** Rule engine — opaque; authored in web tool, pushed via set_mb_rules */
  rules?: unknown[];
  /** Shareable segment maps — opaque; authored in web tool */
  segmentMaps?: unknown[];
  /** Parade route beacon detection (firmware MbRuleEngine) */
  paradeDetection?: ParadeDetectionConfig;
  /** Simulated MagicBand unit number for band-dependent colour rules. */
  unitNumber?: number;
}

/** MB palette index 29 = off, 30 = unique, 31 = random (resolved at runtime) */
export const MB_PAL_OFF = 29;
export const MB_PAL_UNIQUE = 30;
export const MB_PAL_RANDOM = 31;

export interface MbRandomCustomColor {
  id: string;
  name: string;
  hex: string;
}

export interface MbRandomPool {
  /** Palette indices 0–30 eligible for random picks (never include 29/30/31) */
  paletteIndices: number[];
  /** Extra colors used only when random is triggered */
  custom: MbRandomCustomColor[];
}

export function mbPaletteEligibleForRandom(idx: number): boolean {
  return Number.isInteger(idx) && idx >= 0 && idx <= 30 && idx !== MB_PAL_OFF && idx !== MB_PAL_UNIQUE;
}

export function defaultRandomPaletteIndices(): number[] {
  return Array.from({ length: MB_PAL_RANDOM }, (_, i) => i).filter(mbPaletteEligibleForRandom);
}

export function normalizeRandomPool(raw: Partial<MbRandomPool> | undefined): MbRandomPool {
  const defaultPalettes = defaultRandomPaletteIndices();
  const paletteIndices = Array.isArray(raw?.paletteIndices)
    ? [...new Set(raw!.paletteIndices.filter(mbPaletteEligibleForRandom))].sort((a, b) => a - b)
    : defaultPalettes;
  const custom: MbRandomCustomColor[] = [];
  if (Array.isArray(raw?.custom)) {
    for (const entry of raw.custom) {
      if (!entry || typeof entry !== 'object') continue;
      const hex = typeof entry.hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(entry.hex) ? entry.hex : '';
      if (!hex) continue;
      const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : 'Custom';
      const id = typeof entry.id === 'string' && entry.id ? entry.id : `custom-${custom.length}`;
      custom.push({ id, name, hex });
      if (custom.length >= 16) break;
    }
  }
  return {
    paletteIndices: paletteIndices.length > 0 || custom.length > 0 ? paletteIndices : defaultPalettes,
    custom,
  };
}

export const MB_PALETTE: { color: string; description: string; hex: string }[] = [
  { color: 'Blue', description: 'sky blue', hex: '#64C8FF' },
  { color: 'Blue', description: 'cornflower blue', hex: '#4489FF' },
  { color: 'Blue', description: 'royal blue', hex: '#1050FD' },
  { color: 'Blue', description: 'indigo', hex: '#2800FF' },
  { color: 'Blue', description: 'blue', hex: '#0000FF' },
  { color: 'Purple', description: 'lavender', hex: '#B74DFF' },
  { color: 'Purple', description: 'light lavender', hex: '#D799FF' },
  { color: 'Purple', description: 'violet', hex: '#6009E3' },
  { color: 'Purple', description: 'purple', hex: '#AF00FF' },
  { color: 'Pink', description: 'light pink-purple', hex: '#F361F3' },
  { color: 'Pink', description: 'orchid', hex: '#C336C3' },
  { color: 'Pink', description: 'magenta', hex: '#C10BC1' },
  { color: 'Pink', description: 'hot pink', hex: '#FF00E8' },
  { color: 'Pink', description: 'pink', hex: '#FF00C8' },
  { color: 'Red', description: 'crimson', hex: '#FF000A' },
  { color: 'Orange', description: 'amber', hex: '#FF8205' },
  { color: 'Orange', description: 'light orange', hex: '#FFA020' },
  { color: 'Orange', description: 'amber', hex: '#FF8C05' },
  { color: 'Yellow', description: 'yellow', hex: '#FFFF00' },
  { color: 'Orange', description: 'dark orange', hex: '#FF6400' },
  { color: 'Orange', description: 'orange', hex: '#FF3200' },
  { color: 'Red', description: 'red', hex: '#FF0000' },
  { color: 'Teal', description: 'cyan', hex: '#00FFFF' },
  { color: 'Teal', description: 'mint', hex: '#32FFC8' },
  { color: 'Green', description: 'teal green', hex: '#00C878' },
  { color: 'Green', description: 'green', hex: '#00FF00' },
  { color: 'Green', description: 'lime', hex: '#6EFF00' },
  { color: 'White', description: 'cool white', hex: '#E6E6FF' },
  { color: 'White', description: 'white', hex: '#FFFFFF' },
  { color: 'Black', description: 'black (off)', hex: '#000000' },
];

export const MB_COLOR_NAMES: string[] = [
  ...MB_PALETTE.map((p) => p.color),
  'Unique',
  'Random',
];

export function mbPaletteLabel(idx: number): string {
  if (!Number.isInteger(idx) || idx < 0) return String(idx);
  if (idx < MB_PALETTE.length) {
    const p = MB_PALETTE[idx];
    return `${idx} - ${p.color} - ${p.description}`;
  }
  if (idx === 30) return '30 - Unique - Runtime unique color';
  if (idx === 31) return '31 - Random - Runtime random from pool';
  return String(idx);
}

/** Sensible WLED defaults for each MB palette index */
export const DEFAULT_MB_WLED_COLORS: string[] = [
  ...MB_PALETTE.map((p) => p.hex),
  '#ff9933',
  '#ff00ff',
];

/**
 * Preset IDs referenced by MB mapping config.
 * Currently only `defaultPresetId` — rules/segmentMaps are opaque and may hold
 * additional preset IDs; do not scrape those without an agreed schema walker.
 */
export function collectMappingPresetIds(mbMapping: MbMappingConfig): string[] {
  const ids = new Set<string>();
  if (mbMapping.defaultPresetId) ids.add(mbMapping.defaultPresetId);
  return [...ids];
}

export const DEFAULT_MB_MAPPING: MbMappingConfig = {
  version: 1,
  defaultPresetId: '',
  colors: [...DEFAULT_MB_WLED_COLORS],
  randomPool: {
    paletteIndices: defaultRandomPaletteIndices(),
    custom: [],
  },
  segments: {
    all:         [{ id: 0, start: 0, stop: 100 }],
    inner:       [{ id: 1, start: 35, stop: 65 }],
    outer:       [{ id: 2, start: 0, stop: 35 }, { id: 3, start: 65, stop: 100 }],
    topLeft:     [{ id: 4, start: 0, stop: 25 }],
    topRight:    [{ id: 5, start: 25, stop: 50 }],
    bottomLeft:  [{ id: 6, start: 50, stop: 75 }],
    bottomRight: [{ id: 7, start: 75, stop: 100 }],
    center:      [{ id: 8, start: 48, stop: 52 }],
    band0:       [{ id: 9, start: 0, stop: 20 }],
    band1:       [{ id: 10, start: 20, stop: 40 }],
    band2:       [{ id: 11, start: 40, stop: 60 }],
    band3:       [{ id: 12, start: 60, stop: 80 }],
    band4:       [{ id: 13, start: 80, stop: 100 }],
    band5:       [{ id: 14, start: 80, stop: 87 }],
    band6:       [{ id: 15, start: 87, stop: 94 }],
    band7:       [{ id: 16, start: 94, stop: 100 }],
  },
  paradeDetection: { ...DEFAULT_PARADE_DETECTION },
};

export const MB_SEGMENT_META: { id: MbSegmentId; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: 'E905 mask 000, full strip' },
  { id: 'inner', label: 'Inner ring', hint: 'E906 inner' },
  { id: 'outer', label: 'Outer ring', hint: 'E906 outer' },
  { id: 'topLeft', label: 'Top left', hint: 'E909 TL' },
  { id: 'topRight', label: 'Top right', hint: 'E909 TR' },
  { id: 'bottomLeft', label: 'Bottom left', hint: 'E909 BL' },
  { id: 'bottomRight', label: 'Bottom right', hint: 'E909 BR' },
  { id: 'center', label: 'Center', hint: 'E909 center' },
  { id: 'band0', label: 'Band LED 0', hint: 'E905 mask bit 0' },
  { id: 'band1', label: 'Band LED 1', hint: 'E905 mask bit 1' },
  { id: 'band2', label: 'Band LED 2', hint: 'E905 mask bit 2' },
  { id: 'band3', label: 'Band LED 3', hint: 'E905 mask bit 3' },
  { id: 'band4', label: 'Band LED 4', hint: 'E905 mask bit 4' },
  { id: 'band5', label: 'Band LED 5', hint: 'reserved — not yet wired to a trigger' },
  { id: 'band6', label: 'Band LED 6', hint: 'reserved — not yet wired to a trigger' },
  { id: 'band7', label: 'Band LED 7', hint: 'reserved — not yet wired to a trigger' },
];

export function normalizeMbMapping(raw: Partial<MbMappingConfig> | undefined): MbMappingConfig {
  const d = DEFAULT_MB_MAPPING;
  if (!raw || raw.version !== 1) {
    return JSON.parse(JSON.stringify(d)) as MbMappingConfig;
  }
  const colors = Array.from({ length: 32 }, (_, i) => {
    const c = raw.colors?.[i];
    return c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : d.colors[i];
  });
  const segments = {} as Record<MbSegmentId, WledSegRef[]>;
  for (const { id } of MB_SEGMENT_META) {
    const src = raw.segments?.[id];
    segments[id] = src?.length
      ? src.map(s => withSegRefDefaults(s))
      : d.segments[id].map(s => withSegRefDefaults(s));
  }
  const base: MbMappingConfig = {
    version: 1,
    defaultPresetId: typeof raw.defaultPresetId === 'string' ? raw.defaultPresetId : '',
    colors,
    randomPool: normalizeRandomPool(raw.randomPool),
    segments,
    paradeDetection: normalizeParadeDetection(raw.paradeDetection),
    unitNumber: Number.isFinite(Number(raw.unitNumber)) ? Math.max(0, Math.min(255, Math.round(Number(raw.unitNumber)))) : 0,
  };
  if (raw.gradients && typeof raw.gradients === 'object' && !Array.isArray(raw.gradients)) {
    base.gradients = raw.gradients;
  }
  if (Array.isArray((raw as { rules?: unknown }).rules)) {
    base.rules = (raw as { rules: unknown[] }).rules;
  }
  if (Array.isArray((raw as { segmentMaps?: unknown }).segmentMaps)) {
    // Keep each segment's mbRole. The board reads it when a MagicBand look is applied.
    base.segmentMaps = (raw as { segmentMaps: unknown[] }).segmentMaps;
  }
  return base;
}

/** Firmware BLE payload (verbose editor shape — not for transport). */
export function mbMappingToBlePayload(config: MbMappingConfig): object {
  const synced = normalizeMbMapping(config);
  const colors: Record<string, number[]> = {};
  synced.colors.forEach((hex, i) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    colors[String(i)] = [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
  });
  return {
    version: 1,
    defaultPresetId: synced.defaultPresetId || '',
    colors,
    randomPool: {
      palettes: synced.randomPool.paletteIndices,
      custom: synced.randomPool.custom.map(c => ({
        id: c.id,
        name: c.name,
        rgb: [
          parseInt(c.hex.slice(1, 3), 16),
          parseInt(c.hex.slice(3, 5), 16),
          parseInt(c.hex.slice(5, 7), 16),
        ],
      })),
    },
    segments: synced.segments,
    ...(synced.gradients ? { gradients: synced.gradients } : {}),
    ...(Array.isArray(synced.rules) ? { rules: synced.rules } : {}),
    ...(Array.isArray(synced.segmentMaps) ? { segmentMaps: synced.segmentMaps } : {}),
    paradeDetection: normalizeParadeDetection(synced.paradeDetection),
    unitNumber: synced.unitNumber ?? 0,
  };
}

/** Wire sentinel for segmentOverrides mode "default". Absent key = stored. */
const SEG_OVERRIDE_DEFAULT_SENTINEL = 'd';
const SEG_OVERRIDE_PROPS = [
  'fx', 'pal', 'sx', 'ix', 'blend',
  'c1', 'c2', 'c3', 'o1', 'o2', 'o3',
  'rev', 'mi',
] as const;

function compactSegmentOverrides(segmentOverrides: unknown): Record<string, unknown> | undefined {
  if (!segmentOverrides || typeof segmentOverrides !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  for (const [segId, seg] of Object.entries(segmentOverrides as Record<string, unknown>)) {
    if (!seg || typeof seg !== 'object') continue;
    const segObj = seg as Record<string, unknown>;
    const compactSeg: Record<string, unknown> = {};
    for (const field of SEG_OVERRIDE_PROPS) {
      const ov = segObj[field] as { mode?: string; value?: unknown } | undefined;
      if (!ov || typeof ov !== 'object') continue;
      if (ov.mode === 'custom' && ov.value !== undefined && ov.value !== null && ov.value !== '') {
        compactSeg[field] = ov.value;
      } else if (ov.mode === 'custom' && typeof ov.value === 'boolean') {
        compactSeg[field] = ov.value;
      } else if (ov.mode === 'default') {
        compactSeg[field] = SEG_OVERRIDE_DEFAULT_SENTINEL;
      }
    }
    if (Array.isArray(segObj.colors)) {
      const compactColors: { i: number; v: unknown }[] = [];
      (segObj.colors as { mode?: string; value?: unknown }[]).forEach((c, i) => {
        if (c?.mode === 'custom' && c.value) compactColors.push({ i, v: c.value });
      });
      if (compactColors.length) compactSeg.colors = compactColors;
    }
    if (Object.keys(compactSeg).length) out[segId] = compactSeg;
  }
  return Object.keys(out).length ? out : undefined;
}

function compactExtractTargets(targets: unknown): unknown[] | undefined {
  if (!Array.isArray(targets)) return undefined;
  const out: unknown[] = [];
  for (const t of targets) {
    if (!t || typeof t !== 'object') continue;
    const tgt = t as Record<string, unknown>;
    const kind = (tgt.kind as string) || 'segmentColor';
    if (kind === 'ignore') continue;
    if (kind === 'segmentColor') {
      const entry: Record<string, unknown> = {};
      if (typeof tgt.segmentId === 'string' && tgt.segmentId) entry.s = tgt.segmentId;
      if (Array.isArray(tgt.segmentIds) && tgt.segmentIds.length) entry.ss = tgt.segmentIds;
      if (tgt.colorSlot !== undefined && tgt.colorSlot !== null) entry.c = tgt.colorSlot;
      if (entry.s || entry.ss) out.push(entry);
      continue;
    }
    if (kind === 'maskColor') {
      const entry: Record<string, unknown> = { k: 'maskColor', m: tgt.mask || 'all' };
      const slot = Number(tgt.colorSlot ?? tgt.c);
      if (slot === 1 || slot === 2) entry.c = slot;
      out.push(entry);
      continue;
    }
    out.push({ ...tgt });
  }
  return out.length ? out : undefined;
}

function stripNullAnchors(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNullAnchors);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === 'anchor' && v == null) continue;
    out[k] = v != null && typeof v === 'object' ? stripNullAnchors(v) : v;
  }
  return out;
}

function compactAnchor(anchor: unknown): unknown {
  if (typeof anchor === 'string') return anchor;
  if (!anchor || typeof anchor !== 'object') return undefined;
  const a = anchor as Record<string, unknown>;
  const byte = String(a.byte ?? '').replace(/[^0-9a-fA-F]/g, '').slice(0, 2).toUpperCase();
  if (byte.length !== 2) return undefined;
  const occurrence = Number.isFinite(Number(a.occurrence)) ? Math.max(1, Math.round(Number(a.occurrence))) : 1;
  const searchFrom = Number.isFinite(Number(a.searchFrom)) ? Math.max(0, Math.round(Number(a.searchFrom))) : 0;
  const searchLen = Number.isFinite(Number(a.searchLen)) ? Math.max(0, Math.round(Number(a.searchLen))) : 0;
  const deltaBytes = Number.isFinite(Number(a.deltaBytes)) ? Math.round(Number(a.deltaBytes)) : 0;
  const fromEnd = !!(a.fromEnd || a.reverse);
  if (occurrence === 1 && searchFrom === 0 && searchLen === 0 && !fromEnd) {
    return deltaBytes ? `${byte}${deltaBytes > 0 ? '+' : ''}${deltaBytes}` : byte;
  }
  return { byte, occurrence, searchFrom, searchLen, deltaBytes, ...(fromEnd ? { fromEnd: true } : {}) };
}

function compactAnchorsDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compactAnchorsDeep);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === 'anchor') {
      const compact = compactAnchor(v);
      if (compact !== undefined) out.anchor = compact;
      continue;
    }
    out[k] = compactAnchorsDeep(v);
  }
  return out;
}

function compactMatchNode(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(compactMatchNode);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'name' || k === 'note') continue;
    if (k === 'mask' && Number(v) === 255) continue;
    if (k === 'children') {
      out.children = compactMatchNode(v);
      continue;
    }
    if (k === 'anchor') {
      const compact = compactAnchor(v);
      if (compact !== undefined) out.anchor = compact;
      continue;
    }
    out[k] = v && typeof v === 'object' ? compactMatchNode(v) : v;
  }
  return out;
}

function compactRule(rule: unknown): unknown {
  if (!rule || typeof rule !== 'object') return rule;
  const r = rule as Record<string, unknown>;
  const next: Record<string, unknown> = { ...r };
  const ov = compactSegmentOverrides(r.segmentOverrides);
  if (ov) next.segmentOverrides = ov;
  else delete next.segmentOverrides;
  if (Array.isArray(r.extract)) {
    next.extract = r.extract.map((ex) => {
      if (!ex || typeof ex !== 'object') return ex;
      const e = ex as Record<string, unknown>;
      const targets = compactExtractTargets(e.targets);
      const { targets: _drop, ...rest } = e;
      return targets ? { ...rest, targets } : { ...rest };
    });
  }
  if (next.match) next.match = compactMatchNode(next.match);
  if (next.enabled !== false) delete next.enabled;
  if (next.priority === 100) delete next.priority;
  if (!next.ignoreLowerPriority) delete next.ignoreLowerPriority;
  if (!next.ignoreAllOtherRules) delete next.ignoreAllOtherRules;
  if (!next.reportAsUnmatched) delete next.reportAsUnmatched;
  return compactAnchorsDeep(stripNullAnchors(next));
}

/**
 * Compact set_mb_rules payload for BLE transport.
 * Keep in sync with web compactMbPayloadForBle — see docs/ble-packets-details/mb-rules-wire-format.md.
 */
export function compactMbPayloadForBle(config: MbMappingConfig): object {
  const verbose = mbMappingToBlePayload(config) as Record<string, unknown>;
  const rules = Array.isArray(verbose.rules) ? verbose.rules.map(compactRule) : undefined;
  return rules ? { ...verbose, rules } : verbose;
}
