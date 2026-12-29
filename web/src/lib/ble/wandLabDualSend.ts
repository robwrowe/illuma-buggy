/**
 * Optional Wand Lab mirror: when enabled, packet sends also fire the matching
 * WLED look so the band and the strip update together.
 */
import { LS_KEY, migrateConfig } from '../config';
import { SW_FX_PRESET_BYTES } from './mbConstants';
import {
  buildMbBenchWake,
  buildMbDual,
  buildMbFive,
  buildMbRgb,
  buildMbSingle,
} from './mbPayloads';
import { hexToBytes } from './e9Decode';
import { fireShowOnWled, type ShowWledFireMode } from './showWledFire';

export const DUAL_SEND_FLAG_KEY = 'wandlab-also-wled';
export const DUAL_SEND_MODE_KEY = 'wandlab-wled-mode';
export const REDUCE_ANIMATION_KEY = 'wandlab-reduce-animation';

let liveConfig = null;

/** Keep dual-send on the same mapping the open web tool is editing. */
export function setDualSendLiveConfig(data) {
  liveConfig = data || null;
}

const PALETTE_NAMES = {
  cyan: 0, purple: 1, blue: 2, 'midnight-blue': 3, 'blue-2': 4, 'bright-purple': 5,
  lavender: 6, 'purple-2': 7, pink: 8, 'pink-2': 9, 'pink-3': 10, 'pink-4': 11,
  'pink-5': 12, 'pink-6': 13, 'pink-7': 14, 'yellow-orange': 15, yellow: 15,
  'off-yellow': 16, 'yellow-orange-2': 17, lime: 18, orange: 19, 'red-orange': 20,
  red: 21, 'cyan-2': 22, 'cyan-3': 23, 'cyan-4': 24, green: 25, 'lime-green': 26,
  white: 27, 'white-2': 28, off: 29, unique: 30, random: 31,
};

const WAND_CAST_SIG = [0xcf, 0x0b, 0x00, 0xc4, 0x20, 0x22];

