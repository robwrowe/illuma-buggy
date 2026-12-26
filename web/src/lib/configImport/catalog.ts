/**
 * Entity catalog for selective config import.
 * Pure data: where each kind lives, which ids it references, and how to
 * rewrite those ids. No React and no localStorage.
 *
 * Cycles are real (preset → segment map → segment.presetId → preset).
 * Callers that walk refs must keep a visited set.
 */
import { normalizeMbMapping } from '../ble/mbMapping';
import type { AppData } from '../../types/app';

export const ITEM_KINDS = [
  'preset',
  'zone',
  'indoorZone',
  'park',
  'showBinding',
  'cue',
  'rule',
  'segmentMap',
  'timingModel',
  'savedColor',
] as const;

export type ItemKind = (typeof ITEM_KINDS)[number];

export const SETTINGS_SECTION_IDS = [
  'brightness',
  'colorCalibration',
  'recall',
  'behavior',
  'showSettings',
  'mbSettings',
  'mbRegionalSegments',
  'wandLab',
] as const;

export type SectionId = (typeof SETTINGS_SECTION_IDS)[number];

/** Top-level behavior fields replaced together as one settings group. */
export const BEHAVIOR_FIELDS = [
  'overrideKillOnZone',
  'presetApplyMode',
  'bleEffectTransitionMs',
  'starlightEnabled',
  'starlightTimeoutSec',
  'magicBandEnabled',
  'magicBandTimeoutSec',
] as const;

export type BehaviorField = (typeof BEHAVIOR_FIELDS)[number];

export interface EntityRef {
  kind: ItemKind;
  id: string;
}

export interface RefLookup {
  zoneIds: Set<string>;
  indoorZoneIds: Set<string>;
}

/** kind → old id → new id. Only ids that were duplicated are entered. */
export type IdMap = Partial<Record<ItemKind, Record<string, string>>>;

export interface ImportGroup {
  id: string;
  label: string;
  kinds: ItemKind[];
}

/** Tree order used by the import modal. Shows combine bindings and cues. */
export const IMPORT_GROUPS: ImportGroup[] = [
  { id: 'presets', label: 'Presets', kinds: ['preset'] },
  { id: 'zones', label: 'Zones', kinds: ['zone'] },
  { id: 'indoorZones', label: 'Indoor zones', kinds: ['indoorZone'] },
  { id: 'parks', label: 'Parks', kinds: ['park'] },
  { id: 'shows', label: 'Shows', kinds: ['showBinding', 'cue'] },
  { id: 'rules', label: 'Rules', kinds: ['rule'] },
  { id: 'segmentMaps', label: 'Segment maps', kinds: ['segmentMap'] },
  { id: 'timingModels', label: 'Timing models', kinds: ['timingModel'] },
  { id: 'savedColors', label: 'Saved colors', kinds: ['savedColor'] },
];

export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  preset: 'Preset',
  zone: 'Zone',
  indoorZone: 'Indoor zone',
  park: 'Park',
  showBinding: 'Show',
  cue: 'Cue',
  rule: 'Rule',
  segmentMap: 'Segment map',
  timingModel: 'Timing model',
  savedColor: 'Color',
};

export const SECTION_LABEL: Record<SectionId, string> = {
  brightness: 'Brightness',
  colorCalibration: 'Color calibration',
  recall: 'Recall',
  behavior: 'Behavior',
  showSettings: 'Show settings',
  mbSettings: 'MagicBand settings',
  mbRegionalSegments: 'Regional segments',
  wandLab: 'Wand Lab',
};

export const SECTION_HINT: Partial<Record<SectionId, string>> = {
  behavior: 'Override-on-zone, preset apply, transition, Starlight and MagicBand timeouts.',
  showSettings: 'Show timing defaults. Per-show instance overrides are left out.',
  mbSettings: 'Default preset, fade-to-black preset, 32-color palette, gradient map, random pool, parade detection.',
  mbRegionalSegments: 'Legacy regional layout. Replaced as a whole.',
  wandLab: 'Simulator IP, Wand Lab log, and the MagicBand pool. Left unchecked unless you opt in.',
};

