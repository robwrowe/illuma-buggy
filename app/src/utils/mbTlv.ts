/**
 * Shared MagicBand+ TLV / marker / classifier helpers for the phone.
 * RN stays receive-only: these functions never transmit.
 */

export function isMarkerTag(tag: number): boolean {
  return tag >= 0xe0 && tag <= 0xe3;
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
    const len = records[i + 1];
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

export function advertisedIdFromC0(payload: number[]): string | null {
  const rec = findRecord(payload, 0xc0) || (payload[0] === 0xc0
    ? { tag: 0xc0, len: payload[1] || 0, body: payload.slice(2), truncated: false }
    : null);
  if (!rec || rec.body.length < 8) return null;
  // C0 body typically starts with the 8-byte advertised ID after a status byte.
  const id = rec.body.length >= 9 ? rec.body.slice(1, 9) : rec.body.slice(0, 8);
  if (id.length !== 8) return null;
  return id.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}
