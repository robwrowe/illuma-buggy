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
  GRADIENTS,
  buildShowProgramsFromSteps,
  closeEnoughWled,
  buildRampTail,
  parseRampTail,
  colorOffsetFromPercent,
  colorOffsetLabel,
  colorOffsetPercent,
  cycleTimeLabel,
  movementIsFlicker,
  movementLabel,
} from '../src/lib/ble/mbShowProgram.ts';
import { mbPaletteOptions } from '../src/lib/ble/mbConstants.ts';
import { decodeShowPaste, decodeShowPacket } from '../src/lib/ble/mbShowDecode.ts';
import { splitShowInstructions, labelShowInstruction } from '../src/lib/ble/mbInstructions.ts';
import { findBandColorSplit } from '../src/lib/ble/mbBandGroups.ts';
import { disneyPayload, hexToBytes } from '../src/lib/ble/e9Decode.ts';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
assert(splitPrograms.length === 1, 'solid + twinkle stay in one show packet');

const dualRgb = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'dual',
  colorMode: 'rgb',
  fadeA: { r: 0x00, g: 0x6f, b: 0x66 },
  fadeB: { r: 0x7f, g: 0x00, b: 0x40 },
});
assert(dualRgb.includes(0x78), 'dual exact RGB appends layout 78');

const builtin8bRgb = buildShowProgram({
  ...DEFAULT_SHOW_INPUT,
  showType: 'builtin',
  builtinId: 0x8b,
  colorMode: 'rgb',
  builtinRgbA: { r: 0x00, g: 0x6f, b: 0x66 },
  builtinRgbB: { r: 0x7f, g: 0x00, b: 0x40 },
});
assert(builtin8bRgb.includes(0x78), 'built-in 8B exact RGB inserts layout 78');

const sequence = buildShowProgramsFromSteps([
  { showType: 'solid', palette: 0x15, mask: 'all' },
  { showType: 'solid', palette: 0x04, mask: 'all', waitBeforeMs: 1000 },
]);
assert(sequence.length === 1, 'sequence stays one show packet');
assert(sequence[0].includes(0xfa), 'sequence inserts a 1.0 s wait between steps');

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const codes284 = JSON.parse(readFileSync(join(fixturesDir, 'mb-test-codes-284.json'), 'utf8'));
const vectors418 = JSON.parse(readFileSync(join(fixturesDir, 'mb-decode-vectors.json'), 'utf8'));

function programHex(bytes) {
  return bytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join('');
}

function checkFixtureSet(rows, label, instructionHex) {
  let splitFail = 0;
  let rebuildFail = 0;
  let multi = 0;
  for (const row of rows) {
    const payload = disneyPayload(hexToBytes(row.payload));
    const decoded = decodeShowPacket(payload);
    const want = instructionHex(row);
    const got = decoded.instructions.map((ins) => ins.hex);
    if (got.join('|') !== want.join('|')) splitFail += 1;
    const rebuilt = buildShowProgramsFromSteps(decoded.steps, {
      partyProgramPrefix: decoded.partyProgramPrefix,
      partyHex: decoded.partyHex,
    });
    if (rebuilt.length !== 1) multi += 1;
    if (rebuilt.length !== 1 || programHex(rebuilt[0]) !== programHex(decoded.program)) rebuildFail += 1;
  }
  assert(splitFail === 0, `${label} instruction split matches fixture (${rows.length} codes)`);
  assert(rebuildFail === 0, `${label} decode then rebuild is byte-identical`);
  assert(multi === 0, `${label} rebuild stays one packet`);
}

checkFixtureSet(codes284, '284 supplied codes', (row) => row.instructions);
checkFixtureSet(vectors418, '418 unique captures', (row) => row.instructions.map((ins) => ins.hex));

function rampTailParses(rows, label) {
  let fail = 0;
  let ramps = 0;
  for (const row of rows) {
    const decoded = decodeShowPacket(disneyPayload(hexToBytes(row.payload)));
    if (decoded.steps[0]?.showType !== 'ramp') continue;
    ramps += 1;
    if (!parseRampTail(decoded.steps[0].rampTail)) fail += 1;
  }
  assert(ramps > 0 && fail === 0, `${label} ramp tails parse into color offset, movement, and cycle time (${ramps} ramps)`);
}
rampTailParses(codes284, '284 supplied codes');
rampTailParses(vectors418, '418 unique captures');

