/**
 * Shared MagicBand+ TLV / marker / v0-v1 / 7-bit RGB decode.
 * Firmware findings: E0–E3 len 00 markers, then tag+len records.
 * Record length uses only the low 5 bits (max 31 value bytes).
 */

export const HOLD_SECS = [0, 0.5, 1, 2];
export const FADE_SECS = [0, 0.5, 1, 2];
export const FRAME_MS = [50, 100, 250, 500];

export function isMarkerTag(tag) {
  return tag >= 0xe0 && tag <= 0xe3;
}

export function recordLen(lenByte) {
  return Number(lenByte) & 0x1f;
}

export function stripMarker(payload) {
  const p = Array.from(payload || []);
  if (p.length >= 2 && isMarkerTag(p[0]) && p[1] === 0x00) {
    return { marker: p[0], records: p.slice(2) };
  }
  return { marker: null, records: p };
}

export function walkTlv(payload) {
  const { marker, records } = stripMarker(payload);
  const out = [];
  let i = 0;
  while (i + 1 < records.length) {
    const tag = records[i];
    const len = recordLen(records[i + 1]);
    const start = i + 2;
    const end = start + len;
    if (end > records.length) {
      out.push({ tag, len, body: records.slice(start), truncated: true });
      break;
    }
    out.push({ tag, len, body: records.slice(start, end), truncated: false });
    i = end;
  }
  return { marker, records: out, leftover: i < records.length && out.every((r) => !r.truncated) ? records.slice(i) : [] };
}

export function findRecord(payload, tag) {
  return walkTlv(payload).records.find((r) => r.tag === tag) || null;
}

export function decodeShowTiming(v0, v1) {
  const holdSec = HOLD_SECS[(v0 >> 6) & 3];
  const delayMs = (v0 & 0x3f) * 20;
  if ((v1 & 0xff) === 0) {
    return {
      holdSec,
      delayMs,
      frameMs: 100,
      fadeSec: 0,
      plays: 1,
      special: true,
      durationMs: delayMs + 3000 + holdSec * 1000,
    };
  }
  const frameMs = FRAME_MS[(v1 >> 6) & 3];
  const fadeSec = FADE_SECS[(v1 >> 4) & 3];
  const playsNibble = v1 & 0x0f;
  const plays = playsNibble === 0 ? 1 : playsNibble;
  const durationMs = delayMs + 30 * frameMs * plays + holdSec * 1000 + fadeSec * 1000;
  return { holdSec, delayMs, frameMs, fadeSec, plays, special: false, durationMs };
}

export function scale7To8(v) {
  if ((Number(v) & 0xff) === 0xf6) return 0;
  const n = (Number(v) & 0x7f) * 2;
  return n > 255 ? 255 : n;
}

export function decodeRgb7(r, g, b) {
  return {
    r7: r === 0xf6 ? 0xf6 : r & 0x7f,
    g7: g === 0xf6 ? 0xf6 : g & 0x7f,
    b7: b === 0xf6 ? 0xf6 : b & 0x7f,
    flicker: r === 0xf6 || g === 0xf6 || b === 0xf6,
    rgb: [scale7To8(r), scale7To8(g), scale7To8(b)],
  };
}

/** 0E color byte: low 5 bits palette, top 3 bits LED select. */
export function decodePaletteByte(byte) {
  const b = Number(byte) & 0xff;
  const maskBits = b & 0xe0;
  const led =
    maskBits === 0x20 ? 'tr'
      : maskBits === 0x40 ? 'br'
        : maskBits === 0x60 ? 'bl'
          : maskBits === 0x80 ? 'tl'
            : 'all';
  return { maskBits, palette: b & 0x1f, led, slot0: maskBits === 0x00 || maskBits === 0xa0 };
}

export function decodeFiveCountByte(byte) {
  const b = Number(byte) & 0xff;
  return { count: (b >> 5) & 0x07, palette: b & 0x1f };
}

