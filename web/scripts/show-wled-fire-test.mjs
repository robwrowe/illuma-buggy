#!/usr/bin/env node
/**
 * Show instruction → WLED payload planner.
 * Usage: npm run test:show-wled  (from web/)
 */
import { readFileSync } from 'node:fs';
import { DIRECT_SHOW_MAPPING } from '../src/lib/ble/mbDirectShowTable.ts';
import {
  normalizeShowFirePayload,
  planShowWledFire,
  ruleWithPresentExtracts,
} from '../src/lib/ble/showWledFire.ts';
import { e9ShowProgram, e9ShowRecord, hexToBytes } from '../src/lib/ble/e9Decode.ts';
import { previewShowCommand } from '../src/lib/ble/mbFiveLeds.ts';
import { decodeShowTiming } from '../src/lib/ble/mbShowProgram.ts';
import { magicBandOnTimeMs } from '../src/lib/ble/mbShowDuration.ts';
import { compactMbPayloadForBle, normalizeMbMapping } from '../src/lib/ble/mbMapping.ts';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok  — ${msg}`);
  }
}

function activeSeg(payload) {
  return (payload.seg || []).find((s) => Number(s.stop) > Number(s.start ?? 0));
}

const MAGICBAND = { firstFx: 223, pal: 255 };
const CHASE_PROGRAM = '480FBBB5A4B5A430D037F4D246001340B0';
const PULSE_D241 = '0FA4B5A4B5A4D241207F00';
const PULSE_5A = '0FA4B5A4B5A45A207F00';

const wrappedChase = normalizeShowFirePayload(CHASE_PROGRAM);
assert(wrappedChase.wrapped === true, 'bare chase program is wrapped');
assert(!!e9ShowProgram(wrappedChase.bytes), 'wrapped chase has an E9 record');

const alreadyPacket = normalizeShowFirePayload(`8301E000E90C00${CHASE_PROGRAM}`);
assert(alreadyPacket.wrapped === false, 'full packet with CID is not wrapped again');

const chase = planShowWledFire({
  hex: CHASE_PROGRAM,
  mode: 'direct',
  magicband: MAGICBAND,
});
const chaseSeg = activeSeg(chase.payload);
assert(chase.match.name === 'mb_chase', 'direct chase matches mb_chase');
assert(chaseSeg?.fx === 223, 'chase fx is magicband.firstFx + 0');
assert(chaseSeg?.pal === 255, 'chase pal is magicband.pal');
assert(chase.payload.on === true, 'chase payload turns the strip on');
assert(chase.payload.transition === 0, 'chase payload snaps');
assert(chase.payload.magicband?.plays === 0, 'wrapped chase still posts plays 0');
assert(chase.payload.magicband?.duration === 3000, 'default flag posts v1 0 on-time 3000 ms');
assert(chase.payload.magicband?.fade === 0, 'timed look sends fade');
assert(chase.payload.magicband?.delay === 0, 'timed look sends delay');
assert(Number.isInteger(chase.payload.magicband?.duration), 'duration is an integer');

const pulse = planShowWledFire({
  hex: PULSE_D241,
  mode: 'direct',
  magicband: MAGICBAND,
});
const pulseSeg = activeSeg(pulse.payload);
assert(pulse.match.name === 'mb_pulse', 'direct D241 matches mb_pulse');
assert(pulseSeg?.fx === 228, 'pulse fx is magicband.firstFx + 5');
assert(pulseSeg?.c2 == null || pulseSeg?.c2 === 64, 'D241 pulse uses stored/default c2 (not forced ix=0)');
assert(!pulse.extracts.some((ex) => ex.name === 'c2-5a'), 'D241 skips missing 5A c2 extract');
assert(!pulse.extracts.some((ex) => ex.name === 'c2-d23d'), 'D241 skips missing D23D c2 extract');

const pulse5a = planShowWledFire({
  hex: PULSE_5A,
  mode: 'direct',
  magicband: MAGICBAND,
});
assert(activeSeg(pulse5a.payload)?.c2 === 0, '5A pulse writes c2 0');

const rulesChase = planShowWledFire({
  hex: CHASE_PROGRAM,
  mode: 'rules',
  mapping: DIRECT_SHOW_MAPPING,
  magicband: MAGICBAND,
});
assert(rulesChase.match.name === chase.match.name, 'rules and direct agree on chase');
assert(JSON.stringify(rulesChase.payload) === JSON.stringify(chase.payload), 'rules and direct chase payloads match');

const shifted = planShowWledFire({
  hex: CHASE_PROGRAM,
  mode: 'direct',
  magicband: { firstFx: 200, pal: 250 },
});
assert(activeSeg(shifted.payload)?.fx === 200, 'live firstFx is used instead of a hardcoded id');
assert(activeSeg(shifted.payload)?.pal === 250, 'live pal is used instead of a hardcoded id');

const pulseRule = DIRECT_SHOW_MAPPING.rules.find((r) => r.name === 'mb_pulse');
const present = ruleWithPresentExtracts(pulseRule, normalizeShowFirePayload(PULSE_D241).bytes);
assert(present.extract.some((ex) => ex.name === 'sx-d241'), 'present D241 extracts stay');
assert(!present.extract.some((ex) => ex.instruction === '5A'), 'absent 5A extracts are dropped');

let threw = false;
try {
  planShowWledFire({ hex: '0E07', mode: 'direct', magicband: MAGICBAND });
} catch {
  threw = true;
}
const UNIT_PULSE_RED_BLUE = 'E100E914004FD037F0D23D0213060EF58983510EE40C80BB';
const UNIT_PULSE_PINK_VIOLET = 'E100E914006AD037F0D23D040F010EED8983510EE70C80B0';

const unitBlue = planShowWledFire({
  hex: UNIT_PULSE_RED_BLUE,
  mode: 'direct',
  magicband: MAGICBAND,
});
const unitBlueSeg = activeSeg(unitBlue.payload);
assert(unitBlue.match.name === 'mb_pulse', '898351 pulse (red/blue) matches mb_pulse in direct mode');
assert(unitBlueSeg?.fx === 228, '898351 pulse (red/blue) uses the pulse usermod');
assert(unitBlueSeg?.col?.[0]?.[0] === 4, 'unit 0 keeps the blue 0E branch');

const unitViolet = planShowWledFire({
  hex: UNIT_PULSE_PINK_VIOLET,
  mode: 'direct',
  magicband: MAGICBAND,
});
const unitVioletSeg = activeSeg(unitViolet.payload);
assert(unitViolet.match.name === 'mb_pulse', '898351 pulse (pink/violet) matches mb_pulse in direct mode');
assert(unitVioletSeg?.fx === 228, '898351 pulse (pink/violet) uses the pulse usermod');
assert(unitVioletSeg?.col?.[0]?.[0] === 7, 'unit 0 keeps the violet 0E branch');

const GRAD_8B = 'E100E91200114896D00E8BD04D83D037F0D13D0504B0';
const GRAD_86 = 'E100E91200184896D00E86D04D83D037F0D13D050AB0';
const SPARKLE_8F = 'E100E90F00CF0F524D488FD1412AC8D1460701';
const SHIMMER_AB = 'E200E913008F0FBDA1A1A1A17AEC5C0F2915291548ABB0';

const grad8b = planShowWledFire({ hex: GRAD_8B, mode: 'direct', magicband: MAGICBAND });
assert(grad8b.match.name === 'mb_pulse', 'D04D83 4896 pulse matches mb_pulse');
assert(activeSeg(grad8b.payload)?.col?.[0]?.[0] === 21, 'unit 0 keeps the first 8B stop (red)');

const grad86 = planShowWledFire({ hex: GRAD_86, mode: 'direct', magicband: MAGICBAND });
assert(grad86.match.name === 'mb_pulse', 'D04D83 4896 red/white/blue matches mb_pulse');
assert(activeSeg(grad86.payload)?.col?.[0]?.[0] === 21, 'unit 0 keeps the first 86 stop (red)');

const sparkle = planShowWledFire({ hex: SPARKLE_8F, mode: 'direct', magicband: MAGICBAND });
assert(sparkle.match.name === 'mb_alternate', 'builtin 8F matches mb_alternate');
assert(activeSeg(sparkle.payload)?.fx === 229, '8F uses the alternate usermod');
assert(activeSeg(sparkle.payload)?.sx === 1, '8F keeps the D146 period');
assert(activeSeg(sparkle.payload)?.ix === 0, '8F leaves the off side dark');
assert(activeSeg(sparkle.payload)?.c3 === 7, '8F keeps the square wave');
assert((sparkle.payload.seg || []).length === 2, '8F alternate splits inner/outer segments');
assert(sparkle.payload.magicband?.roles?.length === 2, '8F alternate assigns outer+inner roles');
assert(sparkle.payload.magicband?.reduceAnimation === true, 'reduce animation defaults on');
assert(activeSeg(sparkle.payload)?.col?.[0]?.[0] === 18, '8F keeps yellow centre');
assert(activeSeg(sparkle.payload)?.col?.[0]?.[1] === 13, '8F keeps pink ring');
const sparkleFive = planShowWledFire({ hex: SPARKLE_8F, mode: 'direct', magicband: MAGICBAND, ledCount: 5 });
assert(sparkleFive.payload.seg?.[0]?.start === 1 && sparkleFive.payload.seg?.[0]?.stop === 5, '8F on five LEDs keeps the outer ring');
assert(sparkleFive.payload.seg?.[1]?.start === 0 && sparkleFive.payload.seg?.[1]?.stop === 1, '8F on five LEDs keeps the center pixel');
const renamedAlternate = {
  ...DIRECT_SHOW_MAPPING,
  rules: DIRECT_SHOW_MAPPING.rules.map((rule) => (
    rule.name === 'mb_alternate' ? { ...rule, name: 'e9-0f/10_crosscut' } : rule
  )),
};
const rulesSparkle = planShowWledFire({
  hex: SPARKLE_8F,
  mode: 'rules',
  mapping: renamedAlternate,
  magicband: MAGICBAND,
});
assert(rulesSparkle.match.name === 'e9-0f/10_crosscut', 'renamed alternate rule still matches 8F');
assert(activeSeg(rulesSparkle.payload)?.ix === 0, 'short D146 keeps Alternate off-side dark in rules mode');
const presentShort = ruleWithPresentExtracts(
  DIRECT_SHOW_MAPPING.rules.find((r) => r.name === 'mb_alternate'),
  normalizeShowFirePayload(SPARKLE_8F).bytes,
);
assert(presentShort.extract.some((ex) => ex.name === 'ix-d146'), 'short D146 keeps the ix extract so fallback 0 can apply');

const GRAD_NO_OFFSET = 'E100E91200A329040E160F044897D00EFFD1460625B0';
const GRAD_OFFSET = 'E100E91000434896D00E97D146063730D04E25B0';
const gradientRules = (ix) => ({
  ...DIRECT_SHOW_MAPPING,
  rules: DIRECT_SHOW_MAPPING.rules.map((rule) => (rule.name === 'mb_gradient' ? {
    ...rule,
    name: 'e9_rainbow_cycle',
    segmentOverrides: Object.fromEntries(Object.entries(rule.segmentOverrides)
      .map(([id, ov]) => [id, { ...ov, ix }])),
  } : rule)),
});
const gradientIx = (hex, ix) => activeSeg(planShowWledFire({
  hex, mode: 'rules', mapping: gradientRules(ix), magicband: MAGICBAND,
}).payload)?.ix;
assert(gradientIx(GRAD_NO_OFFSET, { mode: 'default' }) === 0, 'gradient without D04E posts offset 0 in rules mode');
assert(gradientIx(GRAD_NO_OFFSET, { mode: 'custom', value: 20 }) === 20, 'gradient without D04E keeps a chosen offset');
assert(gradientIx(GRAD_OFFSET, { mode: 'default' }) === 0x25, 'gradient keeps the D04E offset');

const gradPreview = previewShowCommand(GRAD_8B, 'direct', null, 0);
assert(gradPreview.audience?.kind === 'gradient-position', 'gradient packet shows ID-range badge');

const MIX_INTENSE = 'E100E91400680F404358F44882D0653FD1462AF6307BA1B0';
const intense = planShowWledFire({ hex: MIX_INTENSE, mode: 'direct', magicband: MAGICBAND, reduceAnimation: false });
assert(intense.match.name === 'mb_color_mix', '4882 mix matches mb_color_mix');
const intenseSoft = planShowWledFire({ hex: MIX_INTENSE, mode: 'direct', magicband: MAGICBAND });
assert(activeSeg(intense.payload)?.ix === activeSeg(intenseSoft.payload)?.ix, 'reduce animation keeps the packet ix');
assert(intenseSoft.payload.magicband?.reduceAnimation === true, 'reduce animation flag stays on');
const dim95 = planShowWledFire({ hex: 'E100E90C00EF0F4F4F5BF0FB14374895', mode: 'direct', magicband: MAGICBAND, reduceAnimation: false });
assert(dim95.payload.magicband?.builtin === 0x95, '4895 posts builtin 95');
assert(dim95.payload.magicband?.plays === 0, '4895 still posts plays 0');
assert(dim95.payload.magicband?.frame === 3, '4895 keeps the 500 ms frame');
const dim95Timing = decodeShowTiming(0x00, 0xef);
assert(magicBandOnTimeMs(0x00, 0xef) === 225000, '4895 on-time is 30 × 500 ms × 15 plays');
assert(dim95Timing.durationMs === 226000, '4895 packet window includes the 1 s fade');
assert(dim95.payload.magicband?.duration === 225000, '4895 duration is on-time, not the whole packet window');
assert(dim95.payload.magicband?.duration !== dim95Timing.durationMs, 'duration is not decodeShowTiming durationMs');
assert(dim95.payload.magicband?.fade === 2, '4895 sends fade 2');
assert(dim95.payload.magicband?.delay === 0, '4895 sends delay 0');

const dim95Stay = planShowWledFire({
  hex: 'E100E90C00EF0F4F4F5BF0FB14374895',
  mode: 'direct',
  magicband: MAGICBAND,
  reduceAnimation: false,
  sendShowDuration: false,
});
assert(dim95Stay.payload.magicband?.plays === 0, 'flag off keeps plays 0 so the look stays up');
assert(dim95Stay.payload.magicband?.duration == null, 'flag off omits duration');
assert(dim95Stay.payload.magicband?.frame === 3, 'flag off still posts the packet frame');

const delayedBytes = hexToBytes('E100E90C00EF0F4F4F5BF0FB14374895');
const delayedRec = e9ShowRecord(delayedBytes);
delayedBytes[delayedRec.index + 2] = 0x05;
const delayed = planShowWledFire({
  hex: delayedBytes,
  mode: 'direct',
  magicband: MAGICBAND,
  reduceAnimation: false,
});
assert(magicBandOnTimeMs(0x05, 0xef) === 225000, 'v0 delay is not part of on-time');
assert(decodeShowTiming(0x05, 0xef).durationMs === 226100, 'packet window includes the 100 ms delay and 1 s fade');
assert(delayed.payload.magicband?.duration === 225000, 'timed look duration excludes delay');
assert(delayed.payload.magicband?.delay === 5, 'timed look sends delay steps when the look should wait');

const heldBytes = wrappedChase.bytes.slice();
const heldRec = e9ShowRecord(heldBytes);
heldBytes[heldRec.index + 2] = 0x40;
const held = planShowWledFire({ hex: heldBytes, mode: 'direct', magicband: MAGICBAND });
assert(held.payload.magicband?.duration === 3500, 'v1 0 on-time is 3000 ms plus hold');
assert(held.payload.magicband?.hold === 1, 'timed look may still send hold');

const chaseStay = planShowWledFire({
  hex: CHASE_PROGRAM,
  mode: 'direct',
  magicband: MAGICBAND,
  sendShowDuration: false,
});
assert(chaseStay.payload.magicband?.plays === 0, 'flag off chase keeps plays 0');
assert(chaseStay.payload.magicband?.duration == null, 'flag off chase omits duration');

const shimmer = planShowWledFire({ hex: SHIMMER_AB, mode: 'direct', magicband: MAGICBAND });
assert(shimmer.match.name === 'mb_shimmer', 'builtin AB shimmer matches mb_shimmer');
const abPreview = previewShowCommand(SHIMMER_AB, 'direct', null);
assert(abPreview.kind === 'leds' && abPreview.leds.length === 5, 'AB preview shows five LEDs');
assert(abPreview.leds[0] === '#000000', 'AB preview keeps centre off');
assert(abPreview.leds.slice(1).every((hex) => hex === '#4489FF'), 'AB preview keeps the ring colour');

assert(threw, 'direct mode rejects an unmatched solid instruction');

const RULES_MAPPING = JSON.parse(readFileSync(new URL('../../firmware/StrollerController/embedded_rules.json', import.meta.url), 'utf8'));
const SOLID_RED = 'E100E905006F0EF5B0';
const SOLID_FIVE = 'E100E90900050FA7A7B1A7B1B0';

const solidRed = planShowWledFire({
  hex: SOLID_RED,
  mode: 'rules',
  mapping: RULES_MAPPING,
  magicband: MAGICBAND,
});
const solidRedSeg = activeSeg(solidRed.payload);
assert(solidRed.match.name === 'solid_1_color', 'red solid packet matches solid_1_color');
assert(solidRedSeg?.fx === 233, 'solid_1_color uses MB Solid');
assert(solidRedSeg?.pal === 255, 'solid_1_color uses the MagicBand palette');
assert(solidRedSeg?.col?.[0]?.[0] === 21, 'solid_1_color writes palette 21 into mb0');

const solidFive = planShowWledFire({
  hex: SOLID_FIVE,
  mode: 'rules',
  mapping: RULES_MAPPING,
  magicband: MAGICBAND,
});
const solidFiveSegs = (solidFive.payload.seg || []).filter((s) => Number(s.stop) > Number(s.start ?? 0));
assert(solidFive.match.name === 'solid_5_color', 'five-color packet matches solid_5_color');
assert(solidFiveSegs.length === 5, 'solid_5_color posts the five-color map');
assert(solidFiveSegs.every((s) => s.fx === 233 && s.pal === 255), 'solid_5_color uses MB Solid on every segment');
assert(solidFiveSegs[0]?.col?.[0]?.[0] === 7, 'solid_5_color writes centre palette 7');
assert(solidFiveSegs[0]?.col?.[0]?.[1] === 7, 'solid_5_color writes top-right palette 7');
assert(solidFiveSegs[0]?.col?.[0]?.[2] === 17, 'solid_5_color writes bottom-right palette 17');
assert(solidFiveSegs[0]?.col?.[1]?.[0] === 7, 'solid_5_color writes bottom-left palette 7');
assert(solidFiveSegs[0]?.col?.[1]?.[1] === 17, 'solid_5_color writes top-left palette 17');

// RGB solid on MB Solid: 7-bit channels doubled, ordinary RGB colors on palette 2.
const rgbMapping = normalizeMbMapping({
  ...RULES_MAPPING,
  rules: RULES_MAPPING.rules.filter((rule) => rule.name === 'solid_rgb_1_color').map((rule) => ({
    ...rule,
    effect: { ...rule.effect, pal: 2, mbFxOffset: 10 },
    colorSources: rule.colorSources.map((src) => ({
      ...src, channelGroup: { ...src.channelGroup, scale: 'times2' },
    })),
  })),
});
const rgbSeg = activeSeg(planShowWledFire({
  hex: 'E100E9070021D255FC6400', mode: 'rules', mapping: rgbMapping, magicband: MAGICBAND,
}).payload);
assert(rgbSeg?.fx === 233 && rgbSeg?.pal === 2, 'RGB solid uses MB Solid with an ordinary palette');
assert(JSON.stringify(rgbSeg?.col?.[0]) === '[248,200,0]', 'times2 survives import and doubles RGB channels');
assert(compactMbPayloadForBle(rgbMapping).rules[0].colorSources[0].channelGroup.scale === 'times2', 'times2 reaches the board');

// Band colour choice in rules mode, on both MagicBand-palette and RGB rules.
const bandRule = RULES_MAPPING.rules.find((rule) => rule.name === 'e9_gradient_band_pulse');
const bandSegId = RULES_MAPPING.segmentMaps.find((m) => m.id === bandRule.segmentMapId).segments[0].id;
const bandMb0 = (instruction) => ({
  name: 'mb0-0e', source: 'payloadBits', instruction, offset: 1, fallbackValue: 255,
  requireAnchor: false, bitStart: 0, bitCount: 5,
  targets: [{ kind: 'segmentField', segmentId: bandSegId, field: 'mb0' }],
});
const bandCol = (hex, patch = {}, unitNumber = 0) => activeSeg(planShowWledFire({
  hex,
  mode: 'rules',
  mapping: {
    ...RULES_MAPPING,
    unitNumber,
    rules: [{
      ...bandRule,
      match: { mode: 'all', children: [{ type: 'containsInstruction', value: 'D037', op: 'eq' }] },
      effect: { enabled: true, fx: -1, pal: -1, sx: 128, ix: 128, mbFxOffset: 5, mbPalette: true },
      extract: [bandMb0('0E')],
      ...patch,
    }],
  },
  magicband: MAGICBAND,
}).payload)?.col?.[0];
assert(JSON.stringify(bandCol(GRAD_8B)) === '[21,255,255]', 'rules mode writes the unit 0 band colour into mb0');
assert(bandCol(GRAD_8B, {}, 100)?.[0] === 22, 'rules mode uses the mapping unit number');
assert(bandCol(GRAD_8B, { bandGroup: { mode: 'fixed', group: 2 } })?.[0] === 18, 'rules mode uses a fixed band group');
assert([21, 22, 18].includes(bandCol(GRAD_8B, { bandGroup: { mode: 'random' } })?.[0]), 'rules mode picks a random band group');
assert(bandCol(GRAD_8B, { bandGroup: { mode: 'extract' } })?.[0] === 255, 'extract mode leaves mb0 alone');
assert(bandCol(UNIT_PULSE_RED_BLUE)?.[0] === 4, 'band colour replaces the extracted 0E index');
assert(bandCol(CHASE_PROGRAM)?.[0] === 255, 'packets without a band split keep their extracts');
assert(JSON.stringify(bandCol(GRAD_8B, { effect: bandRule.effect, extract: bandRule.extract })) === '[255,0,0]',
  'rules mode applies the band colour to RGB extracts');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
