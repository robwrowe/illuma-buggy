/**
 * Pure import planner. Decides add / skip / overwrite / duplicate per entity,
 * pulls dependencies that the current config does not already have, and
 * applies the result without mutating either input.
 */
import {
  BLE_JSON_DOC_BUDGET_BYTES,
  estimateMbPayloadFootprint,
  findMbSegIdConflicts,
  normalizeMbRule,
  normalizePreset,
  normalizeSegmentMap,
  normalizeTimingModel,
} from '../ble/mbMapping';
import { normalizeShowCue } from '../cues';
import { loadAppData, makeBlankData } from '../config';
import { buildLegacyShowModeConfig, normalizeShowBinding } from '../map/themeParks';
import { DEFAULT_DATA, normalizeHex, normalizeZoneRecord } from '../utils';
import type { AppData } from '../../types/app';
import {
  applySections,
  BEHAVIOR_FIELDS,
  computeClosure,
  entityKey,
  entityLabel,
  getEntities,
  getEntity,
  ITEM_KIND_LABEL,
  ITEM_KINDS,
  parseEntityKey,
  refLookupFrom,
  refsOf,
  rewriteRefs,
  SECTION_LABEL,
  type EntityRef,
  type IdMap,
  type ItemKind,
  type SectionId,
  type Selection,
} from './catalog';

export type ConflictPolicy = 'skip' | 'overwrite' | 'duplicate';

export type PlanAction =
  | 'add'
  | 'skip-identical'
  | 'skip-keep-local'
  | 'overwrite'
  | 'duplicate'
  | 'dep-reuse-existing'
  | 'dep-add';

export interface ImportOptions {
  defaultConflict?: ConflictPolicy;
  perItem?: Record<string, ConflictPolicy>;
  overwriteDependencies?: Set<string> | string[];
}

export interface PlanEntry {
  key: string;
  kind: ItemKind;
  id: string;
  /** Current row to replace when a saved color matched by hex under a different id. */
  localId?: string;
  name: string;
  action: PlanAction;
  newId?: string;
  reason?: string;
  requiredBy?: string[];
  differs?: boolean;
  incomingPriority?: number;
  incomingIndex?: number;
  assignedPriority?: number;
}

export interface ImportWarning {
  code: string;
  message: string;
  blocking?: boolean;
  missingSegmentIds?: string[];
}

export interface ImportPlan {
  entries: PlanEntry[];
  sections: SectionId[];
  idMap: IdMap;
  warnings: ImportWarning[];
  footprintBefore: ReturnType<typeof estimateMbPayloadFootprint> | null;
  footprintAfter: ReturnType<typeof estimateMbPayloadFootprint> | null;
  overBudget: boolean;
  /** Read-only incoming config. Apply clones before writing. */
  source: AppData;
}

const CHANGING = new Set<PlanAction>(['add', 'overwrite', 'duplicate', 'dep-add']);

function asSet(value: Set<string> | string[] | undefined): Set<string> {
  if (!value) return new Set();
  if (value instanceof Set) return value;
  return new Set(value);
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as object).sort()) {
      out[k] = sortKeys((value as any)[k]);
    }
    return out;
  }
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function normalizeForCompare(kind: ItemKind, entity: any): any {
  if (!entity) return null;
  switch (kind) {
    case 'preset':
      return normalizePreset(entity);
    case 'zone':
    case 'indoorZone':
      return normalizeZoneRecord(entity);
    case 'park':
      return {
        id: entity.id,
        name: entity.name || '',
        entityId: entity.entityId || '',
        timezone: entity.timezone || '',
        themeParksApiEntityId: entity.themeParksApiEntityId || '',
        lat: entity.lat,
        lng: entity.lng,
      };
    case 'showBinding':
      return normalizeShowBinding(entity, DEFAULT_DATA.showSettings);
    case 'cue':
      return normalizeShowCue(entity);
    case 'rule': {
      const rule = normalizeMbRule(entity, 0);
      if (!rule) return null;
      // Import rewrites priority on the way in. A re-import of the same rule
      // is still the same rule when only that assigned priority differs.
      const { priority: _priority, ...rest } = rule;
      return rest;
    }
    case 'segmentMap':
      return normalizeSegmentMap(entity);
    case 'timingModel':
      return normalizeTimingModel(entity, 0);
    case 'savedColor':
      return {
        name: entity.name || '',
        hex: normalizeHex(entity.hex) || '',
        tags: Array.isArray(entity.tags) ? [...entity.tags] : [],
      };
    default:
      return entity;
  }
}

