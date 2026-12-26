/**
 * MagicBand+ built-in gradient tables (D0 0E xx).
 * Colour names are the nearest firmware palette entry.
 * Evidence: firmware 61 in emulation. Not checked on a band.
 */
import { splitShowInstructions } from './mbInstructions';

const PALETTE_HEX = [
  '#64C8FF', '#4489FF', '#1050FD', '#2800FF', '#0000FF', '#B74DFF', '#D799FF', '#6009E3',
  '#AF00FF', '#F361F3', '#C336C3', '#C10BC1', '#FF00E8', '#FF00C8', '#FF000A', '#FF8205',
  '#FFA020', '#FF8C05', '#FFFF00', '#FF6400', '#FF3200', '#FF0000', '#00FFFF', '#32FFC8',
  '#00C878', '#00FF00', '#6EFF00', '#E6E6FF', '#FFFFFF', '#000000', '#FF9933', '#FF00FF',
];

export interface GradientStop {
  from: number;
  to: number;
  name: string;
  pal: number;
}

export interface GradientTable {
  id: number;
  label: string;
  stops: GradientStop[];
  custom?: boolean;
}

const PAL_BY_NAME: Record<string, number> = {
  red: 0x15,
  orange: 0x14,
  yellow: 0x12,
  green: 0x19,
  mint: 0x17,
  blue: 0x04,
  purple: 0x08,
  orchid: 0x0a,
  lavender: 0x05,
  'light lavender': 0x06,
  crimson: 0x0e,
  'royal blue': 0x02,
  off: 0x1d,
  pink: 0x0d,
  amber: 0x0f,
  'dark orange': 0x13,
  'light orange': 0x10,
  'amber 11': 0x11,
  cyan: 0x16,
  white: 0x1c,
  'hot pink': 0x0c,
  violet: 0x07,
  indigo: 0x03,
  cornflower: 0x01,
};

function palHex(pal: number) {
  return PALETTE_HEX[pal & 0x1f] || '#000000';
}

function stop(from: number, to: number, name: string): GradientStop {
  return { from, to, name, pal: PAL_BY_NAME[name] ?? 0x1d };
}

function evenStops(names: string[]): GradientStop[] {
  return names.map((name, i) => {
    const from = Math.round((i * 256) / names.length);
    const to = Math.round(((i + 1) * 256) / names.length) - 1;
    return stop(from, Math.max(from, to), name);
  });
}

function table(id: number, summary: string, stops: GradientStop[], custom = false): GradientTable {
  const hex = id.toString(16).toUpperCase().padStart(2, '0');
  return { id, label: `${hex} — ${summary}`, stops, custom };
}

