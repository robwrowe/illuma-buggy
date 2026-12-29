// Dynamic packet/rule JSON — typed incrementally; keep JS-era inference from blocking tsc.
// @ts-nocheck
import { DEFAULT_MB_WLED_COLORS, MB_SEG_KEYS, MB_SEGMENT_META, defaultRandomPaletteIndices, normalizeRandomPool, normalizeBlendModeId, bmToBlendModeId, blendModeIdToBm, normalizeMbRole } from './mbConstants';
import { defaultGradientMap, normalizeGradientMap } from './mbGradients';
import { activeSegmentsFromPreset, buildRecalledSegment, formatSegRange, withResolvedGlobalCol } from '../wled/capture';

const BYTE_OPS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'maskEq']);
const CMP_OPS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte']);
const BYTES_AT_OFFSET_OPS = new Set(['eq', 'neq']);
const MB_SEG_KEY_SET = new Set(MB_SEG_KEYS);
const COOLDOWN_RESET_MODES = new Set(['onMatch', 'fixed']);

/** WLED v16 state.`bs` transition styles (FX.h TRANSITION_*), plus Illuma `instant`. */
export const WLED_START_TRANSITIONS = [
  { value: 'fade', label: 'Fade', bs: 0x00 },
  { value: 'fairyDust', label: 'Fairy Dust', bs: 0x01 },
  { value: 'swipeRight', label: 'Swipe right', bs: 0x02 },
  { value: 'swipeLeft', label: 'Swipe left', bs: 0x03 },
  { value: 'pushRight', label: 'Push right', bs: 0x10 },
  { value: 'pushLeft', label: 'Push left', bs: 0x11 },
  { value: 'outsideIn', label: 'Outside-in', bs: 0x04 },
  { value: 'insideOut', label: 'Inside-out', bs: 0x05 },
  { value: 'swipeUp', label: 'Swipe up (2D)', bs: 0x06 },
  { value: 'swipeDown', label: 'Swipe down (2D)', bs: 0x07 },
  { value: 'openH', label: 'Open horizontal (2D)', bs: 0x08 },
  { value: 'openV', label: 'Open vertical (2D)', bs: 0x09 },
  { value: 'swipeTL', label: 'Swipe TL (2D)', bs: 0x0A },
  { value: 'swipeTR', label: 'Swipe TR (2D)', bs: 0x0B },
  { value: 'swipeBR', label: 'Swipe BR (2D)', bs: 0x0C },
  { value: 'swipeBL', label: 'Swipe BL (2D)', bs: 0x0D },
  { value: 'circularOut', label: 'Circular out (2D)', bs: 0x0E },
  { value: 'circularIn', label: 'Circular in (2D)', bs: 0x0F },
  { value: 'pushUp', label: 'Push up (2D)', bs: 0x12 },
  { value: 'pushDown', label: 'Push down (2D)', bs: 0x13 },
  { value: 'pushTL', label: 'Push TL (2D)', bs: 0x14 },
  { value: 'pushTR', label: 'Push TR (2D)', bs: 0x15 },
  { value: 'pushBR', label: 'Push BR (2D)', bs: 0x16 },
  { value: 'pushBL', label: 'Push BL (2D)', bs: 0x17 },
  { value: 'instant', label: 'Instant', bs: 0x00 },
];

const START_TRANSITION_TYPES = new Set(WLED_START_TRANSITIONS.map((t) => t.value));

