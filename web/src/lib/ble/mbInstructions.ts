/**
 * MagicBand+ show-program instruction splitter and labels.
 * Lengths follow the firmware-61 instruction walker. A 0 length or overrun
 * keeps the rest of the program as one unknown chunk.
 */
const PALETTE_NAMES = [
  'sky blue', 'cornflower blue', 'royal blue', 'indigo', 'blue', 'lavender',
  'light lavender', 'violet', 'purple', 'light pink-purple', 'orchid', 'magenta',
  'hot pink', 'pink', 'crimson', 'amber', 'light orange', 'amber', 'yellow',
  'dark orange', 'orange', 'red', 'cyan', 'mint', 'teal green', 'green', 'lime',
  'cool white', 'white', 'black (off)', 'personal color', 'random',
];

const HOLD_SECS = [0, 0.5, 1, 2];
const FADE_SECS = [0, 0.5, 1, 2];
const FRAME_MS = [50, 100, 250, 500];

export type ShowInstructionKind =
  | 'palette'
  | 'set-register'
  | 'run-builtin'
  | 'params'
  | 'wait'
  | 'spin'
  | 'vibration'
  | 'condition'
  | 'layout'
  | 'unknown';

export interface ShowInstruction {
  offset: number;
  bytes: number[];
  hex: string;
  kind: ShowInstructionKind;
  label: string;
}

