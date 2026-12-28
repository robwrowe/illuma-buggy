#!/usr/bin/env node
/**
 * Show instruction → WLED payload planner.
 * Usage: npm run test:show-wled  (from web/)
 */
import { DIRECT_SHOW_MAPPING } from '../src/lib/ble/mbDirectShowTable.ts';
import {
  normalizeShowFirePayload,
  planShowWledFire,
  ruleWithPresentExtracts,
} from '../src/lib/ble/showWledFire.ts';
import { e9ShowProgram, hexToBytes } from '../src/lib/ble/e9Decode.ts';
import { previewShowCommand } from '../src/lib/ble/mbFiveLeds.ts';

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
assert(sparkle.match.name === 'mb_twinkle', 'builtin 8F sparkle matches mb_twinkle');
assert((sparkle.payload.seg || []).length === 2, '8F twinkle splits inner/outer segments');
assert(sparkle.payload.magicband?.roles?.length === 2, '8F twinkle assigns outer+inner roles');
assert(sparkle.payload.magicband?.reduceAnimation === true, 'reduce animation defaults on');
assert(activeSeg(sparkle.payload)?.col?.[0]?.[0] === 18, '8F keeps yellow centre');
assert(activeSeg(sparkle.payload)?.col?.[0]?.[1] === 13, '8F keeps pink ring');

const gradPreview = previewShowCommand(GRAD_8B, 'direct', null, 0);
assert(gradPreview.audience?.kind === 'gradient-position', 'gradient packet shows ID-range badge');

const MIX_INTENSE = 'E100E91400680F404358F44882D0653FD1462AF6307BA1B0';
const intense = planShowWledFire({ hex: MIX_INTENSE, mode: 'direct', magicband: MAGICBAND, reduceAnimation: false });
assert(intense.match.name === 'mb_color_mix', '4882 mix matches mb_color_mix');
const intenseSoft = planShowWledFire({ hex: MIX_INTENSE, mode: 'direct', magicband: MAGICBAND });
assert(activeSeg(intenseSoft.payload)?.ix != null, 'reduce animation scales ix on strip');

const shimmer = planShowWledFire({ hex: SHIMMER_AB, mode: 'direct', magicband: MAGICBAND });
assert(shimmer.match.name === 'mb_shimmer', 'builtin AB shimmer matches mb_shimmer');
const abPreview = previewShowCommand(SHIMMER_AB, 'direct', null);
assert(abPreview.kind === 'leds' && abPreview.leds.length === 5, 'AB preview shows five LEDs');
assert(abPreview.leds[0] === '#000000', 'AB preview keeps centre off');
assert(abPreview.leds.slice(1).every((hex) => hex === '#4489FF'), 'AB preview keeps the ring colour');

assert(threw, 'direct mode rejects an unmatched solid instruction');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
