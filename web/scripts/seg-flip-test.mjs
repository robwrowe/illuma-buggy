#!/usr/bin/env node
/**
 * Segment rev/mi override normalize, compact, replicate, and recall.
 * Usage: npm run test:seg-flip  (from web/)
 */
import {
  applyRuleEffectLookToAll,
  applySegmentOverrideToAll,
  compactSegmentOverrides,
  globalLookUsesRuleEffect,
  normalizeMbRule,
  normalizeSegmentOverrides,
  resolveRuleSegmentSourceMode,
  segmentOverridesAreUniform,
} from '../src/lib/ble/mbMapping.ts';
import { buildDirectRuleWledPayload } from '../src/lib/ble/directWledFire.ts';
import { buildRecalledSegment } from '../src/lib/wled/capture.ts';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok  — ${msg}`);
  }
}

const normalized = normalizeSegmentOverrides({
  s1: {
    rev: { mode: 'custom', value: false },
    mi: { mode: 'stored' },
    fx: { mode: 'default' },
  },
});
assert(normalized.s1.rev.mode === 'custom' && normalized.s1.rev.value === false, 'custom rev:false is kept');
assert(normalized.s1.mi.mode === 'stored' && normalized.s1.mi.value === undefined, 'stored mi stays stored');

const compact = compactSegmentOverrides(normalized);
assert(compact.s1.rev === false, 'compact emits rev:false');
assert(compact.s1.mi === undefined, 'compact omits stored mi');
assert(compact.s1.fx === 'd', 'compact still emits default sentinel for fx');

const roundTrip = normalizeSegmentOverrides(compact);
assert(roundTrip.s1.rev.mode === 'custom' && roundTrip.s1.rev.value === false, 'bare rev:false normalizes back to custom false');
assert(roundTrip.s1.mi.mode === 'stored', 'omitted mi normalizes to stored');

const invalid = normalizeSegmentOverrides({
  s1: {
    rev: { mode: 'default' },
    mi: { mode: 'custom', value: 'yes' },
    fx: { mode: 'extract' },
  },
});
assert(invalid.s1.rev.mode === 'stored', 'rev default collapses to stored');
assert(invalid.s1.mi.mode === 'stored', 'rev/mi custom with a non-boolean collapses to stored');
assert(invalid.s1.fx.mode === 'extract', 'other props still accept extract');

const swatch = normalizeSegmentOverrides({
  s1: { rev: { mode: 'swatch', swatchId: 'abc' }, mi: { mode: 'custom', value: true } },
});
assert(swatch.s1.rev.mode === 'stored', 'rev swatch collapses to stored');
assert(swatch.s1.mi.mode === 'custom' && swatch.s1.mi.value === true, 'custom mi:true is kept');

const segments = [{ id: 'a' }, { id: 'b' }];
const existing = {
  a: { rev: { mode: 'custom', value: true }, mi: { mode: 'stored' } },
  b: { rev: { mode: 'custom', value: false }, mi: { mode: 'custom', value: true } },
};
const replicated = applySegmentOverrideToAll(
  segments,
  { fx: { mode: 'default' }, rev: { mode: 'custom', value: false }, mi: { mode: 'custom', value: false } },
  existing,
);
assert(replicated.a.fx.mode === 'default' && replicated.b.fx.mode === 'default', 'global fx is replicated');
assert(replicated.a.rev.mode === 'custom' && replicated.a.rev.value === true, 'segment A keeps its own rev');
assert(replicated.b.rev.mode === 'custom' && replicated.b.rev.value === false, 'segment B keeps rev false');
assert(replicated.b.mi.mode === 'custom' && replicated.b.mi.value === true, 'segment B keeps its own mi');
assert(replicated.a.mi.mode === 'stored', 'segment A mi stays stored');

const always = () => true;
const memory = { effect: true, palette: true, parameters: true, color: true, segments: true };
const seg = { id: 0, start: 0, stop: 10, rev: true, mi: false };
const forcedOff = buildRecalledSegment(
  seg, { on: true }, always, memory, 0,
  { rev: { mode: 'custom', value: false } },
  [],
  false,
);
assert(forcedOff.rev === false, 'recall applies custom rev false over a map that is on');
assert(forcedOff.mi === false, 'recall inherits mi when the override is absent');

const forcedOn = buildRecalledSegment(
  seg, { on: true }, always, memory, 0,
  { mi: { mode: 'custom', value: true }, rev: { mode: 'stored' } },
  [],
  false,
);
assert(forcedOn.rev === true, 'stored rev inherits the map value');
assert(forcedOn.mi === true, 'custom mi true forces mirror on');

const inherited = buildRecalledSegment(seg, { on: true }, always, memory, 0, {}, [], false);
assert(inherited.rev === true && inherited.mi === false, 'no override inherits both map flags');

assert(segmentOverridesAreUniform({}), 'empty overrides are uniform');
assert(
  segmentOverridesAreUniform({
    a: { fx: { mode: 'default' }, rev: { mode: 'custom', value: true } },
    b: { fx: { mode: 'default' }, rev: { mode: 'custom', value: false } },
  }),
  'matching looks stay uniform when rev differs',
);
assert(
  !segmentOverridesAreUniform({
    a: { ix: { mode: 'custom', value: 10 } },
    b: { ix: { mode: 'custom', value: 40 } },
  }),
  'different intensity is not uniform',
);
assert(resolveRuleSegmentSourceMode(undefined, {}) === 'global', 'legacy missing mode with empty overrides is global');
assert(
  resolveRuleSegmentSourceMode(undefined, {
    a: { sx: { mode: 'custom', value: 1 } },
    b: { sx: { mode: 'custom', value: 2 } },
  }) === 'perSegment',
  'legacy missing mode with differing looks stays per-segment',
);
assert(resolveRuleSegmentSourceMode('perSegment', {}) === 'perSegment', 'explicit per-segment is kept');

const lookSegs = [{ id: 'a' }, { id: 'b' }];
const bound = applyRuleEffectLookToAll(lookSegs, {
  a: { fx: { mode: 'custom', value: 3 }, rev: { mode: 'custom', value: true } },
  b: { rev: { mode: 'custom', value: false } },
});
assert(bound.a.fx.mode === 'default' && bound.b.fx.mode === 'default', 'rule effect look binds fx on every segment');
assert(bound.a.rev.value === true && bound.b.rev.value === false, 'rule effect look keeps per-segment rev');
assert(globalLookUsesRuleEffect(lookSegs, bound), 'template reports rule-effect look');

const inferred = normalizeMbRule({
  name: 'legacy',
  segmentOverrides: {
    a: { fx: { mode: 'stored' } },
    b: { fx: { mode: 'stored' } },
  },
});
assert(inferred.segmentSourceMode === 'global', 'normalizeMbRule opens uniform legacy rules as global');

const payloadMap = {
  id: 'map1',
  segments: [
    { id: 'a', wledSegId: 1, start: 0, stop: 10 },
    { id: 'b', wledSegId: 2, start: 10, stop: 20 },
  ],
};
const before = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'map1',
    effect: { enabled: true, fx: 12, pal: 4, sx: 20, ix: 30 },
    segmentOverrides: {
      a: { fx: { mode: 'default' }, sx: { mode: 'default' } },
      b: { fx: { mode: 'default' }, sx: { mode: 'default' } },
    },
  },
  segmentMaps: [payloadMap],
});
const after = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'map1',
    effect: { enabled: true, fx: 12, pal: 4, sx: 20, ix: 30 },
    segmentSourceMode: 'global',
    segmentOverrides: applyRuleEffectLookToAll(payloadMap.segments, {}),
  },
  segmentMaps: [payloadMap],
});
assert(JSON.stringify(before.seg) === JSON.stringify(after.seg), 'global rule-effect look payload matches per-segment defaults');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall seg-flip tests passed');
