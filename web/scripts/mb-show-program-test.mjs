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
  buildShowPrograms,
  buildTargetFilters,
  bytesToSpacedHex,
  c1Filter,
  decodeShowTiming,
  encodeV0,
  encodeV1,
  firmwarePaletteOptions,
  nextMarker,
  parseHexBytes,
  wrapShowPacket,
  buildShowProgramsFromSteps,
} from '../src/lib/ble/mbShowProgram.ts';
import { mbPaletteOptions } from '../src/lib/ble/mbConstants.ts';
import { decodeShowPaste } from '../src/lib/ble/mbShowDecode.ts';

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

const twinkleRed = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'twinkle',
  twinkleColor: 0x15,
  twinkleAlternate: false,
});
assert(bytesEq(twinkleRed.slice(0, 6), parseHexBytes('0FB5B5B5B5B5')), 'twinkle uses selected palette color');

const twinkleAlt = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'twinkle',
  twinkleColor: 0x1c,
  twinkleAltColor: 0x00,
  twinkleAlternate: true,
});
assert(bytesEq(twinkleAlt.slice(0, 6), parseHexBytes('0FBC001C001C')), 'twinkle alternate colors');

const builtinPulse = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'builtin',
  builtinId: 0x8b,
  builtinColorA: 0x15,
  builtinColorB: 0x04,
});
assert(builtinPulse[0] === 0x0f && (builtinPulse[1] & 0x1f) === 0x15 && builtinPulse[2] === 0x04, 'built-in 8B carries color pair');

const spinCustom = buildShowPrograms({
  ...DEFAULT_SHOW_INPUT,
  showType: 'spin',
  gradientId: 0x7f,
});
assert(spinCustom.length === 2, 'spin custom gradient is two packets');
assert(bytesEq(spinCustom[0], parseHexBytes('2806FF00000000FF')), 'spin custom gradient setup carries RGB');
assert(spinCustom[1][0] === 0xd0 && spinCustom[1][2] === 0x7f, 'spin custom gradient show uses 7F');

const builtinCustom = buildShowPrograms({
  ...DEFAULT_SHOW_INPUT,
  showType: 'builtin',
  builtinId: 0x88,
  builtinGradient: 0x7f,
});
assert(builtinCustom.length === 2, 'built-in custom gradient is two packets');
assert(bytesEq(builtinCustom[0], parseHexBytes('2806FF00000000FF')), 'built-in custom gradient setup carries RGB');

const solidRgb = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'solid',
  colorMode: 'rgb',
  rgb: { r: 0x7f, g: 0x28, b: 0x00 },
});
assert(bytesEq(solidRgb, parseHexBytes('D2557F2800')), 'solid RGB mode emits D2 55');

const breathePal = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'breathe',
  colorMode: 'palette',
  palette: 0x15,
  periodSteps: 0x0f,
});
assert(bytesEq(breathePal.slice(0, 2), parseHexBytes('0EF5')), 'breathe palette mode emits 0E');

const twinkleRgb = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'twinkle',
  colorMode: 'rgb',
  twinkleRgb: { r: 0x7f, g: 0x7f, b: 0x7f },
});
assert(bytesEq(twinkleRgb.slice(0, 5), parseHexBytes('D2557F7F7F')), 'twinkle RGB mode emits D2 55');

const firmwarePalOrder = firmwarePaletteOptions().map((o) => o.label);
assert(firmwarePalOrder[0].startsWith('0E — crimson'), 'firmware palette dropdown starts at crimson');
assert(firmwarePalOrder[1].startsWith('15 — red'), 'firmware palette dropdown then red');
assert(firmwarePalOrder.findIndex((l) => l.startsWith('12 — yellow')) < firmwarePalOrder.findIndex((l) => l.startsWith('19 — green')), 'firmware palette yellow before green');
assert(firmwarePalOrder.findIndex((l) => l.startsWith('19 — green')) < firmwarePalOrder.findIndex((l) => l.startsWith('04 — blue')), 'firmware palette green before blue');
assert(firmwarePalOrder.findIndex((l) => l.startsWith('04 — blue')) < firmwarePalOrder.findIndex((l) => l.startsWith('08 — purple')), 'firmware palette blue before purple');
assert(firmwarePalOrder.at(-1).startsWith('1F — random'), 'firmware palette random stays last');
assert(firmwarePalOrder.some((l) => l.startsWith('15 — red')) && firmwarePalOrder.length === 32, 'firmware palette still lists every index');

const mbPalOrder = mbPaletteOptions().map((o) => o.label);
assert(mbPalOrder[0].startsWith('14 - Red (crimson)'), 'wand lab palette dropdown starts at crimson');
assert(mbPalOrder[1].startsWith('21 - Red (red)'), 'wand lab palette dropdown then red');
assert(mbPalOrder.findIndex((l) => l.startsWith('18 - Yellow')) < mbPalOrder.findIndex((l) => l.startsWith('25 - Green')), 'wand lab palette yellow before green');
assert(mbPalOrder.at(-1).startsWith('31 - Random'), 'wand lab palette random stays last');
assert(mbPalOrder.length === 32, 'wand lab palette still lists every index');

for (const recipe of SHOW_RECIPES) {
  const decoded = decodeShowPaste(bytesToSpacedHex(recipe.payload));
  assert(decoded.steps.length >= 1, `decode ${recipe.id} finds at least one effect`);
  assert(!decoded.error, `decode ${recipe.id} has no paste error`);
}