function sameEntity(kind: ItemKind, local: any, incoming: any): boolean {
  return stableStringify(normalizeForCompare(kind, local))
    === stableStringify(normalizeForCompare(kind, incoming));
}

function findCurrent(kind: ItemKind, incoming: any, list: any[]): any | null {
  if (!incoming) return null;
  const byId = list.find((e) => e && e.id === incoming.id);
  if (byId) return byId;
  if (kind === 'savedColor') {
    const hex = normalizeHex(incoming.hex);
    if (!hex) return null;
    return list.find((e) => e && normalizeHex(e.hex) === hex) || null;
  }
  return null;
}

export type ItemStatus = 'new' | 'identical' | 'differs';

export function classifyItem(current: AppData, incoming: AppData, kind: ItemKind, id: string): ItemStatus {
  const entity = getEntity(incoming, kind, id);
  if (!entity) return 'new';
  const local = findCurrent(kind, entity, getEntities(current, kind));
  if (!local) return 'new';
  return sameEntity(kind, local, entity) ? 'identical' : 'differs';
}

function freshId(kind: ItemKind, used: Set<string>): string {
  let id = '';
  do {
    id = `${kind.slice(0, 3)}-${Math.random().toString(36).slice(2, 10)}`;
  } while (used.has(id));
  used.add(id);
  return id;
}

function importedTitle(kind: ItemKind, entity: any): any {
  const next = { ...entity };
  if (kind === 'cue') {
    const label = typeof next.label === 'string' && next.label.trim() ? next.label.trim() : 'Cue';
    next.label = label.endsWith('(imported)') ? label : `${label} (imported)`;
    return next;
  }
  if (typeof next.name === 'string' || next.name == null) {
    const name = typeof next.name === 'string' && next.name.trim() ? next.name.trim() : 'Untitled';
    next.name = name.endsWith('(imported)') ? name : `${name} (imported)`;
  }
  return next;
}

function collectUsedIds(current: AppData, incoming: AppData): Set<string> {
  const used = new Set<string>();
  for (const kind of ITEM_KINDS) {
    for (const e of getEntities(current, kind)) if (e?.id) used.add(e.id);
    for (const e of getEntities(incoming, kind)) if (e?.id) used.add(e.id);
  }
  return used;
}

function ruleUsesMbPalette(rule: any): boolean {
  const extracts = Array.isArray(rule?.extract) ? rule.extract : [];
  for (const ex of extracts) {
    if (!ex || typeof ex !== 'object') continue;
    if (ex.paletteMap === true) return true;
    const blend = ex.colorBlend;
    if (blend && typeof blend === 'object') {
      for (const side of [blend.a, blend.b]) {
        if (!side || typeof side !== 'object') continue;
        if (side.kind === 'fixed' || side.kind === 'rgb') continue;
        if (side.paletteMap !== false) return true;
      }
    }
  }
  const sources = Array.isArray(rule?.colorSources) ? rule.colorSources : [];
  for (const src of sources) {
    if (src?.kind === 'palette') return true;
  }
  return false;
}

function paletteDiffers(current: AppData, incoming: AppData): boolean {
  const a = current.mbMapping;
  const b = incoming.mbMapping;
  if (!a || !b) return false;
  return stableStringify(a.colors) !== stableStringify(b.colors)
    || stableStringify(a.randomPool) !== stableStringify(b.randomPool);
}

