/**
 * Inferred WLED layout for dual-palette 0F (centre + ring) MagicBand shows.
 */
import { STRIP_LED_COUNT } from './mbConstants';
import { splitShowInstructions } from './mbInstructions';

export interface DualColorRing {
  centerPal: number;
  ringPal: number;
}

function fiveCount(byte: number) {
  const count = (byte >> 5) & 0x07;
  return count >= 1 && count <= 5 ? count : 0;
}

/** First 0F block with exactly two palette LEDs (centre + ring). */
export function dualColorRingFromProgram(program: number[] | null | undefined): DualColorRing | null {
  const prog = (program || []).map((b) => b & 0xff);
  if (!prog.length) return null;
  const hasChase = prog.some((b, i) => b === 0x30 && prog[i + 1] === 0x7b);
  if (hasChase) return null;
  for (const ins of splitShowInstructions(prog)) {
    if (ins.bytes[0] !== 0x0f || ins.bytes.length < 3) continue;
    const count = fiveCount(ins.bytes[1] ?? 0);
    if (count !== 2) continue;
    return {
      centerPal: ins.bytes[1] & 0x1f,
      ringPal: ins.bytes[2] & 0x1f,
    };
  }
  return null;
}

function mbColPair(centerPal: number, ringPal: number) {
  return [
    [centerPal & 0x1f, ringPal & 0x1f, 255],
    [255, 255, 255],
    [255, 255, 255],
  ];
}

/** Split the strip for inner/outer roles (twinkle/shimmer ring looks). */
export function applyDualColorRingLayout(payload, dual: DualColorRing) {
  if (!payload || !dual) return payload;
  const active = (payload.seg || []).find((s) => Number(s.stop) > Number(s.start ?? 0));
  if (!active) return payload;
  const base = { ...active };
  const outer = {
    ...base,
    id: 0,
    start: 0,
    stop: STRIP_LED_COUNT,
    col: mbColPair(dual.centerPal, dual.ringPal),
  };
  const inner = {
    ...base,
    id: 1,
    start: Math.floor(STRIP_LED_COUNT * 0.35),
    stop: Math.ceil(STRIP_LED_COUNT * 0.65),
    col: mbColPair(dual.centerPal, dual.ringPal),
  };
  payload.seg = [outer, inner];
  payload.magicband = {
    ...(payload.magicband || {}),
    roles: [
      { id: 0, role: 'outer' },
      { id: 1, role: 'inner' },
    ],
  };
  return payload;
}