export function shortRuleId() {
  return `r${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Normalize (or drop) an anchor spec. Returns null if invalid/absent — offset then applies. */
export function normalizeInstructionPrefix(raw) {
  const hex = String(raw ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (!hex.length || (hex.length & 1)) return '';
  return hex;
}

export function normalizeAnchor(raw) {
  if (typeof raw === 'string') {
    const m = raw.trim().match(/^([0-9a-fA-F]{2})(?:([+-]\d+))?$/);
    if (!m) return null;
    return {
      byte: m[1].toUpperCase(),
      occurrence: 1,
      searchFrom: 0,
      searchLen: 0,
      deltaBytes: m[2] ? Number(m[2]) : 0,
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const byte = String(raw.byte ?? '').replace(/[^0-9a-fA-F]/g, '').slice(0, 2);
  if (byte.length !== 2) return null;
  const node = {
    byte: byte.toUpperCase(),
    occurrence: Math.max(1, Number.isFinite(raw.occurrence) ? Math.round(Number(raw.occurrence)) : 1),
    searchFrom: Math.max(0, Number.isFinite(raw.searchFrom) ? Math.round(Number(raw.searchFrom)) : 0),
    searchLen: Math.max(0, Number.isFinite(raw.searchLen) ? Math.round(Number(raw.searchLen)) : 0),
    deltaBytes: Number.isFinite(raw.deltaBytes) ? Math.round(Number(raw.deltaBytes)) : 0,
  };
  if (raw.fromEnd || raw.reverse) node.fromEnd = true;
  return node;
}

/** Normalize optional fallback / require flags used when an anchor marker is missing.
 *  fallbackValue may be a 0–255 number or a #rrggbb color string.
 */
export function normalizeAnchorExtras(raw) {
  if (!raw || typeof raw !== 'object') {
    return { fallbackValue: 0, requireAnchor: false };
  }
  let fallbackValue = 0;
  if (typeof raw.fallbackValue === 'string') {
    const hex = normalizeCustomHex(raw.fallbackValue);
    fallbackValue = hex || 0;
  } else {
    const fv = Number(raw.fallbackValue);
    fallbackValue = Number.isFinite(fv) ? Math.max(0, Math.min(255, Math.round(fv))) : 0;
  }
  return {
    fallbackValue,
    requireAnchor: !!raw.requireAnchor,
  };
}

export function shortSegmentMapId() {
  return `sm${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

export function shortSegmentId() {
  return `seg${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

export function createEmptyMatchGroup(mode = 'all') {
  return { mode: mode === 'some' ? 'some' : 'all', children: [] };
}

export function createEmptyCondition(type = 'hexPrefix') {
  if (type === 'length') return { type: 'length', offset: 0, op: 'eq', value: 0 };
  if (type === 'byte') return { type: 'byte', offset: 0, op: 'eq', value: 0, mask: 0xff };
  if (type === 'bits') return { type: 'bits', offset: 0, bitStart: 0, bitCount: 1, op: 'eq', value: 0 };
  if (type === 'byteCompare') {
    return {
      type: 'byteCompare',
      left: { offset: 0, bitStart: 0, bitCount: 8 },
      op: 'eq',
      right: { offset: 0, bitStart: 0, bitCount: 8 },
    };
  }
  if (type === 'bytesAtOffset') {
    return { type: 'bytesAtOffset', offset: 0, value: '', op: 'eq', scan: false };
  }
  if (type === 'containsInstruction') {
    return { type: 'containsInstruction', value: '', op: 'eq' };
  }
  if (type === 'instructionCount') {
    return { type: 'instructionCount', op: 'eq', value: 1 };
  }
  if (type === 'instructionByte') {
    return { type: 'instructionByte', instruction: '0F', offset: 0, op: 'eq', value: 0 };
  }
  return { type: 'hexPrefix', value: '' };
}

/** Authoring-only name + enabled flag. Empty name and enabled:true are omitted. */
function attachConditionMeta(node, raw) {
  const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
  const out = name ? { ...node, name } : node;
  if (raw && raw.enabled === false) return { ...out, enabled: false };
  return out;
}

export function createEmptyExtractTarget(kind = 'maskColor') {
  if (kind === 'segmentColor') return { kind: 'segmentColor', segmentId: '', colorSlot: 0 };
  if (kind === 'segmentField') return { kind: 'segmentField', segmentId: '', field: '' };
  if (kind === 'ignore') return { kind: 'ignore' };
  return { kind: 'maskColor', mask: 'all', colorSlot: 0 };
}

function clampColorSlot(raw) {
  const slot = Number(raw);
  return slot === 1 || slot === 2 ? slot : 0;
}

export function createEmptyColorBlendSource(overrides = {}) {
  return {
    kind: 'palette',
    offset: 0,
    bitStart: 0,
    bitCount: 8,
    paletteMap: true,
    ...overrides,
  };
}

export function createEmptyColorBlend(overrides = {}) {
  return {
    a: createEmptyColorBlendSource({ offset: 6 }),
    b: createEmptyColorBlendSource({ offset: 7 }),
    ratio: { mode: 'fixed', value: 0.5 },
    ...overrides,
  };
}

export function createEmptyColorSource(overrides = {}) {
  return {
    name: '',
    kind: 'palette',
    offset: 0,
    bitStart: 0,
    bitCount: 8,
    ...overrides,
  };
}

export function createEmptyColorSourceRgb(overrides = {}) {
  return createEmptyColorSource({
    kind: 'rgb',
    channelGroup: {
      r: { offset: 8, bitStart: 0, bitCount: 8 },
      g: { offset: 9, bitStart: 0, bitCount: 8 },
      b: { offset: 10, bitStart: 0, bitCount: 8 },
      scale: 'direct8',
    },
    ...overrides,
  });
}

export function createEmptyColorSourceFixed(overrides = {}) {
  return createEmptyColorSource({
    kind: 'fixed',
    value: '#ffffff',
    ...overrides,
  });
}

export function createEmptyColorSourceBlendEntry(overrides = {}) {
  return {
    source: '',
    weightPct: 100,
    ...overrides,
  };
}

export function createEmptyColorSourceBlendExtract(name = '') {
  return {
    name,
    source: 'colorSourceBlend',
    blend: [createEmptyColorSourceBlendEntry({ weightPct: 100 })],
    targets: [{ kind: 'maskColor', mask: 'all' }],
  };
}

/** Duplicate non-empty names in rule.colorSources (should block authoring). */
export function findDuplicateColorSourceNames(sources) {
  const seen = new Set();
  const dups = new Set();
  (sources || []).forEach((s) => {
    const n = typeof s?.name === 'string' ? s.name.trim() : '';
    if (!n) return;
    if (seen.has(n)) dups.add(n);
    else seen.add(n);
  });
  return [...dups];
}

/** Sum of weightPct across a colorSourceBlend extract. */
export function colorSourceBlendWeightSum(blend) {
  return (blend || []).reduce((sum, e) => {
    const n = Number(e?.weightPct);
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);
}

export function createEmptySpeedBuckets(overrides = {}) {
  return {
    enabled: false,
    field: 'sx',
    buckets: [
      { maxByte: 15, value: 220 },
      { maxByte: 70, value: 140 },
      { maxByte: 150, value: 90 },
      { maxByte: 255, value: 40 },
    ],
    ...overrides,
  };
}

export function createEmptyExtract(name = '') {
  return {
    name,
    source: 'payloadBits',
    offset: 0,
    bitStart: 0,
    bitCount: 5,
    paletteMap: true,
    targets: [{ kind: 'maskColor', mask: 'all' }],
  };
}

/** Timing-derived extract sources (not packet bits). */
export const TIMING_DERIVED_SOURCES = [
  { value: 'timingFlashRate', label: 'Flash rate (Hz)', unit: 'Hz', defaultField: 'sx', defaultCurve: 'reciprocal' },
  { value: 'timingOnSec', label: 'On-time (sec)', unit: 's', defaultField: 'ix', defaultCurve: 'linear' },
  { value: 'timingFadeSec', label: 'Final-cycle stretch (sec)', unit: 's', defaultField: 'c1', defaultCurve: 'linear' },
];

export const TIMING_DERIVED_SOURCE_SET = new Set(TIMING_DERIVED_SOURCES.map((s) => s.value));

export function isTimingDerivedSource(source) {
  return TIMING_DERIVED_SOURCE_SET.has(source);
}

/** Common WLED segment numeric fields + freeform for unknown/usermod params. */
export const SEGMENT_FIELD_PRESETS = [
  { value: 'sx', label: 'sx (speed)' },
  { value: 'ix', label: 'ix (intensity)' },
  { value: 'c1', label: 'c1 (custom 1)' },
  { value: 'c2', label: 'c2 (custom 2)' },
  { value: 'c3', label: 'c3 (custom 3)' },
  { value: 'o1', label: 'o1 (option 1)' },
  { value: 'o2', label: 'o2 (option 2)' },
  { value: 'o3', label: 'o3 (option 3)' },
  { value: 'mb0', label: 'mb0 (MagicBand LED 0)' },
  { value: 'mb1', label: 'mb1 (MagicBand LED 1)' },
  { value: 'mb2', label: 'mb2 (MagicBand LED 2)' },
  { value: 'mb3', label: 'mb3 (MagicBand LED 3)' },
  { value: 'mb4', label: 'mb4 (MagicBand LED 4)' },
];

/**
 * Pre-built extract that wires a timing-derived value → segmentField.
 * Lives in rule.extract[] (same schema as packet extracts).
 */
export function createEmptyTimingParamBinding(source = 'timingFlashRate') {
  const meta = TIMING_DERIVED_SOURCES.find((s) => s.value === source) || TIMING_DERIVED_SOURCES[0];
  const reciprocal = meta.defaultCurve === 'reciprocal';
  return {
    name: meta.value === 'timingFlashRate' ? 'flashRate' : meta.value === 'timingOnSec' ? 'onTime' : 'fadeTime',
    source: meta.value,
    offset: 0,
    bitStart: 0,
    bitCount: 8,
    paletteMap: false,
    curve: {
      type: reciprocal ? 'reciprocal' : 'linear',
      inMin: 0,
      inMax: reciprocal ? 50 : 60,
      outMin: 0,
      outMax: 255,
      exponent: 2,
      outScale: 50,
    },
    targets: [{ kind: 'segmentField', segmentId: '', field: meta.defaultField }],
  };
}

export function createEmptySegment(overrides = {}) {
  return {
    id: shortSegmentId(),
    name: '',
    wledSegId: 0,
    start: 0,
    stop: 100,
    grp: 1,
    spc: 0,
    of: 0,
    rev: false,
    mi: false,
    blend: 'top',
    fx: -1,
    sx: 128,
    ix: 128,
    pal: -1,
    presetId: '',
    presetVariables: {},
    colors: ['', '', ''],
    maskAssignment: 'all',
    mbRole: 'all',
    ...overrides,
  };
}

/** Prefer optional segment name; fall back to stable id. */
export function segmentDisplayName(seg) {
  if (!seg || typeof seg !== 'object') return '';
  const name = typeof seg.name === 'string' ? seg.name.trim() : '';
  if (name) return name;
  return typeof seg.id === 'string' && seg.id ? seg.id : '';
}

/** UI label: display name, optionally with LED range. */
export function segmentLabel(seg, { withRange = true } = {}) {
  const base = segmentDisplayName(seg) || '(segment)';
  if (!withRange) return base;
  if (Number.isFinite(seg?.start) && Number.isFinite(seg?.stop)) {
    return `${base} · ${seg.start}-${seg.stop}`;
  }
  return base;
}

/** RGB array from WLED `col[i]` → `#rrggbb`, or '' if missing. */
export function rgbArrayToHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return '';
  const clamp = (n) => Math.max(0, Math.min(255, Number(n) || 0));
  return `#${[rgb[0], rgb[1], rgb[2]].map((n) => clamp(n).toString(16).padStart(2, '0')).join('')}`;
}

/** Map a live WLED segment (from fetchWledSegmentsFromIp) into a segment-map entry. */
export function wledSegmentToSegmentMapSegment(raw) {
  const colSrc = Array.isArray(raw?.col) ? raw.col : [];
  return createEmptySegment({
    wledSegId: Number(raw?.id ?? 0),
    start: Number(raw?.start ?? 0),
    stop: Number(raw?.stop ?? 0),
    grp: raw?.grp ?? 1,
    spc: raw?.spc ?? 0,
    of: raw?.of ?? 0,
    rev: !!raw?.rev,
    mi: !!raw?.mi,
    blend: bmToBlendModeId(raw?.bm ?? 0),
    fx: raw?.fx ?? -1,
    pal: raw?.pal ?? -1,
    sx: raw?.sx ?? 128,
    ix: raw?.ix ?? 128,
    colors: [0, 1, 2].map((i) => rgbArrayToHex(colSrc[i])),
  });
}

/**
 * Merge imported WLED segments into a map: update by wledSegId (preserve mask/preset
 * fields), append new ones. Returns { segments, updated, added }.
 */
export function mergeImportedSegmentsIntoMap(existingSegments, importedSegments) {
  const merged = [...(existingSegments || [])];
  let updated = 0;
  let added = 0;
  (importedSegments || []).forEach((seg) => {
    const idx = merged.findIndex((s) => s.wledSegId === seg.wledSegId);
    if (idx >= 0) {
      merged[idx] = {
        ...merged[idx],
        ...seg,
        id: merged[idx].id,
        name: merged[idx].name,
        maskAssignment: merged[idx].maskAssignment,
        mbRole: merged[idx].mbRole,
        presetId: merged[idx].presetId,
        presetVariables: merged[idx].presetVariables,
      };
      updated += 1;
    } else {
      merged.push(seg);
      added += 1;
    }
  });
  return { segments: merged, updated, added };
}

export function createEmptySegmentMap(overrides = {}) {
  return {
    id: shortSegmentMapId(),
    name: 'New segment map',
    ledmap: 0,
    segments: [createEmptySegment()],
    ...overrides,
  };
}

export function createEmptyRuleTiming() {
  return {
    enabled: false,
    offset: 5,
    cooldownSec: 2,
    cooldownResetMode: 'onMatch',
    timingModelId: '',
    fadeOverrideMs: null,
  };
}

export function createEmptyFallbackDuration(overrides = {}) {
  return {
    enabled: false,
    onSec: 10,
    fadeSec: 0,
    cooldownSec: null, // null = inherit from timing block or default 2
    ...overrides,
  };
}

export function normalizeFallbackDuration(raw) {
  const d = createEmptyFallbackDuration();
  if (!raw || typeof raw !== 'object') return { ...d };
  let cooldownSec = null;
  if (raw.cooldownSec !== null && raw.cooldownSec !== undefined && raw.cooldownSec !== '') {
    const n = Number(raw.cooldownSec);
    if (Number.isFinite(n) && n >= 0) cooldownSec = n;
  }
  return {
    enabled: !!raw.enabled,
    onSec: Number.isFinite(raw.onSec) ? Math.max(0, Number(raw.onSec)) : d.onSec,
    fadeSec: Number.isFinite(raw.fadeSec) ? Math.max(0, Number(raw.fadeSec)) : d.fadeSec,
    cooldownSec,
  };
}

export function shortTimingModelId() {
  return `tm${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Matches Config.h MB_TIMING_* defaults — used when timingModelId is empty. */
export const DEFAULT_TIMING_MODEL_VALUES = {
  multNormal: 1.6,
  multScaler: 3.0,
  multExtended: 7.6,
  t0FallbackSec: 3.0,
  fadeCurve: 'linear',
  // Extra seconds added to the final flash cycle length, indexed by fadeBits (0–3).
  // fadeBits stretches the LAST cycle (LED fades during that stretch) rather than
  // appending a separate fade phase after on-time. 0 = no stretch.
  fadeBitsStretchSec: [0, 0, 0, 0],
  fadeBitsStretchAppliesToExtended: false,
  /** @deprecated Unused in lifecycle math — prefer fadeBitsStretchSec. Kept for older saved configs. */
  fadeStepSec: 0.5,
};

export function createEmptyStrobeEffect(overrides = {}) {
  return {
    enabled: false,
    fx: 23, // classic WLED "Strobe"; web picker can override
    flashRateNormalHz: 2.0,
    flashRateScalerHz: 1.0,
    flashRateExtendedHz: 0.35,
    ...overrides,
  };
}

export function createEmptyTimingModel(overrides = {}) {
  return {
    id: shortTimingModelId(),
    name: 'New timing model',
    kind: 'v0v1',
    ...DEFAULT_TIMING_MODEL_VALUES,
    strobeEffect: createEmptyStrobeEffect(),
    speedBuckets: createEmptySpeedBuckets(),
    ...overrides,
  };
}

/** Built-in models seeded into DEFAULT_MB_MAPPING. */
export function defaultTimingModels() {
  return [
    createEmptyTimingModel({
      id: 'tm_default',
      name: 'MagicBand v0+v1',
      kind: 'v0v1',
      ...DEFAULT_TIMING_MODEL_VALUES,
      strobeEffect: createEmptyStrobeEffect(),
    }),
    createEmptyTimingModel({
      id: 'tm_e90e',
      name: 'E9 0E strobe',
      multNormal: 1.5,
      multScaler: 3.0,
      multExtended: 7.6,
      t0FallbackSec: 3.0,
      fadeCurve: 'linear',
      // Lab 2026-07-21: fadeBits stretches the FINAL flash cycle (not a post-on fade).
      // fadeBits=01 confirmed +0.5s (scaler 0/1). fadeBits=10 provisional (~+0.75–1.25s → 1.0).
      // fadeBits=11 unconfirmed. Extended mode stretch disabled until retested.
      fadeBitsStretchSec: [0, 0.5, 1.0, 0],
      fadeBitsStretchAppliesToExtended: false,
      strobeEffect: createEmptyStrobeEffect({
        enabled: true,
        fx: 23,
        flashRateNormalHz: 2.0,
        flashRateScalerHz: 1.0,
        flashRateExtendedHz: 0.35,
      }),
    }),
  ];
}

const FADE_CURVES = new Set(['linear', 'decelerating']);

export function normalizeStrobeEffect(raw) {
  const d = createEmptyStrobeEffect();
  if (!raw || typeof raw !== 'object') return { ...d };
  const clampHz = (v, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.min(50, Math.max(0.05, n));
  };
  return {
    enabled: !!raw.enabled,
    fx: Number.isFinite(raw.fx) ? Math.max(0, Math.floor(Number(raw.fx))) : d.fx,
    flashRateNormalHz: clampHz(raw.flashRateNormalHz, d.flashRateNormalHz),
    flashRateScalerHz: clampHz(raw.flashRateScalerHz, d.flashRateScalerHz),
    flashRateExtendedHz: clampHz(raw.flashRateExtendedHz, d.flashRateExtendedHz),
  };
}

export function normalizeSpeedBuckets(raw) {
  const d = createEmptySpeedBuckets();
  if (!raw || typeof raw !== 'object') return { ...d, buckets: d.buckets.map((b) => ({ ...b })) };
  const field = typeof raw.field === 'string' && raw.field.trim() ? raw.field.trim() : 'sx';
  const buckets = Array.isArray(raw.buckets)
    ? raw.buckets
      .filter((b) => b && typeof b === 'object')
      .map((b) => ({
        maxByte: Math.min(255, Math.max(0, Number.isFinite(b.maxByte) ? Math.floor(Number(b.maxByte)) : 255)),
        value: Number.isFinite(b.value) ? Math.floor(Number(b.value)) : 128,
      }))
    : d.buckets.map((b) => ({ ...b }));
  const out = {
    enabled: !!raw.enabled,
    field,
    buckets: buckets.length > 0 ? buckets : d.buckets.map((b) => ({ ...b })),
  };
  if (raw.maskBits && typeof raw.maskBits === 'object') {
    out.maskBits = {
      bitStart: Number.isFinite(raw.maskBits.bitStart)
        ? Math.min(7, Math.max(0, Number(raw.maskBits.bitStart)))
        : 0,
      bitCount: Number.isFinite(raw.maskBits.bitCount)
        ? Math.min(8, Math.max(1, Number(raw.maskBits.bitCount)))
        : 8,
    };
  }
  return out;
}

export function normalizeTimingModel(raw, index = 0) {
  const d = createEmptyTimingModel({ name: `Timing model ${index + 1}` });
  if (!raw || typeof raw !== 'object') return d;
  const clampPos = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const normalizeStretchArr = (raw4, fallback4) => {
    if (!Array.isArray(raw4)) return [...fallback4];
    return [0, 1, 2, 3].map((i) => clampPos(raw4[i], fallback4[i] ?? 0));
  };
  // Prefer fadeBitsStretchSec; migrate deprecated fadeStepSec → [0, s, 2s, 3s] when missing.
  let stretchFallback = d.fadeBitsStretchSec;
  if (!Array.isArray(raw.fadeBitsStretchSec)) {
    const step = Number(raw.fadeStepSec);
    if (Number.isFinite(step) && step >= 0) {
      stretchFallback = [0, step, step * 2, step * 3];
    }
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : shortTimingModelId(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : d.name,
    kind: raw.kind === 'legacy' ? 'legacy' : 'v0v1',
    multNormal: clampPos(raw.multNormal, d.multNormal),
    multScaler: clampPos(raw.multScaler, d.multScaler),
    multExtended: clampPos(raw.multExtended, d.multExtended),
    t0FallbackSec: clampPos(raw.t0FallbackSec, d.t0FallbackSec),
    fadeCurve: FADE_CURVES.has(raw.fadeCurve) ? raw.fadeCurve : 'linear',
    fadeBitsStretchSec: normalizeStretchArr(raw.fadeBitsStretchSec, stretchFallback),
    fadeBitsStretchAppliesToExtended: !!raw.fadeBitsStretchAppliesToExtended,
    /** @deprecated Kept so older saved JSON round-trips; lifecycle uses fadeBitsStretchSec. */
    fadeStepSec: clampPos(raw.fadeStepSec, d.fadeStepSec),
    strobeEffect: normalizeStrobeEffect(raw.strobeEffect),
    speedBuckets: normalizeSpeedBuckets(raw.speedBuckets),
  };
}

/** Resolve timing model by id; empty/missing → null (firmware/web use hardcoded defaults). */
export function findTimingModel(timingModels, timingModelId) {
  if (!timingModelId || typeof timingModelId !== 'string') return null;
  const list = Array.isArray(timingModels) ? timingModels : [];
  return list.find((m) => m.id === timingModelId) || null;
}

/**
 * WLED Strobe: cycleTime_ms = (255 - sx) * 20 → sx = 255 - 50 / flashRateHz.
 * @param {number} flashRateHz
 * @returns {number} sx 0–255
 */
export function strobeSxFromFlashRateHz(flashRateHz) {
  const hz = Number(flashRateHz);
  if (!Number.isFinite(hz) || hz <= 0) return 128;
  const sx = Math.round(255 - 50 / hz);
  return Math.min(255, Math.max(0, sx));
}

export function createEmptyStartTransition() {
  return { type: 'fade', timeMs: 400 };
}

const STOP_DURATION_MODES = new Set(['timingFade', 'custom']);

export function createEmptyStopTransition() {
  return {
    enabled: false,
    type: 'fade',
    durationMode: 'timingFade',
    timeMs: null,
  };
}

export function createEmptyRuleEffect() {
  return { enabled: false, fx: -1, pal: -1, sx: 128, ix: 128 };
}

/** Per-property source modes for rule.segmentOverrides.
 *  'swatch' is color-slot only (preset color library reference). */
export const SEG_OVERRIDE_MODES = ['default', 'stored', 'custom', 'extract', 'swatch'];
export const SEG_OVERRIDE_PROPS = [
  'fx', 'pal', 'sx', 'ix', 'blend',
  'c1', 'c2', 'c3', 'o1', 'o2', 'o3',
  'rev', 'mi',
];

/** Reverse / mirror. Per segment only — never copied by the global source template. */
export const SEG_OVERRIDE_FLIP_PROPS = ['rev', 'mi'];

/** WLED custom numeric params: c1/c2 8-bit, c3 5-bit (matches PresetsTab). */
export const SEG_OVERRIDE_CUSTOM_NUM = {
  c1: { min: 0, max: 255, def: 128, label: 'Custom 1' },
  c2: { min: 0, max: 255, def: 128, label: 'Custom 2' },
  c3: { min: 0, max: 31, def: 16, label: 'Custom 3' },
};

export const SEG_OVERRIDE_CUSTOM_BOOL = {
  o1: { def: false, label: 'Option 1' },
  o2: { def: false, label: 'Option 2' },
  o3: { def: false, label: 'Option 3' },
  rev: { def: false, label: 'Reverse' },
  mi: { def: false, label: 'Mirror' },
};

export function createEmptyPropOverride(mode = 'stored') {
  return { mode };
}

export function createEmptySegmentOverride() {
  return {
    fx: createEmptyPropOverride('stored'),
    pal: createEmptyPropOverride('stored'),
    sx: createEmptyPropOverride('stored'),
    ix: createEmptyPropOverride('stored'),
    blend: createEmptyPropOverride('stored'),
    c1: createEmptyPropOverride('stored'),
    c2: createEmptyPropOverride('stored'),
    c3: createEmptyPropOverride('stored'),
    o1: createEmptyPropOverride('stored'),
    o2: createEmptyPropOverride('stored'),
    o3: createEmptyPropOverride('stored'),
    rev: createEmptyPropOverride('stored'),
    mi: createEmptyPropOverride('stored'),
    colors: [
      createEmptyPropOverride('stored'),
      createEmptyPropOverride('stored'),
      createEmptyPropOverride('stored'),
    ],
  };
}

function normalizeCustomHex(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';
  if (/^#?[0-9a-fA-F]{6}$/.test(raw)) {
    return `#${raw.replace(/^#/, '').toLowerCase()}`;
  }
  return '';
}

export { normalizeCustomHex };

/** True when fallbackValue is a #rrggbb color (vs numeric 0–255). */
export function isFallbackColor(value) {
  return !!normalizeCustomHex(value);
}

export function normalizePropOverride(raw, { color = false } = {}) {
  const mode = SEG_OVERRIDE_MODES.includes(raw?.mode) ? raw.mode : 'stored';
  const out = { mode };
  if (mode === 'swatch') {
    if (color && typeof raw?.swatchId === 'string' && raw.swatchId) {
      out.swatchId = raw.swatchId;
      return out;
    }
    // Invalid swatch without id → fall back to stored.
    return { mode: 'stored' };
  }
  if (mode !== 'custom') return out;
  if (color) {
    const hex = normalizeCustomHex(raw?.value);
    if (hex) out.value = hex;
    return out;
  }
  if (raw?.value === undefined || raw?.value === null) return out;
  if (typeof raw.value === 'number' && Number.isFinite(raw.value)) {
    out.value = raw.value;
  } else if (typeof raw.value === 'string') {
    out.value = raw.value;
  } else if (typeof raw.value === 'boolean') {
    out.value = raw.value;
  }
  return out;
}

/** Normalize rule.segmentOverrides keyed by segment local id. */
export function normalizeSegmentOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  Object.entries(raw).forEach(([segId, ov]) => {
    if (!segId || typeof segId !== 'string' || !ov || typeof ov !== 'object') return;
    // UI-only meta key — never a segment id.
    if (segId === '_meta') return;
    const n = createEmptySegmentOverride();
    SEG_OVERRIDE_PROPS.forEach((prop) => {
      const rawProp = ov[prop];
      if (rawProp === undefined || rawProp === null) return;
      // Compact wire stores custom bools as bare true/false. `false` is real.
      if (typeof rawProp === 'boolean' && SEG_OVERRIDE_CUSTOM_BOOL[prop]) {
        n[prop] = { mode: 'custom', value: rawProp };
        return;
      }
      if (!rawProp || typeof rawProp !== 'object') return;
      // rev/mi have no global look, so default/extract/swatch collapse to inherit.
      if (SEG_OVERRIDE_FLIP_PROPS.includes(prop)) {
        const entry = normalizePropOverride(rawProp);
        if (entry.mode === 'custom' && typeof entry.value === 'boolean') {
          n[prop] = { mode: 'custom', value: entry.value };
        } else {
          n[prop] = { mode: 'stored' };
        }
        return;
      }
      n[prop] = normalizePropOverride(rawProp);
      if (prop === 'blend' && n[prop].mode === 'custom') {
        n[prop] = { mode: 'custom', value: normalizeBlendModeId(n[prop].value) };
      }
      if (n[prop].mode === 'custom' && SEG_OVERRIDE_CUSTOM_NUM[prop]) {
        const meta = SEG_OVERRIDE_CUSTOM_NUM[prop];
        const raw = Number(n[prop].value);
        n[prop] = {
          mode: 'custom',
          value: Number.isFinite(raw)
            ? Math.min(meta.max, Math.max(meta.min, Math.round(raw)))
            : meta.def,
        };
      }
      if (n[prop].mode === 'custom' && SEG_OVERRIDE_CUSTOM_BOOL[prop]) {
        n[prop] = { mode: 'custom', value: !!n[prop].value };
      }
    });
    if (Array.isArray(ov.colors)) {
      n.colors = [0, 1, 2].map((i) => normalizePropOverride(ov.colors[i], { color: true }));
    }
    out[segId] = n;
  });
  return out;
}