export function readDualSendEnabled() {
  try {
    return localStorage.getItem(DUAL_SEND_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeDualSendEnabled(on) {
  localStorage.setItem(DUAL_SEND_FLAG_KEY, on ? '1' : '0');
}

export function readDualSendMode(): ShowWledFireMode {
  try {
    return localStorage.getItem(DUAL_SEND_MODE_KEY) === 'direct' ? 'direct' : 'rules';
  } catch {
    return 'rules';
  }
}

export function writeDualSendMode(mode: ShowWledFireMode) {
  localStorage.setItem(DUAL_SEND_MODE_KEY, mode === 'direct' ? 'direct' : 'rules');
}

export function readReduceAnimation() {
  try {
    return localStorage.getItem(REDUCE_ANIMATION_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeReduceAnimation(on: boolean) {
  localStorage.setItem(REDUCE_ANIMATION_KEY, on ? '1' : '0');
}

export function readDualSendWledIp() {
  try {
    return (localStorage.getItem('wled-ip') || '4.3.2.1').trim();
  } catch {
    return '4.3.2.1';
  }
}

function readActiveConfig() {
  if (liveConfig?.mbMapping) return liveConfig;
  try {
    const raw = localStorage.getItem(LS_KEY);
    return migrateConfig(raw ? JSON.parse(raw) : null);
  } catch {
    return migrateConfig(null);
  }
}

function paletteIndex(word) {
  const key = String(word || '').trim().toLowerCase();
  if (key in PALETTE_NAMES) return PALETTE_NAMES[key];
  const n = Number(key);
  return Number.isFinite(n) ? (n & 0x1f) : 0;
}

/** Reconstruct the payload a WandSimulator `line` command broadcasts, when it is a single packet. */
export function packetFromWandLabLine(line) {
  const parts = String(line || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  if (parts[0] === 'raw' && parts[1]) return hexToBytes(parts.slice(1).join(''));
  if (parts[0] === 'wake' && parts.length === 1) return buildMbBenchWake();
  if (parts[0] === 'mb' && parts[1] === 'rainbow') return buildMbFive(0, 2, 21, 8, 19);
  if (parts[0] === 'mb' && parts[1] === 'dual' && parts.length >= 4) {
    return buildMbDual(paletteIndex(parts[2]), paletteIndex(parts[3]));
  }
  if (parts[0] === 'mb' && parts[1] === 'rgb' && parts.length >= 5) {
    return buildMbRgb(Number(parts[2]), Number(parts[3]), Number(parts[4]));
  }
  if (parts[0] === 'mb' && parts[1] === 'five' && parts.length >= 7) {
    return buildMbFive(
      paletteIndex(parts[2]),
      paletteIndex(parts[3]),
      paletteIndex(parts[4]),
      paletteIndex(parts[5]),
      paletteIndex(parts[6]),
    );
  }
  if (parts[0] === 'mb' && parts[2] === 'mask' && parts[3] != null) {
    return buildMbSingle(paletteIndex(parts[1]), Number(parts[3]) || 0);
  }
  if (parts[0] === 'mb' && parts[1] && parts[1] !== 'loop') {
    return buildMbSingle(paletteIndex(parts[1]));
  }
  if (parts[0] === 'sw' && parts[1] === 'solid' && parts[2]) {
    return buildMbSingle(paletteIndex(parts[2]));
  }
  if ((parts[0] === 'cast' && parts[1]) || (parts[0] === 'sw' && parts[1] === 'cast' && parts[2])) {
    return [...WAND_CAST_SIG, 0, 0, 0, 0, 0, 0, paletteIndex(parts[2] || parts[1])];
  }
  if (parts[0] === 'legacy' && parts[1]) {
    return [0xcf, 0x9b, 0x00, 0xc4, 0x29, 0x22, 0xef, 0xd8, 0x19, 0xf2, 0x2a, paletteIndex(parts[1])];
  }
  if (parts[0] === 'sw' && parts[1] === 'fx' && SW_FX_PRESET_BYTES[parts[2]]) {
    return [...SW_FX_PRESET_BYTES[parts[2]]];
  }
  return null;
}

export function parseShowBodySteps(body) {
  return String(body || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^(\d+)\s+([0-9a-fA-F]+)$/.exec(line);
      if (!match) return null;
      return { holdMs: Math.max(50, Number(match[1]) || 50), hex: match[2] };
    })
    .filter(Boolean);
}

function isUnmatchedLook(err) {
  const msg = String(err?.message || err || '');
  return /No (direct MagicBand show look|enabled rule) matches/i.test(msg);
}

/** Fire WLED for one packet when the dual-send flag is on. Unmatched packets are skipped. */
export async function mirrorPacketToWled(hexOrBytes) {
  if (!readDualSendEnabled()) return null;
  const host = readDualSendWledIp();
  if (!host) throw new Error('Enter a WLED IP');
  const config = readActiveConfig();
  try {
    const unitNumber = Number(config.mbMapping?.unitNumber);
    return await fireShowOnWled({
      hex: hexOrBytes,
      mode: readDualSendMode(),
      mapping: config.mbMapping || null,
      presets: config.presets || [],
      wledIp: host,
      unitNumber: Number.isFinite(unitNumber) ? unitNumber : 0,
      reduceAnimation: readReduceAnimation(),
    });
  } catch (err) {
    if (isUnmatchedLook(err)) return { skipped: true, reason: err.message };
    throw err;
  }
}

let showMirrorToken = 0;

export function cancelShowMirror() {
  showMirrorToken += 1;
}

/** Play the same /show steps onto WLED while the simulator broadcasts them. */
export async function mirrorShowBodyToWled(body) {
  if (!readDualSendEnabled()) return;
  const steps = parseShowBodySteps(body);
  if (!steps.length) return;
  const token = ++showMirrorToken;
  for (const step of steps) {
    if (token !== showMirrorToken) return;
    await mirrorPacketToWled(step.hex);
    await new Promise((resolve) => setTimeout(resolve, step.holdMs));
  }
}

export async function withWledMirror(simPromise, hexOrBytes) {
  if (!readDualSendEnabled()) return simPromise;
  const [simResult, wledResult] = await Promise.allSettled([
    simPromise,
    mirrorPacketToWled(hexOrBytes),
  ]);
  if (simResult.status === 'rejected') throw simResult.reason;
  if (wledResult.status === 'rejected') {
    const reason = wledResult.reason?.message || String(wledResult.reason);
    throw new Error(`Simulator sent. WLED: ${reason}`);
  }
  return simResult.value;
}