export const GRADIENT_TABLES: GradientTable[] = [
  table(0x80, 'rainbow', [
    stop(0, 37, 'red'), stop(38, 73, 'orange'), stop(74, 109, 'yellow'),
    stop(110, 147, 'green'), stop(148, 183, 'mint'), stop(184, 219, 'blue'), stop(220, 255, 'purple'),
  ]),
  table(0x81, 'orchid / lavender / crimson', [
    stop(0, 63, 'orchid'), stop(64, 127, 'lavender'), stop(128, 191, 'light lavender'), stop(192, 255, 'crimson'),
  ]),
  table(0x82, 'blue / royal / orange', [
    stop(0, 85, 'blue'), stop(86, 171, 'royal blue'), stop(172, 255, 'orange'),
  ]),
  table(0x83, 'red / pink / blue / green / orange steps', evenStops([
    'red', 'off', 'pink', 'off', 'blue', 'off', 'green', 'off', 'orange', 'off',
  ])),
  table(0x84, 'amber mix', [
    stop(0, 63, 'amber'), stop(64, 127, 'dark orange'), stop(128, 191, 'light orange'), stop(192, 255, 'amber 11'),
  ]),
  table(0x85, 'red through pink', [
    stop(0, 37, 'red'), stop(38, 73, 'orange'), stop(74, 109, 'yellow'),
    stop(110, 147, 'green'), stop(148, 183, 'cyan'), stop(184, 219, 'blue'), stop(220, 255, 'pink'),
  ]),
  table(0x86, 'red / white / blue', [
    stop(0, 85, 'red'), stop(86, 171, 'white'), stop(172, 255, 'blue'),
  ]),
  table(0x87, 'green / white / red', [
    stop(0, 85, 'green'), stop(86, 171, 'white'), stop(172, 255, 'red'),
  ]),
  table(0x88, 'hot pink / mint', [
    stop(0, 127, 'hot pink'), stop(128, 255, 'mint'),
  ]),
  table(0x89, 'purple mix', [
    stop(0, 63, 'purple'), stop(64, 127, 'violet'), stop(128, 191, 'light lavender'), stop(192, 255, 'lavender'),
  ]),
  table(0x8a, 'orange / pink / red', [
    stop(0, 85, 'orange'), stop(86, 171, 'pink'), stop(172, 255, 'red'),
  ]),
  table(0x8b, 'red / cyan / yellow', [
    stop(0, 85, 'red'), stop(86, 171, 'cyan'), stop(172, 255, 'yellow'),
  ]),
  table(0x8c, 'red / blue / off', [
    stop(0, 63, 'red'), stop(64, 127, 'blue'), stop(128, 255, 'off'),
  ]),
  table(0x8d, 'white / cyan / off', [
    stop(0, 63, 'white'), stop(64, 127, 'cyan'), stop(128, 255, 'off'),
  ]),
  table(0x8e, 'pink / red / off', [
    stop(0, 63, 'pink'), stop(64, 127, 'red'), stop(128, 255, 'off'),
  ]),
  table(0x8f, 'orange / blue / pink', [
    stop(0, 85, 'orange'), stop(86, 171, 'blue'), stop(172, 255, 'pink'),
  ]),
  table(0x90, 'red / green / blue', [
    stop(0, 85, 'red'), stop(86, 171, 'green'), stop(172, 255, 'blue'),
  ]),
  table(0x91, 'pink / cyan / blue', [
    stop(0, 85, 'pink'), stop(86, 171, 'cyan'), stop(172, 255, 'blue'),
  ]),
  table(0x92, 'pink / yellow / red', [
    stop(0, 85, 'pink'), stop(86, 171, 'yellow'), stop(172, 255, 'red'),
  ]),
  table(0x93, 'pink / orange / yellow', [
    stop(0, 85, 'pink'), stop(86, 171, 'orange'), stop(172, 255, 'yellow'),
  ]),
  table(0x94, 'pink / light lavender / dark orange', [
    stop(0, 85, 'pink'), stop(86, 171, 'light lavender'), stop(172, 255, 'dark orange'),
  ]),
  table(0x95, 'crimson / indigo / orange', [
    stop(0, 85, 'crimson'), stop(86, 171, 'indigo'), stop(172, 255, 'orange'),
  ]),
  table(0x96, 'yellow / orange / purple', [
    stop(0, 85, 'yellow'), stop(86, 171, 'orange'), stop(172, 255, 'purple'),
  ]),
  table(0x97, 'indigo / cyan / light lavender', [
    stop(0, 85, 'indigo'), stop(86, 171, 'cyan'), stop(172, 255, 'light lavender'),
  ]),
  table(0x98, 'purple / pink / blue', [
    stop(0, 85, 'purple'), stop(86, 171, 'pink'), stop(172, 255, 'blue'),
  ]),
  table(0x99, 'cyan / green / blue', [
    stop(0, 85, 'cyan'), stop(86, 171, 'green'), stop(172, 255, 'blue'),
  ]),
  table(0x9a, 'blue / cornflower / light lavender', [
    stop(0, 85, 'blue'), stop(86, 171, 'cornflower'), stop(172, 255, 'light lavender'),
  ]),
  table(0x9b, 'orange / pink', [stop(0, 127, 'orange'), stop(128, 255, 'pink')]),
  table(0x9c, 'crimson / yellow', [stop(0, 127, 'crimson'), stop(128, 255, 'yellow')]),
  table(0x9d, 'pink / yellow', [stop(0, 127, 'pink'), stop(128, 255, 'yellow')]),
  table(0x9e, 'orange / blue', [stop(0, 127, 'orange'), stop(128, 255, 'blue')]),
  table(0x9f, 'red / pink', [stop(0, 127, 'red'), stop(128, 255, 'pink')]),
  table(0xa0, 'blue / cyan', [stop(0, 127, 'blue'), stop(128, 255, 'cyan')]),
  table(0xa1, 'purple / red', [stop(0, 127, 'purple'), stop(128, 255, 'red')]),
  table(0xa2, 'pink / indigo', [stop(0, 127, 'pink'), stop(128, 255, 'indigo')]),
  table(0xa3, 'mint / purple', [stop(0, 127, 'mint'), stop(128, 255, 'purple')]),
  table(0x7f, 'custom gradient', [], true),
  table(0xfe, 'custom gradient', [], true),
  table(0xff, 'custom gradient', [], true),
];

export const GRADIENTS = GRADIENT_TABLES.map((g) => ({ id: g.id, label: g.label }));

export function gradientTable(id: number): GradientTable | undefined {
  return GRADIENT_TABLES.find((g) => g.id === (id & 0xff));
}

export function gradientStopAt(id: number, position: number): GradientStop | null {
  const tableRow = gradientTable(id);
  if (!tableRow || tableRow.custom || !tableRow.stops.length) return null;
  const pos = position & 0xff;
  return tableRow.stops.find((s) => pos >= s.from && pos <= s.to) || tableRow.stops[tableRow.stops.length - 1];
}

export function gradientHexAt(id: number, position: number): string {
  const found = gradientStopAt(id, position);
  return found ? palHex(found.pal) : '#000000';
}