export const SEGMENT_SOURCE_MODES = ['global', 'perSegment'];

/** Look fields that can follow `rule.effect` when the source is `default`. */
export const RULE_EFFECT_LOOK_PROPS = ['fx', 'pal', 'sx', 'ix'];

export function normalizeSegmentSourceMode(raw) {
  if (raw === 'global') return 'global';
  if (raw === 'perSegment') return 'perSegment';
  // Callers that need a default pick one; legacy rules without a mode are inferred below.
  return 'perSegment';
}

function propEntrySignature(entry) {
  const mode = entry?.mode || 'stored';
  if (mode === 'custom') return `custom:${JSON.stringify(entry?.value ?? null)}`;
  if (mode === 'swatch') return `swatch:${entry?.swatchId || ''}`;
  return mode;
}

function segmentOverrideSignature(ov) {
  const n = { ...createEmptySegmentOverride(), ...(ov || {}) };
  const parts = SEG_OVERRIDE_PROPS
    .filter((prop) => !SEG_OVERRIDE_FLIP_PROPS.includes(prop))
    .map((prop) => `${prop}:${propEntrySignature(n[prop])}`);
  [0, 1, 2].forEach((slot) => {
    parts.push(`colors.${slot}:${propEntrySignature(n.colors?.[slot])}`);
  });
  return parts.join('|');
}

/**
 * True when every listed segment override is the same look, ignoring rev/mi
 * (those stay per segment). Empty or a single entry counts as uniform.
 */
export function segmentOverridesAreUniform(segmentOverrides) {
  const ovs = normalizeSegmentOverrides(segmentOverrides);
  const entries = Object.values(ovs);
  if (entries.length <= 1) return true;
  const first = segmentOverrideSignature(entries[0]);
  return entries.every((ov) => segmentOverrideSignature(ov) === first);
}

/**
 * Rule editor mode. Explicit global/perSegment is kept. Missing mode becomes
 * global when the listed overrides match (legacy configs open in the simple editor).
 */
export function resolveRuleSegmentSourceMode(rawMode, segmentOverrides) {
  if (rawMode === 'global' || rawMode === 'perSegment') return rawMode;
  return segmentOverridesAreUniform(segmentOverrides) ? 'global' : 'perSegment';
}

const DEFAULT_PRESET_GLOBAL = {
  on: true, fx: undefined, fxName: '', pal: undefined, palName: '',
  sx: 128, ix: 128, c1: 128, c2: 128, c3: 16, o1: false, o2: false, o3: false,
  colorRefs: [],
};

const DEFAULT_PRESET_MEMORY = {
  effect: true, palette: true, parameters: true, color: false, segments: false,
};

const CUSTOM_SEGMENT_MAP_ID = '__custom__';

function rgbTripletToHexLocal(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return '#000000';
  return `#${[rgb[0], rgb[1], rgb[2]]
    .map((x) => Math.max(0, Math.min(255, Math.round(Number(x) || 0))).toString(16).padStart(2, '0'))
    .join('')}`;
}

function normalizeColorRefEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.mode === 'swatch' && typeof raw.swatchId === 'string' && raw.swatchId) {
    return { mode: 'swatch', swatchId: raw.swatchId };
  }
  if (typeof raw.value === 'string' && /^#?[0-9a-fA-F]{6}$/.test(raw.value.trim())) {
    const hex = `#${raw.value.trim().replace(/^#/, '').toLowerCase()}`;
    return { mode: 'custom', value: hex };
  }
  return null;
}

