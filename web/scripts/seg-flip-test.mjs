#!/usr/bin/env node
/**
 * Segment rev/mi override normalize, compact, replicate, and recall.
 * Usage: npm run test:seg-flip  (from web/)
 */
import {
  applySegmentOverrideToAll,
  compactSegmentOverrides,
  normalizeSegmentOverrides,
} from '../src/lib/ble/mbMapping.ts';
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

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall seg-flip tests passed');
