// Direct "fire this rule on the strip" payload.
// Mirrors the WLED document applyMatchedRule() builds (preset or segment map,
// segment overrides, then extract targets) and stops there: no timing hold,
// fade-to-black, start/stop transition, or restore.
import { finalizeWledSegmentPayload } from './chunking';
import { blendModeIdToBm, STRIP_LED_COUNT } from './mbConstants';
import {
  normalizeSegmentOverrides,
  attachMbRoles,
  presetWledForBoard,
} from './mbMapping';

/** WLED "* Colors Only" — same id the firmware writes when an extract sets col[]. */
export const WLED_PAL_COLORS_ONLY = 5;

const COLOR_TARGET_KINDS = new Set(['segmentColor', 'maskColor', 'color']);
const NUMBER_TARGET_KINDS = new Set(['segmentField', 'wledField']);
const BOOL_FIELDS = new Set(['o1', 'o2', 'o3']);
const LOOK_NUM_KEYS = ['sx', 'ix', 'c1', 'c2', 'c3'];
const LOOK_BOOL_KEYS = ['o1', 'o2', 'o3'];

function targetKind(target) {
  if (!target || typeof target !== 'object') return '';
  let kind = target.kind || target.k || '';
  if (!kind && (target.s || target.ss || target.segmentId || target.segmentIds)) {
    kind = 'segmentColor';
  }
  return kind;
}

function targetSegmentIds(target) {
  if (Array.isArray(target?.ss) && target.ss.length) return target.ss.filter(Boolean);
  if (Array.isArray(target?.segmentIds) && target.segmentIds.length) {
    return target.segmentIds.filter(Boolean);
  }
  const one = target?.s || target?.segmentId;
  return one ? [one] : [];
}

function liveTargets(ex) {
  const targets = Array.isArray(ex?.targets) ? ex.targets : [];
  return targets.filter((t) => {
    const kind = targetKind(t);
    return kind && kind !== 'ignore';
  });
}

/**
 * Which stand-in inputs a direct fire needs for this extract.
 * Color targets take an RGB hex; numeric targets take the value written to the field.
 * Returns null when the extract has nothing to apply.
 */
export function extractFireControls(ex) {
  const live = liveTargets(ex);
  if (!live.length) return null;
  const fields = [];
  let wantsColor = false;
  let wantsNumber = false;
  live.forEach((t) => {
    const kind = targetKind(t);
    if (COLOR_TARGET_KINDS.has(kind)) wantsColor = true;
    if (NUMBER_TARGET_KINDS.has(kind)) {
      wantsNumber = true;
      if (t.field) fields.push(t.field);
    }
  });
  if (!wantsColor && !wantsNumber) return null;
  const boolOnly = wantsNumber && fields.length > 0 && fields.every((f) => BOOL_FIELDS.has(f));
  return { wantsColor, wantsNumber, boolOnly, fields };
}

function normalizeHex(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!/^#?[0-9a-fA-F]{6}$/.test(raw)) return '';
  return `#${raw.replace(/^#/, '').toLowerCase()}`;
}

export function parseHexColor(value) {
  const hex = normalizeHex(value);
  if (!hex) return null;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/** Browser scratch for Fire-on-WLED stand-in values. Not part of the rules payload. */
export const DIRECT_FIRE_CHOICES_LS_KEY = 'illuma-direct-wled-choices';

/** Stable identity for one extract so a saved color is not applied to a different target. */
export function extractFireSignature(ex) {
  const controls = extractFireControls(ex);
  if (!controls) return '';
  const targets = (Array.isArray(ex?.targets) ? ex.targets : [])
    .map((t) =>
      [
        t?.kind || t?.k || '',
        t?.field || '',
        t?.mask || t?.m || '',
        t?.segmentId || t?.s || '',
        t?.colorSlot ?? t?.c ?? '',
      ].join('.'),
    )
    .join(',');
  return [
    ex?.name || '',
    ex?.source || '',
    controls.wantsColor ? 'c' : '',
    controls.wantsNumber ? 'n' : '',
    targets,
  ].join('|');
}

function readDirectFireStore() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = JSON.parse(localStorage.getItem(DIRECT_FIRE_CHOICES_LS_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function writeDirectFireStore(store) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DIRECT_FIRE_CHOICES_LS_KEY, JSON.stringify(store));
  } catch {
    /* quota / private mode */
  }
}