/** Prefer colorRefs; migrate legacy global.col → custom refs. */
function normalizePresetColorRefs(global) {
  if (Array.isArray(global?.colorRefs) && global.colorRefs.length) {
    return global.colorRefs.map(normalizeColorRefEntry).filter(Boolean);
  }
  if (Array.isArray(global?.colorRefs) && global.colorRefs.length === 0 && !global?.col) {
    return [];
  }
  const col = global?.col;
  if (!Array.isArray(col) || !col.length) return Array.isArray(global?.colorRefs) ? [] : [];
  const rows = typeof col[0] === 'number' ? [col] : col;
  return rows
    .filter((rgb) => Array.isArray(rgb) && rgb.length >= 3)
    .map((rgb) => ({ mode: 'custom', value: rgbTripletToHexLocal(rgb) }));
}

function normalizeColorLibrary(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c.id === 'string' && typeof c.hex === 'string')
    .map((c) => ({
      id: c.id,
      name: typeof c.name === 'string' ? c.name : '',
      hex: c.hex.startsWith('#') ? c.hex : `#${c.hex}`,
    }));
}

/** Build a preset-local custom segment map from WLED-shaped segs (e.g. Import from WLED). */
export function customSegmentMapFromWledSegs(segs, overrides = {}) {
  const list = (Array.isArray(segs) ? segs : [])
    .map((s) => wledSegmentToSegmentMapSegment(s))
    .filter((s) => Number(s.stop) > Number(s.start));
  return normalizeSegmentMap({
    id: 'custom',
    name: '(custom to this preset)',
    ledmap: 0,
    segments: list.length ? list : undefined,
    ...overrides,
  });
}

/** Normalize a preset to the global + segmentOverrides shape (accepts legacy `wled`). */
export function normalizePreset(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const global = raw.global || raw.wled || {};
  const id = (typeof raw.id === 'string' && raw.id)
    ? raw.id
    : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const sourceMode = (raw.segmentSourceMode === 'global' || raw.segmentSourceMode === 'perSegment')
    ? normalizeSegmentSourceMode(raw.segmentSourceMode)
    : 'global';
  const colorRefs = normalizePresetColorRefs(global);
  const mergedGlobal = { ...DEFAULT_PRESET_GLOBAL, ...global, colorRefs };
  // Editing uses colorRefs; WLED col is resolved at the payload boundary.
  delete mergedGlobal.col;

  let segmentMapId = typeof raw.segmentMapId === 'string' ? raw.segmentMapId : '';
  let customSegmentMap = null;
  if (raw.customSegmentMap && typeof raw.customSegmentMap === 'object') {
    customSegmentMap = normalizeSegmentMap({
      ...raw.customSegmentMap,
      id: 'custom',
      name: (typeof raw.customSegmentMap.name === 'string' && raw.customSegmentMap.name.trim())
        ? raw.customSegmentMap.name.trim()
        : '(custom to this preset)',
    });
  } else if (segmentMapId === CUSTOM_SEGMENT_MAP_ID) {
    customSegmentMap = normalizeSegmentMap({
      id: 'custom',
      name: '(custom to this preset)',
    });
  }

  // Legacy inline global.seg (Import from WLED) → same as custom-to-this-preset map.
  const inlineSegs = Array.isArray(mergedGlobal.seg) ? mergedGlobal.seg : [];
  if (!segmentMapId && inlineSegs.length > 0) {
    segmentMapId = CUSTOM_SEGMENT_MAP_ID;
    customSegmentMap = customSegmentMapFromWledSegs(inlineSegs);
    delete mergedGlobal.seg;
  } else if (segmentMapId === CUSTOM_SEGMENT_MAP_ID && customSegmentMap) {
    delete mergedGlobal.seg;
  }

  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    createdAt: raw.createdAt || Date.now(),
    global: mergedGlobal,
    segmentMapId,
    customSegmentMap,
    colorLibrary: normalizeColorLibrary(raw.colorLibrary),
    segmentOverrides: normalizeSegmentOverrides(raw.segmentOverrides),
    segmentSourceMode: sourceMode,
    // null/absent = inherit from segment map; 0–9 = explicit override (0 ≠ unset).
    ledmap: Number.isInteger(raw.ledmap)
      ? Math.max(0, Math.min(9, raw.ledmap))
      : null,
    memory: { ...DEFAULT_PRESET_MEMORY, ...(raw.memory || {}) },
  };
}

/** Template used by the global sources editor (first segment, or empty defaults). */
export function getGlobalSegmentOverrideTemplate(segments, overrides) {
  const list = Array.isArray(segments) ? segments : [];
  const ovs = normalizeSegmentOverrides(overrides);
  if (!list.length) return createEmptySegmentOverride();
  return ovs[list[0].id] || createEmptySegmentOverride();
}

/**
 * Write the same override object onto every segment in the map.
 * `rev` / `mi` stay per segment: each row keeps its own entry from `existing`.
 */
export function applySegmentOverrideToAll(segments, nextOv, existing = {}) {
  const list = Array.isArray(segments) ? segments : [];
  const ov = { ...createEmptySegmentOverride(), ...(nextOv || {}) };
  const out = {};
  list.forEach((seg) => {
    if (!seg?.id) return;
    const prior = (existing && existing[seg.id]) || {};
    const merged = { ...ov };
    SEG_OVERRIDE_FLIP_PROPS.forEach((key) => {
      merged[key] = prior[key] ? { ...prior[key] } : { mode: 'stored' };
    });
    out[seg.id] = merged;
  });
  return normalizeSegmentOverrides(out);
}

/**
 * Patch one property on the global template and replicate to all segments.
 * @param {string} propKey 'fx'|'pal'|… or 'colors.0'
 */
export function patchGlobalSegmentProp(segments, overrides, propKey, entry) {
  const template = getGlobalSegmentOverrideTemplate(segments, overrides);
  const next = { ...createEmptySegmentOverride(), ...template };
  if (propKey.startsWith('colors.')) {
    const slot = Number(propKey.slice(7));
    const colors = [...(next.colors || [
      createEmptyPropOverride('stored'),
      createEmptyPropOverride('stored'),
      createEmptyPropOverride('stored'),
    ])];
    colors[slot] = entry;
    next.colors = colors;
  } else {
    next[propKey] = entry;
  }
  return applySegmentOverrideToAll(segments, next, overrides);
}

/** Point fx/pal/sx/ix at `rule.effect` on every map segment. */
export function applyRuleEffectLookToAll(segments, existing = {}) {
  const template = getGlobalSegmentOverrideTemplate(segments, existing);
  const next = { ...createEmptySegmentOverride(), ...template };
  RULE_EFFECT_LOOK_PROPS.forEach((prop) => {
    next[prop] = { mode: 'default' };
  });
  return applySegmentOverrideToAll(segments, next, existing);
}

/** True when the global template uses `default` for fx, pal, sx, and ix. */
export function globalLookUsesRuleEffect(segments, overrides) {
  const template = getGlobalSegmentOverrideTemplate(segments, overrides);
  return RULE_EFFECT_LOOK_PROPS.every((prop) => (template[prop]?.mode || 'stored') === 'default');
}

/**
 * Keys driven by extract targets for a segment: 'fx'|'pal'|'sx'|'ix'|'blend'|'colors.0'|…
 * Used by the override table to show Extracted as read-only.
 */
export function extractDrivenKeysForSegment(extracts, segId, segMaskAssignment = '') {
  const keys = new Set();
  if (!segId || !Array.isArray(extracts)) return keys;
  extracts.forEach((ex) => {
    const targets = Array.isArray(ex?.targets)
      ? ex.targets
      : (ex?.target && typeof ex.target === 'object' ? [ex.target] : []);
    targets.forEach((t) => {
      if (!t || typeof t !== 'object') return;
      if (t.kind === 'segmentColor' && t.segmentId === segId) {
        const slot = Number.isFinite(t.colorSlot) ? Math.min(2, Math.max(0, Number(t.colorSlot))) : 0;
        keys.add(`colors.${slot}`);
      } else if (t.kind === 'segmentField' && t.segmentId === segId) {
        const field = typeof t.field === 'string' ? t.field.trim() : '';
        if (field === 'bm') keys.add('blend');
        else if (SEG_OVERRIDE_FLIP_PROPS.includes(field)) {
          // Reverse / mirror are structural. Packet extracts cannot target them.
        } else if (SEG_OVERRIDE_PROPS.includes(field) || field === 'fx' || field === 'pal') keys.add(field);
        else if (field) keys.add(field);
      } else if (t.kind === 'maskColor' || t.kind === 'color') {
        const mask = t.mask || t.segment || 'all';
        if (mask === 'all' || (segMaskAssignment && mask === segMaskAssignment)) {
          keys.add(`colors.${clampColorSlot(t.colorSlot ?? t.c)}`);
        }
      }
    });
  });
  return keys;
}

export function createEmptyRule(overrides = {}) {
  return {
    id: shortRuleId(),
    name: 'New rule',
    enabled: true,
    priority: 0,
    /** While this rule's lifecycle is active (through COOLDOWN), block lower-priority matches. */
    ignoreLowerPriority: false,
    /** While this rule's lifecycle is active, block every other rule (exact re-match still allowed). */
    ignoreAllOtherRules: false,
    /** When applied, also emit mb_unmatched for capture / Sheets. */
    reportAsUnmatched: false,
    bandGroup: { mode: 'extract', group: 0 },
    match: createEmptyMatchGroup('all'),
    colorSources: [],
    extract: [],
    presetId: '',
    segmentMapId: '',
    effect: createEmptyRuleEffect(),
    timing: createEmptyRuleTiming(),
    fallbackDuration: createEmptyFallbackDuration(),
    startTransition: createEmptyStartTransition(),
    stopTransition: createEmptyStopTransition(),
    /** 'global' = one fx/pal/sx/ix source for every map segment; 'perSegment' = per-row overrides. */
    segmentSourceMode: 'global',
    segmentOverrides: {},
    ...overrides,
  };
}

export const DEFAULT_MB_MAPPING = {
  version: 1,
  rules: [],
  segmentMaps: [],
  timingModels: defaultTimingModels(),
  defaultPresetId: '',
  unitNumber: 0,
  colors: [...DEFAULT_MB_WLED_COLORS],
  gradients: defaultGradientMap(),
  randomPool: {
    paletteIndices: defaultRandomPaletteIndices(),
    custom: [],
  },
  segments: {
    all: [{ id: 0, start: 0, stop: 100 }],
    inner: [{ id: 1, start: 35, stop: 65 }],
    outer: [{ id: 2, start: 0, stop: 35 }, { id: 3, start: 65, stop: 100 }],
    topLeft: [{ id: 4, start: 0, stop: 25 }],
    topRight: [{ id: 5, start: 25, stop: 50 }],
    bottomLeft: [{ id: 6, start: 50, stop: 75 }],
    bottomRight: [{ id: 7, start: 75, stop: 100 }],
    center: [{ id: 8, start: 48, stop: 52 }],
    band0: [{ id: 9, start: 0, stop: 20 }],
    band1: [{ id: 10, start: 20, stop: 40 }],
    band2: [{ id: 11, start: 40, stop: 60 }],
    band3: [{ id: 12, start: 60, stop: 80 }],
    band4: [{ id: 13, start: 80, stop: 100 }],
    band5: [{ id: 14, start: 80, stop: 87 }],
    band6: [{ id: 15, start: 87, stop: 94 }],
    band7: [{ id: 16, start: 94, stop: 100 }],
  },
  paradeDetection: {
    enabled: true,
    beaconOpcodeHexPrefix: 'cd07',
    rssiThreshold: -70,
    cooldownSec: 30,
  },
};

export function normalizeParadeDetection(raw) {
  const d = DEFAULT_MB_MAPPING.paradeDetection;
  const prefix = typeof raw?.beaconOpcodeHexPrefix === 'string'
    ? raw.beaconOpcodeHexPrefix.trim().toLowerCase()
    : d.beaconOpcodeHexPrefix;
  return {
    enabled: raw?.enabled !== undefined ? !!raw.enabled : d.enabled,
    beaconOpcodeHexPrefix: prefix || d.beaconOpcodeHexPrefix,
    rssiThreshold: Number.isFinite(raw?.rssiThreshold) ? Number(raw.rssiThreshold) : d.rssiThreshold,
    cooldownSec: Number.isFinite(raw?.cooldownSec) ? Math.max(1, Number(raw.cooldownSec)) : d.cooldownSec,
  };
}