function referencedSegmentIds(entity: any): string[] {
  const ids: string[] = [];
  const ov = entity?.segmentOverrides;
  if (ov && typeof ov === 'object' && !Array.isArray(ov)) {
    for (const key of Object.keys(ov)) {
      if (key && key !== '_meta') ids.push(key);
    }
  }
  const extracts = Array.isArray(entity?.extract) ? entity.extract : [];
  for (const ex of extracts) {
    const targets = Array.isArray(ex?.targets) ? ex.targets : [];
    for (const t of targets) {
      if (!t || typeof t !== 'object') continue;
      if (typeof t.segmentId === 'string' && t.segmentId) ids.push(t.segmentId);
      if (Array.isArray(t.segmentIds)) {
        for (const id of t.segmentIds) {
          if (typeof id === 'string' && id) ids.push(id);
        }
      }
    }
  }
  return ids;
}

function segmentIdSet(map: any): Set<string> {
  const ids = new Set<string>();
  const segments = Array.isArray(map?.segments) ? map.segments : [];
  for (const seg of segments) {
    if (typeof seg?.id === 'string' && seg.id) ids.add(seg.id);
  }
  return ids;
}

function resolvedMap(entity: any, kind: ItemKind, maps: any[]): any | null {
  if (kind === 'preset') {
    if (entity?.segmentMapId === '__custom__' && entity.customSegmentMap) return entity.customSegmentMap;
    if (typeof entity?.segmentMapId === 'string' && entity.segmentMapId) {
      return maps.find((m) => m?.id === entity.segmentMapId) || null;
    }
    return null;
  }
  if (kind === 'rule') {
    if (typeof entity?.segmentMapId !== 'string' || !entity.segmentMapId) return null;
    return maps.find((m) => m?.id === entity.segmentMapId) || null;
  }
  return null;
}

function whoLabel(key: string, source: AppData): string {
  if (key.startsWith('section:')) {
    const id = key.slice('section:'.length);
    return SECTION_LABEL[id as SectionId] || id;
  }
  const parsed = parseEntityKey(key);
  if (!parsed) return key;
  const entity = getEntity(source, parsed.kind, parsed.id);
  const name = entityLabel(parsed.kind, entity);
  return `${ITEM_KIND_LABEL[parsed.kind]} "${name}"`;
}

function cloneTop(current: AppData): AppData {
  const mb = current.mbMapping;
  return {
    ...current,
    presets: [...(current.presets || [])],
    zones: [...(current.zones || [])],
    indoorZones: [...(current.indoorZones || [])],
    parks: [...(current.parks || [])],
    showBindings: [...(current.showBindings || [])],
    cues: [...(current.cues || [])],
    savedColors: [...(current.savedColors || [])],
    mbMapping: mb
      ? {
          ...mb,
          rules: [...(mb.rules || [])],
          segmentMaps: [...(mb.segmentMaps || [])],
          timingModels: [...(mb.timingModels || [])],
        }
      : mb,
  };
}

