#!/usr/bin/env node
/**
 * Direct WLED fire payload: effect + chosen extract values, no rule lifecycle.
 * Usage: npm run test:direct-wled  (from web/)
 */
import { STRIP_LED_COUNT } from '../src/lib/ble/mbConstants.ts';
import {
  buildDirectRuleWledPayload,
  defaultExtractChoice,
  defaultFireColor,
  directFireChoicesForRule,
  extractFireControls,
  saveDirectFireChoice,
  WLED_PAL_COLORS_ONLY,
} from '../src/lib/ble/directWledFire.ts';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok  — ${msg}`);
  }
}

function activeSegs(payload) {
  return (payload.seg || []).filter((s) => Number(s.stop) > Number(s.start ?? 0));
}

const map = {
  id: 'map1',
  ledmap: 2,
  segments: [
    {
      id: 'a',
      wledSegId: 1,
      start: 0,
      stop: 10,
      maskAssignment: 'all',
      fx: 0,
      sx: 10,
      colors: ['#111111'],
    },
    {
      id: 'b',
      wledSegId: 2,
      start: 10,
      stop: 20,
      maskAssignment: 'center',
      fx: 3,
    },
  ],
};

const colorExtract = {
  name: 'zone',
  source: 'payloadBits',
  paletteMap: true,
  targets: [{ kind: 'maskColor', mask: 'all' }],
};
const speedExtract = {
  name: 'speed',
  source: 'timingFlashRate',
  targets: [{ kind: 'segmentField', segmentId: 'b', field: 'sx' }],
};
const ignoreExtract = {
  name: 'skip',
  source: 'payloadBits',
  targets: [{ kind: 'ignore' }],
};
const optionExtract = {
  name: 'opt',
  source: 'payloadBits',
  targets: [{ kind: 'segmentField', segmentId: 'a', field: 'o1' }],
};

assert(extractFireControls(colorExtract)?.wantsColor === true, 'palette color target wants a color');
assert(extractFireControls(speedExtract)?.wantsNumber === true, 'segment field wants a number');
assert(extractFireControls(optionExtract)?.boolOnly === true, 'o1 target is a boolean stand-in');
assert(extractFireControls(ignoreExtract) === null, 'ignore extract has no fire inputs');
assert(defaultExtractChoice(colorExtract).color === '#ff0000', 'a single color stand-in defaults to red');
assert(defaultFireColor(0, 2) === '#ff0000' && defaultFireColor(1, 2) === '#00ff00', 'two colors default to red and green');
assert(
  [0, 1, 2, 3].map((i) => defaultFireColor(i, 4)).join(',') === '#ff0000,#00ff00,#0000ff,#ffff00',
  'four colors default to red, green, blue, yellow',
);
assert(
  [0, 1, 2, 3, 4].map((i) => defaultFireColor(i, 5)).join(',') === '#ff0000,#00ff00,#0000ff,#ffff00,#00ffff',
  'five colors default to red, green, blue, yellow, cyan',
);
assert(
  defaultExtractChoice({ ...colorExtract, source: 'fixedColor', value: '#112233' }, 2, 5).color === '#112233',
  'fixed color stand-in starts from the authored hex',
);
assert(defaultExtractChoice(speedExtract).number === 128, 'numeric stand-in defaults to 128');

const effectRule = {
  id: 'r-effect',
  effect: { enabled: true, fx: 7, pal: 3, sx: 9, ix: 8 },
  startTransition: { type: 'swipeRight', timeMs: 900 },
  stopTransition: { type: 'fade', timeMs: 400 },
  timing: { enabled: true, cooldownSec: 5 },
  extract: [],
};
const effectPayload = buildDirectRuleWledPayload({ rule: effectRule });
const effectSeg = activeSegs(effectPayload);
assert(effectSeg.length === 1 && effectSeg[0].fx === 7 && effectSeg[0].pal === 3, 'effect-only rule sends fx and pal');
assert(effectSeg[0].sx === 9 && effectSeg[0].ix === 8, 'effect-only rule sends speed and intensity');
assert(effectSeg[0].start === 0 && effectSeg[0].stop === STRIP_LED_COUNT, 'effect-only rule covers the strip');
assert(effectPayload.transition === 0, 'direct fire snaps (transition 0)');
assert(effectPayload.bri === undefined && effectPayload.bs === undefined, 'direct fire omits brightness and blend style');
assert(effectPayload.on === true, 'direct fire turns the strip on');
assert(
  (effectPayload.seg || []).some((s) => s.id === 3 && s.stop === 0),
  'unused segment ids are cleared',
);
assert(!JSON.stringify(effectPayload).includes('cooldown'), 'timing lifecycle is not part of the payload');

const mapped = buildDirectRuleWledPayload({
  rule: {
    id: 'r-map',
    segmentMapId: 'map1',
    effect: { enabled: true, fx: 12, pal: 4, sx: 128, ix: 40 },
    segmentOverrides: {
      b: { fx: { mode: 'default' }, sx: { mode: 'custom', value: 15 } },
    },
    extract: [colorExtract, speedExtract, ignoreExtract],
    timing: { enabled: true },
    startTransition: { type: 'fade', timeMs: 1200 },
  },
  segmentMaps: [map],
  choices: {
    0: { color: '#ff0000' },
    1: { number: 300 },
  },
});
const segA = activeSegs(mapped).find((s) => s.id === 1);
const segB = activeSegs(mapped).find((s) => s.id === 2);
assert(segA && segA.col?.[0]?.join(',') === '255,0,0', 'mask color uses the chosen RGB');
assert(segA.pal === 4, 'an existing palette stays in place when the color is written');
assert(segA.sx === 10, 'map speed stays when that extract does not target it');
assert(!segB.col, 'other mask does not receive the color');
assert(segB.fx === 12, 'default segment source uses rule.effect fx');
assert(segB.sx === 255, 'chosen param is clamped to 255 and wins over the override');
assert(segB.ix === 40, 'rule effect intensity fills a segment that has none stored');
assert(mapped.ledmap === 2, 'rule segment map ledmap is sent');
assert(mapped.transition === 0, 'mapped rule also snaps');

const colorsOnly = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'map1',
    effect: { enabled: true, fx: 0, pal: -1, sx: 128, ix: 128 },
    extract: [colorExtract],
  },
  segmentMaps: [map],
  choices: { 0: { color: '#00ff00' } },
});
const colorsOnlySeg = activeSegs(colorsOnly).find((s) => s.id === 1);
assert(
  colorsOnlySeg?.pal === WLED_PAL_COLORS_ONLY && colorsOnlySeg?.col?.[0]?.join(',') === '0,255,0',
  'with no palette set, a color extract selects Colors Only',
);

const preset = {
  id: 'p1',
  segmentSourceMode: 'global',
  global: { on: true, fx: 4, pal: 2, sx: 20, ix: 30, transition: 15, bri: 80 },
};
const fromPreset = buildDirectRuleWledPayload({
  rule: {
    id: 'r-preset',
    presetId: 'p1',
    effect: { enabled: true, fx: 99, sx: 1, ix: 1 },
    timing: { enabled: true, cooldownSec: 9 },
    startTransition: { type: 'instant', timeMs: 0 },
  },
  presets: [preset],
});
const presetSeg = activeSegs(fromPreset)[0];
assert(presetSeg?.fx === 4 && presetSeg?.pal === 2, 'preset look is what gets sent');
assert(presetSeg?.start === 0 && presetSeg?.stop === STRIP_LED_COUNT, 'map-less preset is given the full strip');
assert(fromPreset.transition === 0 && fromPreset.bri === undefined, 'preset transition and brightness are not forwarded');

const fiveMap = {
  id: 'map5',
  segments: [0, 1, 2, 3, 4].map((i) => ({
    id: `s${i}`,
    wledSegId: i,
    start: i * 10,
    stop: i * 10 + 10,
    fx: 0,
  })),
};
const fivePayload = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'map5',
    effect: { enabled: true, fx: 0, pal: -1 },
    extract: [0, 1, 2, 3, 4].map((i) => ({
      name: `col-${i}`,
      source: 'payloadBits',
      targets: [{ kind: 'segmentColor', segmentId: `s${i}`, colorSlot: 0 }],
    })),
  },
  segmentMaps: [fiveMap],
});
const fiveColors = [0, 1, 2, 3, 4].map((i) => {
  const seg = activeSegs(fivePayload).find((s) => s.id === i);
  return (seg?.col?.[0] || []).join(',');
});
assert(
  fiveColors.join('|') === '255,0,0|0,255,0|0,0,255|255,255,0|0,255,255',
  'five color extracts fire as red, green, blue, yellow, cyan',
);

const spaced = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'map1',
    effect: { enabled: true, fx: 0, pal: -1 },
    extract: [
      colorExtract,
      speedExtract,
      { ...colorExtract, name: 'zone2', targets: [{ kind: 'maskColor', mask: 'center' }] },
    ],
  },
  segmentMaps: [map],
});
const spacedAll = activeSegs(spaced).find((s) => s.id === 1);
const spacedCenter = activeSegs(spaced).find((s) => s.id === 2);
assert(spacedAll?.col?.[0]?.join(',') === '255,0,0', 'first color extract stays red when a parameter sits between colors');
assert(spacedCenter?.col?.[0]?.join(',') === '0,255,0', 'second color extract is green, not the third palette slot');

const slotMap = {
  ...map,
  segments: map.segments.map((s) => ({ ...s, maskAssignment: 'all' })),
};
const slotFire = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'map1',
    extract: [{
      ...colorExtract,
      name: 'slot1',
      targets: [{ kind: 'maskColor', mask: 'all', colorSlot: 1 }],
    }],
  },
  segmentMaps: [slotMap],
  choices: { 0: { color: '#0000ff' } },
});
const slotSeg = activeSegs(slotFire).find((s) => s.id === 1);
assert(slotSeg?.col?.[1]?.join(',') === '0,0,255', 'mask color can write color slot 1');
assert(slotSeg?.col?.[0]?.join(',') === '17,17,17', 'mask color slot 1 leaves the stored slot 0 color');

const memoryStore = {};
globalThis.localStorage = {
  getItem: (key) => (Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null),
  setItem: (key, value) => {
    memoryStore[key] = String(value);
  },
};
const rememberedRule = {
  id: 'rule-keep',
  extract: [colorExtract, speedExtract],
};
saveDirectFireChoice(rememberedRule, 0, { color: '#ff3856' });
saveDirectFireChoice(rememberedRule, 1, { number: 40 });
const restored = directFireChoicesForRule(rememberedRule);
assert(restored[0]?.color === '#ff3856', 'color stand-in is restored for the same extract');
assert(restored[1]?.number === 40, 'parameter stand-in is restored for the same extract');
const renamed = {
  ...rememberedRule,
  extract: [{ ...colorExtract, name: 'other' }, speedExtract],
};
assert(
  directFireChoicesForRule(renamed)[0] === undefined,
  'a saved color is not applied after the extract identity changes',
);
assert(directFireChoicesForRule(renamed)[1]?.number === 40, 'the other extract keeps its saved number');

const mbMap = {
  id: 'all',
  ledmap: 0,
  segments: [{
    id: 'seg-all',
    wledSegId: 0,
    start: 0,
    stop: 10,
    fx: 0,
    pal: 5,
    colors: ['#000000', '#000000', '#000000'],
  }],
};
const mbPayload = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'all',
    effect: { enabled: true, fx: -1, pal: -1, mbFxOffset: 0, mbPalette: true, sx: 32, ix: 127 },
    extract: [
      { name: 'mb0', source: 'payloadBits', targets: [{ kind: 'segmentField', segmentId: 'seg-all', field: 'mb0' }] },
      { name: 'mb1', source: 'payloadBits', targets: [{ kind: 'segmentField', segmentId: 'seg-all', field: 'mb1' }] },
      { name: 'move', source: 'payloadBits', targets: [{ kind: 'segmentField', segmentId: 'seg-all', field: 'o1' }] },
    ],
  },
  segmentMaps: [mbMap],
  magicband: { firstFx: 223, pal: 255 },
  choices: { 0: { number: 18 }, 1: { number: 4 }, 2: { number: 1 } },
});
const mbSeg = activeSegs(mbPayload)[0];
assert(mbSeg?.fx === 223 && mbSeg?.pal === 255, 'MagicBand fire uses runtime firstFx and pal');
assert(mbSeg?.col?.[0]?.join(',') === '18,4,255', 'mb0 and mb1 pack into the first color bytes');
assert(mbSeg?.col?.[1]?.join(',') === '255,255,255', 'missing MagicBand colors stay 255');
assert(mbSeg?.o1 === true, 'o1 is posted as a boolean');
assert(mbSeg?.mb === undefined, 'the internal mb marker is not sent to WLED');
assert(Array.isArray(mbPayload.magicband?.roles) && mbPayload.magicband.roles.length === 0, 'all-walk map clears roles with []');
assert(mbPayload.magicband?.duration == null, 'rule fire has no packet on-time, so duration stays omitted');

const ringMap = {
  id: 'circle',
  ledmap: 3,
  segments: [
    { id: 'outer', wledSegId: 0, start: 0, stop: 30, mbRole: 'outer', fx: 0, pal: 5, colors: ['#000', '#000', '#000'] },
    { id: 'inner-a', wledSegId: 1, start: 30, stop: 50, mbRole: 'inner', fx: 0, pal: 5, colors: ['#000', '#000', '#000'] },
    { id: 'inner-b', wledSegId: 2, start: 50, stop: 70, mbRole: 'inner', fx: 0, pal: 5, colors: ['#000', '#000', '#000'] },
  ],
};
const ringPayload = buildDirectRuleWledPayload({
  rule: {
    segmentMapId: 'circle',
    effect: { enabled: true, mbFxOffset: 5, mbPalette: true },
    extract: [],
  },
  segmentMaps: [ringMap],
  magicband: { firstFx: 223, pal: 255 },
});
assert(
  JSON.stringify(ringPayload.magicband?.roles) === JSON.stringify([
    { id: 0, role: 'outer' },
    { id: 1, role: 'inner' },
    { id: 2, role: 'inner' },
  ]),
  'segment map mbRole is posted on magicband.roles',
);

const maplessMb = buildDirectRuleWledPayload({
  rule: { effect: { enabled: true, mbFxOffset: 0, mbPalette: true }, extract: [] },
  magicband: { firstFx: 223, pal: 255 },
});
assert(Array.isArray(maplessMb.magicband?.roles) && maplessMb.magicband.roles.length === 0, 'map-less MagicBand look clears roles');

let missingIds = false;
try {
  buildDirectRuleWledPayload({
    rule: { effect: { enabled: true, mbFxOffset: 1, mbPalette: true } },
  });
} catch (err) {
  missingIds = /json\/info/.test(String(err?.message || err));
}
assert(missingIds, 'MagicBand fire refuses to guess effect or palette ids');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall direct-wled checks passed');