export function findMbSegIdConflicts(mapping) {
  const seen = new Map();
  const conflicts = [];
  Object.entries(mapping?.segments || {}).forEach(([region, refs]) => {
    (refs || []).forEach(ref => {
      const key = Number(ref.id ?? -1);
      const range = formatSegRange(ref);
      if (!seen.has(key)) {
        seen.set(key, { region, range });
        return;
      }
      const prior = seen.get(key);
      if (prior.range !== range) {
        conflicts.push({
          id: key,
          a: `${prior.region}: ${prior.range}`,
          b: `${region}: ${range}`,
        });
      }
    });
  });
  return conflicts;
}

const CURVE_TYPES = new Set(['linear', 'exponential', 'reciprocal']);

function normalizeCurve(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = CURVE_TYPES.has(raw.type) ? raw.type : 'linear';
  const outScale = Number.isFinite(raw.outScale) && Number(raw.outScale) > 0
    ? Number(raw.outScale)
    : 50;
  return {
    type,
    inMin: Number.isFinite(raw.inMin) ? Number(raw.inMin) : 0,
    inMax: Number.isFinite(raw.inMax) ? Number(raw.inMax) : 15,
    outMin: Number.isFinite(raw.outMin) ? Number(raw.outMin) : 0,
    outMax: Number.isFinite(raw.outMax) ? Number(raw.outMax) : 255,
    exponent: Number.isFinite(raw.exponent) ? Number(raw.exponent) : 2,
    outScale,
  };
}

function normalizeHexOrEmpty(raw) {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (!v) return '';
  const hex = v.startsWith('#') ? v : `#${v}`;
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : '';
}

export function normalizeExtractTarget(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyExtractTarget('maskColor');
  const kind = raw.kind;
  if (kind === 'segmentColor') {
    const colorSlot = clampColorSlot(raw.colorSlot ?? raw.c);
    const segmentIds = Array.isArray(raw.segmentIds)
      ? raw.segmentIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim())
      : [];
    if (segmentIds.length > 0) {
      return { kind: 'segmentColor', segmentIds, colorSlot };
    }
    return {
      kind: 'segmentColor',
      segmentId: typeof raw.segmentId === 'string' ? raw.segmentId : '',
      colorSlot,
    };
  }
  if (kind === 'maskColor') {
    const mask = typeof raw.mask === 'string' && MB_SEG_KEY_SET.has(raw.mask) ? raw.mask : 'all';
    return { kind: 'maskColor', mask, colorSlot: clampColorSlot(raw.colorSlot ?? raw.c) };
  }
  if (kind === 'segmentField') {
    return {
      kind: 'segmentField',
      segmentId: typeof raw.segmentId === 'string' ? raw.segmentId : '',
      field: typeof raw.field === 'string' ? raw.field : '',
    };
  }
  if (kind === 'ignore') return { kind: 'ignore' };
  return createEmptyExtractTarget('maskColor');
}

// times2 doubles the band's 0-127 RGB channels. Dropping it here halves their brightness.
const CHANNEL_SCALES = new Set(['bitReplicate6to8', 'times2', 'direct8', 'none']);

function normalizeColorBlendSource(raw, fallbackOffset = 0) {
  const d = createEmptyColorBlendSource({ offset: fallbackOffset });
  if (!raw || typeof raw !== 'object') return d;

  // Hard-coded hex — no packet extract.
  if (raw.kind === 'fixed') {
    return {
      kind: 'fixed',
      value: normalizeCustomHex(raw.value) || '#ffffff',
    };
  }

  if (raw.kind === 'rgb' || (raw.channelGroup && typeof raw.channelGroup === 'object')) {
    const foOr = (ch, fallback) => (
      Number.isFinite(ch?.offset) ? Math.max(0, Number(ch.offset)) : fallback
    );
    const normCh = (ch, fo) => {
      const src = ch && typeof ch === 'object' ? ch : {};
      const instruction = normalizeInstructionPrefix(src.instruction);
      return {
        offset: Number.isFinite(src.offset) ? Math.max(0, Number(src.offset)) : fo,
        ...(instruction ? { instruction } : { anchor: normalizeAnchor(src.anchor) }),
        ...normalizeAnchorExtras(src),
        bitStart: Number.isFinite(src.bitStart) ? Math.min(7, Math.max(0, Number(src.bitStart))) : 0,
        bitCount: Number.isFinite(src.bitCount) ? Math.min(32, Math.max(1, Number(src.bitCount))) : 8,
      };
    };
    const cg = raw.channelGroup && typeof raw.channelGroup === 'object' ? raw.channelGroup : {};
    const scale = CHANNEL_SCALES.has(cg.scale) ? cg.scale : 'direct8';
    return {
      kind: 'rgb',
      paletteMap: false,
      channelGroup: {
        r: normCh(cg.r, foOr(cg.r, fallbackOffset)),
        g: normCh(cg.g, foOr(cg.g, fallbackOffset + 1)),
        b: normCh(cg.b, foOr(cg.b, fallbackOffset + 2)),
        scale,
      },
    };
  }

  return {
    kind: 'palette',
    offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : fallbackOffset,
    ...(normalizeInstructionPrefix(raw.instruction)
      ? { instruction: normalizeInstructionPrefix(raw.instruction) }
      : { anchor: normalizeAnchor(raw.anchor) }),
    ...normalizeAnchorExtras(raw),
    bitStart: Number.isFinite(raw.bitStart) ? Math.min(7, Math.max(0, Number(raw.bitStart))) : 0,
    bitCount: Number.isFinite(raw.bitCount) ? Math.min(32, Math.max(1, Number(raw.bitCount))) : 8,
    paletteMap: raw.paletteMap !== false,
  };
}

function normalizeColorBlend(raw) {
  const d = createEmptyColorBlend();
  if (!raw || typeof raw !== 'object') return d;
  const ratioRaw = raw.ratio && typeof raw.ratio === 'object' ? raw.ratio : {};
  const mode = ratioRaw.mode === 'extract' ? 'extract' : 'fixed';
  const ratio = mode === 'extract'
    ? {
      mode: 'extract',
      offset: Number.isFinite(ratioRaw.offset) ? Math.max(0, Number(ratioRaw.offset)) : 0,
      ...(normalizeInstructionPrefix(ratioRaw.instruction)
        ? { instruction: normalizeInstructionPrefix(ratioRaw.instruction) }
        : { anchor: normalizeAnchor(ratioRaw.anchor) }),
      ...normalizeAnchorExtras(ratioRaw),
      bitStart: Number.isFinite(ratioRaw.bitStart) ? Math.min(7, Math.max(0, Number(ratioRaw.bitStart))) : 0,
      bitCount: Number.isFinite(ratioRaw.bitCount) ? Math.min(32, Math.max(1, Number(ratioRaw.bitCount))) : 8,
    }
    : {
      mode: 'fixed',
      value: (() => {
        const n = Number(ratioRaw.value);
        if (!Number.isFinite(n)) return 0.5;
        return Math.min(1, Math.max(0, n));
      })(),
    };
  return {
    a: normalizeColorBlendSource(raw.a, 6),
    b: normalizeColorBlendSource(raw.b, 7),
    ratio,
  };
}

function normalizeChannelGroup(raw, fallbackOffset = 8) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const normCh = (ch, fo) => {
    const c = ch && typeof ch === 'object' ? ch : {};
    const instruction = normalizeInstructionPrefix(c.instruction);
    return {
      offset: Number.isFinite(c.offset) ? Math.max(0, Number(c.offset)) : fo,
      ...(instruction ? { instruction } : { anchor: normalizeAnchor(c.anchor) }),
      ...normalizeAnchorExtras(c),
      bitStart: Number.isFinite(c.bitStart) ? Math.min(7, Math.max(0, Number(c.bitStart))) : 0,
      bitCount: Number.isFinite(c.bitCount) ? Math.min(32, Math.max(1, Number(c.bitCount))) : 8,
    };
  };
  const scale = CHANNEL_SCALES.has(src.scale) ? src.scale : 'direct8';
  return {
    r: normCh(src.r, fallbackOffset),
    g: normCh(src.g, fallbackOffset + 1),
    b: normCh(src.b, fallbackOffset + 2),
    scale,
  };
}

export function normalizeColorSource(raw, index = 0) {
  const d = createEmptyColorSource({ name: `color${index + 1}` });
  if (!raw || typeof raw !== 'object') return d;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (raw.kind === 'fixed') {
    return {
      name: name || d.name,
      kind: 'fixed',
      value: normalizeCustomHex(raw.value) || '#ffffff',
    };
  }
  if (raw.kind === 'rgb') {
    return {
      name: name || d.name,
      kind: 'rgb',
      channelGroup: normalizeChannelGroup(raw.channelGroup, 8),
    };
  }
  const instruction = normalizeInstructionPrefix(raw.instruction);
  return {
    name: name || d.name,
    kind: 'palette',
    offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
    ...(instruction ? { instruction } : { anchor: normalizeAnchor(raw.anchor) }),
    ...normalizeAnchorExtras(raw),
    bitStart: Number.isFinite(raw.bitStart) ? Math.min(7, Math.max(0, Number(raw.bitStart))) : 0,
    bitCount: Number.isFinite(raw.bitCount) ? Math.min(32, Math.max(1, Number(raw.bitCount))) : 8,
  };
}

/** Keep first occurrence of each name; drop later duplicates (firmware uses first match). */
export function normalizeColorSources(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  raw.forEach((item, i) => {
    const src = normalizeColorSource(item, i);
    const key = src.name.trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(src);
  });
  return out;
}

export function normalizeColorSourceBlend(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [createEmptyColorSourceBlendEntry({ weightPct: 100 })];
  }
  return raw
    .filter((e) => e && typeof e === 'object')
    .map((e) => ({
      source: typeof e.source === 'string' ? e.source.trim() : '',
      weightPct: (() => {
        const n = Number(e.weightPct);
        if (!Number.isFinite(n)) return 0;
        return Math.min(1000, Math.max(0, n));
      })(),
    }));
}

const EXTRACT_SOURCES = new Set(['payloadBits', 'colorSourceBlend', 'fixedColor', ...TIMING_DERIVED_SOURCE_SET]);

export function isColorSourceBlendSource(source) {
  return source === 'colorSourceBlend';
}

export function isFixedColorSource(source) {
  return source === 'fixedColor';
}

export function createEmptyFixedColorExtract(name = '') {
  return {
    name,
    source: 'fixedColor',
    value: '#ffffff',
    targets: [{ kind: 'maskColor', mask: 'all' }],
  };
}

