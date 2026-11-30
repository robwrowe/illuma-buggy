#!/usr/bin/env node
/**
 * Selective config import + blank profile.
 * Usage: npm run test:config-import  (from web/)
 */
import { loadAppData, makeBlankData } from '../src/lib/config.ts';
import { DEFAULT_DATA } from '../src/lib/utils.ts';
import {
  computeClosure,
  emptyRefLookup,
  entityKey,
  offeredFromRaw,
  refsOf,
  rewriteRefs,
} from '../src/lib/configImport/catalog.ts';
import {
  applyImportPlan,
  exportSelection,
  planImport,
  stableStringify,
} from '../src/lib/configImport/plan.ts';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok  — ${msg}`);
  }
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function data(partial = {}) {
  const base = makeBlankData();
  const mb = partial.mbMapping ? { ...base.mbMapping, ...partial.mbMapping } : base.mbMapping;
  const { mbMapping: _drop, ...rest } = partial;
  return loadAppData({ ...base, ...rest, mbMapping: mb });
}

function preset(id, name, segmentMapId = '') {
  return {
    id,
    name,
    createdAt: 1,
    global: { on: true, sx: 128, ix: 128 },
    segmentMapId,
    segmentOverrides: {},
    segmentSourceMode: 'global',
  };
}

function segMap(id, name, segments) {
  return { id, name, ledmap: 0, segments };
}

function seg(id, presetId = '') {
  return { id, name: id, start: 0, stop: 10, presetId, rev: false, mi: false };
}

function rule(id, name, extra = {}) {
  return {
    id,
    name,
    enabled: true,
    priority: 0,
    presetId: '',
    segmentMapId: '',
    timing: { timingModelId: '' },
    extract: [],
    ...extra,
  };
}

function zone(id, name, presetId, parkId) {
  return { id, name, presetId, parkId, enabled: true, polygon: [{ lat: 1, lng: 2 }], tags: [] };
}

function park(id, name = id) {
  return { id, name, entityId: `${id}-ent`, timezone: 'America/New_York' };
}

function binding(id, extra = {}) {
  return {
    id,
    parkId: 'park1',
    entityId: `${id}-ent`,
    name: id,
    kind: 'parade',
    presets: { pre: '', post: '' },
    liveMode: 'ftb',
    livePresetId: '',
    scopeZoneId: null,
    ...extra,
  };
}

function cue(id, extra = {}) {
  return {
    id,
    parkId: 'park1',
    label: id,
    enabled: true,
    anchor: { type: 'show', bindingId: 'show1', point: 'start' },
    fromSec: 0,
    toSec: 30,
    conditions: [],
    priority: 0,
    action: { type: 'preset', presetId: 'p1' },
    onEnd: 'release',
    ...extra,
  };
}

function entry(plan, kind, id) {
  return plan.entries.find((e) => e.kind === kind && e.id === id);
}

function action(plan, kind, id) {
  return entry(plan, kind, id)?.action;
}

const sel = (items, sections = []) => ({ items, sections });

// --- closure: one rule pulls preset, map, timing model ---
{
  const incoming = data({
    presets: [preset('p1', 'Look', 'm1'), preset('p2', 'Other')],
    mbMapping: {
      rules: [rule('r1', 'Rule', { presetId: 'p1', segmentMapId: 'm1', timing: { timingModelId: 'tm1' } })],
      segmentMaps: [segMap('m1', 'Map', [seg('s1', 'p2')])],
      timingModels: [{ id: 'tm1', name: 'Timing' }],
    },
  });
  const current = makeBlankData();
  const plan = planImport(current, incoming, sel([entityKey('rule', 'r1')]), { defaultConflict: 'duplicate' });
  assert(action(plan, 'rule', 'r1') === 'add', 'picked rule is added');
  assert(action(plan, 'preset', 'p1') === 'dep-add', 'rule preset is dep-add');
  assert(action(plan, 'segmentMap', 'm1') === 'dep-add', 'rule segment map is dep-add');
  assert(action(plan, 'timingModel', 'tm1') === 'dep-add', 'rule timing model is dep-add');
  assert(action(plan, 'preset', 'p2') === 'dep-add', 'map segment preset is pulled transitively');
  const result = applyImportPlan(current, plan);
  assert(result.mbMapping.rules.some((r) => r.id === 'r1'), 'result contains the rule');

  const again = planImport(result, incoming, sel([entityKey('rule', 'r1')]));
  assert(action(again, 'rule', 'r1') === 'skip-identical', 'second pick of the same rule is skip-identical');
}

// --- map already local: reuse, and warn when segment ids differ ---
{
  const current = data({
    mbMapping: { segmentMaps: [segMap('m1', 'Local map', [seg('local-seg')])] },
  });
  const incomingSame = data({
    mbMapping: {
      rules: [rule('r1', 'Rule', { segmentMapId: 'm1' })],
      segmentMaps: [segMap('m1', 'Local map', [seg('local-seg')])],
    },
  });
  const before = stableStringify(current.mbMapping.segmentMaps[0]);
  const plan = planImport(current, incomingSame, sel([entityKey('rule', 'r1')]));
  assert(action(plan, 'segmentMap', 'm1') === 'dep-reuse-existing', 'existing segment map is reused');
  const result = applyImportPlan(current, plan);
  const after = result.mbMapping.segmentMaps.find((m) => m.id === 'm1');
  assert(stableStringify(after) === before, 'reused segment map is unchanged');

  const incomingDiff = data({
    mbMapping: {
      rules: [rule('r2', 'Other', {
        segmentMapId: 'm1',
        segmentOverrides: { 'file-seg': { fx: { mode: 'stored' } } },
        extract: [{ targets: [{ kind: 'segmentColor', segmentId: 'file-seg', colorSlot: 0 }] }],
      })],
      segmentMaps: [segMap('m1', 'File map', [seg('file-seg')])],
    },
  });
  const diffPlan = planImport(current, incomingDiff, sel([entityKey('rule', 'r2')]));
  assert(action(diffPlan, 'segmentMap', 'm1') === 'dep-reuse-existing', 'different local map is still reused');
  assert(
    diffPlan.warnings.some((w) => w.missingSegmentIds?.includes('file-seg')),
    'missing segment id is warned when the local map shape differs',
  );
}

// --- zone pulls preset, that preset's map, the map's segment preset, and the park ---
{
  const incoming = data({
    presets: [preset('p1', 'Look', 'm1'), preset('p2', 'Seg look')],
    parks: [park('park1')],
    zones: [zone('z1', 'Gate', 'p1', 'park1')],
    mbMapping: { segmentMaps: [segMap('m1', 'Map', [seg('s1', 'p2')])] },
  });
  const closure = computeClosure(incoming, sel([entityKey('zone', 'z1')]));
  for (const key of ['preset:p1', 'segmentMap:m1', 'preset:p2', 'park:park1']) {
    assert(closure.required.has(key), `zone closure includes ${key}`);
  }
  const plan = planImport(makeBlankData(), incoming, sel([entityKey('zone', 'z1')]));
  assert(action(plan, 'zone', 'z1') === 'add', 'zone itself is added');
  assert(action(plan, 'park', 'park1') === 'dep-add', 'zone park is dep-add');
}

// --- cue pulls show, park, presets, zone ---
{
  const incoming = data({
    presets: [preset('p1', 'Pre'), preset('pLive', 'Live'), preset('pPost', 'Post')],
    parks: [park('park1')],
    zones: [zone('z1', 'Gate', 'p1', 'park1')],
    showBindings: [binding('show1', {
      presets: { pre: 'p1', post: 'pPost' },
      liveMode: 'preset',
      livePresetId: 'pLive',
      scopeZoneId: 'z1',
    })],
    cues: [cue('c1', {
      conditions: [
        { type: 'zone', zoneIds: ['z1'], match: 'inside' },
        { type: 'showPresent', bindingId: 'show1', present: true },
      ],
    })],
  });
  const closure = computeClosure(incoming, sel([entityKey('cue', 'c1')]));
  for (const key of ['showBinding:show1', 'park:park1', 'preset:p1', 'preset:pLive', 'preset:pPost', 'zone:z1']) {
    assert(closure.required.has(key), `cue closure includes ${key}`);
  }
}

// --- cycle terminates ---
{
  const incoming = data({
    presets: [preset('pA', 'Loop', 'm1')],
    mbMapping: { segmentMaps: [segMap('m1', 'Loop map', [seg('s1', 'pA')])] },
  });
  const closure = computeClosure(incoming, sel([entityKey('preset', 'pA')]));
  assert(closure.required.has('segmentMap:m1'), 'cycle still records the map');
  assert(!closure.required.has('preset:pA'), 'explicit preset is not listed as its own dependency');
  assert(closure.dangling.length === 0, 'cycle produces no dangling refs');
}

// --- duplicate rewrites refs inside imported entities only; segment ids stay ---
{
  const current = data({
    presets: [preset('p1', 'Local', 'm1')],
    zones: [zone('zLocal', 'Stay', 'p1', 'park1')],
    parks: [park('park1', 'Local park')],
    mbMapping: {
      rules: [rule('rLocal', 'Stay rule', { presetId: 'p1', segmentMapId: 'm1', priority: 0 })],
      segmentMaps: [segMap('m1', 'Local map', [seg('s-keep', 'p1')])],
    },
    ftbPresetId: 'p1',
  });
  const incoming = data({
    presets: [preset('p1', 'File', 'm1')],
    zones: [zone('zNew', 'Imported zone', 'p1', 'park1')],
    parks: [park('park1', 'File park')],
    showBindings: [binding('showNew', { presets: { pre: 'p1', post: 'p1' }, parkId: 'park1' })],
    cues: [cue('cNew', { action: { type: 'preset', presetId: 'p1' }, parkId: 'park1', anchor: { type: 'clock', time: '20:00' } })],
    mbMapping: {
      rules: [rule('rNew', 'Imported rule', { presetId: 'p1', segmentMapId: 'm1', priority: 4 })],
      segmentMaps: [segMap('m1', 'File map', [seg('s-keep', 'p1')])],
      defaultPresetId: 'p1',
    },
    ftbPresetId: 'p1',
  });
  const localRule = stableStringify(current.mbMapping.rules[0]);
  const localZone = stableStringify(current.zones[0]);
  const plan = planImport(
    current,
    incoming,
    sel(
      ['preset:p1', 'segmentMap:m1', 'zone:zNew', 'park:park1', 'showBinding:showNew', 'cue:cNew', 'rule:rNew'],
      ['mbSettings'],
    ),
    { defaultConflict: 'duplicate' },
  );
  assert(action(plan, 'preset', 'p1') === 'duplicate', 'conflicting preset is duplicated');
  assert(action(plan, 'segmentMap', 'm1') === 'duplicate', 'conflicting segment map is duplicated');
  const result = applyImportPlan(current, plan);
  const newPresetId = entry(plan, 'preset', 'p1').newId;
  const newMapId = entry(plan, 'segmentMap', 'm1').newId;
  const importedRule = result.mbMapping.rules.find((r) => r.id === 'rNew');
  const importedZone = result.zones.find((z) => z.id === 'zNew');
  const importedShow = result.showBindings.find((b) => b.id === 'showNew');
  const importedCue = result.cues.find((c) => c.id === 'cNew');
  const importedMap = result.mbMapping.segmentMaps.find((m) => m.id === newMapId);
  assert(importedRule?.presetId === newPresetId, 'imported rule preset id is rewritten');
  assert(importedRule?.segmentMapId === newMapId, 'imported rule segment map id is rewritten');
  assert(importedZone?.presetId === newPresetId, 'imported zone preset id is rewritten');
  assert(importedShow?.presets?.pre === newPresetId, 'imported show preset id is rewritten');
  assert(importedCue?.action?.presetId === newPresetId, 'imported cue preset id is rewritten');
  assert(result.mbMapping.defaultPresetId === newPresetId, 'imported defaultPresetId is rewritten');
  assert(result.ftbPresetId === newPresetId, 'imported ftbPresetId is rewritten');
  assert(result.presets.find((p) => p.id === 'p1')?.name === 'Local', 'local preset is unchanged');
  assert(stableStringify(result.mbMapping.rules.find((r) => r.id === 'rLocal')) === localRule, 'local rule is unchanged');
  assert(stableStringify(result.zones.find((z) => z.id === 'zLocal')) === localZone, 'local zone is unchanged');
  assert(importedMap?.segments?.map((s) => s.id).join() === 's-keep', 'duplicated map keeps inner segment ids');
  assert(result.presets.find((p) => p.id === newPresetId)?.name?.includes('(imported)'), 'duplicate preset name is suffixed');
}

// --- overwrite keeps array position and the local rule priority ---
{
  const current = data({
    mbMapping: {
      rules: [
        rule('r1', 'Local', { priority: 0 }),
        rule('r2', 'Other', { priority: 10 }),
      ],
    },
  });
  const incoming = data({
    mbMapping: { rules: [rule('r1', 'File', { priority: 99 })] },
  });
  const plan = planImport(current, incoming, sel(['rule:r1']), { defaultConflict: 'overwrite' });
  assert(action(plan, 'rule', 'r1') === 'overwrite', 'explicit conflict overwrites');
  const result = applyImportPlan(current, plan);
  assert(result.mbMapping.rules[0].id === 'r1', 'overwritten rule stays at the same index');
  assert(result.mbMapping.rules[0].priority === 0, 'overwrite keeps the local rule priority');
  assert(result.mbMapping.rules[0].name === 'File', 'overwrite takes the file name');
  assert(result.mbMapping.rules[1].id === 'r2' && result.mbMapping.rules[1].priority === 10, 'neighbor rule stays put');
}

// --- imported rule priorities append after the current max, incoming order preserved ---
{
  const current = data({
    mbMapping: {
      rules: [
        rule('a', 'A', { priority: 0 }),
        rule('b', 'B', { priority: 10 }),
      ],
    },
  });
  const incoming = data({
    mbMapping: {
      rules: [
        rule('hi', 'Hi', { priority: 5 }),
        rule('lo', 'Lo', { priority: 1 }),
      ],
    },
  });
  const plan = planImport(current, incoming, sel(['rule:hi', 'rule:lo']));
  const result = applyImportPlan(current, plan);
  const ids = result.mbMapping.rules.map((r) => r.id);
  assert(ids.join() === 'a,b,lo,hi', 'appended rules follow incoming priority, after current rules');
  const lo = result.mbMapping.rules.find((r) => r.id === 'lo');
  const hi = result.mbMapping.rules.find((r) => r.id === 'hi');
  assert(lo.priority === 20 && hi.priority === 30, 'appended priorities are max+10 then max+20');
  assert(
    plan.warnings.some((w) => w.message.includes('appended at the end')),
    'priority warning mentions the priority drawer path',
  );
}

// --- edge table: rewriteRefs covers every refsOf edge ---
{
  const lookup = {
    zoneIds: new Set(['zone-1']),
    indoorZoneIds: new Set(['in-1']),
  };
  const cases = [
    {
      kind: 'preset',
      entity: { id: 'p', segmentMapId: 'map-1' },
      expected: [['segmentMap', 'map-1']],
    },
    {
      kind: 'preset',
      entity: { id: 'p', segmentMapId: '' },
      expected: [],
    },
    {
      kind: 'preset',
      entity: { id: 'p', segmentMapId: '__custom__' },
      expected: [],
    },
    {
      kind: 'zone',
      entity: { id: 'z', presetId: 'p-1', parkId: 'park-1' },
      expected: [['preset', 'p-1'], ['park', 'park-1']],
    },
    {
      kind: 'indoorZone',
      entity: { id: 'iz', presetId: 'p-1', parkId: 'park-1' },
      expected: [['preset', 'p-1'], ['park', 'park-1']],
    },
    {
      kind: 'showBinding',
      entity: {
        id: 'b',
        parkId: 'park-1',
        presets: { pre: 'pre-1', post: 'post-1' },
        livePresetId: 'live-1',
        scopeZoneId: 'zone-1',
      },
      expected: [
        ['park', 'park-1'],
        ['preset', 'pre-1'],
        ['preset', 'post-1'],
        ['preset', 'live-1'],
        ['zone', 'zone-1'],
      ],
    },
    {
      kind: 'showBinding',
      entity: { id: 'b2', parkId: 'park-1', presets: { pre: '', post: '' }, scopeZoneId: 'in-1' },
      lookup: { zoneIds: new Set(), indoorZoneIds: new Set(['in-1']) },
      expected: [['park', 'park-1'], ['indoorZone', 'in-1']],
    },
    {
      kind: 'cue',
      entity: {
        id: 'c',
        parkId: 'park-1',
        anchor: { type: 'show', bindingId: 'show-1', point: 'start' },
        conditions: [
          { type: 'zone', zoneIds: ['zone-1', 'in-1'], match: 'inside' },
          { type: 'showPresent', bindingId: 'show-2', present: true },
        ],
        action: { type: 'preset', presetId: 'p-1' },
      },
      expected: [
        ['park', 'park-1'],
        ['showBinding', 'show-1'],
        ['zone', 'zone-1'],
        ['indoorZone', 'in-1'],
        ['showBinding', 'show-2'],
        ['preset', 'p-1'],
      ],
    },
    {
      kind: 'rule',
      entity: { id: 'r', presetId: 'p-1', segmentMapId: 'map-1', timing: { timingModelId: 'tm-1' } },
      expected: [['preset', 'p-1'], ['segmentMap', 'map-1'], ['timingModel', 'tm-1']],
    },
    {
      kind: 'segmentMap',
      entity: { id: 'm', segments: [{ id: 's1', presetId: 'p-1' }, { id: 's2', presetId: '' }] },
      expected: [['preset', 'p-1']],
    },
    {
      kind: 'mbSettings',
      entity: { defaultPresetId: 'p-1', ftbPresetId: 'p-2' },
      expected: [['preset', 'p-1'], ['preset', 'p-2']],
    },
  ];

  for (const c of cases) {
    const look = c.lookup || lookup;
    const refs = refsOf(c.kind, c.entity, look);
    assert(refs.length === c.expected.length, `${c.kind} exposes ${c.expected.length} refs (got ${refs.length})`);
    for (const [kind, id] of c.expected) {
      assert(refs.some((r) => r.kind === kind && r.id === id), `${c.kind} refs ${kind}:${id}`);
    }
    const idMap = {};
    for (const ref of refs) {
      idMap[ref.kind] = idMap[ref.kind] || {};
      idMap[ref.kind][ref.id] = `new-${ref.id}`;
    }
    const beforeEntity = stableStringify(c.entity);
    const rewritten = rewriteRefs(c.kind, c.entity, idMap, look);
    assert(rewritten !== c.entity, `${c.kind} rewrite returns a new object`);
    const movedLookup = {
      zoneIds: new Set([...look.zoneIds].map((id) => idMap.zone?.[id] || id)),
      indoorZoneIds: new Set([...look.indoorZoneIds].map((id) => idMap.indoorZone?.[id] || id)),
    };
    const after = refsOf(c.kind, rewritten, movedLookup);
    for (const ref of after) {
      assert(String(ref.id).startsWith('new-'), `${c.kind} rewritten ${ref.kind}:${ref.id}`);
    }
    assert(stableStringify(c.entity) === beforeEntity, `${c.kind} source object stays intact`);
  }

  for (const kind of ['timingModel', 'park', 'savedColor']) {
    assert(refsOf(kind, { id: 'x', name: 'n' }, emptyRefLookup()).length === 0, `${kind} has no outgoing refs`);
  }
}

// --- section-only import leaves every other key alone ---
{
  const current = data({
    presets: [preset('p1', 'Keep')],
    zones: [zone('z1', 'Keep', 'p1', '')],
    brightnessConfig: { daytime: 200, nighttime: 80, indoor: 120, transitionMinutes: 30, solarThresholdDeg: 6 },
  });
  const incoming = data({
    presets: [preset('p9', 'Ignore')],
    zones: [],
    brightnessConfig: { daytime: 10, nighttime: 10, indoor: 10, transitionMinutes: 5, solarThresholdDeg: 1 },
  });
  const plan = planImport(current, incoming, sel([], ['brightness']));
  const result = applyImportPlan(current, plan);
  assert(result.brightnessConfig.daytime === 10, 'brightness section is replaced');
  const { brightnessConfig: _a, ...restResult } = result;
  const { brightnessConfig: _b, ...restCurrent } = current;
  assert(stableStringify(restResult) === stableStringify(restCurrent), 'brightness-only import leaves other keys unchanged');
}

// --- partial file does not offer sections it did not contain ---
{
  const raw = { version: '2.0', presets: [{ id: 'p', name: 'P' }], brightnessConfig: { daytime: 1 } };
  const offered = offeredFromRaw(raw);
  assert(!offered.kinds.includes('cue'), 'file without cues does not offer cues');
  assert(!offered.kinds.includes('rule'), 'file without mbMapping does not offer rules');
  assert(offered.sections.includes('brightness'), 'brightness key is offered');
  assert(!offered.sections.includes('wandLab'), 'absent wandLab is not offered');
  assert(!offered.sections.includes('recall'), 'absent recall is not offered');
}

// --- inputs are not mutated ---
{
  const current = deepFreeze(data({ presets: [preset('p1', 'Local')] }));
  const incoming = deepFreeze(data({
    presets: [preset('p1', 'File', 'm1'), preset('p2', 'Dep')],
    mbMapping: {
      rules: [rule('r1', 'R', { presetId: 'p1', segmentMapId: 'm1' })],
      segmentMaps: [segMap('m1', 'M', [seg('s1', 'p2')])],
    },
  }));
  const beforeCurrent = stableStringify(current);
  const beforeIncoming = stableStringify(incoming);
  let threw = false;
  try {
    const plan = planImport(current, incoming, sel(['rule:r1', 'preset:p1']), { defaultConflict: 'duplicate' });
    applyImportPlan(current, plan);
  } catch (err) {
    threw = true;
    console.error(err);
  }
  assert(!threw, 'frozen inputs survive plan + apply');
  assert(stableStringify(current) === beforeCurrent, 'current JSON is unchanged');
  assert(stableStringify(incoming) === beforeIncoming, 'incoming JSON is unchanged');
  assert(!Object.isFrozen(DEFAULT_DATA), 'DEFAULT_DATA itself was not frozen');
  assert(!Object.isFrozen(DEFAULT_DATA.brightnessConfig), 'DEFAULT_DATA.brightnessConfig was not frozen');
}

// --- dangling preset id is warned and the rule is still imported ---
{
  const incoming = data({
    mbMapping: { rules: [rule('r1', 'Dangle', { presetId: 'missing' })] },
  });
  const plan = planImport(makeBlankData(), incoming, sel(['rule:r1']));
  assert(action(plan, 'rule', 'r1') === 'add', 'rule with a dangling preset is still added');
  assert(plan.warnings.some((w) => w.code === 'dangling' && w.message.includes('missing')), 'dangling preset is warned');
  const result = applyImportPlan(makeBlankData(), plan);
  assert(result.mbMapping.rules.find((r) => r.id === 'r1')?.presetId === 'missing', 'dangling preset id is left untouched');
}

// --- palette warning when a mapped rule is imported without mb settings ---
{
  const current = makeBlankData();
  const incoming = data({
    mbMapping: {
      colors: current.mbMapping.colors.map((hex, i) => (i === 0 ? '#010101' : hex)),
      rules: [rule('r1', 'Palette rule', {
        extract: [{ name: 'c', source: 'payloadBits', paletteMap: true, targets: [{ kind: 'maskColor', mask: 'all' }] }],
      })],
    },
  });
  const plan = planImport(current, incoming, sel(['rule:r1']));
  assert(
    plan.warnings.some((w) => w.message.includes('32-color palette')),
    'palette mismatch is warned when mb settings stay local',
  );
}

// --- blank profile ---
{
  const blank = makeBlankData();
  assert(blank.presets.length === 0, 'blank has no presets');
  assert(blank.zones.length === 0 && blank.indoorZones.length === 0, 'blank has no zones');
  assert(blank.parks.length === 0, 'blank has no parks');
  assert(blank.showBindings.length === 0 && blank.cues.length === 0, 'blank has no shows or cues');
  assert(blank.mbMapping.rules.length === 0, 'blank has no rules');
  assert(blank.mbMapping.segmentMaps.length === 0, 'blank has no segment maps');
  assert(blank.mbMapping.timingModels.length > 0, 'blank keeps default timing models');
  const daytime = DEFAULT_DATA.brightnessConfig.daytime;
  blank.brightnessConfig.daytime = 1;
  blank.mbMapping.timingModels[0].name = 'mutated';
  blank.presets.push({ id: 'x' });
  assert(DEFAULT_DATA.brightnessConfig.daytime === daytime, 'mutating blank brightness does not change DEFAULT_DATA');
  assert(DEFAULT_DATA.presets.length === 0, 'mutating blank presets does not change DEFAULT_DATA');
  const again = makeBlankData();
  assert(again.mbMapping.timingModels[0].name !== 'mutated', 'a new blank does not see the previous mutation');

  const source = data({
    presets: [preset('p1', 'Gone')],
    brightnessConfig: { daytime: 42, nighttime: 7, indoor: 8, transitionMinutes: 9, solarThresholdDeg: 3 },
    savedColors: [{ id: 'c1', name: 'Red', hex: '#ff0000', tags: ['Warm'] }],
  });
  const kept = makeBlankData({ source, keepSections: ['brightness'], keepSavedColors: true });
  assert(kept.brightnessConfig.daytime === 42, 'kept brightness is copied');
  assert(kept.presets.length === 0, 'kept brightness does not copy presets');
  assert(kept.savedColors.length === 1 && kept.savedColors[0].hex === '#ff0000', 'saved colors can be kept');
  assert(source.brightnessConfig.daytime === 42, 'source brightness survives makeBlankData');
}

// --- export selection keeps the rule and its dependencies only ---
{
  const incoming = data({
    presets: [preset('p1', 'Look', 'm1'), preset('pUnused', 'No')],
    zones: [zone('z1', 'Skip', '', '')],
    mbMapping: {
      rules: [rule('r1', 'Keep', { presetId: 'p1', segmentMapId: 'm1', timing: { timingModelId: 'tm1' } })],
      segmentMaps: [segMap('m1', 'Map', [seg('s1')])],
      timingModels: [{ id: 'tm1', name: 'Timing' }],
    },
  });
  const exported = exportSelection(incoming, sel(['rule:r1']));
  assert(exported.mbMapping.rules.some((r) => r.id === 'r1'), 'export contains the rule');
  assert(exported.presets.some((p) => p.id === 'p1'), 'export contains the rule preset');
  assert(exported.mbMapping.segmentMaps.some((m) => m.id === 'm1'), 'export contains the segment map');
  assert(!exported.presets.some((p) => p.id === 'pUnused'), 'export omits an unreferenced preset');
  assert(!exported.zones, 'export omits the zones key when none were selected');
  const reloaded = loadAppData(exported);
  assert(reloaded.mbMapping.rules.some((r) => r.id === 'r1'), 'exported file loads');
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall config-import tests passed');