/** Saved stand-ins for this rule, dropped when the extract at that index no longer matches. */
export function directFireChoicesForRule(rule) {
  const id = rule?.id;
  if (!id) return {};
  const bucket = readDirectFireStore()[id];
  if (!bucket || typeof bucket !== 'object') return {};
  const out: any = {};
  (Array.isArray(rule.extract) ? rule.extract : []).forEach((ex, index) => {
    const entry = bucket[index] ?? bucket[String(index)];
    if (!entry || typeof entry !== 'object') return;
    if (entry.sig && entry.sig !== extractFireSignature(ex)) return;
    const choice: any = {};
    if (typeof entry.color === 'string') choice.color = entry.color;
    if (Number.isFinite(entry.number)) choice.number = entry.number;
    if (choice.color !== undefined || choice.number !== undefined) out[index] = choice;
  });
  return out;
}

/** Remember one extract's stand-in so it is still there after a tab change. */
export function saveDirectFireChoice(rule, index, choice) {
  const id = rule?.id;
  if (!id || !Number.isInteger(index)) return;
  const ex = (rule.extract || [])[index];
  const store = readDirectFireStore();
  const bucket = { ...(store[id] && typeof store[id] === 'object' ? store[id] : {}) };
  const next: any = { sig: extractFireSignature(ex) };
  if (typeof choice?.color === 'string') next.color = choice.color;
  if (Number.isFinite(choice?.number)) next.number = choice.number;
  bucket[index] = next;
  store[id] = bucket;
  writeDirectFireStore(store);
}

/**
 * Stand-in colors, in order, for however many color extracts a rule has.
 * 1 red; 2 red/green; 3 red/green/blue; 4 adds yellow; 5 adds cyan.
 */
const DEFAULT_FIRE_COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff'];

/** Color for the colorIndex-th color extract when the rule has colorCount of them. */
export function defaultFireColor(colorIndex, colorCount) {
  const count = Math.max(1, Number(colorCount) || 1);
  const index = Math.max(0, Number(colorIndex) || 0);
  if (count <= DEFAULT_FIRE_COLORS.length) {
    const slot = Math.min(index, count - 1);
    return DEFAULT_FIRE_COLORS[slot];
  }
  return DEFAULT_FIRE_COLORS[index % DEFAULT_FIRE_COLORS.length];
}

/** Extract indexes that take a color stand-in, in rule order. */
export function colorStandInIndexes(extracts) {
  const indexes = [];
  (Array.isArray(extracts) ? extracts : []).forEach((ex, index) => {
    if (extractFireControls(ex)?.wantsColor) indexes.push(index);
  });
  return indexes;
}

/**
 * Authored fixed color, otherwise a distinct stand-in from defaultFireColor.
 * Numeric stand-in is 128 (or off for option bits).
 */
export function defaultExtractChoice(ex, colorIndex = 0, colorCount = 1): any {
  const controls = extractFireControls(ex);
  if (!controls) return null;
  const choice: any = {};
  if (controls.wantsColor) {
    const fixed = ex?.source === 'fixedColor' ? normalizeHex(ex.value) : '';
    choice.color = fixed || defaultFireColor(colorIndex, colorCount);
  }
  if (controls.wantsNumber) choice.number = controls.boolOnly ? 0 : 128;
  return choice;
}

function hasOwn(obj, key) {
  return !!obj && obj[key] !== undefined && obj[key] !== null;
}

function setSegColorSlot(seg, colorSlot, rgb) {
  let slot = Number(colorSlot);
  if (!Number.isFinite(slot) || slot < 0) slot = 0;
  if (slot > 2) slot = 2;
  if (!Array.isArray(seg.col)) seg.col = [];
  while (seg.col.length <= slot) seg.col.push([0, 0, 0]);
  seg.col[slot] = [rgb[0], rgb[1], rgb[2]];
}

function setSegMbColor(seg, led, index) {
  if (led < 0 || led > 4) return;
  if (seg.mb !== 1) {
    seg.mb = 1;
    seg.col = [
      [255, 255, 255],
      [255, 255, 255],
      [255, 255, 255],
    ];
  }
  const slot = Math.floor(led / 3);
  const channel = led % 3;
  if (!Array.isArray(seg.col[slot])) seg.col[slot] = [255, 255, 255];
  seg.col[slot][channel] = index > 31 ? 255 : index;
}

