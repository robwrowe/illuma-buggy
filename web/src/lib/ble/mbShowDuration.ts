/**
 * MagicBand on-time for WLED `magicband.duration`.
 *
 * Packet `durationMs` from decodeShowTiming is the whole window:
 * delay + 30 × frame period × plays + hold + fade.
 * WLED duration is only the on-time after delay and before fade.
 */
import { decodeShowTiming } from './mbShowProgram';

export const SEND_SHOW_DURATION_KEY = 'wandlab-send-show-duration';

/** Default on. Stored as `0` to leave the look up. */
export function readSendShowDuration() {
  try {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem(SEND_SHOW_DURATION_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeSendShowDuration(on: boolean) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SEND_SHOW_DURATION_KEY, on ? '1' : '0');
  } catch {
    /* quota / private mode */
  }
}

/** On-time in milliseconds: 30 × frame period × plays + hold. v1 0 is 3000 ms plus hold. */
export function magicBandOnTimeMs(v0: number, v1: number) {
  const timing = decodeShowTiming(v0, v1);
  const holdMs = Math.round(Number(timing.holdSec) * 1000);
  if (timing.special) return 3000 + holdMs;
  return 30 * timing.frameMs * timing.plays + holdMs;
}

export function magicBandShowTimingFields(v0: number, v1: number) {
  const v0b = Number(v0) & 0xff;
  const v1b = Number(v1) & 0xff;
  const timing = decodeShowTiming(v0b, v1b);
  return {
    duration: magicBandOnTimeMs(v0b, v1b),
    fade: v1b === 0 ? 0 : (v1b >> 4) & 3,
    delay: v0b & 0x3f,
    frame: v1b === 0 ? 1 : (v1b >> 6) & 3,
    hold: (v0b >> 6) & 3,
    packetPlays: timing.plays,
  };
}

/**
 * Attach packet frame and plays 0. When `sendDuration` is on, also send the
 * on-time, fade, and delay so WLED can run the timed window.
 * When it is off, omit duration so the look stays up.
 */
export function attachMagicBandShowTiming(payload, v0: number, v1: number, sendDuration: boolean) {
  if (!payload) return payload;
  const fields = magicBandShowTimingFields(v0, v1);
  const magicband: Record<string, unknown> = {
    ...(payload.magicband || {}),
    frame: fields.frame,
    plays: 0,
  };
  if (sendDuration && fields.duration > 0) {
    magicband.duration = fields.duration;
    magicband.fade = fields.fade;
    magicband.delay = fields.delay;
    magicband.hold = fields.hold;
  } else {
    delete magicband.duration;
  }
  payload.magicband = magicband;
  return payload;
}
