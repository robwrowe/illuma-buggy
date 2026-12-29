/** WandSimulator HTTP client — single place for company-ID byte rules. */

import {
  cancelShowMirror,
  mirrorPacketToWled,
  mirrorShowBodyToWled,
  packetFromWandLabLine,
  withWledMirror,
} from './wandLabDualSend';

const COMPANY_ID = '8301';
const SEND_TIMEOUT_MS = 8000;
const DEFAULT_LAST_HOLD_MS = 3000;

function baseUrl(ip) {
  const host = (ip || '').trim();
  if (!host) throw new Error('Set simulator IP first');
  return `http://${host}`;
}

export function bytesToHex(arr) {
  return (arr || []).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function parseHexToBytes(raw) {
  const clean = (raw || '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length < 2) return [];
  const arr = [];
  for (let i = 0; i + 1 < clean.length; i += 2) {
    arr.push(parseInt(clean.slice(i, i + 2), 16));
  }
  return arr;
}

/** 8-char MSB-first bit string for a byte (e.g. 0xA0 → "10100000"). */
export function byteToBitString(n) {
  return (Number(n) & 0xff).toString(2).padStart(8, '0');
}

/** Parse up to 8 bits; shorter strings are zero-padded on the left. Returns null if empty. */
export function parseBitStringToByte(s) {
  const clean = String(s || '').replace(/[^01]/g, '').slice(0, 8);
  if (!clean.length) return null;
  return parseInt(clean.padStart(8, '0'), 2) & 0xff;
}

/** Payload-only hex for POST /send {"hex":...} — firmware prepends 8301. */
export function payloadToSendHex(byteArray) {
  return bytesToHex(byteArray);
}

/** Full on-air bytes for POST /show — includes 8301 prefix. */
export function payloadToShowHex(byteArray) {
  const payload = bytesToHex(byteArray).toLowerCase();
  if (payload.startsWith(COMPANY_ID)) return payload;
  return COMPANY_ID + payload;
}

/** Strip fixed 8301 envelope only; keep e1/e2 session byte. */
export function stripCompanyId(hex) {
  const clean = (hex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  if (clean.startsWith(COMPANY_ID)) return clean.slice(4);
  return clean;
}

export function hasCompanyIdPrefix(hex) {
  return (hex || '').replace(/[^0-9a-fA-F]/gi, '').toLowerCase().startsWith(COMPANY_ID);
}

export function buildShowBodyFromPayloadRepeats(
  payloadBytes,
  repeatCount,
  dwellMs,
  lastHoldMs = DEFAULT_LAST_HOLD_MS,
) {
  const fullHex = payloadToShowHex(payloadBytes);
  const lines = [];
  const n = Math.max(1, Math.min(200, repeatCount | 0));
  for (let i = 0; i < n; i++) {
    const hold = i < n - 1 ? dwellMs : lastHoldMs;
    lines.push(`${hold} ${fullHex}`);
  }
  return lines.join('\n');
}

/** Normalize sweep target(s) to a sorted, unique index list. */
export function normalizeSweepIndices(sweepByteIndex) {
  if (sweepByteIndex == null) return [];
  const raw = Array.isArray(sweepByteIndex) ? sweepByteIndex : [sweepByteIndex];
  return [...new Set(raw.filter((i) => Number.isInteger(i) && i >= 0))].sort((a, b) => a - b);
}

function applySweepValue(baseBytes, sweepIndices, val) {
  const out = [...(baseBytes || [])];
  for (const idx of sweepIndices) {
    if (idx >= 0 && idx < out.length) out[idx] = val & 0xff;
  }
  return out;
}

/**
 * @param {number | number[] | null} sweepByteIndex — one or more byte positions to sweep
 * @param {number[] | null} [offBetween.offBytes] — payload sent between sweep values
 * @param {number} [offBetween.offWaitMs] — hold time after off before next sweep value
 */
export function buildShowBodyFromSweep(
  baseBytes,
  sweepByteIndex,
  startVal,
  endVal,
  stepVal,
  dwellMs,
  lastHoldMs = DEFAULT_LAST_HOLD_MS,
  offBetween = null,
) {
  const lines = [];
  const values = [];
  const sweepIndices = normalizeSweepIndices(sweepByteIndex);
  const step = Math.max(1, stepVal | 0);
  const forward = startVal <= endVal;
  const offBytes = offBetween?.offBytes?.length ? offBetween.offBytes : null;
  const offWaitMs = Math.max(50, Number(offBetween?.offWaitMs) || 1000);

  for (let v = startVal; forward ? v <= endVal : v >= endVal; v += forward ? step : -step) {
    values.push(v & 0xff);
  }
  const uniq = [...new Set(values)];

  uniq.forEach((val, i) => {
    const bytes = applySweepValue(baseBytes, sweepIndices, val);
    const isLast = i >= uniq.length - 1;
    const hold = isLast ? lastHoldMs : dwellMs;
    lines.push(`${hold} ${payloadToShowHex(bytes)}`);
    if (offBytes && !isLast) {
      lines.push(`${offWaitMs} ${payloadToShowHex(offBytes)}`);
    }
  });
  return { body: lines.join('\n'), values: uniq, offBetween: !!offBytes };
}

/** 0-based index into the /show step sequence (value + optional off-between steps). */
export function sweepTotalSteps(values, offBetween) {
  if (!values?.length) return 0;
  return offBetween ? values.length * 2 - 1 : values.length;
}

/** Payload bytes for one sweep step (before 8301 envelope). */
export function getSweepStepPayload(
  baseBytes,
  sweepByteIndex,
  values,
  stepIdx,
  offBetween,
  offBytes,
) {
  const base = baseBytes || [];
  if (!values?.length || stepIdx < 0) return [];
  if (offBetween && stepIdx % 2 === 1) {
    return offBytes?.length ? [...offBytes] : [];
  }
  const valIdx = offBetween ? Math.floor(stepIdx / 2) : stepIdx;
  if (valIdx < 0 || valIdx >= values.length) return [];
  return applySweepValue(base, normalizeSweepIndices(sweepByteIndex), values[valIdx]);
}

/** Build /show body from capture rows: [{ ts_ms?, hex }]. */
/** Build /show body from packet rows with per-step waitMs (payload bytes; 8301 added per step). */
export function buildShowBodyFromPackets(packets, lastHoldMs = DEFAULT_LAST_HOLD_MS) {
  if (!packets?.length) return '';
  const lines = [];
  for (let i = 0; i < packets.length; i++) {
    const p = packets[i];
    if (!p?.bytes?.length) continue;
    const hold = i < packets.length - 1
      ? Math.max(50, Number(p.waitMs) || DEFAULT_LAST_HOLD_MS)
      : Math.max(50, Number(p.waitMs) || lastHoldMs);
    lines.push(`${hold} ${payloadToShowHex(p.bytes)}`);
  }
  return lines.join('\n');
}

export function buildShowBodyFromCaptureRows(rows, fallbackHoldMs = DEFAULT_LAST_HOLD_MS) {
  const parsed = rows
    .map((r) => ({
      ts: r.ts_ms != null ? Number(r.ts_ms) : null,
      hex: (r.hex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase(),
    }))
    .filter((r) => r.hex.length >= 4);

  if (!parsed.length) return '';

  const lines = [];
  for (let i = 0; i < parsed.length; i++) {
    let hold = fallbackHoldMs;
    if (i < parsed.length - 1) {
      const a = parsed[i].ts;
      const b = parsed[i + 1].ts;
      if (a != null && b != null && b > a) hold = Math.max(50, b - a);
    }
    const hex = parsed[i].hex.startsWith(COMPANY_ID) ? parsed[i].hex : COMPANY_ID + parsed[i].hex;
    lines.push(`${hold} ${hex}`);
  }
  return lines.join('\n');
}

export async function getStatus(ip) {
  const res = await fetch(`${baseUrl(ip)}/status`);
  if (!res.ok) throw new Error(`Status failed (${res.status})`);
  return res.json();
}

export async function sendLine(ip, line) {
  const send = (async () => {
    const res = await fetch(`${baseUrl(ip)}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const j = await res.json();
    if (!j.ok) throw new Error('Simulator rejected command');
    return j;
  })();
  const packet = packetFromWandLabLine(line);
  if (!packet?.length) return send;
  return withWledMirror(send, packet);
}

export async function sendHex(ip, payloadBytes) {
  const send = (async () => {
    const res = await fetch(`${baseUrl(ip)}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hex: payloadToSendHex(payloadBytes) }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const j = await res.json();
    if (!j.ok) throw new Error('Simulator rejected payload');
    return j;
  })();
  return withWledMirror(send, payloadBytes);
}

export async function startShow(ip, body) {
  const res = await fetch(`${baseUrl(ip)}/show`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'Show rejected');
  void mirrorShowBodyToWled(body).catch(() => {});
  return j;
}

export async function stopShow(ip) {
  cancelShowMirror();
  const res = await fetch(`${baseUrl(ip)}/stop`, { method: 'POST' });
  const j = await res.json();
  if (!j.ok) throw new Error('Stop failed');
  return j;
}