function setSegNumericField(seg, field, value) {
  if (!field) return 0;
  let iv = Math.round(Number(value));
  if (!Number.isFinite(iv)) iv = 0;
  if (iv < 0) iv = 0;
  if (field[0] === 'm' && field[1] === 'b' && field[2] && !field[3]) {
    setSegMbColor(seg, field.charCodeAt(2) - 48, iv);
    return iv > 31 ? 255 : iv;
  }
  if (field[0] === 'o' && field[1] >= '1' && field[1] <= '3' && !field[2]) {
    seg[field] = iv !== 0;
    return iv !== 0 ? 1 : 0;
  }
  const uncapped = field === 'fx' || field === 'pal' || field === 'transition';
  if (!uncapped && iv > 255) iv = 255;
  seg[field] = iv;
  return iv;
}

/** Resolve MagicBand fx/pal from /json/info ids. Leaves other rules unchanged. */
export function resolveMagicBandEffect(effect, magicband) {
  if (!effect || typeof effect !== 'object') return effect || {};
  const next = { ...effect };
  const offset = Number(effect.mbFxOffset);
  const firstFx = Number(magicband?.firstFx);
  const pal = Number(magicband?.pal);
  if (Number.isFinite(offset) && offset >= 0) {
    if (!Number.isFinite(firstFx) || firstFx < 0) {
      throw new Error('MagicBand effect id is missing from /json/info');
    }
    next.fx = Math.round(firstFx) + Math.round(offset);
  }
  if (effect.mbPalette) {
    if (!Number.isFinite(pal) || pal < 0) {
      throw new Error('MagicBand palette id is missing from /json/info');
    }
    next.pal = Math.round(pal);
  }
  return next;
}

function wledIdOf(def) {
  const id = Number(def?.wledSegId);
  return Number.isFinite(id) ? id : 0;
}

function ensureWledSeg(wled, def) {
  if (!Array.isArray(wled.seg)) wled.seg = [];
  const wledId = wledIdOf(def);
  const existing = wled.seg.find((s) => Number(s?.id) === wledId);
  if (existing) return existing;
  const seg: any = {
    id: wledId,
    start: Number(def?.start ?? 0),
    stop: Number(def?.stop ?? STRIP_LED_COUNT),
    grp: def?.grp ?? 1,
    spc: def?.spc ?? 0,
    of: def?.of ?? 0,
    rev: !!def?.rev,
    mi: !!def?.mi,
    on: true,
    fx: Number(def?.fx) >= 0 ? Number(def.fx) : 0,
  };
  if (hasOwn(def, 'sx')) seg.sx = def.sx;
  if (hasOwn(def, 'ix')) seg.ix = def.ix;
  if (Number(def?.pal) >= 0) seg.pal = Number(def.pal);
  wled.seg.push(seg);
  return seg;
}

function copyLookKey(seg, source, key) {
  if (!hasOwn(source, key)) return;
  const val = source[key];
  seg[key] = Array.isArray(val) ? JSON.parse(JSON.stringify(val)) : val;
}

function copyPresetLookOntoSeg(seg, preset) {
  const global = preset?.global || preset?.wled;
  if (!global || typeof global !== 'object') return;
  const first = Array.isArray(global.seg) ? global.seg[0] : null;
  const src = first && typeof first === 'object' ? first : global;
  Object.keys(src).forEach((key) => {
    if (key === 'id' || key === 'start' || key === 'stop' || key === 'seg') return;
    copyLookKey(seg, src, key);
  });
}

