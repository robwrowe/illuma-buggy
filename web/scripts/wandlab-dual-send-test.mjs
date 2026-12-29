#!/usr/bin/env node
/**
 * Wand Lab dual-send helpers.
 * Usage: npm run test:dual-send  (from web/)
 */
import { buildMbSingle } from '../src/lib/ble/mbPayloads.ts';
import {
  packetFromWandLabLine,
  parseShowBodySteps,
} from '../src/lib/ble/wandLabDualSend.ts';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok  — ${msg}`);
  }
}

function sameBytes(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
}

assert(sameBytes(packetFromWandLabLine('mb red'), buildMbSingle(21)), 'mb red rebuilds E905 palette 21');
assert(sameBytes(packetFromWandLabLine('mb five 0 2 21 8 19'), packetFromWandLabLine('mb rainbow')), 'mb rainbow matches the park five-corner packet');
assert(packetFromWandLabLine('sw fx pulse')?.[0] === 0xe1, 'sw fx pulse rebuilds the pulse preset');
assert(packetFromWandLabLine('wake on') == null, 'wake on stays a simulator-only command');
assert(packetFromWandLabLine('mbsweep') == null, 'mbsweep stays a simulator loop');

const steps = parseShowBodySteps('1500 8301E000E90500090E75B0\n2000 8301E100E90500090E75B0');
assert(steps.length === 2, 'show body parses two steps');
assert(steps[0].holdMs === 1500 && steps[0].hex.toLowerCase().startsWith('8301'), 'first show step keeps hold and 8301');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