function hexId(bytes) {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function recordOrBare(payload, tag) {
  const rec = findRecord(payload, tag);
  if (rec) return rec;
  const p = Array.from(payload || []);
  if (p[0] === tag) {
    return { tag, len: recordLen(p[1] || 0), body: p.slice(2), truncated: false };
  }
  return null;
}

/** C0 0F 01 01 <battery> <8-byte ID> 00 <fw ASCII x2> 00 */
export function parseC0Reply(payload) {
  const rec = recordOrBare(payload, 0xc0);
  if (!rec || rec.body.length < 11) return null;
  const body = rec.body;
  const documented = body.length >= 11 && body[0] === 0x01 && body[1] === 0x01;
  const idStart = documented ? 3 : (body.length >= 9 ? 1 : 0);
  if (idStart + 8 > body.length) return null;
  const firmware = documented && body.length >= 14
    ? String.fromCharCode(body[12], body[13]).replace(/\0/g, '')
    : '';
  return {
    id: hexId(body.slice(idStart, idStart + 8)),
    batteryPct: documented ? body[2] : null,
    firmware,
  };
}

/** C4 15 01 01 <8-byte ID> … ; firmware 40 uses C4 10 without a gesture byte. */
export function parseC4Reply(payload) {
  const rec = recordOrBare(payload, 0xc4);
  if (!rec || rec.body.length < 10) return null;
  const body = rec.body;
  const documented = body[0] === 0x01 && body[1] === 0x01;
  const idStart = documented ? 2 : 0;
  if (idStart + 8 > body.length) return null;
  const expStart = idStart + 8;
  const firmware = body.length >= expStart + 5
    ? String.fromCharCode(body[expStart + 3], body[expStart + 4]).replace(/\0/g, '')
    : '';
  return {
    id: hexId(body.slice(idStart, idStart + 8)),
    expId: body.length >= expStart + 2 ? ((body[expStart] << 8) | body[expStart + 1]) : null,
    result: body.length > expStart + 2 ? body[expStart + 2] : null,
    firmware,
    gesture: body.length > expStart + 6 ? body[expStart + 6] : null,
  };
}

export function advertisedIdFromC0(payload) {
  return parseC0Reply(payload)?.id || null;
}

const PROGRAM_LABELS = {
  0x0e: 'solid palette',
  0x0f: 'palette LEDs',
  0xd2: 'exact RGB',
  0x77: 'per-LED RGB',
  0x48: 'built-in',
  0x24: 'blank LEDs',
  0x78: 'center/ring slots',
  0x89: 'unit-number condition',
  0x29: 'palette gradient',
  0x12: 'palette gradient',
};

export function classifyDisneyPayload(payload) {
  const p = Array.from(payload || []);
  if (!p.length) return 'DISNEY';
  if (p[0] === 0xcf && p[1] === 0x0b) return 'WAND-CAST';
  if (p[0] === 0xcf && p[1] === 0x9b) return 'WAND-CF9B';
  if (p[0] === 0x0f && p[1] === 0x11) return 'WAND-IDLE';
  const walked = walkTlv(p);
  const tags = walked.records.map((r) => r.tag);
  if (tags.includes(0xe9)) return 'MB+';
  if (tags.includes(0xcc) || p[0] === 0xcc) return 'PING';
  if (tags.includes(0xc0) || p[0] === 0xc0) return 'C0';
  if (tags.includes(0xc4) || p[0] === 0xc4) return 'C4';
  if (tags.includes(0xc3) || p[0] === 0xc3) return 'C3';
  if (tags.includes(0xc5) || p[0] === 0xc5) return 'C5';
  if (tags.includes(0xc1) || p[0] === 0xc1) return 'C1';
  if (tags.includes(0xe4) || p[0] === 0xe4) return 'E4';
  if (tags.includes(0xe5) || p[0] === 0xe5) return 'E5';
  if (tags.includes(0xe6) || p[0] === 0xe6) return 'E6';
  if (walked.marker != null) return 'MARKER';
  if (p[0] === 0xe9) return 'SHOW';
  return 'DISNEY';
}

export function e9ProgramLabel(payload) {
  const rec = findRecord(payload, 0xe9);
  if (!rec || rec.body.length < 2) return '';
  const prog = rec.body.slice(2);
  const op = prog[0];
  const len = rec.len;
  if (op == null) return `E9 len=${len}`;
  const name = PROGRAM_LABELS[op];
  const hex = op.toString(16).toUpperCase().padStart(2, '0');
  return name ? `E9 ${hex} ${name}` : `E9 len=${len} op=${hex}`;
}

export function payloadHasE9(payload) {
  const p = Array.from(payload || []);
  if (p[0] === 0xe9) return true;
  return !!findRecord(p, 0xe9);
}

export function stripMarkerBytes(payload) {
  return stripMarker(payload).records;
}