const SKIP_PRESET_MAP_IDS = new Set(['', '__custom__']);

export function entityKey(kind: ItemKind | string, id: string): string {
  return `${kind}:${id}`;
}

export function parseEntityKey(key: string): { kind: ItemKind; id: string } | null {
  const i = key.indexOf(':');
  if (i <= 0) return null;
  const kind = key.slice(0, i);
  if (!isItemKind(kind)) return null;
  return { kind, id: key.slice(i + 1) };
}

export function isItemKind(value: string): value is ItemKind {
  return (ITEM_KINDS as readonly string[]).includes(value);
}

export function isSectionId(value: string): value is SectionId {
  return (SETTINGS_SECTION_IDS as readonly string[]).includes(value);
}

export function emptyRefLookup(): RefLookup {
  return { zoneIds: new Set(), indoorZoneIds: new Set() };
}

export function refLookupFrom(data: Partial<AppData> | null | undefined): RefLookup {
  return {
    zoneIds: new Set((data?.zones || []).map((z) => z?.id).filter((id): id is string => !!id)),
    indoorZoneIds: new Set(
      (data?.indoorZones || []).map((z) => z?.id).filter((id): id is string => !!id),
    ),
  };
}

export function entityLabel(kind: ItemKind, entity: any): string {
  if (!entity || typeof entity !== 'object') return ITEM_KIND_LABEL[kind];
  if (kind === 'cue') {
    const label = typeof entity.label === 'string' ? entity.label.trim() : '';
    return label || entity.id || 'Cue';
  }
  if (kind === 'savedColor') {
    return entity.name || entity.hex || entity.id || 'Color';
  }
  const name = typeof entity.name === 'string' ? entity.name.trim() : '';
  return name || entity.id || ITEM_KIND_LABEL[kind];
}

export function getEntities(data: Partial<AppData> | null | undefined, kind: ItemKind): any[] {
  if (!data) return [];
  switch (kind) {
    case 'preset':
      return data.presets || [];
    case 'zone':
      return data.zones || [];
    case 'indoorZone':
      return data.indoorZones || [];
    case 'park':
      return data.parks || [];
    case 'showBinding':
      return data.showBindings || [];
    case 'cue':
      return data.cues || [];
    case 'savedColor':
      return data.savedColors || [];
    case 'rule':
      return data.mbMapping?.rules || [];
    case 'segmentMap':
      return data.mbMapping?.segmentMaps || [];
    case 'timingModel':
      return data.mbMapping?.timingModels || [];
    default:
      return [];
  }
}

export function getEntity(
  data: Partial<AppData> | null | undefined,
  kind: ItemKind,
  id: string,
): any | null {
  if (!id) return null;
  return getEntities(data, kind).find((e) => e && e.id === id) || null;
}

function pushId(out: EntityRef[], kind: ItemKind, id: unknown) {
  if (typeof id !== 'string' || !id) return;
  out.push({ kind, id });
}

/** scopeZoneId / cue zoneIds may name either a zone or an indoor zone. */
function pushZoneish(out: EntityRef[], id: unknown, lookup?: RefLookup) {
  if (typeof id !== 'string' || !id) return;
  const inZone = !!lookup?.zoneIds.has(id);
  const inIndoor = !!lookup?.indoorZoneIds.has(id);
  if (inIndoor && !inZone) {
    out.push({ kind: 'indoorZone', id });
    return;
  }
  if (inZone) {
    out.push({ kind: 'zone', id });
    return;
  }
  if (inIndoor) {
    out.push({ kind: 'indoorZone', id });
    return;
  }
  // Not in either list: one dangling record. Closure reports it if the file lacks it.
  out.push({ kind: 'zone', id });
}