export function normalizeExtract(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyExtract();
  const source = EXTRACT_SOURCES.has(raw.source) ? raw.source : 'payloadBits';
  const isTiming = isTimingDerivedSource(source);
  const isColorSourceBlend = isColorSourceBlendSource(source);
  const isFixedColor = isFixedColorSource(source);
  const hasChannelGroup = !isTiming && !isColorSourceBlend && !isFixedColor
    && raw.channelGroup && typeof raw.channelGroup === 'object';
  const hasColorBlend = !isTiming && !isColorSourceBlend && !isFixedColor && !hasChannelGroup
    && raw.colorBlend && typeof raw.colorBlend === 'object';
  const gradientMap = !(isTiming || isColorSourceBlend || isFixedColor || hasChannelGroup || hasColorBlend)
    && !!raw.gradientMap;
  const paletteMap = isTiming || isColorSourceBlend || isFixedColor || hasChannelGroup || hasColorBlend || gradientMap
    ? false
    : !!raw.paletteMap;
  const curve = (paletteMap || gradientMap || hasChannelGroup || hasColorBlend || isColorSourceBlend || isFixedColor)
    ? null
    : normalizeCurve(raw.curve);
  // Legacy single `target` is ignored (no migration) — prefer `targets[]`.
  const targets = Array.isArray(raw.targets)
    ? raw.targets.map(normalizeExtractTarget)
    : [createEmptyExtractTarget(isTiming ? 'segmentField' : 'maskColor')];
  const out = {
    name: typeof raw.name === 'string' ? raw.name : '',
    source,
    offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
    ...(normalizeInstructionPrefix(raw.instruction)
      ? { instruction: normalizeInstructionPrefix(raw.instruction) }
      : { anchor: normalizeAnchor(raw.anchor) }),
    ...normalizeAnchorExtras(raw),
    bitStart: Number.isFinite(raw.bitStart) ? Math.min(7, Math.max(0, Number(raw.bitStart))) : 0,
    bitCount: gradientMap
      ? 8
      : (Number.isFinite(raw.bitCount) ? Math.min(32, Math.max(1, Number(raw.bitCount))) : 8),
    paletteMap,
    ...(gradientMap ? { gradientMap: true, bitStart: 0 } : {}),
    ...(curve ? { curve } : {}),
    targets,
  };
  if (isFixedColor) {
    out.value = normalizeCustomHex(raw.value) || '#ffffff';
    return out;
  }
  if (isColorSourceBlend) {
    out.blend = normalizeColorSourceBlend(raw.blend);
    return out;
  }
  if (hasChannelGroup) {
    const scaleIsDirect = raw.channelGroup.scale === 'direct8';
    const normCh = (ch, fallbackOffset) => {
      const src = ch && typeof ch === 'object' ? ch : {};
      const defaultBitStart = scaleIsDirect ? 0 : 1;
      const defaultBitCount = scaleIsDirect ? 8 : 6;
      const instruction = normalizeInstructionPrefix(src.instruction);
      return {
        offset: Number.isFinite(src.offset) ? Math.max(0, Number(src.offset)) : fallbackOffset,
        ...(instruction ? { instruction } : { anchor: normalizeAnchor(src.anchor) }),
        ...normalizeAnchorExtras(src),
        bitStart: Number.isFinite(src.bitStart) ? Math.min(7, Math.max(0, Number(src.bitStart))) : defaultBitStart,
        bitCount: Number.isFinite(src.bitCount) ? Math.min(32, Math.max(1, Number(src.bitCount))) : defaultBitCount,
      };
    };
    const scale = CHANNEL_SCALES.has(raw.channelGroup.scale)
      ? raw.channelGroup.scale
      : 'bitReplicate6to8';
    out.channelGroup = {
      r: normCh(raw.channelGroup.r, 8),
      g: normCh(raw.channelGroup.g, 9),
      b: normCh(raw.channelGroup.b, 10),
      scale,
    };
  } else if (hasColorBlend) {
    out.colorBlend = normalizeColorBlend(raw.colorBlend);
  }
  return out;
}

export function normalizeConditionNode(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyCondition('hexPrefix');

  if (raw.type) {
    const type = raw.type;
    if (type === 'hexPrefix') {
      return attachConditionMeta(
        { type: 'hexPrefix', value: typeof raw.value === 'string' ? raw.value.replace(/[^0-9a-fA-F]/g, '') : '' },
        raw,
      );
    }
    if (type === 'length') {
      const op = CMP_OPS.has(raw.op) ? raw.op : 'eq';
      const node = {
        type: 'length',
        offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
        op,
        value: Number.isFinite(raw.value) ? Number(raw.value) : 0,
      };
      const anchor = normalizeAnchor(raw.anchor);
      if (anchor) node.anchor = anchor;
      return attachConditionMeta(node, raw);
    }
    if (type === 'byte') {
      const op = BYTE_OPS.has(raw.op) ? raw.op : 'eq';
      const node = {
        type: 'byte',
        offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
        op,
        value: Number.isFinite(raw.value) ? Number(raw.value) : 0,
        mask: Number.isFinite(raw.mask) ? Number(raw.mask) & 0xff : 0xff,
      };
      const anchor = normalizeAnchor(raw.anchor);
      if (anchor) node.anchor = anchor;
      return attachConditionMeta(node, raw);
    }
    if (type === 'bytesAtOffset') {
      const node = {
        type: 'bytesAtOffset',
        offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
        value: typeof raw.value === 'string' ? raw.value.replace(/[^0-9a-fA-F]/g, '') : '',
        op: BYTES_AT_OFFSET_OPS.has(raw.op) ? raw.op : 'eq',
        scan: !!(raw.scan ?? raw.contains),
      };
      const anchor = normalizeAnchor(raw.anchor);
      if (anchor) node.anchor = anchor;
      return attachConditionMeta(node, raw);
    }
    if (type === 'containsInstruction') {
      return attachConditionMeta({
        type: 'containsInstruction',
        value: typeof raw.value === 'string' ? raw.value.replace(/[^0-9a-fA-F]/g, '') : '',
        op: raw.op === 'neq' ? 'neq' : 'eq',
      }, raw);
    }
    if (type === 'instructionCount') {
      return attachConditionMeta({
        type: 'instructionCount',
        op: CMP_OPS.has(raw.op) ? raw.op : 'eq',
        value: Number.isFinite(Number(raw.value)) ? Number(raw.value) : 0,
      }, raw);
    }
    if (type === 'instructionByte') {
      const node = {
        type: 'instructionByte',
        instruction: normalizeInstructionPrefix(raw.instruction),
        offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
        op: raw.op === 'maskEq' || CMP_OPS.has(raw.op) ? raw.op : 'eq',
        value: Number.isFinite(Number(raw.value)) ? Number(raw.value) : 0,
      };
      if (raw.bitCount != null) {
        node.bitStart = Number.isFinite(raw.bitStart) ? Math.min(7, Math.max(0, Number(raw.bitStart))) : 0;
        node.bitCount = Number.isFinite(raw.bitCount) ? Math.min(8, Math.max(1, Number(raw.bitCount))) : 1;
      }
      if (Number.isFinite(raw.mask) && (Number(raw.mask) & 0xff) !== 0xff) {
        node.mask = Number(raw.mask) & 0xff;
      }
      return attachConditionMeta(node, raw);
    }
    if (type === 'bits') {
      const op = CMP_OPS.has(raw.op) ? raw.op : 'eq';
      const node = {
        type: 'bits',
        offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : 0,
        bitStart: Number.isFinite(raw.bitStart) ? Math.min(7, Math.max(0, Number(raw.bitStart))) : 0,
        bitCount: Number.isFinite(raw.bitCount) ? Math.min(32, Math.max(1, Number(raw.bitCount))) : 1,
        op,
        value: Number.isFinite(raw.value) ? Number(raw.value) : 0,
      };
      const anchor = normalizeAnchor(raw.anchor);
      if (anchor) node.anchor = anchor;
      return attachConditionMeta(node, raw);
    }
    if (type === 'byteCompare') {
      const op = CMP_OPS.has(raw.op) ? raw.op : 'eq';
      const normSide = (side) => {
        const s = {
          offset: Number.isFinite(side?.offset) ? Math.max(0, Number(side.offset)) : 0,
          bitStart: Number.isFinite(side?.bitStart) ? Math.min(7, Math.max(0, Number(side.bitStart))) : 0,
          bitCount: Number.isFinite(side?.bitCount) ? Math.min(32, Math.max(1, Number(side.bitCount))) : 8,
        };
        const anchor = normalizeAnchor(side?.anchor);
        if (anchor) s.anchor = anchor;
        return s;
      };
      return attachConditionMeta(
        {
          type: 'byteCompare',
          left: normSide(raw.left),
          op,
          right: normSide(raw.right),
        },
        raw,
      );
    }
    return attachConditionMeta(createEmptyCondition('hexPrefix'), raw);
  }

  const mode = raw.mode === 'some' ? 'some' : 'all';
  const children = Array.isArray(raw.children)
    ? raw.children.map(normalizeConditionNode)
    : [];
  return attachConditionMeta({ mode, children }, raw);
}

export function normalizePresetVariables(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (typeof key !== 'string' || !key.trim()) return;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key.trim()] = value;
    } else if (value == null) {
      out[key.trim()] = '';
    } else {
      out[key.trim()] = String(value);
    }
  });
  return out;
}

export function normalizeSegment(raw) {
  const d = createEmptySegment();
  if (!raw || typeof raw !== 'object') return d;
  const maskRaw = typeof raw.maskAssignment === 'string' ? raw.maskAssignment : d.maskAssignment;
  const maskAssignment = maskRaw === 'ignore' || MB_SEG_KEY_SET.has(maskRaw) ? maskRaw : 'all';
  const colorsSrc = Array.isArray(raw.colors) ? raw.colors : [];
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : shortSegmentId(),
    name: typeof raw.name === 'string' ? raw.name.trim() : '',
    wledSegId: Number.isFinite(raw.wledSegId) ? Math.max(0, Number(raw.wledSegId)) : d.wledSegId,
    start: Number.isFinite(raw.start) ? Math.max(0, Number(raw.start)) : d.start,
    stop: Number.isFinite(raw.stop) ? Math.max(0, Number(raw.stop)) : d.stop,
    grp: Number.isFinite(raw.grp) ? Math.max(1, Number(raw.grp)) : d.grp,
    spc: Number.isFinite(raw.spc) ? Math.max(0, Number(raw.spc)) : d.spc,
    of: Number.isFinite(raw.of) ? Number(raw.of) : d.of,
    rev: !!raw.rev,
    mi: !!raw.mi,
    blend: normalizeBlendModeId(raw.blend ?? raw.bm),
    fx: Number.isFinite(raw.fx) ? Number(raw.fx) : d.fx,
    sx: Number.isFinite(raw.sx) ? Math.min(255, Math.max(0, Number(raw.sx))) : d.sx,
    ix: Number.isFinite(raw.ix) ? Math.min(255, Math.max(0, Number(raw.ix))) : d.ix,
    pal: Number.isFinite(raw.pal) ? Number(raw.pal) : d.pal,
    presetId: typeof raw.presetId === 'string' ? raw.presetId : '',
    presetVariables: normalizePresetVariables(raw.presetVariables),
    colors: [0, 1, 2].map((i) => normalizeHexOrEmpty(colorsSrc[i])),
    maskAssignment,
    mbRole: normalizeMbRole(raw.mbRole),
  };
}

export function normalizeSegmentMap(raw) {
  if (!raw || typeof raw !== 'object') return createEmptySegmentMap();
  const segments = Array.isArray(raw.segments) && raw.segments.length
    ? raw.segments.map(normalizeSegment)
    : [createEmptySegment()];
  const ledmapN = Number(raw.ledmap);
  const ledmap = Number.isFinite(ledmapN)
    ? Math.max(0, Math.min(9, Math.round(ledmapN)))
    : 0;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : shortSegmentMapId(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled map',
    ledmap,
    segments,
  };
}

export function normalizeRuleTiming(raw) {
  const d = createEmptyRuleTiming();
  if (!raw || typeof raw !== 'object') return { ...d };
  let fadeOverrideMs = null;
  if (raw.fadeOverrideMs !== null && raw.fadeOverrideMs !== undefined && raw.fadeOverrideMs !== '') {
    const n = Number(raw.fadeOverrideMs);
    if (Number.isFinite(n) && n >= 0) fadeOverrideMs = n;
  }
  const timingAnchor = normalizeAnchor(raw.anchor);
  const e9Show = raw.source === 'e9Show';
  return {
    enabled: !!raw.enabled,
    offset: Number.isFinite(raw.offset) ? Math.max(0, Number(raw.offset)) : d.offset,
    ...(e9Show ? { source: 'e9Show' } : (timingAnchor ? { anchor: timingAnchor } : {})),
    ...normalizeAnchorExtras(raw),
    cooldownSec: Number.isFinite(raw.cooldownSec) ? Math.max(0, Number(raw.cooldownSec)) : d.cooldownSec,
    cooldownResetMode: COOLDOWN_RESET_MODES.has(raw.cooldownResetMode) ? raw.cooldownResetMode : d.cooldownResetMode,
    timingModelId: typeof raw.timingModelId === 'string' ? raw.timingModelId : '',
    fadeOverrideMs,
  };
}

export function normalizeStartTransition(raw) {
  const d = createEmptyStartTransition();
  if (!raw || typeof raw !== 'object') return { ...d };
  return {
    type: START_TRANSITION_TYPES.has(raw.type) ? raw.type : d.type,
    timeMs: Number.isFinite(raw.timeMs) ? Math.max(0, Number(raw.timeMs)) : d.timeMs,
  };
}

export function normalizeStopTransition(raw) {
  const d = createEmptyStopTransition();
  if (!raw || typeof raw !== 'object') return { ...d };
  let timeMs = null;
  if (raw.timeMs !== null && raw.timeMs !== undefined && raw.timeMs !== '') {
    const n = Number(raw.timeMs);
    if (Number.isFinite(n) && n >= 0) timeMs = n;
  }
  return {
    enabled: !!raw.enabled,
    type: START_TRANSITION_TYPES.has(raw.type) ? raw.type : d.type,
    durationMode: STOP_DURATION_MODES.has(raw.durationMode) ? raw.durationMode : d.durationMode,
    timeMs,
  };
}