function seedWledFromSegmentMap(segMap, globalLook, hasGlobalLook, presets) {
  const wled: any = { on: true, seg: [] };
  const defs = Array.isArray(segMap?.segments) ? segMap.segments : [];
  let fallbackFx = hasGlobalLook ? Number(globalLook?.fx ?? 0) : 0;
  if (!Number.isFinite(fallbackFx) || fallbackFx < 0) fallbackFx = 0;

  defs.forEach((def) => {
    if (!def || def.enabled === false) return;
    const start = Number(def.start ?? 0);
    const stop = Number(def.stop ?? STRIP_LED_COUNT);
    if (!(stop > start)) return;
    const fx = Number(def.fx ?? -1);
    const seg: any = {
      id: wledIdOf(def),
      start,
      stop,
      grp: def.grp ?? 1,
      spc: def.spc ?? 0,
      of: def.of ?? 0,
      rev: !!def.rev,
      mi: !!def.mi,
      on: true,
      bm: hasOwn(def, 'bm') ? Number(def.bm) : blendModeIdToBm(def.blend || 'top'),
      fx: fx >= 0 ? fx : fallbackFx,
    };
    LOOK_NUM_KEYS.forEach((key) => {
      if (hasOwn(def, key)) seg[key] = def[key];
      else if (hasGlobalLook && hasOwn(globalLook, key)) seg[key] = globalLook[key];
    });
    LOOK_BOOL_KEYS.forEach((key) => {
      if (hasOwn(def, key)) seg[key] = !!def[key];
      else if (hasGlobalLook && hasOwn(globalLook, key)) seg[key] = !!globalLook[key];
    });

    let palSet = false;
    const pal = Number(def.pal ?? -1);
    if (pal >= 0) {
      seg.pal = pal;
      palSet = true;
    } else if (hasGlobalLook) {
      const rpal = Number(globalLook?.pal ?? -1);
      if (rpal >= 0) {
        seg.pal = rpal;
        palSet = true;
      }
    }

    const colors = Array.isArray(def.colors) ? def.colors : null;
    let colorsApplied = false;
    if (colors) {
      colors.forEach((hex, i) => {
        if (i > 2) return;
        const rgb = parseHexColor(hex);
        if (!rgb) return;
        setSegColorSlot(seg, i, rgb);
        colorsApplied = true;
      });
      if (colorsApplied && !palSet) seg.pal = WLED_PAL_COLORS_ONLY;
    } else if (hasGlobalLook && Array.isArray(globalLook?.col)) {
      globalLook.col.forEach((rgb, i) => {
        if (i > 2 || !Array.isArray(rgb) || rgb.length < 3) return;
        setSegColorSlot(seg, i, [Number(rgb[0]) || 0, Number(rgb[1]) || 0, Number(rgb[2]) || 0]);
      });
    }

    if (def.presetId) {
      const borrowed = (presets || []).find((p) => p.id === def.presetId);
      if (borrowed) copyPresetLookOntoSeg(seg, borrowed);
    }
    if (def.presetVariables && typeof def.presetVariables === 'object') {
      Object.entries(def.presetVariables).forEach(([key, val]) => {
        if (!key) return;
        seg[key] = val;
      });
    }
    wled.seg.push(seg);
  });
  return wled;
}

function applyModeNumber(seg, entry, key, { fallback, max, onDefault }) {
  if (!entry || entry.mode === 'stored' || entry.mode === 'extract') return;
  let n;
  if (entry.mode === 'custom') {
    n = Number(entry.value);
    if (!Number.isFinite(n)) n = fallback;
  } else if (entry.mode === 'default') {
    n = onDefault();
  } else {
    return;
  }
  seg[key] = Math.min(max, Math.max(0, Math.round(n)));
}