const combinedPrograms = buildShowProgramsFromSteps([
  { showType: 'solid', palette: 0x15, mask: 'all' },
  { showType: 'stop' },
], { programLimit: 18 });
assert(combinedPrograms.length === 1, 'solid + stop fit in one program');
assert(bytesEq(combinedPrograms[0], parseHexBytes('0EF50EFD')), 'solid + stop concatenate');

const combinedPacket = wrapShowPacket({
  marker: 0xe0,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x09,
  program: combinedPrograms[0],
});
const decodedCombined = decodeShowPaste(`83 01 ${bytesToSpacedHex(combinedPacket)}`);
assert(decodedCombined.steps.map((s) => s.showType).join(',') === 'solid,stop', 'decode rebuilds solid then stop');
assert(decodedCombined.packets[0].marker === 0xe0, 'decode keeps marker');

const splitPrograms = buildShowProgramsFromSteps([
  { showType: 'solid', palette: 0x15, mask: 'all' },
  { showType: 'twinkle', twinkleChance: 0x19, twinkleFade: 0x02 },
], { programLimit: 11 });
assert(splitPrograms.length === 2, 'solid + twinkle split when over the CC program budget');

const decodedSpin = decodeShowPaste('83 01 E0 00 E9 0A 00 09 28 06 FF 00 00 00 00 FF\n83 01 E1 00 E9 10 00 09 D0 0E 7F D0 3E 0F D1 4D F0 20 58 0D 48 AD');
assert(decodedSpin.steps.length === 1 && decodedSpin.steps[0].showType === 'spin', 'decode merges custom gradient setup into spin');
assert(decodedSpin.steps[0].gradientId === 0x7f, 'decoded spin keeps gradient 7F');
assert(decodedSpin.steps[0].spinColorA.r === 0xff && decodedSpin.steps[0].spinColorB.b === 0xff, 'decoded spin restores 8-bit gradient colors');

const luminous = decodeShowPaste('8301 E100 E912 00 48 0FBBB5A4B5A4 30 D037F4 D24600 1340 B0');
assert(luminous.steps.length === 1 && luminous.steps[0].showType === 'chase', 'decode Luminous chase as one chase effect');
assert(luminous.steps[0].five.c === 0x1b && luminous.steps[0].five.tr === 0x15 && luminous.steps[0].five.br === 0x04, 'decode Luminous chase colors');
assert(luminous.steps[0].chaseBrightness === 'hold' && luminous.steps[0].chaseOscPeriod === 0x13 && luminous.steps[0].chaseOscMin === 0x40, 'decode Luminous half-brightness oscillator');
assert(luminous.steps[0].vibration === 0, 'decode Luminous B0 as vibration off');
assert(luminous.packets[0].v1 === 0x48, 'decode Luminous v1 48');
const luminousBuilt = wrapShowPacket({
  marker: 0xe1,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x48,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, ...luminous.steps[0] }),
});
assert(hex(luminousBuilt) === 'E100E91200480FBBB5A4B5A430D037F4D246001340B0', 'Luminous chase rebuilds from decoded fields');

const redDot = decodeShowPaste('E000E90800470F5504307B7F');
assert(redDot.steps.length === 1 && redDot.steps[0].showType === 'chase', 'decode red-dot rotate as chase');
assert(redDot.steps[0].chaseStepTime === 0x7f, 'decode red-dot step time 7F');

const yellowCircle = decodeShowPaste('8301E100E914004C0F515D58F44882D06500D14657FF307B00B0');
assert(yellowCircle.steps.length === 1 && yellowCircle.steps[0].showType === 'ramp', 'decode yellow outer circle as one ramp effect');
assert(yellowCircle.notes.length === 0, 'yellow outer circle has no unrecognized bytes');
assert(bytesEq(yellowCircle.steps[0].rampColors, parseHexBytes('515D')), 'yellow outer circle keeps raw color bytes 51 5D');
assert(bytesEq(yellowCircle.steps[0].rampTail, parseHexBytes('D06500D14657FF')), 'yellow outer circle keeps D0/D1 tail');
assert(yellowCircle.steps[0].rampRotate && yellowCircle.steps[0].chaseStepTime === 0x00, 'yellow outer circle keeps 30 7B 00');
assert(yellowCircle.steps[0].vibration === 0, 'yellow outer circle keeps B0');
assert(yellowCircle.packets[0].v1 === 0x4c, 'yellow outer circle keeps v1 4C');
const yellowBuilt = wrapShowPacket({
  marker: 0xe1,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x4c,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, ...yellowCircle.steps[0] }),
});
assert(hex(yellowBuilt) === 'E100E914004C0F515D58F44882D06500D14657FF307B00B0', 'yellow outer circle rebuilds from decoded fields');

const innerOuterFade = decodeShowPaste('8301E100E91100440F514258F44882D146050FD06500B0');
assert(innerOuterFade.steps.length === 1 && innerOuterFade.steps[0].showType === 'ramp', 'decode inner/outer fade as one ramp effect');
assert(!innerOuterFade.steps[0].rampRotate, 'inner/outer fade has no rotate');
const fadeBuilt = wrapShowPacket({
  marker: 0xe1,
  cc: 'off',
  target: { mode: 'everyone', bandId: [], group: 0, partyHex: '', e4IdHex: '' },
  v0: 0x00,
  v1: 0x44,
  program: buildShowProgram({ ...DEFAULT_SHOW_INPUT, ...innerOuterFade.steps[0] }),
});
assert(hex(fadeBuilt) === 'E100E91100440F514258F44882D146050FD06500B0', 'inner/outer fade rebuilds from decoded fields');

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