function hexByte(n: number) {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function hexBytes(bytes: number[]) {
  return bytes.map(hexByte).join('');
}

function paletteName(idx: number) {
  return PALETTE_NAMES[idx & 0x1f] || 'unknown';
}

function showDurationMs(v0: number, v1: number) {
  const holdSec = HOLD_SECS[(v0 >> 6) & 3];
  const delayMs = (v0 & 0x3f) * 20;
  if ((v1 & 0xff) === 0) return delayMs + 3000 + holdSec * 1000;
  const frameMs = FRAME_MS[(v1 >> 6) & 3];
  const fadeSec = FADE_SECS[(v1 >> 4) & 3];
  const playsNibble = v1 & 0x0f;
  const plays = playsNibble === 0 ? 1 : playsNibble;
  return delayMs + 30 * frameMs * plays + holdSec * 1000 + fadeSec * 1000;
}

function showFrameMs(v1: number) {
  if ((v1 & 0xff) === 0) return 100;
  return FRAME_MS[(v1 >> 6) & 3];
}

export function instructionLength(p: number[], i: number): number {
  const o = p[i];
  const a = p[i + 1] ?? 0;
  if (o >= 0xc0 && o <= 0xdf) return (o & 15) + 3;
  if (o >= 0x50 && o <= 0x5f) return (o & 7) + 2;
  if (o >= 0x80 && o <= 0x8f) return (o & 7) === 4 ? 4 : 3;
  if (o >= 0x48 && o <= 0x4b) return o & 2 ? 3 : 2;
  if (o >= 0xf0 || (o >= 0xa0 && o <= 0xbf) || (o >= 0x60 && o <= 0x6f)) return 1;
  if (o === 0x0f) return (a >> 5) >= 1 && (a >> 5) <= 5 ? 1 + (a >> 5) : 0;
  if (o === 0x0a) return 3 + Math.min((p[i + 2] ?? 0) & 15, 8);
  if (o === 0x12 || o === 0x28 || o === 0x29) return 2 + (a & 15);
  if (o === 0x14) return p.length - i;
  if ([0x01, 0x0b, 0x0c, 0x0e, 0x11, 0x2a, 0x2b, 0x44, 0x45, 0x46, 0x47, 0x7a, 0x7b].includes(o)) return 2;
  if ([0x02, 0x06, 0x2e, 0x2f, 0x33].includes(o)) return 3;
  if (o === 0x22) return 4;
  if (o === 0x23 || o === 0x32) return 5;
  if (o === 0x10 || o === 0x13) return 6;
  if ([0x00, 0x09, 0x0d, 0x20, 0x21, 0x24, 0x25, 0x26, 0x27, 0x2c, 0x2d, 0x30, 0x31, 0x34, 0x35].includes(o) || (o >= 0x70 && o <= 0x7f)) return 1;
  return 0;
}

function instructionKind(bytes: number[]): ShowInstructionKind {
  const o = bytes[0];
  if (o == null) return 'unknown';
  if (o === 0x0e || o === 0x0f || o === 0xd2 || o === 0xd5 || o === 0x77) return 'palette';
  if (o >= 0xc0 && o <= 0xdf) return 'set-register';
  if (o >= 0x48 && o <= 0x4b) return 'run-builtin';
  if (o >= 0x50 && o <= 0x5f) return 'params';
  if (o >= 0xf1 && o <= 0xff) return 'wait';
  if (o === 0x30 || o === 0x31) return 'spin';
  if (o >= 0xb0 && o <= 0xbb) return 'vibration';
  if (o === 0xa0 || (o >= 0x44 && o <= 0x47)) return 'condition';
  if (o === 0x78 || o === 0x7a || o === 0x7b) return 'layout';
  return 'unknown';
}

function colorSlotLabel(raw: number) {
  const pal = raw & 0x1f;
  const high = raw & 0xe0;
  const name = paletteName(pal);
  if (!high) return name;
  return `${name} (slot bits ${hexByte(high)})`;
}

export function labelShowInstruction(bytes: number[]): string {
  if (!bytes.length) return 'unknown';
  const o = bytes[0] & 0xff;
  if (o === 0x0e && bytes[1] != null) {
    if (bytes[1] === 0xfd) return 'black stop';
    return `color ${colorSlotLabel(bytes[1])}`;
  }
  if (o === 0x0f && bytes[1] != null) {
    const count = (bytes[1] >> 5) & 0x07;
    const colors = bytes.slice(1, 1 + count).map(colorSlotLabel);
    return count >= 1 && count <= 5 ? `palette LEDs: ${colors.join(', ')}` : 'unknown';
  }
  if (o === 0xd2 && bytes[1] === 0x55 && bytes.length >= 5) {
    return `exact RGB ${bytes.slice(2, 5).map(hexByte).join(' ')}`;
  }
  if (o === 0xd5 && bytes[1] === 0x55 && bytes.length >= 8) {
    return `exact RGB A ${bytes.slice(2, 5).map(hexByte).join(' ')} B ${bytes.slice(5, 8).map(hexByte).join(' ')}`;
  }
  if (o === 0x77) return 'five exact RGB colors';
  if (o === 0x7a && bytes[1] != null) return `LED mask ${hexByte(bytes[1])}`;
  if (o === 0x7b && bytes[1] != null) return `step time ${hexByte(bytes[1])}`;
  if (o === 0x78) return 'layout centre A, ring B';
  if (o >= 0x48 && o <= 0x4b && bytes[1] != null) {
    return `run built-in ${hexByte(bytes[1])}`;
  }
  if (o >= 0x50 && o <= 0x5f) {
    if (o === 0x5c && bytes[1] != null) {
      const rest = bytes.slice(2).map(hexByte).join(' ') || 'none';
      return `routine parameters: step time ${bytes[1]} frames; other values ${rest} unknown`;
    }
    return `routine parameters ${bytes.slice(1).map(hexByte).join(' ')}`;
  }
  if (o >= 0xf1 && o <= 0xff) return `wait ${((o - 0xf0) / 10).toFixed(1)} s`;
  if (o === 0xf0) return 'wait / loop marker F0';
  if (o === 0x30) return 'rotate picture forward';
  if (o === 0x31) return 'rotate picture reverse';
  if (o >= 0xb0 && o <= 0xbb) {
    return (o & 0x0f) === 0 ? 'vibration: none' : `vibration pattern ${o & 0x0f}`;
  }
  if (o === 0xa0) return 'condition / loop start';
  if (o >= 0xc0 && o <= 0xdf) {
    return `set register ${hexByte(o)} ${bytes.slice(1).map(hexByte).join(' ')}`.trim();
  }
  if (o === 0x28) return 'custom gradient setup';
  return `unknown ${hexBytes(bytes)}`;
}

export function splitShowInstructions(program: number[]): ShowInstruction[] {
  const prog = (program || []).map((b) => b & 0xff);
  const out: ShowInstruction[] = [];
  let i = 0;
  while (i < prog.length) {
    const n = instructionLength(prog, i);
    if (!n || i + n > prog.length) {
      const bytes = prog.slice(i);
      out.push({
        offset: i,
        bytes,
        hex: hexBytes(bytes),
        kind: 'unknown',
        label: `unknown ${hexBytes(bytes)}`,
      });
      break;
    }
    const bytes = prog.slice(i, i + n);
    out.push({
      offset: i,
      bytes,
      hex: hexBytes(bytes),
      kind: instructionKind(bytes),
      label: labelShowInstruction(bytes),
    });
    i += n;
  }
  return out;
}

function fiveLedSentence(bytes: number[]) {
  if (bytes[0] !== 0x0f || bytes[1] == null) return '';
  const count = (bytes[1] >> 5) & 0x07;
  if (count < 1 || count > 5) return '';
  const names = ['centre', 'top right', 'bottom right', 'bottom left', 'top left'];
  const parts: string[] = [];
  for (let n = 0; n < count; n += 1) {
    const raw = bytes[1 + n] ?? 0;
    const pal = raw & 0x1f;
    if (pal === 0x1d) continue;
    parts.push(`${names[n]} ${paletteName(pal)}`);
  }
  return parts.length ? parts.join(', ') : 'all LEDs off';
}

export function describeShowProgram(program: number[], v0 = 0, v1 = 0x09): string {
  const instructions = splitShowInstructions(program);
  const durationMs = showDurationMs(v0, v1);
  const frameMs = showFrameMs(v1);
  const duration = `${(durationMs / 1000).toFixed(1)} seconds`;
  const vib = [...instructions].reverse().find((ins) => ins.kind === 'vibration');
  const buzz = !vib ? 'No buzz.' : vib.bytes[0] === 0xb0 ? 'No buzz.' : `Buzz pattern ${vib.bytes[0] & 0x0f}.`;

  const pal = instructions.find((ins) => ins.bytes[0] === 0x0f);
  const run = instructions.find((ins) => ins.kind === 'run-builtin');
  const params = instructions.find((ins) => ins.bytes[0] === 0x5c);
  if (pal && run?.bytes[1] === 0xab && params) {
    const lit = fiveLedSentence(pal.bytes);
    const stepFrames = params.bytes[1];
    const stepSec = stepFrames != null ? ((stepFrames * frameMs) / 1000).toFixed(2) : 'unknown';
    return `${lit} take turns, ${stepSec} s each, for ${duration}. ${buzz}`;
  }

  const labels = instructions
    .filter((ins) => ins.kind !== 'vibration')
    .map((ins) => ins.label);
  const body = labels.length ? labels.join('; ') : 'unknown program';
  return `${body}. ${duration}. ${buzz}`;
}

export function waitBytesForMs(ms: number): number[] {
  let remain = Math.max(0, Math.round(ms / 100) * 100);
  const out: number[] = [];
  while (remain > 0) {
    const chunk = Math.min(1500, remain);
    const tenths = Math.max(1, Math.min(15, Math.round(chunk / 100)));
    out.push(0xf0 | tenths);
    remain -= tenths * 100;
  }
  return out;
}