/**
 * Outgoing id references for one entity.
 * `mbSettings` is not an item; pass `{ defaultPresetId, ftbPresetId }`.
 * Empty strings are ignored. Preset map ids `''` and `'__custom__'` are ignored.
 */
export function refsOf(kind: ItemKind | 'mbSettings', entity: any, lookup?: RefLookup): EntityRef[] {
  const out: EntityRef[] = [];
  if (!entity || typeof entity !== 'object') return out;

  if (kind === 'preset') {
    const mapId = entity.segmentMapId;
    if (typeof mapId === 'string' && !SKIP_PRESET_MAP_IDS.has(mapId)) {
      out.push({ kind: 'segmentMap', id: mapId });
    }
    return out;
  }

  if (kind === 'zone' || kind === 'indoorZone') {
    pushId(out, 'preset', entity.presetId);
    pushId(out, 'park', entity.parkId);
    return out;
  }

  if (kind === 'showBinding') {
    pushId(out, 'park', entity.parkId);
    pushId(out, 'preset', entity.presets?.pre);
    pushId(out, 'preset', entity.presets?.post);
    pushId(out, 'preset', entity.livePresetId);
    pushZoneish(out, entity.scopeZoneId, lookup);
    return out;
  }

  if (kind === 'cue') {
    pushId(out, 'park', entity.parkId);
    if (entity.anchor?.type === 'show') pushId(out, 'showBinding', entity.anchor.bindingId);
    const conditions = Array.isArray(entity.conditions) ? entity.conditions : [];
    for (const c of conditions) {
      if (!c || typeof c !== 'object') continue;
      if (c.type === 'zone' && Array.isArray(c.zoneIds)) {
        for (const id of c.zoneIds) pushZoneish(out, id, lookup);
      }
      if (c.type === 'showPresent') pushId(out, 'showBinding', c.bindingId);
    }
    if (entity.action?.type === 'preset') pushId(out, 'preset', entity.action.presetId);
    return out;
  }

  if (kind === 'rule') {
    pushId(out, 'preset', entity.presetId);
    pushId(out, 'segmentMap', entity.segmentMapId);
    pushId(out, 'timingModel', entity.timing?.timingModelId);
    return out;
  }

  if (kind === 'segmentMap') {
    const segments = Array.isArray(entity.segments) ? entity.segments : [];
    for (const seg of segments) pushId(out, 'preset', seg?.presetId);
    return out;
  }

  if (kind === 'mbSettings') {
    pushId(out, 'preset', entity.defaultPresetId);
    pushId(out, 'preset', entity.ftbPresetId);
    return out;
  }

  // timingModel, park, savedColor, and preset color libraries have no id edges.
  return out;
}

function mappedId(idMap: IdMap | undefined, kind: ItemKind, id: string): string {
  if (!id) return id;
  return idMap?.[kind]?.[id] || id;
}

function remapZoneish(id: string, idMap: IdMap | undefined, lookup?: RefLookup): string {
  if (!id) return id;
  const inZone = !!lookup?.zoneIds.has(id);
  const inIndoor = !!lookup?.indoorZoneIds.has(id);
  const zoneNext = idMap?.zone?.[id];
  const indoorNext = idMap?.indoorZone?.[id];
  if (inIndoor && !inZone) return indoorNext || zoneNext || id;
  if (inZone && !inIndoor) return zoneNext || indoorNext || id;
  if (zoneNext && !indoorNext) return zoneNext;
  if (indoorNext && !zoneNext) return indoorNext;
  return zoneNext || indoorNext || id;
}

/**
 * Rewrite id references inside a cloned entity. Inner segment ids are never
 * changed — rules and presets key segmentOverrides by those ids.
 * Every edge that `refsOf` reports is covered here.
 */
