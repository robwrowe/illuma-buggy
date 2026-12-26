/**
 * Decode MagicBand+ show packets back into Show Builder steps.
 * Uses the same findings encodings as mbShowProgram.ts.
 */
import { disneyPayload, hexToBytes } from './e9Decode';
import { describeShowProgram, splitShowInstructions, type ShowInstruction } from './mbInstructions';
import { findBandColorSplit } from './mbBandGroups';
import { walkTlv } from './mbTlv';
import {
  DEFAULT_SHOW_INPUT,
  LED_MASKS,
  SHOW_TYPES,
  buildShowProgramsFromSteps,
  builtinNeedsColors,
  builtinNeedsGradient,
  isCustomGradientId,
  bytesToSpacedHex,
  defaultColorMode,
  showStepInput,
  type CcMode,
  type ColorMode,
  type LedMaskId,
  type Rgb7,
  type ShowBuildInput,
  type ShowTypeId,
  type TargetMode,
} from './mbShowProgram';

export interface DecodedShowStep extends ShowBuildInput {
  customHex?: string;
}

export interface DecodedShowPacket {
  marker: number | null;
  cc: CcMode;
  targetMode: TargetMode;
  bandId: number[];
  group: number;
  partyHex: string;
  e4IdHex: string;
  partyProgramPrefix: boolean;
  v0: number;
  v1: number;
  program: number[];
  instructions: ShowInstruction[];
  sentence: string;
  steps: DecodedShowStep[];
  notes: string[];
}

export interface DecodedShowPaste {
  packets: DecodedShowPacket[];
  steps: DecodedShowStep[];
  notes: string[];
  error?: string;
}