function listRef(data: AppData, kind: ItemKind): any[] {
  switch (kind) {
    case 'preset':
      return data.presets;
    case 'zone':
      return data.zones;
    case 'indoorZone':
      return data.indoorZones;
    case 'park':
      return data.parks;
    case 'showBinding':
      return data.showBindings;
    case 'cue':
      return data.cues;
    case 'savedColor':
      return data.savedColors;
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

function replaceInList(data: AppData, kind: ItemKind, id: string, entity: any) {
  const list = listRef(data, kind);
  const idx = list.findIndex((e) => e && e.id === id);
  if (idx >= 0) list[idx] = entity;
  else list.push(entity);
}

function localPriority(data: AppData, id: string): number {
  const rules = (data.mbMapping?.rules || []) as any[];
  const rule = rules.find((r) => r?.id === id);
  return Number.isFinite(rule?.priority) ? Number(rule.priority) : 0;
}

export function planImport(
  current: AppData,
  incoming: AppData,
  selection: Selection,
  opts: ImportOptions = {},
): ImportPlan {
  const defaultConflict: ConflictPolicy = opts.defaultConflict || 'duplicate';
  const perItem = opts.perItem || {};
  const overwriteDeps = asSet(opts.overwriteDependencies);
  const lookup = refLookupFrom(incoming);
  const closure = computeClosure(incoming, selection);
  const usedIds = collectUsedIds(current, incoming);
  const idMap: IdMap = {};
  const entries: PlanEntry[] = [];

  const consider = (key: string, role: 'explicit' | 'dep') => {
    const parsed = parseEntityKey(key);
    if (!parsed) return;
    const entity = getEntity(incoming, parsed.kind, parsed.id);
    if (!entity) return;
    const list = getEntities(current, parsed.kind);
    const local = findCurrent(parsed.kind, entity, list);
    const name = entityLabel(parsed.kind, entity);
    const base: PlanEntry = {
      key,
      kind: parsed.kind,
      id: parsed.id,
      name,
      action: 'add',
      requiredBy: closure.required.get(key),
      incomingPriority: parsed.kind === 'rule' && Number.isFinite(entity.priority) ? Number(entity.priority) : undefined,
      incomingIndex: parsed.kind === 'rule'
        ? getEntities(incoming, 'rule').findIndex((r) => r?.id === parsed.id)
        : undefined,
    };

    if (role === 'dep' && !overwriteDeps.has(key)) {
      if (!local) {
        entries.push({ ...base, action: 'dep-add', reason: 'dependency added' });
        return;
      }
      entries.push({
        ...base,
        action: 'dep-reuse-existing',
        localId: local.id,
        differs: !sameEntity(parsed.kind, local, entity),
        reason: 'dependency already in current',
      });
      return;
    }

    if (role === 'dep' && overwriteDeps.has(key) && local) {
      entries.push({
        ...base,
        action: 'overwrite',
        localId: local.id,
        differs: !sameEntity(parsed.kind, local, entity),
        reason: 'dependency overwritten',
      });
      return;
    }

    if (!local) {
      entries.push({ ...base, action: 'add', reason: 'not in current' });
      return;
    }
    if (sameEntity(parsed.kind, local, entity)) {
      entries.push({
        ...base,
        action: 'skip-identical',
        localId: local.id,
        differs: false,
        reason: 'identical',
      });
      return;
    }
    const policy = perItem[key] || defaultConflict;
    if (policy === 'skip') {
      entries.push({
        ...base,
        action: 'skip-keep-local',
        localId: local.id,
        differs: true,
        reason: 'kept local',
      });
      return;
    }
    if (policy === 'overwrite') {
      entries.push({
        ...base,
        action: 'overwrite',
        localId: local.id,
        differs: true,
        reason: 'replaced',
      });
      return;
    }
    const newId = freshId(parsed.kind, usedIds);
    if (!idMap[parsed.kind]) idMap[parsed.kind] = {};
    idMap[parsed.kind]![parsed.id] = newId;
    entries.push({
      ...base,
      action: 'duplicate',
      newId,
      localId: local.id,
      differs: true,
      reason: 'new copy',
    });
  };

  for (const key of selection.items || []) consider(key, 'explicit');
  for (const key of closure.required.keys()) consider(key, 'dep');

  const appendedRules = entries
    .filter((e) => e.kind === 'rule' && (e.action === 'add' || e.action === 'duplicate' || e.action === 'dep-add'))
    .sort((a, b) => (a.incomingPriority ?? 0) - (b.incomingPriority ?? 0) || (a.incomingIndex ?? 0) - (b.incomingIndex ?? 0));
  const currentPriorities = getEntities(current, 'rule').map((r) => Number(r?.priority));
  const finite = currentPriorities.filter((n) => Number.isFinite(n));
  const basePriority = Math.max(-10, ...(finite.length ? finite : [-10]));
  appendedRules.forEach((entry, i) => {
    entry.assignedPriority = basePriority + (i + 1) * 10;
  });

  const draft: ImportPlan = {
    entries,
    sections: [...(selection.sections || [])],
    idMap,
    warnings: [],
    footprintBefore: null,
    footprintAfter: null,
    overBudget: false,
    source: incoming,
  };

  const result = applyImportPlan(current, draft);
  draft.footprintBefore = current.mbMapping ? estimateMbPayloadFootprint(current.mbMapping) : null;
  draft.footprintAfter = result.mbMapping ? estimateMbPayloadFootprint(result.mbMapping) : null;
  draft.warnings = buildWarnings(current, incoming, draft, result, closure.dangling, lookup);
  if (
    draft.footprintAfter
    && draft.footprintAfter.estimatedParsedBytes > BLE_JSON_DOC_BUDGET_BYTES
  ) {
    draft.overBudget = true;
    draft.warnings.push({
      code: 'capacity',
      blocking: true,
      message: `Rules payload is about ${Math.round(draft.footprintAfter.pctOfBudget)}% of the ${draft.footprintAfter.budgetBytes} byte board budget. Confirm to import anyway.`,
    });
  }
  return draft;
}

function buildWarnings(
  current: AppData,
  incoming: AppData,
  plan: ImportPlan,
  result: AppData,
  dangling: { from: string; ref: EntityRef }[],
  _lookup: ReturnType<typeof refLookupFrom>,
): ImportWarning[] {
  const warnings: ImportWarning[] = [];
  const seenDangling = new Set<string>();
  for (const d of dangling) {
    const token = `${d.from}|${d.ref.kind}:${d.ref.id}`;
    if (seenDangling.has(token)) continue;
    seenDangling.add(token);
    warnings.push({
      code: 'dangling',
      message: `${whoLabel(d.from, incoming)} references missing ${ITEM_KIND_LABEL[d.ref.kind].toLowerCase()} "${d.ref.id}" — left unchanged.`,
    });
  }

  const appended = plan.entries.filter(
    (e) => e.kind === 'rule' && (e.action === 'add' || e.action === 'duplicate' || e.action === 'dep-add'),
  ).length;
  if (appended > 0) {
    warnings.push({
      code: 'rule-priority',
      message: `${appended} rule${appended === 1 ? '' : 's'} appended at the end; review order in Rules -> priority drawer`,
    });
  }

  if (!plan.sections.includes('mbSettings') && paletteDiffers(current, incoming)) {
    const names: string[] = [];
    for (const entry of plan.entries) {
      if (entry.kind !== 'rule') continue;
      if (entry.action !== 'add' && entry.action !== 'overwrite' && entry.action !== 'duplicate') continue;
      const rule = getEntity(incoming, 'rule', entry.id);
      if (rule && ruleUsesMbPalette(rule)) names.push(entry.name);
    }
    if (names.length) {
      const shown = names.slice(0, 6).map((n) => `"${n}"`).join(', ');
      const extra = names.length > 6 ? ` and ${names.length - 6} more` : '';
      warnings.push({
        code: 'palette',
        message: `Rule ${shown}${extra} maps packet colors through the 32-color palette; target palette differs.`,
      });
    }
  }

  if (plan.sections.includes('mbRegionalSegments')) {
    const conflicts = findMbSegIdConflicts(incoming.mbMapping);
    if (conflicts.length) {
      warnings.push({
        code: 'mb-seg-conflict',
        message: `Regional segment ids overlap: ${conflicts
          .map((c) => `#${c.id} (${c.a} vs ${c.b})`)
          .join('; ')}`,
      });
    }
  }

  const maps = result.mbMapping?.segmentMaps || [];
  const replaced = new Set<string>();
  for (const entry of plan.entries) {
    if (entry.kind !== 'rule' && entry.kind !== 'preset') continue;
    if (!CHANGING.has(entry.action)) continue;
    const resultId = entry.action === 'duplicate' ? entry.newId : (entry.localId && entry.action === 'overwrite' ? entry.localId : entry.id);
    if (resultId) replaced.add(`${entry.kind}:${resultId}`);
  }

  const checkForward = (kind: 'rule' | 'preset', entity: any) => {
    const map = resolvedMap(entity, kind, maps);
    if (!map) return;
    const have = segmentIdSet(map);
    const missing = [...new Set(referencedSegmentIds(entity))].filter((id) => !have.has(id));
    if (!missing.length) return;
    const mapName = map.name || map.id || 'segment map';
    warnings.push({
      code: 'segment-ids',
      missingSegmentIds: missing,
      message: `${ITEM_KIND_LABEL[kind]} "${entityLabel(kind, entity)}" references segment ids missing from "${mapName}": ${missing.join(', ')}`,
    });
  };

  for (const entry of plan.entries) {
    if (entry.kind !== 'rule' && entry.kind !== 'preset') continue;
    if (!CHANGING.has(entry.action)) continue;
    const resultId = entry.action === 'duplicate' ? entry.newId : entry.id;
    const entity = getEntity(result, entry.kind, resultId || '');
    if (entity) checkForward(entry.kind, entity);
  }

  for (const entry of plan.entries) {
    if (entry.kind !== 'segmentMap' || entry.action !== 'overwrite') continue;
    const maps = (result.mbMapping?.segmentMaps || []) as any[];
    const map = maps.find((m) => m?.id === (entry.localId || entry.id));
    if (!map) continue;
    const have = segmentIdSet(map);
    for (const kind of ['rule', 'preset'] as const) {
      for (const entity of getEntities(result, kind)) {
        if (!entity?.id) continue;
        if (replaced.has(`${kind}:${entity.id}`)) continue;
        const uses = kind === 'preset'
          ? entity.segmentMapId === map.id
          : entity.segmentMapId === map.id;
        if (!uses) continue;
        const missing = [...new Set(referencedSegmentIds(entity))].filter((id) => !have.has(id));
        if (!missing.length) continue;
        warnings.push({
          code: 'segment-ids-local',
          missingSegmentIds: missing,
          message: `Overwriting segment map "${entityLabel('segmentMap', map)}" drops ids still used by ${ITEM_KIND_LABEL[kind]} "${entityLabel(kind, entity)}": ${missing.join(', ')}`,
        });
      }
    }
  }

  return warnings;
}

/**
 * Apply a plan. Returns a new AppData passed through `loadAppData` once.
 * Does not call `migrateConfig`. Does not mutate `current` or `plan.source`.
 */
export function applyImportPlan(current: AppData, plan: ImportPlan): AppData {
  const next = cloneTop(current);
  const lookup = refLookupFrom(plan.source);
  const ruleAppends: any[] = [];
  let bindingsChanged = false;

  for (const entry of plan.entries) {
    if (
      entry.action === 'skip-identical'
      || entry.action === 'skip-keep-local'
      || entry.action === 'dep-reuse-existing'
    ) {
      continue;
    }
    const src = getEntity(plan.source, entry.kind, entry.id);
    if (!src) continue;
    let entity: any = rewriteRefs(entry.kind, src, plan.idMap, lookup);
    if (entry.action === 'duplicate') {
      entity = importedTitle(entry.kind, entity);
      entity.id = entry.newId;
    } else if (entry.kind === 'savedColor' && entry.action === 'overwrite' && entry.localId) {
      entity.id = entry.localId;
    }

    if (entry.kind === 'rule') {
      if (entry.action === 'overwrite') {
        entity.priority = localPriority(next, entry.localId || entry.id);
        replaceInList(next, 'rule', entry.localId || entry.id, entity);
      } else {
        entity.priority = entry.assignedPriority ?? entity.priority;
        ruleAppends.push(entity);
      }
      continue;
    }

    if (entry.kind === 'showBinding' && (entry.action === 'add' || entry.action === 'overwrite' || entry.action === 'duplicate' || entry.action === 'dep-add')) {
      bindingsChanged = true;
    }

    if (entry.action === 'overwrite') {
      replaceInList(next, entry.kind, entry.localId || entry.id, entity);
    } else {
      listRef(next, entry.kind).push(entity);
    }
  }

  ruleAppends.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  for (const rule of ruleAppends) listRef(next, 'rule').push(rule);

  const withSections = plan.sections.length
    ? applySections(next, plan.source, plan.sections, plan.idMap)
    : next;

  if (bindingsChanged) {
    const parkId = withSections.parks?.[0]?.id || '';
    withSections.showModeConfig = buildLegacyShowModeConfig(withSections.showBindings, parkId);
  }

  return loadAppData(withSections);
}

function deleteList(out: any, kind: ItemKind) {
  switch (kind) {
    case 'preset':
      delete out.presets;
      break;
    case 'zone':
      delete out.zones;
      break;
    case 'indoorZone':
      delete out.indoorZones;
      break;
    case 'park':
      delete out.parks;
      break;
    case 'showBinding':
      delete out.showBindings;
      break;
    case 'cue':
      delete out.cues;
      break;
    case 'savedColor':
      delete out.savedColors;
      break;
    case 'rule':
      if (out.mbMapping) delete out.mbMapping.rules;
      break;
    case 'segmentMap':
      if (out.mbMapping) delete out.mbMapping.segmentMaps;
      break;
    case 'timingModel':
      if (out.mbMapping) delete out.mbMapping.timingModels;
      break;
    default:
      break;
  }
}

/**
 * Normal-shaped config containing the selection plus its dependencies.
 * Unselected settings keys are omitted so a later selective import does not
 * offer blank defaults as if the file had authored them.
 */
export function exportSelection(incoming: AppData, selection: Selection): any {
  const base = makeBlankData();
  const host: AppData = {
    ...base,
    presets: [],
    zones: [],
    indoorZones: [],
    parks: [],
    showBindings: [],
    cues: [],
    savedColors: [],
    ftbPresetId: '',
    mbMapping: base.mbMapping
      ? {
          ...base.mbMapping,
          rules: [],
          segmentMaps: [],
          timingModels: [],
          defaultPresetId: '',
        }
      : base.mbMapping,
  };
  const plan = planImport(host, incoming, selection, { defaultConflict: 'duplicate' });
  const merged = applyImportPlan(host, plan);
  const out: any = structuredClone(merged);
  const sections = new Set(plan.sections);

  if (!sections.has('brightness')) delete out.brightnessConfig;
  if (!sections.has('colorCalibration')) delete out.colorCalibration;
  if (!sections.has('recall')) delete out.recallState;
  if (!sections.has('behavior')) {
    for (const field of BEHAVIOR_FIELDS) delete out[field];
  }
  if (!sections.has('showSettings')) delete out.showSettings;
  if (!sections.has('wandLab')) {
    delete out.wandLab;
    delete out.magicBands;
  }
  if (!sections.has('mbSettings')) {
    delete out.ftbPresetId;
    if (out.mbMapping) {
      delete out.mbMapping.defaultPresetId;
      delete out.mbMapping.colors;
      delete out.mbMapping.gradients;
      delete out.mbMapping.randomPool;
      delete out.mbMapping.paradeDetection;
    }
  }
  if (!sections.has('mbRegionalSegments') && out.mbMapping) delete out.mbMapping.segments;

  const keptTiming = new Set(
    plan.entries
      .filter((e) => e.kind === 'timingModel' && CHANGING.has(e.action))
      .map((e) => e.newId || e.id),
  );
  if (out.mbMapping?.timingModels) {
    out.mbMapping.timingModels = out.mbMapping.timingModels.filter((t: any) => keptTiming.has(t.id));
  }

  delete out.showInstanceOverrides;
  delete out.customPalettes;
  delete out.paletteSets;
  if (!out.showBindings?.length) delete out.showModeConfig;

  for (const kind of ITEM_KINDS) {
    if (!getEntities(out, kind).length) deleteList(out, kind);
  }

  out.version = out.version || '3.1';
  out.exportedAt = new Date().toISOString();
  return out;
}

export function countImport(plan: ImportPlan): { items: number; deps: number } {
  let items = 0;
  let deps = 0;
  for (const entry of plan.entries) {
    if (entry.action === 'dep-add' || (entry.action === 'overwrite' && entry.reason === 'dependency overwritten')) {
      deps += 1;
    } else if (entry.action === 'add' || entry.action === 'overwrite' || entry.action === 'duplicate') {
      items += 1;
    }
  }
  return { items, deps };
}