function applySegmentOverrides(wled, segMap, globalLook, hasGlobalLook, segmentOverrides) {
  const overrides = normalizeSegmentOverrides(segmentOverrides);
  const defs = Array.isArray(segMap?.segments) ? segMap.segments : [];
  let fallbackFx = hasGlobalLook ? Number(globalLook?.fx ?? 0) : 0;
  if (!Number.isFinite(fallbackFx) || fallbackFx < 0) fallbackFx = 0;

  defs.forEach((def) => {
    const ov = overrides[def?.id];
    if (!ov) return;
    const seg = ensureWledSeg(wled, def);

    const fx = ov.fx;
    if (fx?.mode === 'custom') {
      const n = Number(fx.value);
      seg.fx = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    } else if (fx?.mode === 'default') {
      seg.fx = fallbackFx;
    }

    let palSet = seg.pal !== undefined;
    const pal = ov.pal;
    if (pal?.mode === 'custom') {
      const n = Number(pal.value);
      if (Number.isFinite(n) && n >= 0) {
        seg.pal = Math.round(n);
        palSet = true;
      }
    } else if (pal?.mode === 'default' && hasGlobalLook) {
      const n = Number(globalLook?.pal ?? -1);
      if (n >= 0) {
        seg.pal = Math.round(n);
        palSet = true;
      }
    }

    applyModeNumber(seg, ov.sx, 'sx', {
      fallback: 128,
      max: 255,
      onDefault: () => (hasGlobalLook && hasOwn(globalLook, 'sx') ? Number(globalLook.sx) : 128),
    });
    applyModeNumber(seg, ov.ix, 'ix', {
      fallback: 128,
      max: 255,
      onDefault: () => (hasGlobalLook && hasOwn(globalLook, 'ix') ? Number(globalLook.ix) : 128),
    });

    const blend = ov.blend;
    if (blend?.mode === 'custom') {
      seg.bm = typeof blend.value === 'number' ? blend.value : blendModeIdToBm(blend.value || 'top');
    } else if (blend?.mode === 'default') {
      seg.bm = 0;
    }

    ['rev', 'mi'].forEach((key) => {
      const entry = ov[key];
      if (entry?.mode === 'custom' && typeof entry.value === 'boolean') seg[key] = entry.value;
    });

    const customNum = { c1: [128, 255], c2: [128, 255], c3: [16, 31] };
    Object.entries(customNum).forEach(([key, [defVal, max]]) => {
      const fromGlobal = hasGlobalLook && hasOwn(globalLook, key) ? Number(globalLook[key]) : defVal;
      applyModeNumber(seg, ov[key], key, {
        fallback: defVal,
        max,
        onDefault: () => fromGlobal,
      });
    });
    LOOK_BOOL_KEYS.forEach((key) => {
      const entry = ov[key];
      if (!entry || entry.mode === 'stored' || entry.mode === 'extract') return;
      if (entry.mode === 'custom') seg[key] = !!entry.value;
      else if (entry.mode === 'default') {
        seg[key] = hasGlobalLook && hasOwn(globalLook, key) ? !!globalLook[key] : false;
      }
    });

    let colorsApplied = false;
    if (Array.isArray(ov.colors)) {
      ov.colors.forEach((cOv, idx) => {
        if (!cOv || idx > 2) return;
        if (cOv.mode === 'custom') {
          const rgb = parseHexColor(cOv.value);
          if (!rgb) return;
          setSegColorSlot(seg, idx, rgb);
          colorsApplied = true;
        } else if (cOv.mode === 'default' && hasGlobalLook && Array.isArray(globalLook?.col)) {
          const rgb = globalLook.col[idx];
          if (!Array.isArray(rgb) || rgb.length < 3) return;
          setSegColorSlot(seg, idx, [Number(rgb[0]) || 0, Number(rgb[1]) || 0, Number(rgb[2]) || 0]);
          colorsApplied = true;
        }
      });
      if (colorsApplied && !palSet) seg.pal = WLED_PAL_COLORS_ONLY;
    }
  });
}

function fullStripFromEffect(effect, hasRuleEffect) {
  const seg: any = {
    id: 0,
    start: 0,
    stop: STRIP_LED_COUNT,
    fx: 0,
    on: true,
  };
  if (hasRuleEffect) {
    const fx = Number(effect?.fx ?? 0);
    seg.fx = Number.isFinite(fx) && fx >= 0 ? fx : 0;
    if (hasOwn(effect, 'sx')) seg.sx = effect.sx;
    if (hasOwn(effect, 'ix')) seg.ix = effect.ix;
    const pal = Number(effect?.pal ?? -1);
    if (pal >= 0) seg.pal = pal;
  }
  return { on: true, seg: [seg] };
}

function applyExtractChoices(wled, rule, ruleMap, choices) {
  const extracts = Array.isArray(rule?.extract) ? rule.extract : [];
  const colorIndexes = colorStandInIndexes(extracts);
  extracts.forEach((ex, index) => {
    const controls = extractFireControls(ex);
    if (!controls) return;
    const colorIndex = colorIndexes.indexOf(index);
    const choice = {
      ...defaultExtractChoice(ex, colorIndex < 0 ? 0 : colorIndex, colorIndexes.length),
      ...(choices?.[index] || {}),
    };
    const rgb = parseHexColor(choice.color) || [255, 255, 255];
    const targets = Array.isArray(ex?.targets) ? ex.targets : [];

    const paint = (seg, slot) => {
      setSegColorSlot(seg, slot, rgb);
      if (seg.pal === undefined) seg.pal = WLED_PAL_COLORS_ONLY;
    };

    targets.forEach((tgt) => {
      const kind = targetKind(tgt);
      if (kind === 'segmentColor' && controls.wantsColor) {
        const slot = tgt.c ?? tgt.colorSlot ?? 0;
        targetSegmentIds(tgt).forEach((id) => {
          const def = (ruleMap?.segments || []).find((s) => s.id === id);
          if (!def) return;
          paint(ensureWledSeg(wled, def), slot);
        });
        return;
      }
      if ((kind === 'maskColor' || kind === 'color') && controls.wantsColor) {
        const mask = kind === 'color' ? (tgt.segment || 'all') : (tgt.m || tgt.mask || 'all');
        const slot = tgt.c ?? tgt.colorSlot ?? 0;
        (ruleMap?.segments || []).forEach((def) => {
          const assign = def?.maskAssignment || '';
          if (assign === 'ignore' || assign !== mask) return;
          paint(ensureWledSeg(wled, def), slot);
        });
        return;
      }
      if (kind === 'segmentField' && controls.wantsNumber) {
        const id = tgt.s || tgt.segmentId || '';
        const field = tgt.field || '';
        const def = (ruleMap?.segments || []).find((s) => s.id === id);
        if (!def || !field) return;
        setSegNumericField(ensureWledSeg(wled, def), field, choice.number);
        return;
      }
      if (kind === 'wledField' && controls.wantsNumber) {
        const field = tgt.field || '';
        if (!field) return;
        let written = 0;
        (wled.seg || []).forEach((seg) => {
          written = setSegNumericField(seg, field, choice.number);
        });
        wled[field] = written;
      }
    });
  });
}