export function normalizeRuleEffect(raw) {
  const d = createEmptyRuleEffect();
  if (!raw || typeof raw !== 'object') return { ...d };
  const effect = {
    enabled: !!raw.enabled,
    fx: Number.isFinite(raw.fx) ? Number(raw.fx) : d.fx,
    pal: Number.isFinite(raw.pal) ? Number(raw.pal) : d.pal,
    sx: Number.isFinite(raw.sx) ? Math.min(255, Math.max(0, Number(raw.sx))) : d.sx,
    ix: Number.isFinite(raw.ix) ? Math.min(255, Math.max(0, Number(raw.ix))) : d.ix,
  };
  // MagicBand rules resolve fx/pal from /json/info at apply time.
  if (Number.isFinite(raw.mbFxOffset) && Number(raw.mbFxOffset) >= 0) {
    effect.mbFxOffset = Math.round(Number(raw.mbFxOffset));
  }
  if (raw.mbPalette) effect.mbPalette = true;
  ['c1', 'c2', 'c3'].forEach((key) => {
    if (Number.isFinite(raw[key])) effect[key] = Math.round(Number(raw[key]));
  });
  ['o1', 'o2', 'o3'].forEach((key) => {
    if (typeof raw[key] === 'boolean') effect[key] = raw[key];
  });
  return effect;
}

export const BAND_GROUP_MODES = ['extract', 'fixed', 'random', 'unit'];

export function normalizeBandGroup(raw) {
  const mode = BAND_GROUP_MODES.includes(raw?.mode) ? raw.mode : 'extract';
  const group = Number.isFinite(Number(raw?.group)) ? Math.max(0, Math.round(Number(raw.group))) : 0;
  return { mode, group };
}

export function normalizeMbRule(raw, index = 0) {
  const d = createEmptyRule();
  if (!raw || typeof raw !== 'object') {
    return { ...d, priority: index * 10 };
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : shortRuleId(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `Rule ${index + 1}`,
    enabled: raw.enabled !== false,
    priority: Number.isFinite(raw.priority) ? Number(raw.priority) : index * 10,
    ignoreLowerPriority: !!(raw.ignoreLowerPriority ?? raw.ignore_lower_priority),
    ignoreAllOtherRules: !!(raw.ignoreAllOtherRules ?? raw.ignore_all_other_rules),
    reportAsUnmatched: !!(raw.reportAsUnmatched ?? raw.report_as_unmatched),
    bandGroup: normalizeBandGroup(raw.bandGroup),
    match: normalizeConditionNode(raw.match || createEmptyMatchGroup('all')),
    colorSources: normalizeColorSources(raw.colorSources),
    extract: Array.isArray(raw.extract) ? raw.extract.map(normalizeExtract) : [],
    presetId: typeof raw.presetId === 'string' ? raw.presetId : '',
    segmentMapId: typeof raw.segmentMapId === 'string' ? raw.segmentMapId : '',
    effect: normalizeRuleEffect(raw.effect),
    timing: normalizeRuleTiming(raw.timing),
    fallbackDuration: normalizeFallbackDuration(raw.fallbackDuration),
    startTransition: normalizeStartTransition(raw.startTransition),
    stopTransition: normalizeStopTransition(raw.stopTransition),
    segmentSourceMode: resolveRuleSegmentSourceMode(
      raw.segmentSourceMode,
      raw.segmentOverrides,
    ),
    segmentOverrides: normalizeSegmentOverrides(raw.segmentOverrides),
  };
}

/** Re-assign priority to 0, 10, 20, … preserving array order. */
export function reindexRulePriorities(rules) {
  return (rules || []).map((rule, i) => ({ ...rule, priority: i * 10 }));
}

export function normalizeMbMapping(raw) {
  const d = DEFAULT_MB_MAPPING;
  if (!raw || typeof raw !== 'object') return JSON.parse(JSON.stringify(d));

  const colors = Array.from({ length: 32 }, (_, i) => {
    const c = raw.colors?.[i];
    return c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : d.colors[i];
  });

  const segments = {};
  MB_SEGMENT_META.forEach(({ id }) => {
    const src = raw.segments?.[id];
    segments[id] = src?.length
      ? src.map(s => withSegRefDefaults(s))
      : d.segments[id].map(s => withSegRefDefaults(s));
  });

  const rulesSrc = Array.isArray(raw.rules) ? raw.rules : [];
  const rules = rulesSrc.map((r, i) => normalizeMbRule(r, i));
  const segmentMaps = (raw.segmentMaps || []).map(normalizeSegmentMap);
  const timingModelsSrc = Array.isArray(raw.timingModels) ? raw.timingModels : [];
  const timingModels = timingModelsSrc.length > 0
    ? timingModelsSrc.map((m, i) => normalizeTimingModel(m, i))
    : defaultTimingModels();

  return {
    version: 1,
    rules,
    segmentMaps,
    timingModels,
    defaultPresetId: typeof raw.defaultPresetId === 'string' ? raw.defaultPresetId : '',
    unitNumber: Number.isFinite(Number(raw.unitNumber)) ? Math.max(0, Math.min(255, Math.round(Number(raw.unitNumber)))) : 0,
    colors,
    gradients: normalizeGradientMap(raw.gradients),
    randomPool: normalizeRandomPool(raw.randomPool),
    segments,
    paradeDetection: normalizeParadeDetection(raw.paradeDetection),
  };
}

/** BLE / NVS document shape expected by firmware set_mb_rules / mb_mapping_config. */
export function mbMappingToBlePayload(config) {
  const synced = normalizeMbMapping(config);
  const colors = {};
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
    rules: synced.rules,
    segmentMaps: synced.segmentMaps,
    timingModels: synced.timingModels,
    defaultPresetId: synced.defaultPresetId || '',
    unitNumber: synced.unitNumber ?? 0,
    colors,
    gradients: Object.fromEntries(
      Object.entries(synced.gradients || {}).map(([id, entry]) => [id, {
        pal: entry?.pal ?? (Array.isArray(entry?.colors) && entry.colors.length ? 5 : -1),
        colors: Array.isArray(entry?.colors) ? entry.colors.slice(0, 3) : [],
      }]),
    ),
    randomPool: {
      palettes: synced.randomPool.paletteIndices,
      custom: (synced.randomPool.custom || []).map(c => ({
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
    paradeDetection: normalizeParadeDetection(synced.paradeDetection),
  };
}

/** Wire sentinel for segmentOverrides mode "default" (use rule effect). Absent = stored. */
export const SEG_OVERRIDE_DEFAULT_SENTINEL = 'd';

/**
 * Compact segmentOverrides for BLE: omit stored/extract no-ops; custom → bare value;
 * default → sentinel "d". Colors only emit custom slots.
 * Boolean customs (o1–o3, rev, mi) keep `false` as a real custom value.
 */
export function compactSegmentOverrides(segmentOverrides) {
  if (!segmentOverrides || typeof segmentOverrides !== 'object') return undefined;
  const out = {};
  for (const [segId, seg] of Object.entries(segmentOverrides)) {
    if (!seg || typeof seg !== 'object') continue;
    const compactSeg = {};
    for (const field of SEG_OVERRIDE_PROPS) {
      const ov = seg[field];
      if (!ov || typeof ov !== 'object') continue;
      if (ov.mode === 'custom' && ov.value !== undefined && ov.value !== null && ov.value !== '') {
        compactSeg[field] = ov.value;
      } else if (ov.mode === 'custom' && typeof ov.value === 'boolean') {
        compactSeg[field] = ov.value;
      } else if (ov.mode === 'default') {
        compactSeg[field] = SEG_OVERRIDE_DEFAULT_SENTINEL;
      }
      // stored / extract / missing → omit (firmware treats absence as stored)
    }
    if (Array.isArray(seg.colors)) {
      const compactColors = [];
      seg.colors.forEach((c, i) => {
        if (c?.mode === 'custom' && c.value) {
          compactColors.push({ i, v: c.value });
        }
      });
      if (compactColors.length) compactSeg.colors = compactColors;
    }
    if (Object.keys(compactSeg).length) out[segId] = compactSeg;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Compact extract[].targets[] for BLE:
 *   segmentColor → { s, c? } (kind omitted; firmware defaults)
 *   maskColor → { k: 'maskColor', m, c? }
 *   ignore → dropped
 */
export function compactExtractTargets(targets) {
  if (!Array.isArray(targets)) return undefined;
  const out = [];
  for (const t of targets) {
    if (!t || typeof t !== 'object') continue;
    const kind = t.kind || 'segmentColor';
    if (kind === 'ignore') continue;
    if (kind === 'segmentColor') {
      const entry = {};
      if (typeof t.segmentId === 'string' && t.segmentId) entry.s = t.segmentId;
      if (Array.isArray(t.segmentIds) && t.segmentIds.length) entry.ss = t.segmentIds;
      if (t.colorSlot !== undefined && t.colorSlot !== null) entry.c = t.colorSlot;
      if (entry.s || entry.ss) out.push(entry);
      continue;
    }
    if (kind === 'maskColor') {
      const entry = { k: 'maskColor', m: t.mask || t.m || 'all' };
      const slot = clampColorSlot(t.colorSlot ?? t.c);
      if (slot) entry.c = slot;
      out.push(entry);
      continue;
    }
    // Unknown / future kinds: keep verbose shape
    out.push({ ...t });
  }
  return out.length ? out : undefined;
}

export function compactExtractEntry(ex) {
  if (!ex || typeof ex !== 'object') return ex;
  const targets = compactExtractTargets(ex.targets);
  const { targets: _drop, ...rest } = ex;
  if (targets) return { ...rest, targets };
  return { ...rest };
}

export function compactAnchor(anchor) {
  const spec = normalizeAnchor(anchor);
  if (!spec) return undefined;
  if (spec.occurrence === 1 && spec.searchFrom === 0 && spec.searchLen === 0 && !spec.fromEnd) {
    return spec.deltaBytes ? `${spec.byte}${spec.deltaBytes > 0 ? '+' : ''}${spec.deltaBytes}` : spec.byte;
  }
  return spec;
}

function compactAnchorsDeep(value) {
  if (Array.isArray(value)) return value.map(compactAnchorsDeep);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'anchor') {
      const compact = compactAnchor(v);
      if (compact !== undefined) out.anchor = compact;
      continue;
    }
    out[k] = compactAnchorsDeep(v);
  }
  return out;
}

function compactMatchNode(node) {
  if (Array.isArray(node)) return node.map(compactMatchNode);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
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

export function compactRule(rule) {
  if (!rule || typeof rule !== 'object') return rule;
  const next = { ...rule };
  const ov = compactSegmentOverrides(rule.segmentOverrides);
  if (ov) next.segmentOverrides = ov;
  else delete next.segmentOverrides;
  if (Array.isArray(rule.extract)) {
    next.extract = rule.extract.map(compactExtractEntry);
  }
  if (next.match) next.match = compactMatchNode(next.match);
  if (next.enabled !== false) delete next.enabled;
  if (next.priority === 100) delete next.priority;
  if (!next.ignoreLowerPriority) delete next.ignoreLowerPriority;
  if (!next.ignoreAllOtherRules) delete next.ignoreAllOtherRules;
  if (!next.reportAsUnmatched) delete next.reportAsUnmatched;
  if (!next.bandGroup || next.bandGroup.mode === 'extract') delete next.bandGroup;
  // Drop JSON null anchors — firmware must use absolute offset; `"anchor":null`
  // has historically been mis-read as an empty object on some ArduinoJson paths.
  return compactAnchorsDeep(stripNullAnchors(next));
}

/** Deep-delete `anchor: null` so BLE/NVS never stores a null anchor object. */
function stripNullAnchors(value) {
  if (Array.isArray(value)) return value.map(stripNullAnchors);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'anchor' && v == null) continue;
    out[k] = v != null && typeof v === 'object' ? stripNullAnchors(v) : v;
  }
  return out;
}

/**
 * Compact set_mb_rules payload for BLE transport only.
 * Editor / normalize / preview keep using mbMappingToBlePayload()'s verbose shape.
 * See docs/ble-packets-details/mb-rules-wire-format.md.
 */
export function compactMbPayloadForBle(mbMapping) {
  const verbose = mbMappingToBlePayload(mbMapping);
  return {
    ...verbose,
    rules: (verbose.rules || []).map(compactRule),
  };
}

/**
 * On-device ArduinoJson document budget for set_mb_rules (Config.h BLE_JSON_DOC_SIZE).
 * Keep in sync with firmware — this is the soft ceiling the capacity gauge tracks.
 */
export const BLE_JSON_DOC_BUDGET_BYTES = 524288;

/**
 * Multiplier from serialized JSON bytes → approximate ArduinoJson pool usage.
 *
 * Calibration method (do this on a live board after any major rule-shape change):
 *   1. Note totalRawBytes from estimateMbPayloadFootprint() for the config you will push.
 *   2. Push set_mb_rules; read serial `[Rules] before cache write` / `after full replace`
 *      psramFree deltas (and/or `[BLE] cmdChunkBuffer ready` / `Chunk assembly complete`).
 *   3. parsedBytes ≈ psramFree_before − psramFree_after around gRulesDoc deserialize
 *      (prefer the rules-cache lines, not the chunk buffer alone).
 *   4. Set ARDUINOJSON_OVERHEAD_FACTOR = parsedBytes / totalRawBytes.
 *
 * Provisional value 1.55: mid of the typical 1.4–1.7 range for nested rule trees
 * on ArduinoJson 7. **Re-measure after compact wire format** (fewer keys / smaller
 * trees) — factor may need a bump or drop vs the old verbose payload calibration.
 */
export const ARDUINOJSON_OVERHEAD_FACTOR = 1.55;

function utf8ByteLength(value) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/**
 * Client-side footprint of the set_mb_rules blob — no device connection required.
 * Returns raw + estimated-parsed sizes, category totals, and per-item heavies.
 */
export function estimateMbPayloadFootprint(mbMapping): any {
  // Gauge tracks what actually goes over BLE (compact wire), not the verbose editor shape.
  const payload = compactMbPayloadForBle(mbMapping);
  const breakdown = {};
  let totalRaw = 0;
  for (const key of Object.keys(payload)) {
    const bytes = utf8ByteLength(payload[key]);
    breakdown[key] = bytes;
    totalRaw += bytes;
  }

  const ruleItems = (payload.rules || []).map((r, i) => ({
    kind: 'rule',
    id: r?.id || `rule-${i}`,
    name: r?.name || r?.id || `Rule ${i + 1}`,
    bytes: utf8ByteLength(r),
  }));
  const mapItems = (payload.segmentMaps || []).map((m, i) => ({
    kind: 'segmentMap',
    id: m?.id || `map-${i}`,
    name: m?.name || m?.id || `Map ${i + 1}`,
    bytes: utf8ByteLength(m),
  }));
  const timingItems = (payload.timingModels || []).map((t, i) => ({
    kind: 'timingModel',
    id: t?.id || `tm-${i}`,
    name: t?.name || t?.id || `Timing ${i + 1}`,
    bytes: utf8ByteLength(t),
  }));

  const heaviest = [...ruleItems, ...mapItems, ...timingItems]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 8);

  const estimatedParsedBytes = Math.round(totalRaw * ARDUINOJSON_OVERHEAD_FACTOR);
  const budget = BLE_JSON_DOC_BUDGET_BYTES;
  const pctOfBudget = budget > 0 ? (estimatedParsedBytes / budget) * 100 : 0;

  return {
    totalRawBytes: totalRaw,
    estimatedParsedBytes,
    budgetBytes: budget,
    pctOfBudget,
    breakdown,
    ruleCount: ruleItems.length,
    segmentMapCount: mapItems.length,
    timingModelCount: timingItems.length,
    items: { rules: ruleItems, segmentMaps: mapItems, timingModels: timingItems },
    heaviest,
  };
}

/**
 * Convert a segment-map segment into a WLED-shaped seg def for recall / board sync.
 * Map segments use string ids + wledSegId + blend id + hex colors[]; WLED wants
 * numeric id, bm, and col RGB arrays.
 */
export function segmentMapSegmentToWledDef(seg) {
  if (!seg) return null;
  const start = Number(seg.start ?? 0);
  const stop = Number(seg.stop ?? 0);
  if (stop <= start) return null;
  const out = {
    id: Number.isFinite(seg.wledSegId) ? Number(seg.wledSegId) : Number(seg.id ?? 0),
    // Preserve map-local string id for segmentOverrides lookup (distinct from WLED seg id).
    ...(typeof seg.id === 'string' && seg.id ? { mapLocalId: seg.id } : {}),
    start,
    stop,
    grp: seg.grp ?? 1,
    spc: seg.spc ?? 0,
    of: seg.of ?? 0,
    rev: !!seg.rev,
    mi: !!seg.mi,
    bm: blendModeIdToBm(seg.blend),
  };
  if (Number.isFinite(seg.fx) && seg.fx >= 0) out.fx = seg.fx;
  if (Number.isFinite(seg.pal) && seg.pal >= 0) out.pal = seg.pal;
  if (Number.isFinite(seg.sx)) out.sx = seg.sx;
  if (Number.isFinite(seg.ix)) out.ix = seg.ix;
  const colors = Array.isArray(seg.colors) ? seg.colors : [];
  const col = [];
  for (let i = 0; i < 3; i++) {
    const hex = colors[i];
    if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex)) {
      col.push([
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
      ]);
    }
  }
  if (col.length) out.col = col;
  return out;
}