function hexByte(n: number) {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function bytesEq(a: number[], b: number[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function startsWith(prog: number[], i: number, bytes: number[]) {
  return bytes.every((b, j) => prog[i + j] === b);
}

function rgb7FromBytes(r: number, g: number, b: number): Rgb7 {
  return {
    r: r === 0xf6 ? 0 : r & 0x7f,
    g: g === 0xf6 ? 0 : g & 0x7f,
    b: b === 0xf6 ? 0 : b & 0x7f,
    flicker: r === 0xf6,
    flickerG: g === 0xf6,
    flickerB: b === 0xf6,
  };
}

function rgb8FromBytes(r: number, g: number, b: number): Rgb7 {
  return { r: r & 0xff, g: g & 0xff, b: b & 0xff };
}

function maskFromByte(colorByte: number): LedMaskId {
  const bits = colorByte & 0xe0;
  return LED_MASKS.find((m) => m.bits === bits)?.id || 'all';
}

function isVibration(b: number | undefined) {
  return b != null && b >= 0xb0 && b <= 0xbb;
}

function takeVibration(prog: number[], i: number): { vibration: number | null; next: number } {
  if (isVibration(prog[i])) return { vibration: prog[i] & 0x0f, next: i + 1 };
  return { vibration: null, next: i };
}

function step(partial: Partial<ShowBuildInput> & { showType: ShowTypeId; customHex?: string }): DecodedShowStep {
  return {
    ...showStepInput(partial),
    customHex: partial.customHex,
  };
}

function decodeCc(body: number[]): CcMode {
  if (bytesEq(body, [0x00, 0x00, 0x00]) || bytesEq(body, [0x03, 0x00, 0x00, 0x00])) return 'park';
  if (body[0] === 0x03 && body[2] === 0x01) return 'show';
  if (body[0] === 0x05) return 'bench';
  if (body.length === 3 && body[0] === 0x00) return 'park';
  return 'off';
}

function decodeTarget(records: Array<{ tag: number; body: number[] }>) {
  const out = {
    targetMode: 'everyone' as TargetMode,
    bandId: [] as number[],
    group: 0,
    partyHex: '',
    e4IdHex: '',
  };
  for (const rec of records) {
    if (rec.tag === 0xc1 && rec.body.length >= 11) {
      const id = rec.body.slice(1, 9);
      if (id.slice(0, 4).every((b) => b === 0xff)) {
        out.targetMode = 'party';
        out.partyHex = id.slice(4).map(hexByte).join('');
      } else {
        out.targetMode = 'band';
        out.bandId = id;
      }
    }
    if (rec.tag === 0xe5 && rec.body.length >= 1) {
      out.targetMode = 'group';
      out.group = rec.body[0] & 0xff;
    }
    if (rec.tag === 0xe4 && rec.body.length >= 8) {
      out.targetMode = 'e4';
      out.e4IdHex = rec.body.slice(4, 8).map(hexByte).join('');
    }
  }
  return out;
}

function matchBlink(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (prog[i] !== 0xa0) return null;
  if (prog[i + 1] === 0x0e && prog[i + 3] === 0xf3 && prog[i + 4] === 0x0e && prog[i + 6] === 0xf3 && prog[i + 7] === 0x45 && prog[i + 8] === 0x02) {
    const vib = takeVibration(prog, i + 9);
    return {
      step: step({
        showType: 'blink',
        colorMode: 'palette',
        blinkA: prog[i + 2] & 0x1f,
        blinkB: prog[i + 5] & 0x1f,
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  if (
    prog[i + 1] === 0xd2 && prog[i + 2] === 0x55
    && prog[i + 6] === 0xf3
    && prog[i + 7] === 0xd2 && prog[i + 8] === 0x55
    && prog[i + 12] === 0xf3
    && prog[i + 13] === 0x45 && prog[i + 14] === 0x02
  ) {
    const vib = takeVibration(prog, i + 15);
    return {
      step: step({
        showType: 'blink',
        colorMode: 'rgb',
        blinkRgbA: rgb7FromBytes(prog[i + 3], prog[i + 4], prog[i + 5]),
        blinkRgbB: rgb7FromBytes(prog[i + 9], prog[i + 10], prog[i + 11]),
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  return null;
}

function matchCrossfade(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (!startsWith(prog, i, [0xd5, 0x55]) || prog.length < i + 18) return null;
  if (prog[i + 8] !== 0xd0 || prog[i + 9] !== 0x47) return null;
  if (!startsWith(prog, i + 11, [0xd0, 0x64, 0xf4, 0x58, 0x0a, 0x48, 0xad])) return null;
  const vib = takeVibration(prog, i + 18);
  return {
    step: step({
      showType: 'crossfade',
      colorMode: 'rgb',
      fadeA: rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]),
      fadeB: rgb7FromBytes(prog[i + 5], prog[i + 6], prog[i + 7]),
      periodSteps: prog[i + 10] & 0xff,
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function matchBreathe(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  let colorMode: ColorMode = 'rgb';
  let cursor = i;
  let palette = DEFAULT_SHOW_INPUT.palette;
  let mask: LedMaskId = 'all';
  let rgb = DEFAULT_SHOW_INPUT.rgb;
  if (prog[i] === 0x0e && prog[i + 1] != null) {
    colorMode = 'palette';
    palette = prog[i + 1] & 0x1f;
    mask = maskFromByte(prog[i + 1]);
    cursor = i + 2;
  } else if (startsWith(prog, i, [0xd2, 0x55]) && prog[i + 4] != null) {
    rgb = rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]);
    cursor = i + 5;
  } else {
    return null;
  }
  if (prog[cursor] !== 0xd0 || prog[cursor + 1] !== 0x47) return null;
  if (!startsWith(prog, cursor + 3, [0xd0, 0x38, 0xf4])) return null;
  const vib = takeVibration(prog, cursor + 6);
  return {
    step: step({
      showType: 'breathe',
      colorMode,
      palette,
      mask,
      rgb,
      periodSteps: prog[cursor + 2] & 0xff,
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function matchSpin(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (!startsWith(prog, i, [0xd0, 0x0e]) || prog[i + 2] == null) return null;
  if (prog[i + 3] !== 0xd0 || prog[i + 4] !== 0x3e) return null;
  if (!startsWith(prog, i + 6, [0xd1, 0x4d, 0xf0]) || prog[i + 9] == null) return null;
  if (!startsWith(prog, i + 10, [0x58, 0x0d, 0x48, 0xad])) return null;
  const vib = takeVibration(prog, i + 14);
  const dir = prog[i + 9] === 0x60 ? 0x60 : 0x20;
  return {
    step: step({
      showType: 'spin',
      gradientId: prog[i + 2] & 0xff,
      periodSteps: prog[i + 5] & 0xff,
      spinDir: dir,
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function matchTwinkle(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  let cursor = i;
  let colorMode: ColorMode = 'palette';
  let twinkleColor = DEFAULT_SHOW_INPUT.twinkleColor;
  let twinkleAltColor = DEFAULT_SHOW_INPUT.twinkleAltColor;
  let twinkleAlternate = false;
  let twinkleRgb = DEFAULT_SHOW_INPUT.twinkleRgb;
  let twinkleRaw: number[] = [];
  if (startsWith(prog, i, [0xd2, 0x55]) && prog[i + 4] != null) {
    colorMode = 'rgb';
    twinkleRgb = rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]);
    cursor = i + 5;
  } else if (prog[i] === 0x0f && prog[i + 5] != null) {
    const raw = prog.slice(i + 1, i + 6).map((b) => b & 0xff);
    const slots = raw.map((b) => b & 0x1f);
    twinkleColor = slots[0];
    twinkleAltColor = slots[1];
    twinkleAlternate = slots.some((p) => p !== slots[0]);
    cursor = i + 6;
    twinkleRaw = raw;
  } else {
    return null;
  }
  if (prog[cursor] !== 0x59 || prog[cursor + 3] !== 0x48 || prog[cursor + 4] !== 0xae) return null;
  const vib = takeVibration(prog, cursor + 5);
  return {
    step: step({
      showType: 'twinkle',
      colorMode,
      twinkleColor,
      twinkleAltColor,
      twinkleAlternate,
      twinkleRgb,
      twinkleChance: prog[cursor + 1] & 0xff,
      twinkleFade: prog[cursor + 2] & 0xff,
      twinkleRaw,
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function paletteFrom29(setup: number[]): { a: number; b: number } | null {
  // 29 04 0E aa 0F bb — custom gradient colours arrive as the following palette bytes.
  if (setup[0] !== 0x29 || setup.length < 6) return null;
  const oe = setup.indexOf(0x0e);
  const of = setup.indexOf(0x0f);
  if (oe < 0 || of < 0 || setup[oe + 1] == null || setup[of + 1] == null) return null;
  return { a: setup[oe + 1] & 0x1f, b: setup[of + 1] & 0x1f };
}

function matchGradientBuiltin(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  let cursor = i;
  let inlineGradientSetup: number[] = [];
  let colorA = DEFAULT_SHOW_INPUT.builtinColorA;
  let colorB = DEFAULT_SHOW_INPUT.builtinColorB;
  if (prog[i] === 0x29) {
    const len = 2 + ((prog[i + 1] ?? 0) & 15);
    if (i + len > prog.length) return null;
    inlineGradientSetup = prog.slice(i, i + len);
    const pals = paletteFrom29(inlineGradientSetup);
    if (pals) {
      colorA = pals.a;
      colorB = pals.b;
    }
    cursor = i + len;
  }
  const id = prog[cursor + 1];
  if (prog[cursor] !== 0x48 || (id !== 0x96 && id !== 0x97)) return null;
  if (!startsWith(prog, cursor + 2, [0xd0, 0x0e]) || prog[cursor + 4] == null) return null;
  if (startsWith(prog, cursor + 5, [0xd0, 0x4d, 0x83])) return null;
  let at = cursor + 5;
  let builtinHasOsc = false;
  let builtinOscMode = id === 0x97 ? 0x05 : 0x06;
  let builtinOscPeriod = id === 0x97 ? 0x20 : 0x37;
  if (startsWith(prog, at, [0xd1, 0x46]) && prog[at + 3] != null) {
    builtinHasOsc = true;
    builtinOscMode = prog[at + 2] & 0xff;
    builtinOscPeriod = prog[at + 3] & 0xff;
    at += 4;
  }
  let builtinRotate = false;
  if (prog[at] === 0x30 || prog[at] === 0x31) {
    builtinRotate = true;
    at += 1;
  }
  let builtinStep: number | null = null;
  if (startsWith(prog, at, [0xd0, 0x4e]) && prog[at + 2] != null) {
    builtinStep = prog[at + 2] & 0xff;
    at += 3;
  }
  const vib = takeVibration(prog, at);
  return {
    step: step({
      showType: 'builtin',
      builtinId: id,
      builtinGradient: prog[cursor + 4] & 0xff,
      builtinHasOsc,
      builtinOscMode,
      builtinOscPeriod,
      builtinRotate,
      builtinStep,
      builtinTailExplicit: true,
      inlineGradientSetup,
      builtinColorA: colorA,
      builtinColorB: colorB,
      colorMode: inlineGradientSetup.length ? 'palette' : defaultColorMode('builtin'),
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function matchBandPulse(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (!startsWith(prog, i, [0x48, 0x96, 0xd0, 0x0e]) || prog[i + 4] == null) return null;
  if (!startsWith(prog, i + 5, [0xd0, 0x4d, 0x83, 0xd0, 0x37, 0xf0, 0xd1, 0x3d]) || prog[i + 14] == null) return null;
  const vib = takeVibration(prog, i + 15);
  return {
    step: step({
      showType: 'bandPulse',
      builtinId: 0x96,
      builtinGradient: prog[i + 4] & 0xff,
      bandPulseOscMode: prog[i + 13] & 0xff,
      bandPulseOscPeriod: prog[i + 14] & 0xff,
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function matchBuiltin(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  const patterns: Array<{ id: number; tail: number[]; vib: boolean; before?: number[] }> = [
    { id: 0x82, tail: [0xd1, 0x46, 0x06, 0x07, 0xd0, 0x65, 0x36], vib: true, before: [0x58, 0xf4, 0x48, 0x82] },
    { id: 0x8b, tail: [], vib: true, before: [0x5a, 0x94, 0x07, 0x40, 0x48, 0x8b] },
    { id: 0x8d, tail: [0xd2, 0x46, 0x02, 0x0f, 0x55], vib: true, before: [0x58, 0x0f, 0x48, 0x8d] },
    { id: 0x8f, tail: [0xd1, 0x41, 0x2a, 0xc8, 0xd1, 0x46, 0x07, 0x01], vib: false, before: [0x48, 0x8f] },
    { id: 0x94, tail: [0xd1, 0x3d, 0x05, 0x07], vib: true, before: [0x5b, 0xf0, 0x31, 0x34, 0x37, 0x48, 0x94] },
    { id: 0x95, tail: [], vib: false, before: [0x5b, 0xf0, 0x00, 0xfc, 0x37, 0x48, 0x95] },
    { id: 0xa5, tail: [0xd1, 0x65], vib: true, before: [0x48, 0xa5] },
    { id: 0xab, tail: [], vib: true, before: [0x7a, 0xec, 0x5c, 0x02, 0x28, 0x14, 0x28, 0x14, 0x48, 0xab] },
    { id: 0x88, tail: [0x48, 0x88], vib: true, before: [0xd0, 0x0e] },
  ];

  for (const pat of patterns) {
    if (pat.id === 0x88) {
      if (!startsWith(prog, i, [0xd0, 0x0e]) || prog[i + 2] == null) continue;
      if (!startsWith(prog, i + 3, [0xd0, 0x4e, 0x1a, 0x48, 0x88])) continue;
      const vib = takeVibration(prog, i + 8);
      return {
        step: step({
          showType: 'builtin',
          builtinId: 0x88,
          builtinGradient: prog[i + 2] & 0xff,
          vibration: vib.vibration,
        }),
        next: vib.next,
      };
    }

    const setupGuesses: Array<{ len: number; colorMode: ColorMode; a?: number; b?: number; rgbA?: Rgb7; rgbB?: Rgb7; raw?: number[] }> = [];
    if (builtinNeedsColors(pat.id)) {
      if (prog[i] === 0x0e && prog[i + 1] != null) {
        setupGuesses.push({ len: 2, colorMode: 'palette', a: prog[i + 1] & 0x1f, b: prog[i + 1] & 0x1f });
      }
      if (prog[i] === 0x0f && prog[i + 1] != null) {
        const count = (prog[i + 1] >> 5) & 0x07;
        if (count >= 1 && count <= 5 && prog[i + count] != null) {
          setupGuesses.push({
            len: 1 + count,
            colorMode: 'palette',
            a: prog[i + 1] & 0x1f,
            b: (prog[i + 2] ?? prog[i + 1]) & 0x1f,
            raw: prog.slice(i + 1, i + 1 + count),
          });
        }
      }
      if (startsWith(prog, i, [0xd2, 0x55]) && prog[i + 4] != null) {
        setupGuesses.push({
          len: 5,
          colorMode: 'rgb',
          rgbA: rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]),
          rgbB: rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]),
        });
      }
      if (startsWith(prog, i, [0xd5, 0x55]) && prog[i + 7] != null) {
        const layout = prog[i + 8] === 0x78 ? 1 : 0;
        setupGuesses.push({
          len: 8 + layout,
          colorMode: 'rgb',
          rgbA: rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]),
          rgbB: rgb7FromBytes(prog[i + 5], prog[i + 6], prog[i + 7]),
        });
      }
    } else {
      setupGuesses.push({ len: 0, colorMode: defaultColorMode('builtin') });
    }

    for (const setup of setupGuesses) {
      const before = pat.before || [];
      if (!startsWith(prog, i + setup.len, before)) continue;
      if (!startsWith(prog, i + setup.len + before.length, pat.tail)) continue;
      let end = i + setup.len + before.length + pat.tail.length;
      let builtinSpread = DEFAULT_SHOW_INPUT.builtinSpread;
      let builtinPeriod = DEFAULT_SHOW_INPUT.builtinPeriod;
      if (pat.id === 0xa5) {
        if (prog[end] == null || prog[end + 1] == null) continue;
        builtinSpread = prog[end] & 0xff;
        builtinPeriod = prog[end + 1] & 0xff;
        end += 2;
      }
      const vib = pat.vib ? takeVibration(prog, end) : { vibration: null, next: end };
      return {
        step: step({
          showType: 'builtin',
          builtinId: pat.id,
          colorMode: setup.colorMode,
          builtinColorA: setup.a ?? DEFAULT_SHOW_INPUT.builtinColorA,
          builtinColorB: setup.b ?? DEFAULT_SHOW_INPUT.builtinColorB,
          builtinColorRaw: setup.raw || [],
          builtinRgbA: setup.rgbA ?? DEFAULT_SHOW_INPUT.builtinRgbA,
          builtinRgbB: setup.rgbB ?? DEFAULT_SHOW_INPUT.builtinRgbB,
          builtinSpread,
          builtinPeriod,
          vibration: vib.vibration,
        }),
        next: vib.next,
      };
    }
  }

  if (prog[i] === 0x48 && prog[i + 1] != null) {
    const vib = takeVibration(prog, i + 2);
    return {
      step: step({
        showType: 'builtin',
        builtinId: prog[i + 1] & 0xff,
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  return null;
}

function matchRamp(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (prog[i] !== 0x0f || prog[i + 1] == null) return null;
  const count = Math.max(1, Math.min(5, (prog[i + 1] >> 5) & 0x07 || 1));
  const colorEnd = i + 1 + count;
  if (!startsWith(prog, colorEnd, [0x58, 0xf4, 0x48, 0x82])) return null;
  const rampColors = prog.slice(i + 1, colorEnd).map((b) => b & 0xff);
  const pals = [rampColors[0] & 0x1f];
  for (let n = 1; n < count; n += 1) pals.push((rampColors[n] ?? 0) & 0x1f);
  while (pals.length < 5) pals.push(pals[pals.length - 1]);
  let end = prog.length;
  let vibration: number | null = null;
  if (isVibration(prog[end - 1]) && end - 1 >= colorEnd + 4) {
    vibration = prog[end - 1] & 0x0f;
    end -= 1;
  }
  let rampRotate = false;
  let chaseDir: 0x30 | 0x31 = 0x30;
  let chaseStepTime: number | null = null;
  if (end - 3 >= colorEnd + 4 && (prog[end - 3] === 0x30 || prog[end - 3] === 0x31) && prog[end - 2] === 0x7b) {
    rampRotate = true;
    chaseDir = prog[end - 3] === 0x31 ? 0x31 : 0x30;
    chaseStepTime = prog[end - 1] & 0xff;
    end -= 3;
  } else if (end - 1 >= colorEnd + 4 && (prog[end - 1] === 0x30 || prog[end - 1] === 0x31)) {
    rampRotate = true;
    chaseDir = prog[end - 1] === 0x31 ? 0x31 : 0x30;
    end -= 1;
  }
  const rampTail = prog.slice(colorEnd + 4, end).map((b) => b & 0xff);
  return {
    step: step({
      showType: 'ramp',
      colorMode: 'palette',
      fiveCount: count as 1 | 2 | 3 | 4 | 5,
      five: { c: pals[0], tr: pals[1], br: pals[2], bl: pals[3], tl: pals[4] },
      dualCenter: pals[0],
      dualRing: pals[1],
      rampColors,
      rampTail,
      rampRotate,
      chaseDir,
      chaseStepTime,
      vibration,
    }),
    next: prog.length,
  };
}

function matchChase(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (prog[i] !== 0x0f || prog[i + 1] == null) return null;
  const count = Math.max(1, Math.min(5, (prog[i + 1] >> 5) & 0x07 || 1));
  if (prog[i + count] == null) return null;
  let cursor = i + 1 + count;
  if (prog[cursor] !== 0x30 && prog[cursor] !== 0x31) return null;
  const chaseDir = prog[cursor] === 0x31 ? 0x31 : 0x30;
  cursor += 1;
  let chaseStepTime: number | null = null;
  if (prog[cursor] === 0x7b && prog[cursor + 1] != null) {
    chaseStepTime = prog[cursor + 1] & 0xff;
    cursor += 2;
  }
  let chaseBrightness: ShowBuildInput['chaseBrightness'] = 'full';
  let chaseOscMode = DEFAULT_SHOW_INPUT.chaseOscMode;
  let chaseOscPeriod = DEFAULT_SHOW_INPUT.chaseOscPeriod;
  let chaseOscMin = DEFAULT_SHOW_INPUT.chaseOscMin;
  if (prog[cursor] === 0xd0 && prog[cursor + 1] === 0x37 && prog[cursor + 2] === 0xf4) {
    chaseBrightness = 'breathe';
    cursor += 3;
    if (prog[cursor] === 0xd2 && prog[cursor + 1] === 0x46 && prog[cursor + 4] != null) {
      chaseBrightness = 'hold';
      chaseOscMode = prog[cursor + 2] & 0xff;
      chaseOscPeriod = prog[cursor + 3] & 0xff;
      chaseOscMin = prog[cursor + 4] & 0xff;
      cursor += 5;
    }
  }
  const fiveRaw = prog.slice(i + 1, i + 1 + count).map((b) => b & 0xff);
  const pals = [fiveRaw[0] & 0x1f];
  let fiveHighBits = false;
  for (let n = 1; n < count; n += 1) {
    const raw = fiveRaw[n] ?? 0;
    if (raw > 0x1f) fiveHighBits = true;
    pals.push(raw & 0x1f);
  }
  while (pals.length < 5) pals.push(pals[pals.length - 1]);
  const vib = takeVibration(prog, cursor);
  return {
    step: step({
      showType: 'chase',
      colorMode: 'palette',
      fiveCount: count as 1 | 2 | 3 | 4 | 5,
      five: { c: pals[0], tr: pals[1], br: pals[2], bl: pals[3], tl: pals[4] },
      fiveHighBits,
      fiveRaw,
      dualCenter: pals[0],
      dualRing: pals[1],
      chaseDir,
      chaseStepTime,
      chaseBrightness,
      chaseOscMode,
      chaseOscPeriod,
      chaseOscMin,
      vibration: vib.vibration,
    }),
    next: vib.next,
  };
}

function matchSimple(prog: number[], i: number): { step: DecodedShowStep; next: number } | null {
  if (prog[i] === 0x0e && prog[i + 1] === 0xfd) {
    return { step: step({ showType: 'stop' }), next: i + 2 };
  }
  if (prog[i] === 0x28 && prog[i + 1] != null) {
    const n = prog[i + 1] & 0xff;
    if ((n === 3 || n === 6 || n === 9) && prog[i + 1 + n] != null) {
      return {
        step: step({
          showType: 'custom',
          customProgram: prog.slice(i, i + 2 + n),
          customHex: bytesToSpacedHex(prog.slice(i, i + 2 + n)),
        }),
        next: i + 2 + n,
      };
    }
  }
  if (startsWith(prog, i, [0x77, 0xde, 0x55]) && prog[i + 17] != null) {
    const colors = [0, 1, 2, 3, 4].map((n) => rgb7FromBytes(prog[i + 3 + n * 3], prog[i + 4 + n * 3], prog[i + 5 + n * 3]));
    return {
      step: step({
        showType: 'fiveRgb',
        colorMode: 'rgb',
        fiveRgb: { c: colors[0], tr: colors[1], br: colors[2], bl: colors[3], tl: colors[4] },
      }),
      next: i + 18,
    };
  }
  if (startsWith(prog, i, [0xd5, 0x55]) && prog[i + 7] != null) {
    const layout = prog[i + 8] === 0x78 ? 1 : 0;
    const vib = takeVibration(prog, i + 8 + layout);
    return {
      step: step({
        showType: 'dual',
        colorMode: 'rgb',
        fadeA: rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]),
        fadeB: rgb7FromBytes(prog[i + 5], prog[i + 6], prog[i + 7]),
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  if (startsWith(prog, i, [0xd2, 0x55]) && prog[i + 4] != null) {
    const vib = takeVibration(prog, i + 5);
    return {
      step: step({
        showType: 'rgb',
        colorMode: 'rgb',
        rgb: rgb7FromBytes(prog[i + 2], prog[i + 3], prog[i + 4]),
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  if (prog[i] === 0x0f && prog[i + 1] != null) {
    const count = Math.max(1, Math.min(5, (prog[i + 1] >> 5) & 0x07 || 1));
    if (prog[i + count] == null) return null;
    const fiveRaw = prog.slice(i + 1, i + 1 + count).map((b) => b & 0xff);
    const pals = [fiveRaw[0] & 0x1f];
    let fiveHighBits = false;
    for (let n = 1; n < count; n += 1) {
      const raw = fiveRaw[n] ?? 0;
      if (raw > 0x1f) fiveHighBits = true;
      pals.push(raw & 0x1f);
    }
    while (pals.length < 5) pals.push(pals[pals.length - 1]);
    const vib = takeVibration(prog, i + 1 + count);
    if (count === 2) {
      return {
        step: step({
          showType: 'dual',
          colorMode: 'palette',
          dualCenter: pals[0],
          dualRing: pals[1],
          fiveHighBits,
          fiveRaw,
          vibration: vib.vibration,
        }),
        next: vib.next,
      };
    }
    return {
      step: step({
        showType: 'five',
        colorMode: 'palette',
        fiveCount: count as 1 | 2 | 3 | 4 | 5,
        five: { c: pals[0], tr: pals[1], br: pals[2], bl: pals[3], tl: pals[4] },
        fiveHighBits,
        fiveRaw,
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  if (prog[i] === 0x0e && prog[i + 1] != null) {
    const vib = takeVibration(prog, i + 2);
    return {
      step: step({
        showType: 'solid',
        colorMode: 'palette',
        palette: prog[i + 1] & 0x1f,
        mask: maskFromByte(prog[i + 1]),
        vibration: vib.vibration,
      }),
      next: vib.next,
    };
  }
  if (isVibration(prog[i])) {
    return {
      step: step({
        showType: 'custom',
        customProgram: [prog[i]],
        customHex: hexByte(prog[i]),
        vibration: prog[i] & 0x0f,
      }),
      next: i + 1,
    };
  }
  return null;
}

function decodeShowProgramTemplates(program: number[]): { steps: DecodedShowStep[]; partyProgramPrefix: boolean; partyHex: string; notes: string[] } {
  const prog = (program || []).map((b) => b & 0xff);
  const notes: string[] = [];
  let i = 0;
  let partyProgramPrefix = false;
  let partyHex = '';
  if (prog[0] === 0x32 && prog.length >= 5) {
    partyProgramPrefix = true;
    partyHex = prog.slice(1, 5).map(hexByte).join('');
    i = 5;
  }
  const steps: DecodedShowStep[] = [];
  const matchers = [matchBlink, matchCrossfade, matchBreathe, matchSpin, matchTwinkle, matchRamp, matchChase, matchBandPulse, matchGradientBuiltin, matchBuiltin, matchSimple];
  while (i < prog.length) {
    let matched: { step: DecodedShowStep; next: number } | null = null;
    for (const match of matchers) {
      matched = match(prog, i);
      if (matched && matched.next > i) break;
      matched = null;
    }
    if (matched) {
      steps.push(matched.step);
      i = matched.next;
      continue;
    }
    const start = i;
    i += 1;
    while (i < prog.length) {
      const peek = matchers.some((match) => {
        const hit = match(prog, i);
        return !!(hit && hit.next > i);
      });
      if (peek) break;
      i += 1;
    }
    const custom = prog.slice(start, i);
    steps.push(step({
      showType: 'custom',
      customProgram: custom,
      customHex: bytesToSpacedHex(custom),
    }));
    const unlabeled = splitShowInstructions(custom).some((ins) => ins.kind === 'unknown' || /^unknown\b/i.test(ins.label));
    if (unlabeled) notes.push(`Unrecognized program bytes ${bytesToSpacedHex(custom)}`);
  }
  return { steps, partyProgramPrefix, partyHex, notes };
}

function rebuildDecodedProgram(decoded: { steps: DecodedShowStep[]; partyProgramPrefix: boolean; partyHex: string }) {
  const programs = buildShowProgramsFromSteps(decoded.steps, {
    partyProgramPrefix: decoded.partyProgramPrefix,
    partyHex: decoded.partyHex,
  });
  const showPrograms = programs.filter((prog) => prog[0] !== 0x28);
  if (!showPrograms.length) return programs[0] || [];
  return showPrograms.length === 1 ? showPrograms[0] : showPrograms.flat();
}

function instructionStep(program: number[]): DecodedShowStep {
  return step({
    showType: 'instructions',
    customProgram: program,
    customHex: bytesToSpacedHex(program),
  });
}

export function decodeShowProgram(program: number[]): { steps: DecodedShowStep[]; partyProgramPrefix: boolean; partyHex: string; notes: string[] } {
  const prog = (program || []).map((b) => b & 0xff);
  const templated = decodeShowProgramTemplates(prog);
  const rebuilt = rebuildDecodedProgram(templated);
  if (bytesEq(rebuilt, prog)) return templated;
  return {
    steps: [instructionStep(prog)],
    partyProgramPrefix: prog[0] === 0x32 && prog.length >= 5,
    partyHex: prog[0] === 0x32 && prog.length >= 5 ? prog.slice(1, 5).map(hexByte).join('') : '',
    notes: ['Template rebuild would change bytes; showing the captured instruction list.'],
  };
}

function splitPastePackets(raw: string): number[][] {
  const text = String(raw || '').trim();
  if (!text) return [];
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    return lines.map((line) => disneyPayload(hexToBytes(line)) as number[]).filter((p) => p.length);
  }
  const bytes = disneyPayload(hexToBytes(text)) as number[];
  return bytes.length ? [bytes] : [];
}

export function decodeShowPacket(payload: number[]): DecodedShowPacket {
  const walked = walkTlv(payload) as {
    marker: number | null;
    records: Array<{ tag: number; body: number[]; truncated?: boolean }>;
  };
  const notes: string[] = [];
  if (walked.records.some((r) => r.truncated)) notes.push('Packet ended inside a TLV record.');
  const ccRec = walked.records.find((r) => r.tag === 0xcc);
  const e9 = walked.records.find((r) => r.tag === 0xe9);
  const target = decodeTarget(walked.records);
  let v0 = 0;
  let v1 = 0x09;
  let steps: DecodedShowStep[] = [];
  let partyProgramPrefix = false;
  let program: number[] = [];
  if (e9 && e9.body.length >= 2) {
    v0 = e9.body[0] & 0xff;
    v1 = e9.body[1] & 0xff;
    program = e9.body.slice(2).map((b) => b & 0xff);
    const decoded = decodeShowProgram(program);
    steps = decoded.steps;
    partyProgramPrefix = decoded.partyProgramPrefix;
    if (decoded.partyHex) {
      target.targetMode = 'party';
      target.partyHex = decoded.partyHex;
    }
    notes.push(...decoded.notes);
  } else if (!e9) {
    notes.push('No E9 show record in this packet.');
  }
  return {
    marker: walked.marker,
    cc: ccRec ? decodeCc(ccRec.body) : 'off',
    ...target,
    partyProgramPrefix,
    v0,
    v1,
    program,
    instructions: splitShowInstructions(program),
    sentence: program.length
      ? [describeShowProgram(program, v0, v1), findBandColorSplit(program)?.sentence].filter(Boolean).join(' ')
      : '',
    steps,
    notes,
  };
}

export function decodeShowPaste(raw: string): DecodedShowPaste {
  const packetsBytes = splitPastePackets(raw);
  if (!packetsBytes.length) {
    return { packets: [], steps: [], notes: [], error: 'Paste hex bytes to decode.' };
  }
  const packets = packetsBytes.map(decodeShowPacket);
  const steps: DecodedShowStep[] = [];
  const notes: string[] = [];
  let pendingGradient: { a: Rgb7; b: Rgb7 } | null = null;
  for (const pkt of packets) {
    notes.push(...pkt.notes);
    for (const s of pkt.steps) {
      if (s.showType === 'custom' && s.customProgram?.[0] === 0x28 && (s.customProgram[1] === 0x06 || s.customProgram[1] === 0x03 || s.customProgram[1] === 0x09)) {
        const n = s.customProgram[1];
        pendingGradient = {
          a: rgb8FromBytes(s.customProgram[2] ?? 0, s.customProgram[3] ?? 0, s.customProgram[4] ?? 0),
          b: n >= 6
            ? rgb8FromBytes(s.customProgram[5] ?? 0, s.customProgram[6] ?? 0, s.customProgram[7] ?? 0)
            : rgb8FromBytes(s.customProgram[2] ?? 0, s.customProgram[3] ?? 0, s.customProgram[4] ?? 0),
        };
        notes.push('Custom gradient setup packet applied to the next 7F effect.');
        continue;
      }
      if (pendingGradient && ((s.showType === 'spin' && isCustomGradientId(s.gradientId)) || (s.showType === 'builtin' && builtinNeedsGradient(s.builtinId) && isCustomGradientId(s.builtinGradient)))) {
        steps.push({ ...s, spinColorA: pendingGradient.a, spinColorB: pendingGradient.b });
        pendingGradient = null;
        continue;
      }
      steps.push(s);
    }
  }
  if (pendingGradient) {
    steps.push(step({
      showType: 'custom',
      customProgram: [0x28, 0x06, pendingGradient.a.r, pendingGradient.a.g, pendingGradient.a.b, pendingGradient.b.r, pendingGradient.b.g, pendingGradient.b.b],
      customHex: bytesToSpacedHex([0x28, 0x06, pendingGradient.a.r, pendingGradient.a.g, pendingGradient.a.b, pendingGradient.b.r, pendingGradient.b.g, pendingGradient.b.b]),
      spinColorA: pendingGradient.a,
      spinColorB: pendingGradient.b,
    }));
  }
  if (!steps.length) notes.push('No show effects decoded.');
  return { packets, steps, notes };
}

export function showTypeLabel(id: ShowTypeId) {
  return SHOW_TYPES.find((t) => t.id === id)?.label || id;
}