export function rewriteRefs<T>(
  kind: ItemKind | 'mbSettings',
  entity: T,
  idMap: IdMap | undefined,
  lookup?: RefLookup,
): T {
  if (!entity || typeof entity !== 'object') return entity;
  const next: any = structuredClone(entity);

  if (kind === 'preset') {
    if (typeof next.segmentMapId === 'string' && !SKIP_PRESET_MAP_IDS.has(next.segmentMapId)) {
      next.segmentMapId = mappedId(idMap, 'segmentMap', next.segmentMapId);
    }
    return next;
  }

  if (kind === 'zone' || kind === 'indoorZone') {
    if (typeof next.presetId === 'string' && next.presetId) {
      next.presetId = mappedId(idMap, 'preset', next.presetId);
    }
    if (typeof next.parkId === 'string' && next.parkId) {
      next.parkId = mappedId(idMap, 'park', next.parkId);
    }
    return next;
  }

  if (kind === 'showBinding') {
    if (typeof next.parkId === 'string' && next.parkId) {
      next.parkId = mappedId(idMap, 'park', next.parkId);
    }
    if (next.presets && typeof next.presets === 'object') {
      if (typeof next.presets.pre === 'string' && next.presets.pre) {
        next.presets.pre = mappedId(idMap, 'preset', next.presets.pre);
      }
      if (typeof next.presets.post === 'string' && next.presets.post) {
        next.presets.post = mappedId(idMap, 'preset', next.presets.post);
      }
    }
    if (typeof next.livePresetId === 'string' && next.livePresetId) {
      next.livePresetId = mappedId(idMap, 'preset', next.livePresetId);
    }
    if (typeof next.scopeZoneId === 'string' && next.scopeZoneId) {
      next.scopeZoneId = remapZoneish(next.scopeZoneId, idMap, lookup);
    }
    return next;
  }

  if (kind === 'cue') {
    if (typeof next.parkId === 'string' && next.parkId) {
      next.parkId = mappedId(idMap, 'park', next.parkId);
    }
    if (next.anchor?.type === 'show' && typeof next.anchor.bindingId === 'string' && next.anchor.bindingId) {
      next.anchor.bindingId = mappedId(idMap, 'showBinding', next.anchor.bindingId);
    }
    if (Array.isArray(next.conditions)) {
      next.conditions = next.conditions.map((c: any) => {
        if (!c || typeof c !== 'object') return c;
        if (c.type === 'zone' && Array.isArray(c.zoneIds)) {
          return {
            ...c,
            zoneIds: c.zoneIds.map((id: string) =>
              typeof id === 'string' && id ? remapZoneish(id, idMap, lookup) : id,
            ),
          };
        }
        if (c.type === 'showPresent' && typeof c.bindingId === 'string' && c.bindingId) {
          return { ...c, bindingId: mappedId(idMap, 'showBinding', c.bindingId) };
        }
        return c;
      });
    }
    if (next.action?.type === 'preset' && typeof next.action.presetId === 'string' && next.action.presetId) {
      next.action.presetId = mappedId(idMap, 'preset', next.action.presetId);
    }
    return next;
  }

  if (kind === 'rule') {
    if (typeof next.presetId === 'string' && next.presetId) {
      next.presetId = mappedId(idMap, 'preset', next.presetId);
    }
    if (typeof next.segmentMapId === 'string' && next.segmentMapId) {
      next.segmentMapId = mappedId(idMap, 'segmentMap', next.segmentMapId);
    }
    if (next.timing && typeof next.timing.timingModelId === 'string' && next.timing.timingModelId) {
      next.timing = {
        ...next.timing,
        timingModelId: mappedId(idMap, 'timingModel', next.timing.timingModelId),
      };
    }
    return next;
  }

  if (kind === 'segmentMap') {
    if (Array.isArray(next.segments)) {
      next.segments = next.segments.map((seg: any) => {
        if (!seg || typeof seg !== 'object') return seg;
        if (typeof seg.presetId !== 'string' || !seg.presetId) return seg;
        return { ...seg, presetId: mappedId(idMap, 'preset', seg.presetId) };
      });
    }
    return next;
  }

  if (kind === 'mbSettings') {
    if (typeof next.defaultPresetId === 'string' && next.defaultPresetId) {
      next.defaultPresetId = mappedId(idMap, 'preset', next.defaultPresetId);
    }
    if (typeof next.ftbPresetId === 'string' && next.ftbPresetId) {
      next.ftbPresetId = mappedId(idMap, 'preset', next.ftbPresetId);
    }
    return next;
  }

  return next;
}

