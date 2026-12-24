export interface MagicBandPoolEntry {
  id: string;
  name: string;
  longRangeId: string;
  advertisedId: string;
  firmware: string;
  batteryPct: number | null;
  lastSeenAt: number | null;
  lastRssi: number | null;
  group: number;
  party: string;
  notes: string;
}

function hexBytes(raw: unknown, len: number): string {
  const clean = String(raw || '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length !== len * 2) return '';
  return clean.toUpperCase();
}

export function normalizeMagicBand(raw: unknown, fallbackId: string): MagicBandPoolEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const id = typeof src.id === 'string' && src.id ? src.id : fallbackId;
  return {
    id,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.trim() : 'Band',
    longRangeId: hexBytes(src.longRangeId, 8),
    advertisedId: hexBytes(src.advertisedId, 8),
    firmware: typeof src.firmware === 'string' ? src.firmware : String(src.firmware ?? ''),
    batteryPct: Number.isFinite(Number(src.batteryPct)) ? Number(src.batteryPct) : null,
    lastSeenAt: Number.isFinite(Number(src.lastSeenAt)) ? Number(src.lastSeenAt) : null,
    lastRssi: Number.isFinite(Number(src.lastRssi)) ? Number(src.lastRssi) : null,
    group: Math.max(0, Math.min(255, Number(src.group) || 0)),
    party: hexBytes(src.party, 4),
    notes: typeof src.notes === 'string' ? src.notes : '',
  };
}

export function normalizeMagicBands(raw: unknown): MagicBandPoolEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row, i) => normalizeMagicBand(row, `band${i}`))
    .filter((row): row is MagicBandPoolEntry => !!row);
}

export function newBandId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