export function gradientSwatchCss(id: number): string {
  const tableRow = gradientTable(id);
  if (!tableRow || tableRow.custom || !tableRow.stops.length) {
    return 'linear-gradient(90deg, #444, #888)';
  }
  const parts = tableRow.stops.map((s) => {
    const hex = palHex(s.pal);
    const a = ((s.from / 255) * 100).toFixed(1);
    const b = ((s.to / 255) * 100).toFixed(1);
    return `${hex} ${a}%, ${hex} ${b}%`;
  });
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

export function gradientPickerOptions() {
  return GRADIENT_TABLES.map((g) => ({
    value: String(g.id),
    label: g.label,
    searchText: `${g.label} ${g.stops.map((s) => s.name).join(' ')}`,
  }));
}

export interface MbGradientMapEntry {
  pal: number;
  colors: string[];
}

export function gradientMapKey(id: number) {
  return String(id & 0xff);
}

function normalizeGradientHex(value: unknown) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`;
  return '';
}

/** WLED "* Colors Only". Gradient colours paint directly instead of through a palette. */
export const GRADIENT_PAL_COLORS_ONLY = 5;

/** First three distinct stop colours, mapped through the 32-colour table. Custom ids start empty. */
export function defaultGradientMapEntry(id: number): MbGradientMapEntry {
  const row = gradientTable(id);
  if (!row || row.custom || !row.stops.length) return { pal: -1, colors: [] };
  const colors: string[] = [];
  for (const stopRow of row.stops) {
    const hex = palHex(stopRow.pal).toUpperCase();
    if (!colors.includes(hex)) colors.push(hex);
    if (colors.length >= 3) break;
  }
  return { pal: GRADIENT_PAL_COLORS_ONLY, colors };
}

export function defaultGradientMap(): Record<string, MbGradientMapEntry> {
  const out: Record<string, MbGradientMapEntry> = {};
  for (const row of GRADIENT_TABLES) out[gradientMapKey(row.id)] = defaultGradientMapEntry(row.id);
  return out;
}

export function normalizeGradientMap(raw: unknown): Record<string, MbGradientMapEntry> {
  const out = defaultGradientMap();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = /^[0-9]+$/.test(key) ? Number(key) : parseInt(key, 16);
    if (!Number.isFinite(id) || id < 0 || id > 255) continue;
    const mapKey = gradientMapKey(id);
    if (!out[mapKey] && !gradientTable(id)) continue;
    const src = value && typeof value === 'object' ? value as { pal?: unknown; colors?: unknown } : {};
    const palNum = Number(src.pal);
    const colors = Array.isArray(src.colors)
      ? src.colors.map(normalizeGradientHex).filter(Boolean).slice(0, 3)
      : (out[mapKey]?.colors || []);
    const fallbackPal = colors.length ? GRADIENT_PAL_COLORS_ONLY : -1;
    out[mapKey] = {
      pal: Number.isFinite(palNum) ? Math.max(-1, Math.min(255, Math.round(palNum))) : fallbackPal,
      colors,
    };
  }
  return out;
}

export function isCustomGradientId(id: number) {
  const g = id & 0xff;
  return g === 0x7f || g === 0xfe || g === 0xff;
}

function rgbHex(r: number, g: number, b: number) {
  const hex = (n: number) => (n & 0xff).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function paletteHex(colors: string[] | null | undefined, index: number) {
  const pal = index & 0x1f;
  const hex = Array.isArray(colors) && colors[pal] ? colors[pal] : PALETTE_HEX[pal];
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : '';
}

/**
 * Colors carried by a custom-gradient setup instruction.
 * `29` holds palette indexes. `28` holds RGB bytes.
 * Returns null when the program has no setup instruction.
 */
export function customGradientColorsFromProgram(
  program: number[] | null | undefined,
  colors?: string[] | null,
): string[] | null {
  if (!program?.length) return null;
  for (const inst of splitShowInstructions(program)) {
    const op = inst.bytes[0] & 0xff;
    if (op !== 0x29 && op !== 0x28) continue;
    const out: string[] = [];
    if (op === 0x29) {
      for (let at = 2; at + 1 < inst.bytes.length && out.length < 3; at++) {
        if (inst.bytes[at] !== 0x0e && inst.bytes[at] !== 0x0f) continue;
        const hex = paletteHex(colors, inst.bytes[at + 1]);
        if (hex) out.push(hex);
        at += 1;
      }
    } else {
      const count = inst.bytes[1] ?? 0;
      for (let c = 0; c < 3 && 2 + c * 3 + 2 < inst.bytes.length && (c + 1) * 3 <= count; c++) {
        const at = 2 + c * 3;
        out.push(rgbHex(inst.bytes[at], inst.bytes[at + 1], inst.bytes[at + 2]));
      }
    }
    return out.length ? out : null;
  }
  return null;
}

/** Mapped when the entry has at least one color or a WLED palette. Otherwise the strip look stays put. */
export function lookupGradientMap(
  map: Record<string, MbGradientMapEntry> | null | undefined,
  id: number,
): MbGradientMapEntry | null {
  if (!map) return null;
  const entry = map[gradientMapKey(id)] || map[id.toString(16)] || map[id.toString(16).toUpperCase()];
  if (!entry) return null;
  const colors = (entry.colors || []).map(normalizeGradientHex).filter(Boolean).slice(0, 3);
  const pal = Number(entry.pal);
  if (!colors.length && !(pal >= 0)) return null;
  return { pal: Number.isFinite(pal) ? pal : -1, colors };
}