export interface ClosureResult {
  explicit: Set<string>;
  /** Dependencies that were not themselves selected. Value is who required them. */
  required: Map<string, string[]>;
  dangling: { from: string; ref: EntityRef }[];
}

export interface Selection {
  items: string[];
  sections: SectionId[];
}

function hasOwn(obj: any, key: string): boolean {
  return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Which item kinds and settings groups the raw file actually contained.
 * Migration fills defaults, so this must be read from the parsed object
 * before `migrateConfig`.
 */
export function offeredFromRaw(raw: unknown): { kinds: ItemKind[]; sections: SectionId[] } {
  const src = raw && typeof raw === 'object' ? (raw as any) : {};
  const mb = src.mbMapping && typeof src.mbMapping === 'object' ? src.mbMapping : null;
  const kinds: ItemKind[] = [];
  const sections: SectionId[] = [];

  if (Array.isArray(src.presets)) kinds.push('preset');
  if (Array.isArray(src.zones)) kinds.push('zone');
  if (Array.isArray(src.indoorZones)) kinds.push('indoorZone');
  if (Array.isArray(src.parks)) kinds.push('park');
  if (Array.isArray(src.showBindings)) kinds.push('showBinding');
  if (Array.isArray(src.cues)) kinds.push('cue');
  if (Array.isArray(src.savedColors)) kinds.push('savedColor');
  if (mb && Array.isArray(mb.rules)) kinds.push('rule');
  if (mb && Array.isArray(mb.segmentMaps)) kinds.push('segmentMap');
  if (mb && Array.isArray(mb.timingModels)) kinds.push('timingModel');

  if (hasOwn(src, 'brightnessConfig')) sections.push('brightness');
  if (hasOwn(src, 'colorCalibration')) sections.push('colorCalibration');
  if (hasOwn(src, 'recallState')) sections.push('recall');
  if (BEHAVIOR_FIELDS.some((f) => hasOwn(src, f))) sections.push('behavior');
  if (hasOwn(src, 'showSettings')) sections.push('showSettings');
  const mbSettings = hasOwn(src, 'ftbPresetId')
    || (!!mb && (
      hasOwn(mb, 'defaultPresetId')
      || hasOwn(mb, 'colors')
      || hasOwn(mb, 'gradients')
      || hasOwn(mb, 'randomPool')
      || hasOwn(mb, 'paradeDetection')
    ));
  if (mbSettings) sections.push('mbSettings');
  if (mb && hasOwn(mb, 'segments')) sections.push('mbRegionalSegments');
  if (hasOwn(src, 'wandLab') || hasOwn(src, 'magicBands')) sections.push('wandLab');

  return { kinds, sections };
}

/**
 * Walk explicit items and selected settings until every referenced id is
 * either pulled in or recorded as dangling. A visited set stops cycles.
 */
export function computeClosure(
  incoming: Partial<AppData> | null | undefined,
  selection: Selection,
): ClosureResult {
  const explicit = new Set(selection.items || []);
  const required = new Map<string, string[]>();
  const dangling: { from: string; ref: EntityRef }[] = [];
  const visited = new Set<string>();
  const lookup = refLookupFrom(incoming);

  const noteRequired = (key: string, from: string) => {
    if (explicit.has(key)) return;
    const list = required.get(key) || [];
    if (from && !list.includes(from)) list.push(from);
    required.set(key, list);
  };

  const walk = (key: string, from: string) => {
    if (visited.has(key)) {
      if (!explicit.has(key) && required.has(key)) noteRequired(key, from);
      return;
    }
    visited.add(key);
    const parsed = parseEntityKey(key);
    if (!parsed) return;
    const entity = getEntity(incoming, parsed.kind, parsed.id);
    if (!entity) {
      dangling.push({ from: from || key, ref: { kind: parsed.kind, id: parsed.id } });
      return;
    }
    if (!explicit.has(key)) noteRequired(key, from);
    for (const ref of refsOf(parsed.kind, entity, lookup)) {
      walk(entityKey(ref.kind, ref.id), key);
    }
  };

  for (const key of explicit) walk(key, '');

  if ((selection.sections || []).includes('mbSettings')) {
    const settings = {
      defaultPresetId: incoming?.mbMapping?.defaultPresetId || '',
      ftbPresetId: incoming?.ftbPresetId || '',
    };
    for (const ref of refsOf('mbSettings', settings, lookup)) {
      walk(entityKey(ref.kind, ref.id), 'section:mbSettings');
    }
  }

  return { explicit, required, dangling };
}

/**
 * Copy selected settings groups from `source` onto a shallow copy of `base`.
 * `mbSettings` preset ids are remapped when `idMap` renamed them.
 * Does not copy `showInstanceOverrides` or legacy `showModeConfig`.
 */
export function applySections(
  base: AppData,
  source: AppData,
  sections: readonly SectionId[],
  idMap?: IdMap,
): AppData {
  const want = new Set(sections);
  const next: AppData = { ...base };
  if (want.has('brightness') && source.brightnessConfig) {
    next.brightnessConfig = structuredClone(source.brightnessConfig);
  }
  if (want.has('colorCalibration') && source.colorCalibration) {
    next.colorCalibration = structuredClone(source.colorCalibration);
  }
  if (want.has('recall') && source.recallState) {
    next.recallState = structuredClone(source.recallState);
  }
  if (want.has('behavior')) {
    for (const field of BEHAVIOR_FIELDS) {
      if (source[field] !== undefined) (next as any)[field] = source[field];
    }
  }
  if (want.has('showSettings') && source.showSettings) {
    next.showSettings = structuredClone(source.showSettings);
  }
  if (want.has('wandLab') && source.wandLab) {
    next.wandLab = structuredClone(source.wandLab);
  }
  if (want.has('wandLab') && Array.isArray(source.magicBands)) {
    next.magicBands = structuredClone(source.magicBands);
  }

  if (want.has('mbSettings') || want.has('mbRegionalSegments')) {
    const presetMap = idMap?.preset || {};
    const mapPreset = (id: string) => (id && presetMap[id]) || id || '';
    const patch: any = { ...(next.mbMapping || {}) };
    if (want.has('mbSettings')) {
      const rewritten = rewriteRefs('mbSettings', {
        defaultPresetId: source.mbMapping?.defaultPresetId || '',
        ftbPresetId: source.ftbPresetId || '',
      }, idMap);
      next.ftbPresetId = mapPreset(rewritten.ftbPresetId || '');
      patch.defaultPresetId = mapPreset(rewritten.defaultPresetId || '');
      if (source.mbMapping?.colors) patch.colors = source.mbMapping.colors;
      if (source.mbMapping?.gradients) patch.gradients = source.mbMapping.gradients;
      if (source.mbMapping?.randomPool) patch.randomPool = source.mbMapping.randomPool;
      if (source.mbMapping?.paradeDetection) patch.paradeDetection = source.mbMapping.paradeDetection;
    }
    if (want.has('mbRegionalSegments') && source.mbMapping?.segments) {
      patch.segments = source.mbMapping.segments;
    }
    next.mbMapping = normalizeMbMapping(patch);
  }

  return next;
}
