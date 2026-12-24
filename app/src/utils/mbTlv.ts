/**
 * Shared MagicBand+ TLV / marker / classifier helpers for the phone.
 * RN stays receive-only: these functions never transmit.
 * Record length uses only the low 5 bits (max 31 value bytes).
 */

export function isMarkerTag(tag: number): boolean {
  return tag >= 0xe0 && tag <= 0xe3;
}

export function recordLen(lenByte: number): number {
  return (Number(lenByte) || 0) & 0x1f;
}

export function stripMarker(payload: number[]): { marker: number | null; records: number[] } {
  const p = Array.from(payload || []);
  if (p.length >= 2 && isMarkerTag(p[0]) && p[1] === 0x00) {
    return { marker: p[0], records: p.slice(2) };
  }
  return { marker: null, records: p };
}

export interface TlvRecord {
  tag: number;
  len: number;
  body: number[];
  truncated: boolean;
}

export function walkTlv(payload: number[]): { marker: number | null; records: TlvRecord[] } {
  const { marker, records } = stripMarker(payload);
  const out: TlvRecord[] = [];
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
  return { marker, records: out };
}

export function findRecord(payload: number[], tag: number): TlvRecord | null {
  return walkTlv(payload).records.find((r) => r.tag === tag) || null;
}

export function classifyDisneyPayload(payload: number[]): string {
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

function hexId(bytes: number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function recordOrBare(payload: number[], tag: number): TlvRecord | null {
  const rec = findRecord(payload, tag);
  if (rec) return rec;
  if (payload[0] === tag) {
    return { tag, len: recordLen(payload[1] || 0), body: payload.slice(2), truncated: false };
  }
  return null;
}

export interface C0Reply {
  id: string;
  batteryPct: number | null;
  firmware: string;
}

/** C0 0F 01 01 <battery %> <8-byte ID> 00 <firmware, 2 ASCII chars> 00 */
export function parseC0Reply(payload: number[]): C0Reply | null {
  const rec = recordOrBare(payload, 0xc0);
  if (!rec || rec.body.length < 11) return null;
  const body = rec.body;
  const documented = body[0] === 0x01 && body[1] === 0x01;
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

export interface C4Reply {
  id: string;
  expId: number | null;
  result: number | null;
  firmware: string;
  gesture: number | null;
}

/** C4 15 01 01 <8-byte ID> … ; firmware 40 uses a shorter C4 10. */
export function parseC4Reply(payload: number[]): C4Reply | null {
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

export function advertisedIdFromC0(payload: number[]): string | null {
  return parseC0Reply(payload)?.id || null;
}

export function scale7To8(v: number): number {
  if ((v & 0xff) === 0xf6) return 0;
  const n = (v & 0x7f) * 2;
  return n > 255 ? 255 : n;
}