const row236 = codes284.find((row) => row.row === 236);
const decoded236 = decodeShowPaste(row236.payload);
assert(decoded236.packets[0].instructions.map((ins) => ins.hex).join(' ') === '0FBDB6BDBDB6 7AEC 5C0729152915 48AB B0', 'row 236 instruction split');
assert(decoded236.steps.length === 1 && decoded236.steps[0].showType === 'instructions', 'row 236 keeps the captured instruction list');
assert(splitShowInstructions(hexToBytes(row236.program)).length === 5, 'row 236 has five instructions');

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
const yellowTail = parseRampTail(yellowCircle.steps[0].rampTail);
assert(yellowTail?.order === 'd0-d1' && yellowTail.colorOffset === 0x00 && yellowTail.oscMode === 0x57 && yellowTail.oscPeriod === 0xff, 'yellow outer circle tail parses as color offset, movement, and cycle time');
assert(colorOffsetLabel(yellowTail.colorOffset) === 'None' && movementLabel(yellowTail.oscMode) === 'Hold, then switch' && cycleTimeLabel(yellowTail.oscMode, yellowTail.oscPeriod) === '25.5 s', 'yellow outer circle reads None, Hold then switch, 25.5 s');
assert(bytesEq(buildRampTail({ ...yellowTail, colorOffset: 0x0a }), parseHexBytes('D0650AD14657FF')), 'changing color offset keeps D0-then-D1 order');
assert(bytesEq(buildRampTail({ ...yellowTail, oscMode: 0x02 }), parseHexBytes('D06500D14602FF')), 'changing yellow movement changes only mm');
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
const fadeTail = parseRampTail(innerOuterFade.steps[0].rampTail);
assert(fadeTail?.order === 'd1-d0' && fadeTail.colorOffset === 0x00 && fadeTail.oscMode === 0x05 && fadeTail.oscPeriod === 0x0f, 'inner/outer fade tail parses as movement then color offset');
assert(bytesEq(buildRampTail({ ...fadeTail, oscMode: 0x02 }), parseHexBytes('D146020FD06500')), 'changing movement keeps D1-then-D0 order');

const flickerTail = parseRampTail(parseHexBytes('D06511D1462A02'));
assert(flickerTail?.colorOffset === 0x11 && flickerTail.oscMode === 0x2a && flickerTail.oscPeriod === 0x02, 'flicker ramp tail parses');
assert(colorOffsetLabel(0x11) === 'Slight' && movementLabel(0x2a) === 'Flicker' && movementIsFlicker(0x2a), 'D0 65 11 D1 46 2A 02 reads Slight, Flicker, cycle time hidden');
assert(bytesEq(buildRampTail({ ...flickerTail, oscMode: 0x02 }), parseHexBytes('D06511D1460202')), 'changing flicker movement changes only mm');
assert(bytesEq(buildRampTail(flickerTail), parseHexBytes('D06511D1462A02')), 'opening flicker tail rebuilds unchanged');

const linkedTail = parseRampTail(parseHexBytes('D1460685D06500'));
assert(linkedTail?.oscMode === 0x06 && linkedTail.oscPeriod === 0x85, 'linked cycle time tail parses');
assert(cycleTimeLabel(0x06, 0x85) === 'Linked: r05', 'D1 46 06 85 cycle time shows Linked');
assert(bytesEq(buildRampTail(linkedTail), parseHexBytes('D1460685D06500')), 'linked cycle time bytes stay unchanged');
assert(bytesEq(buildRampTail({ ...linkedTail, oscMode: 0x02 }), parseHexBytes('D1460285D06500')), 'changing linked movement changes only mm');

assert(colorOffsetLabel(0x00) === 'None' && colorOffsetLabel(0x20) === 'Quarter' && colorOffsetLabel(0x40) === 'Half', 'color offset presets');
assert(colorOffsetLabel(0x19) === 'Custom' && colorOffsetPercent(0x11) === 13 && colorOffsetFromPercent(13) === 0x11, 'color offset custom percent maps through xx/128');
assert(colorOffsetLabel(0xfc) === 'Linked (FC)', 'color offset 80+ is Linked');
assert(cycleTimeLabel(0x57, 0x0f) === '3.0 s' && cycleTimeLabel(0x57, 0x00) === 'Invalid', 'literal cycle time and zero period');
assert(movementLabel(0x00, true) === 'Hold still' && movementLabel(0x99) === 'Custom (99)', 'chase hold still and custom movement');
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

assert(GRADIENTS.filter((g) => g.id >= 0x80 && g.id <= 0xa3).length === 36, 'gradient picker lists 80-A3');
assert(GRADIENTS.some((g) => g.id === 0x8a) && GRADIENTS.some((g) => g.id === 0xa3), 'missing gradients 8A and A3 are present');

function section4Unknown(rows, label) {
  let bad = 0;
  for (const row of rows) {
    const decoded = decodeShowPacket(disneyPayload(hexToBytes(row.payload)));
    for (const ins of decoded.instructions) {
      const o = ins.bytes[0];
      const section4 = (o >= 0x80 && o <= 0x8f) || (o >= 0xa0 && o <= 0xaf)
        || (o >= 0x44 && o <= 0x47) || o === 0x01 || o === 0x0c || (o >= 0xd0 && o <= 0xd2);
      if (section4 && /unknown/i.test(ins.label)) bad += 1;
    }
  }
  assert(bad === 0, `${label} section-4 opcodes have no unknown label`);
}
section4Unknown(codes284, '284 supplied codes');
section4Unknown(vectors418, '418 unique captures');

