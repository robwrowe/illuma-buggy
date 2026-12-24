#!/usr/bin/env node
/**
 * Smoke tests for web/src/lib/ble/mbShowProgram.ts against remote recipes.
 * Usage: npm run test:mb-show  (from web/)
 */
import {
  DEFAULT_SHOW_INPUT,
  SHOW_RECIPES,
  applyRecipeMarker,
  assignGroupPacket,
  buildE9,
  buildShowProgram,
  buildTargetFilters,
  bytesToSpacedHex,
  c1Filter,
  decodeShowTiming,
  encodeV0,
  encodeV1,
  nextMarker,
  parseHexBytes,
  wrapShowPacket,
} from '../src/lib/ble/mbShowProgram.ts';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok  — ${msg}`);
  }
}

function bytesEq(a, b) {
  return Array.isArray(a) && Array.isArray(b)
    && a.length === b.length
    && a.every((v, i) => v === b[i]);
}

function hex(bytes) {
  return bytesToSpacedHex(bytes).replace(/ /g, '');
}

assert(encodeV0(0, 0) === 0x00, 'v0 default');
assert(encodeV1(50, 0, 9) === 0x09, 'v1 09');
assert(encodeV1(100, 0, 1) === 0x41, 'v1 41');
assert(encodeV1(100, 0, 7) === 0x47, 'v1 47');

const t09 = decodeShowTiming(0x00, 0x09);
assert(t09.durationMs === 13500, 'v1 09 duration 13.5s');
const t00 = decodeShowTiming(0x00, 0x00);
assert(t00.special && t00.durationMs === 3000, 'v1 00 special 3s');
const t31 = decodeShowTiming(0x00, 0x31);
assert(t31.durationMs === 3500, 'v1 31 duration 3.5s');

assert(nextMarker(0xe0) === 0xe1, 'marker E0→E1');
assert(nextMarker(0xe3) === 0xe0, 'marker E3→E0');

const solid = wrapShowPacket({
  marker: 0xe1,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, showType: 'solid', palette: 0x15 }),
});
assert(hex(solid) === 'E100E90400090EF5', 'solid red payload');

const wake = wrapShowPacket({
  marker: 0xe0,
  cc: 'bench',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, showType: 'solid', palette: 0x15 }),
});
assert(hex(wake) === 'E000CC05010100A600E90400090EF5', 'solid red + bench wake');

const five = wrapShowPacket({
  marker: 0xe2,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, showType: 'five' }),
});
assert(hex(five) === 'E200E90800090FB51904121C', 'five palette recipe');

const rgb = wrapShowPacket({
  marker: 0xe0,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, showType: 'rgb' }),
});
assert(hex(rgb) === 'E000E9070009D2557F2800', 'orange RGB recipe');

const dual = wrapShowPacket({
  marker: 0xe3,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, showType: 'dual' }),
});
assert(hex(dual) === 'E300E90500090F5504', 'dual center red ring blue');

const fiveRgb = wrapShowPacket({
  marker: 0xe1,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x0f,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, showType: 'fiveRgb' }),
});
assert(hex(fiveRgb) === 'E100E914000F77DE557F7F7F7F0000007F0000007F7F7F00', 'five RGB recipe');

const bandId = parseHexBytes('0123456789ABCDEF', 8);
const targeted = wrapShowPacket({
  marker: 0xe2,
  cc: 'off',
  target: { mode: 'band', bandId, group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: [0x0e, 0xe4],
});
assert(hex(targeted) === 'E200C10B000123456789ABCDEF0000E90400090EE4', 'one-band C1 filter then E9');
assert(bytesEq(c1Filter(bandId), parseHexBytes('C10B000123456789ABCDEF0000')), 'C1 filter bytes');

const groupShow = wrapShowPacket({
  marker: 0xe1,
  cc: 'off',
  target: { mode: 'group', bandId: [], group: 0x0a, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: [0x0e, 0xe8],
});
assert(hex(groupShow) === 'E100E5010AE90400090EE8', 'group E5 then purple show');

assert(
  hex(assignGroupPacket(0xe3, parseHexBytes('00000000000000B6'), 0x0a)).startsWith('E300C10B00'),
  'assign group starts with C1',
);

for (const recipe of SHOW_RECIPES) {
  const rotated = applyRecipeMarker(recipe.payload, 0xe2);
  assert(rotated[0] === 0xe2 && rotated[1] === 0x00, `recipe ${recipe.id} marker rotate`);
  if (recipe.form?.showType && recipe.form.showType !== 'custom' && recipe.id !== 'rainbow-spin') {
    const built = wrapShowPacket({
      marker: recipe.payload[0],
      cc: 'off',
      target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
      v0: recipe.form.v0 ?? 0,
      v1: recipe.form.v1 ?? 0x09,
      program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, ...recipe.form }),
    });
    if (recipe.id === 'twinkle' || recipe.id === 'blink' || recipe.id === 'breathe'
      || recipe.id === 'crossfade' || recipe.id.startsWith('spin') || recipe.id === 'five-rgb'
      || recipe.id === 'solid-red' || recipe.id === 'pink-buzz' || recipe.id === 'rgb-orange'
      || recipe.id === 'five-palette' || recipe.id === 'stop') {
      assert(hex(built) === hex(recipe.payload), `recipe ${recipe.id} rebuilds`);
    }
  }
}

assert(bytesEq(buildE9(0x00, 0x09, [0x0e, 0xf5]), parseHexBytes('E90400090EF5')), 'E9 length is 4');
assert(
  bytesEq(
    buildTargetFilters({ mode: 'e4', bandId: [], group: 0, partyHex: '', e4IdHex: 'AABBCCDD' }),
    parseHexBytes('E409FFFFFFFFAABBCCDD00'),
  ),
  'E4 32-bit filter',
);

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