/**
 * One-time migration: fold legacy top-level `customSegmentLayouts` into
 * `mbMapping.segmentMaps`. Returns a NEW data object; does not mutate input.
 * Idempotent — if customSegmentLayouts is absent/empty, strips the key (when present)
 * and leaves segmentMaps untouched.
 *
 * Also returns idMap { oldLayoutId -> newSegmentMapId } so callers can rewrite
 * preset.segmentLayoutId -> preset.segmentMapId in the same pass.
 */
export function migrateLegacySegmentLayouts(data) {
  if (!data || typeof data !== 'object') return { data, idMap: {} };
  const legacy = Array.isArray(data.customSegmentLayouts) ? data.customSegmentLayouts : [];
  if (legacy.length === 0) {
    if (!('customSegmentLayouts' in data)) return { data, idMap: {} };
    const { customSegmentLayouts, ...rest } = data;
    return { data: rest, idMap: {} };
  }

  const mapping = normalizeMbMapping(data.mbMapping);
  const existingMaps = mapping.segmentMaps || [];
  const idMap = {};
  const migratedMaps = legacy.map((layout) => {
    const newMap = normalizeSegmentMap({
      id: undefined, // force fresh id — legacy layout ids may collide with segment map ids
      name: layout.name ? `${layout.name} (migrated)` : 'Migrated layout',
      segments: (layout.segments || []).map((s) => {
        const legacyId = Number.isFinite(s?.wledSegId)
          ? Number(s.wledSegId)
          : (Number.isFinite(s?.id) ? Number(s.id) : 0);
        const colors = Array.isArray(s?.colors)
          ? s.colors
          : (Array.isArray(s?.col) ? s.col.map(rgbArrayToHex) : undefined);
        return {
          ...s,
          id: undefined,
          wledSegId: legacyId,
          maskAssignment: s?.maskAssignment || 'all',
          blend: s?.blend ?? s?.bm,
          colors,
          rev: !!s?.rev,
          mi: !!s?.mi,
        };
      }),
    });
    if (layout.id) idMap[layout.id] = newMap.id;
    return newMap;
  });

  const { customSegmentLayouts, ...rest } = data;
  return {
    data: {
      ...rest,
      mbMapping: { ...mapping, segmentMaps: [...existingMaps, ...migratedMaps] },
    },
    idMap,
  };
}

/**
 * Resolve the ledmap a preset will send: preset override wins, else the
 * linked segment map's own ledmap, else 0. Mirrors buildWledFromPresetDoc().
 */
export function resolvePresetLedmap(preset, segmentMaps) {
  if (Number.isInteger(preset?.ledmap)) return Math.max(0, Math.min(9, preset.ledmap));
  if (preset?.segmentMapId === CUSTOM_SEGMENT_MAP_ID && preset?.customSegmentMap) {
    const fromCustom = Number(preset.customSegmentMap.ledmap);
    return Number.isFinite(fromCustom)
      ? Math.max(0, Math.min(9, Math.round(fromCustom)))
      : 0;
  }
  const linked = preset?.segmentMapId
    ? (segmentMaps || []).find((m) => m.id === preset.segmentMapId)
    : undefined;
  const fromMap = Number(linked?.ledmap);
  return Number.isFinite(fromMap) ? Math.max(0, Math.min(9, Math.round(fromMap))) : 0;
}

export function presetWledForBoard(preset, segmentMaps) {
  // Resolve with the same semantics firmware buildWledFromPresetDoc uses so
  // "Test on strip" / legacy callers match applyPreset().
  const rawG = preset?.global || preset?.wled || { on: true };
  const g = withResolvedGlobalCol(rawG, preset?.colorLibrary);
  const always = () => true;
  const m = { effect: true, palette: true, parameters: true, color: true, segments: true };
  const overrides = normalizeSegmentOverrides(preset?.segmentOverrides);
  const lib = preset?.colorLibrary || [];
  const sourceIsGlobal = preset?.segmentSourceMode === 'global';
  const wled = { on: true, ...JSON.parse(JSON.stringify(g)) };
  delete wled.seg; // segments come from map + overrides, not a stale global.seg copy
  delete wled.colorRefs;
  const activeSegments = activeSegmentsFromPreset(preset, segmentMaps);
  if (activeSegments.length > 0) {
    wled.seg = activeSegments.map((seg, i) => {
      const localId = seg.mapLocalId || seg.id;
      return buildRecalledSegment(seg, g, always, m, i, overrides[localId], lib, sourceIsGlobal);
    });
  } else {
    wled.seg = [buildRecalledSegment({ id: 0 }, g, always, m, 0, undefined, lib, sourceIsGlobal)];
  }
  // Always set ledmap (mirrors firmware) so preview/sync match applyPreset even at 0.
  wled.ledmap = resolvePresetLedmap(preset, segmentMaps);
  const roleMap = preset?.segmentMapId === CUSTOM_SEGMENT_MAP_ID
    ? preset.customSegmentMap
    : (segmentMaps || []).find((m) => m.id === preset?.segmentMapId);
  attachMbRoles(wled, roleMap);
  return wled;
}

/**
 * Roles the MagicBand effect reads. Segments left on "all" keep the default walk.
 * Always sets magicband.roles (use [] when every segment walks the band) so WLED
 * clears stale roles from the previous look — see docs/wled-magicband-led-roles.md.
 */
export function attachMbRoles(wled, segmentMap) {
  if (!wled) return wled;
  const roles = [];
  for (const seg of segmentMap?.segments || []) {
    const role = normalizeMbRole(seg?.mbRole);
    if (role === 'all') continue;
    const id = Number(seg?.wledSegId);
    if (!Number.isFinite(id) || id < 0) continue;
    roles.push({ id, role });
  }
  wled.magicband = { ...(wled.magicband || {}), roles };
  return wled;
}

export function withSegRefDefaults(ref) {
  return {
    id: ref.id, start: ref.start, stop: ref.stop,
    grp: ref.grp ?? 1,
    spc: ref.spc ?? 0,
    of: ref.of ?? 0,
    rev: ref.rev ?? false,
    mi: ref.mi ?? false,
    fx: ref.fx ?? -1,
    sx: ref.sx ?? 128,
    ix: ref.ix ?? 128,
    pal: ref.pal ?? -1,
  };
}

export function migrateWandLabDefaults(data) {
  const DEFAULT_SIM_IP = 'illuma-wandsim.local';
  if (!data.wandLab) return { ...data, wandLab: { simIp: DEFAULT_SIM_IP, log: [] } };
  if (!(data.wandLab.simIp || '').trim()) {
    return { ...data, wandLab: { ...data.wandLab, simIp: DEFAULT_SIM_IP } };
  }
  return data;
}
