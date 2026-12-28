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
assert(pulseSeg?.c2 === 32, 'D241 pulse keeps c2 32');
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
assert(threw, 'direct mode rejects an unmatched solid instruction');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