function stripInternal(wled) {
  (wled.seg || []).forEach((seg) => {
    if (seg && typeof seg === 'object') delete seg.mapLocalId;
  });
  delete wled.colorRefs;
  delete wled.bri;
  delete wled.tb;
  delete wled.bs;
}

/**
 * WLED `/json/state` body for a rule, with caller-supplied extract outputs.
 * `choices` is keyed by extract index: `{ color?: '#rrggbb', number?: number }`.
 * `transition` is 0 so the controller snaps to the look.
 */
export function buildDirectRuleWledPayload({ rule, segmentMaps = [], presets = [], choices = {}, magicband = null }) {
  const effect = resolveMagicBandEffect(rule?.effect || {}, magicband);
  const ruleEffectEnabled = !!effect.enabled;
  const presetId = rule?.presetId || '';
  const preset = presetId ? (presets || []).find((p) => p.id === presetId) : null;
  const ruleMap = rule?.segmentMapId
    ? (segmentMaps || []).find((m) => m.id === rule.segmentMapId) || null
    : null;

  let wled: any = null;
  if (preset) {
    wled = presetWledForBoard(preset, segmentMaps);
  }

  if (ruleMap) {
    const hasGlobalLook = ruleEffectEnabled;
    if (!wled) {
      wled = seedWledFromSegmentMap(ruleMap, effect, hasGlobalLook, presets);
    } else {
      (ruleMap.segments || []).forEach((def) => {
        if (!def || def.enabled === false) return;
        const stop = Number(def.stop ?? 0);
        const start = Number(def.start ?? 0);
        if (stop > start) ensureWledSeg(wled, def);
      });
    }
    applySegmentOverrides(wled, ruleMap, effect, hasGlobalLook, rule?.segmentOverrides);
  }

  if (!wled) wled = fullStripFromEffect(effect, !presetId && ruleEffectEnabled);

  if (Number(effect.mbFxOffset) >= 0 || effect.mbPalette) {
    (wled.seg || []).forEach((seg) => {
      if (!seg || Number(seg.stop) <= Number(seg.start ?? 0)) return;
      if (Number(effect.mbFxOffset) >= 0 && Number(effect.fx) >= 0) seg.fx = Number(effect.fx);
      if (effect.mbPalette && Number(effect.pal) >= 0) {
        seg.pal = Number(effect.pal);
        setSegNumericField(seg, 'mb0', 255);
      }
    });
  }

  applyExtractChoices(wled, rule, ruleMap, choices);

  // Map-less presets recall a segment with fx/pal and no range. Give it the
  // strip so the direct POST actually shows the look, then unused ids are cleared.
  (wled.seg || []).forEach((seg) => {
    if (!seg || (seg.stop !== undefined && seg.stop !== null)) return;
    seg.start = seg.start ?? 0;
    seg.stop = STRIP_LED_COUNT;
  });

  const mapLed = Number(ruleMap?.ledmap);
  wled.ledmap = Number.isFinite(mapLed) && mapLed > 0 ? Math.round(mapLed) : 0;
  wled.on = true;
  stripInternal(wled);
  (wled.seg || []).forEach((seg) => {
    if (seg && typeof seg === 'object') delete seg.mb;
  });

  if (Number(effect.mbFxOffset) >= 0 || effect.mbPalette) attachMbRoles(wled, ruleMap);

  const out = finalizeWledSegmentPayload(wled);
  out.transition = 0;
  delete out.bri;
  delete out.tb;
  delete out.bs;
  return out;
}