const split51 = decodeShowPaste('E100E914004FD037F0D23D0213060EF58983510EE40C80BB');
assert(split51.packets[0].sentence.includes('About 63% of bands show blue, the rest red'), '89 83 51 describes colour groups');
assert(labelShowInstruction(parseHexBytes('898351')).includes('band number < 162'), '89 83 51 condition label');
const splitGrad = decodeShowPaste('E100E91200184896D00E86D04D83D037F0D13D050AB0');
assert(splitGrad.packets[0].sentence.includes('red') && splitGrad.packets[0].sentence.includes('white') && splitGrad.packets[0].sentence.includes('blue'), 'D0 4D 83 describes gradient colour groups');
assert(findBandColorSplit(splitGrad.packets[0].program)?.groups.length === 3, 'D0 4D 83 has three colour groups');
assert(labelShowInstruction(parseHexBytes('D04D83')).includes('band number'), 'D0 4D 83 names the band-number register read');
assert(labelShowInstruction(parseHexBytes('0100')).includes('random'), '01 00 sets a new random band number');
assert(labelShowInstruction(parseHexBytes('0C80')).includes('clock'), '0C 80 sets the clock');
assert(labelShowInstruction(parseHexBytes('A0')).includes('clock'), 'A0 sets clock to 0');
assert(
  labelShowInstruction(parseHexBytes('D4100C0D0A0B11')).includes('gradient set 1, hard steps')
    && labelShowInstruction(parseHexBytes('D4100C0D0A0B11')).includes('off'),
  'D4 10 names per-LED colour sources',
);

function assertRoundTrip(hexText, label, check) {
  const decoded = decodeShowPaste(hexText);
  const packet = decoded.packets[0];
  assert(packet && decoded.steps.length === 1, `${label} decodes as one effect`);
  assert(decoded.steps[0].showType !== 'instructions', `${label} is not a raw instruction list`);
  check(decoded.steps[0], packet);
  const rebuilt = buildShowProgram({ ...DEFAULT_SHOW_INPUT, ...decoded.steps[0] });
  assert(bytesEq(rebuilt, packet.program), `${label} rebuilds captured bytes`);
}

assertRoundTrip('e90b000f0f5c5d48a5d1653205', 'A5 variable tail', (step) => {
  assert(step.builtinId === 0xa5, 'A5 builtin id');
  assert(step.builtinColorA === 0x1c && step.builtinColorB === 0x1d, 'A5 palette colours');
  assert(step.builtinSpread === 0x32 && step.builtinPeriod === 0x05, 'A5 spread and period');
  assert(step.vibration == null, 'A5 packet has no vibration byte');
});
assertRoundTrip('e91000034896d00e84d146060330d04e07b0', '96 variable tail', (step) => {
  assert(step.builtinId === 0x96 && step.builtinGradient === 0x84, '96 gradient 84');
  assert(step.builtinOscMode === 0x06 && step.builtinOscPeriod === 0x03, '96 oscillator');
  assert(step.builtinStep === 0x07 && step.builtinRotate, '96 step and rotate');
});
assertRoundTrip('e91000194897d00e8ed146060f30d04e1fb0', '97 variable tail', (step) => {
  assert(step.builtinId === 0x97 && step.builtinGradient === 0x8e, '97 gradient 8E');
  assert(step.builtinOscMode === 0x06 && step.builtinOscPeriod === 0x0f, '97 oscillator');
  assert(step.builtinStep === 0x1f, '97 gradient step');
});
assertRoundTrip('e91200a329040e160f044897d00effd1460625b0', '97 custom gradient setup', (step) => {
  assert(step.builtinId === 0x97 && step.builtinGradient === 0xff, '97 custom gradient FF');
  assert(step.builtinColorA === 0x16 && step.builtinColorB === 0x04, '29 setup colours');
  assert(step.builtinOscPeriod === 0x25 && step.builtinRotate === false && step.builtinStep == null, '97 short tail');
  assert(bytesEq(step.inlineGradientSetup, parseHexBytes('29040E160F04')), '29 setup bytes kept');
});
assertRoundTrip('e100e91200114896d00e8bd04d83d037f0d13d0504b0', 'band-position pulse', (step) => {
  assert(step.showType === 'bandPulse', 'pulse family step');
  assert(step.builtinGradient === 0x8b, 'pulse gradient 8B');
  assert(step.bandPulseOscMode === 0x05 && step.bandPulseOscPeriod === 0x04, 'pulse oscillator');
});
assert(labelShowInstruction(parseHexBytes('29040E160F04')).includes('custom gradient'), '0x29 labels custom gradient setup');
assert(closeEnoughWled('bandPulse', parseHexBytes('4896D00E8BD04D83D037F0D13D0504')) === 'Pulse', 'band pulse family is Pulse');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
