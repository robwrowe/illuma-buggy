export const SW_FX_PRESET_BYTES = {
  rainbow: [
    0xe1, 0x00, 0xe9, 0x0c, 0x00, 0x0f, 0x0f, 0x5d, 0x46, 0x5b, 0xf0, 0x05, 0x32, 0x37, 0x48, 0xb0,
  ],
  blink: [
    0xe1, 0x00, 0xe9, 0x0c, 0x00, 0x0f, 0x0f, 0x5d, 0x46, 0x5b, 0xf0, 0x05, 0x32, 0x37, 0x48, 0x95,
  ],
  palette5: [
    0xe1, 0x00, 0xe9, 0x0c, 0x00, 0x0f, 0x0f, 0xb1, 0xb9, 0xb5, 0xb1, 0xa2, 0x30, 0x7b, 0x7d, 0xb0,
  ],
  flash: [
    0xe1, 0x00, 0xe9, 0x0e, 0x00, 0x01, 0x0f, 0xbd, 0xa0, 0xa0, 0xbd, 0xa0, 0x59, 0x07, 0x00, 0x48,
    0xae, 0xb5,
  ],
  sparkle: [
    0xe1, 0x00, 0xe9, 0x10, 0x00, 0x13, 0x48, 0x97, 0xd0, 0x0e, 0xa0, 0xd1, 0x46, 0x06, 0x0f, 0x30,
    0xd0, 0x4e, 0x07, 0xb0,
  ],
  pulse: [
    0xe1, 0x00, 0xe9, 0x13, 0x00, 0x02, 0xd0, 0x37, 0xf0, 0xd2, 0x3d, 0x05, 0x05, 0x00, 0x0e, 0xfa,
    0x89, 0x83, 0x51, 0x0e, 0xe7, 0xa0, 0xb0,
  ],
  circle: [
    0xe2, 0x00, 0xe9, 0x12, 0x00, 0x03, 0x0f, 0xa2, 0xa2, 0xa4, 0xa4, 0xa2, 0x30, 0xd0, 0x37, 0xf4,
    0xd2, 0x46, 0x00, 0x64, 0xfc, 0xb8,
  ],
  fade: [
    0xe1, 0x00, 0xe9, 0x11, 0x00, 0x6f, 0x0f, 0x56, 0x48, 0x58, 0xf4, 0x48, 0x82, 0xd1, 0x46, 0x02,
    0x08, 0xd0, 0x65, 0x00, 0xb0,
  ],
  fade2: [
    0xe1, 0x00, 0xe9, 0x11, 0x00, 0x0f, 0x0f, 0x48, 0x59, 0x58, 0xf4, 0x48, 0x82, 0xd1, 0x46, 0x02,
    0x0d, 0xd0, 0x65, 0x05, 0xb0,
  ],
};

export const WAND_LAB_TAGS = [
  'no_effect',
  'color_change',
  'animation_change',
  'ignored',
  'unknown',
  'static',
];

export const MB_PATTERN_MODES = [
  { id: 'solid', label: 'solid', nibble: 0x04 },
  { id: 'spin', label: 'spin', nibble: 0x03 },
  { id: 'all', label: 'all', nibble: 0x0b },
  { id: 'corners', label: 'corners', nibble: 0x08 },
  { id: 'middle', label: 'middle', nibble: 0x02 },
];

export const WAND_LAB_MB_CMDS = [
  { id: 'single', label: 'E905 — single color' },
  { id: 'dual', label: 'E906 — dual ring' },
  { id: 'rgb', label: 'E908 — raw RGB (6-bit)' },
  { id: 'five', label: 'E909 — five corners' },
  { id: 'pattern', label: 'E909 — color + pattern' },
  { id: 'ping', label: 'CC03 — ping' },
];

/**
 * MagicBand+ 5-bit palette (indices 0–29).
 * Format for UI labels: "{n} - {color} - {description}"
 */
export const MB_PALETTE = [
  { color: 'Blue', description: 'sky blue', hex: '#64C8FF' },
  { color: 'Blue', description: 'cornflower blue', hex: '#4489FF' },
  { color: 'Blue', description: 'royal blue', hex: '#1050FD' },
  { color: 'Blue', description: 'indigo', hex: '#2800FF' },
  { color: 'Blue', description: 'blue', hex: '#0000FF' },
  { color: 'Purple', description: 'lavender', hex: '#B74DFF' },
  { color: 'Purple', description: 'light lavender', hex: '#D799FF' },
  { color: 'Purple', description: 'violet', hex: '#6009E3' },
  { color: 'Purple', description: 'purple', hex: '#AF00FF' },
  { color: 'Pink', description: 'light pink-purple', hex: '#F361F3' },
  { color: 'Pink', description: 'orchid', hex: '#C336C3' },
  { color: 'Pink', description: 'magenta', hex: '#C10BC1' },
  { color: 'Pink', description: 'hot pink', hex: '#FF00E8' },
  { color: 'Pink', description: 'pink', hex: '#FF00C8' },
  { color: 'Red', description: 'crimson', hex: '#FF000A' },
  { color: 'Orange', description: 'amber', hex: '#FF8205' },
  { color: 'Orange', description: 'light orange', hex: '#FFA020' },
  { color: 'Orange', description: 'amber', hex: '#FF8C05' },
  { color: 'Yellow', description: 'yellow', hex: '#FFFF00' },
  { color: 'Orange', description: 'dark orange', hex: '#FF6400' },
  { color: 'Orange', description: 'orange', hex: '#FF3200' },
  { color: 'Red', description: 'red', hex: '#FF0000' },
  { color: 'Teal', description: 'cyan', hex: '#00FFFF' },
  { color: 'Teal', description: 'mint', hex: '#32FFC8' },
  { color: 'Green', description: 'teal green', hex: '#00C878' },
  { color: 'Green', description: 'green', hex: '#00FF00' },
  { color: 'Green', description: 'lime', hex: '#6EFF00' },
  { color: 'White', description: 'cool white', hex: '#E6E6FF' },
  { color: 'White', description: 'white', hex: '#FFFFFF' },
  { color: 'Black', description: 'black (off)', hex: '#000000' },
];

/** Short color-family names for indices 0–31 (30=unique, 31=random). */
export const MB_COLOR_NAMES = [...MB_PALETTE.map((p) => p.color), 'Unique', 'Random'];

export function mbPaletteLabel(idx) {
  const i = Number(idx);
  if (!Number.isInteger(i) || i < 0) return String(idx);
  if (i < MB_PALETTE.length) {
    const p = MB_PALETTE[i];
    return `${String(i).padStart(2, '0')} - ${p.color} (${p.description})`;
  }
  if (i === 30) return '30 - Unique - Runtime unique color';
  if (i === 31) return '31 - Random - Runtime random from pool';
  return String(i);
}

function parseHexRgb(hex) {
  const n = parseInt(String(hex || '').replace('#', ''), 16);
  if (!Number.isFinite(n)) return { r: 0, g: 0, b: 0 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = ((b - r) / d + 2);
    else h = ((r - g) / d + 4);
    h *= 60;
  }
  return { h, s, l };
}

/** Rainbow starts at red; hues just below 360 sit with the reds. */
function rainbowHueKey(h) {
  return h >= 345 ? h - 360 : h;
}

function paletteRainbowRank(hex, special = 0) {
  if (special) return { group: 2 + special, hue: 0, light: 0 };
  const { r, g, b } = parseHexRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  const neutral = s < 0.12 || l < 0.08 || l > 0.92;
  if (neutral) return { group: 1, hue: 0, light: l };
  return { group: 0, hue: rainbowHueKey(h), light: l };
}

export function comparePaletteRainbow(aHex, bHex, aSpecial = 0, bSpecial = 0) {
  const a = paletteRainbowRank(aHex, aSpecial);
  const b = paletteRainbowRank(bHex, bSpecial);
  if (a.group !== b.group) return a.group - b.group;
  if (a.hue !== b.hue) return a.hue - b.hue;
  return a.light - b.light;
}

function paletteSpecialRank(idx) {
  if (idx === 31 || idx === 0x1f) return 1;
  return 0;
}

export function mbPaletteOptions() {
  return Array.from({ length: 32 }, (_, i) => ({
    value: String(i),
    label: mbPaletteLabel(i),
    searchText: mbPaletteLabel(i),
    hex: DEFAULT_MB_WLED_COLORS[i] || '#000000',
    special: paletteSpecialRank(i),
  }))
    .sort((a, b) => comparePaletteRainbow(a.hex, b.hex, a.special, b.special) || Number(a.value) - Number(b.value))
    .map(({ value, label, searchText }) => ({ value, label, searchText }));
}

export const DEFAULT_MB_WLED_COLORS = [
  ...MB_PALETTE.map((p) => p.hex),
  '#ff9933', // unique placeholder
  '#ff00ff', // random placeholder
];

export const MB_PAL_OFF = 29;

export const MB_PAL_UNIQUE = 30;

export const MB_PAL_RANDOM = 31;

export function mbPaletteEligibleForRandom(idx) {
  return (
    Number.isInteger(idx) && idx >= 0 && idx <= 30 && idx !== MB_PAL_OFF && idx !== MB_PAL_UNIQUE
  );
}

export function defaultRandomPaletteIndices() {
  return Array.from({ length: MB_PAL_RANDOM }, (_, i) => i).filter(mbPaletteEligibleForRandom);
}

export function normalizeRandomPool(raw) {
  const defaultPalettes = defaultRandomPaletteIndices();
  const paletteIndices = Array.isArray(raw?.paletteIndices)
    ? [...new Set(raw.paletteIndices.filter(mbPaletteEligibleForRandom))].sort((a: any, b: any) => a - b)
    : defaultPalettes;
  const custom = [];
  if (Array.isArray(raw?.custom)) {
    for (const entry of raw.custom) {
      if (!entry || typeof entry !== 'object') continue;
      const hex =
        typeof entry.hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(entry.hex) ? entry.hex : '';
      if (!hex) continue;
      custom.push({
        id: typeof entry.id === 'string' && entry.id ? entry.id : `custom-${custom.length}`,
        name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : 'Custom',
        hex,
      });
      if (custom.length >= 16) break;
    }
  }
  return {
    paletteIndices:
      paletteIndices.length > 0 || custom.length > 0 ? paletteIndices : defaultPalettes,
    custom,
  };
}

export const MB_EFFECT_CLASS_META = [
  {
    key: 'singleColor',
    label: 'Single Color',
    description: 'E905 — one palette color on selected LEDs',
    badge: 'Fully Decoded',
    tier: 1,
  },
  {
    key: 'dualColor',
    label: 'Dual Color',
    description: 'E906 — inner + outer ring colors',
    badge: 'Fully Decoded',
    tier: 1,
  },
  {
    key: 'sixBitColor',
    label: '6-bit Color',
    description: 'E908 packed 6-bit RGB channels (legacy bit-replicate)',
    badge: 'Fully Decoded',
    tier: 1,
  },
  {
    key: 'rgbDirectColor',
    label: 'RGB (8-bit) Color',
    description: 'E907 / E908 d2 55 / E90D — raw 8-bit RGB triples',
    badge: 'Fully Decoded',
    tier: 1,
  },
  {
    key: 'fivePositionPalette',
    label: '5-Position Palette',
    description: 'E909 / E90C palette mode — five corner slots',
    badge: 'Fully Decoded',
    tier: 1,
  },
  {
    key: 'fivePositionFlash',
    label: '5-Position Flash Pattern',
    description: 'E90E — subset flash/hold patterns',
    badge: 'Partially Decoded',
    tier: 1,
  },
  {
    key: 'unclassified',
    label: 'Unclassified / Unknown',
    description: 'E910, E913, E90C animation mode, etc.',
    badge: 'Preset Only',
    tier: 2,
  },
];

export const TIER2_OPCODE_OPTIONS = [
  'E90C',
  'E90F',
  'E910',
  'E911',
  'E912',
  'E913',
  'E914',
  'E91B',
];

export const MB_SEGMENT_META = [
  { id: 'all', label: 'All', hint: 'E905 mask 000 — full strip (WLED seg 0)' },
  {
    id: 'inner',
    label: 'Inner ring',
    hint: 'E906 inner — start/stop only; id assigned at runtime',
  },
  {
    id: 'outer',
    label: 'Outer ring',
    hint: 'E906 outer — start/stop only; id assigned at runtime',
  },
  { id: 'topLeft', label: 'Top left', hint: 'E909 TL — start/stop only' },
  { id: 'topRight', label: 'Top right', hint: 'E909 TR — start/stop only' },
  { id: 'bottomLeft', label: 'Bottom left', hint: 'E909 BL — start/stop only' },
  { id: 'bottomRight', label: 'Bottom right', hint: 'E909 BR — start/stop only' },
  { id: 'center', label: 'Center', hint: 'E909 center — start/stop only' },
  { id: 'band0', label: 'Band LED 0', hint: 'E905 mask bit 0 — start/stop only' },
  { id: 'band1', label: 'Band LED 1', hint: 'E905 mask bit 1' },
  { id: 'band2', label: 'Band LED 2', hint: 'E905 mask bit 2' },
  { id: 'band3', label: 'Band LED 3', hint: 'E905 mask bit 3' },
  { id: 'band4', label: 'Band LED 4', hint: 'E905 mask bit 4' },
  { id: 'band5', label: 'Band LED 5', hint: 'reserved — not yet wired to a trigger' },
  { id: 'band6', label: 'Band LED 6', hint: 'reserved — not yet wired to a trigger' },
  { id: 'band7', label: 'Band LED 7', hint: 'reserved — not yet wired to a trigger' },
];

/** Mask keys for segment map `maskAssignment` / extract `maskColor` targets. */
export const MB_SEG_KEYS = MB_SEGMENT_META.map((s) => s.id);

/** MagicBand effect role for a segment. Separate from maskAssignment, which only routes solid colors. */
export const MB_ROLE_OPTS = [
  { value: 'all', label: 'Walk the band', searchText: 'all walk band default' },
  { value: 'outer', label: 'Outer', searchText: 'outer ring' },
  { value: 'inner', label: 'Inner', searchText: 'inner ring' },
  { value: '0', label: 'LED 0 center', searchText: '0 center band0' },
  { value: '1', label: 'LED 1 top right', searchText: '1 top right band1' },
  { value: '2', label: 'LED 2 bottom right', searchText: '2 bottom right band2' },
  { value: '3', label: 'LED 3 bottom left', searchText: '3 bottom left band3' },
  { value: '4', label: 'LED 4 top left', searchText: '4 top left band4' },
];

const MB_ROLE_SET = new Set(MB_ROLE_OPTS.map((o) => o.value));

/** Keep a known role. Corner and band names collapse to the LED index the effect uses. */
export function normalizeMbRole(raw) {
  if (raw === 0 || raw === '0' || raw === 'band0' || raw === 'center') return raw === 'center' ? 'inner' : '0';
  if (raw === 1 || raw === '1' || raw === 'band1' || raw === 'topRight') return '1';
  if (raw === 2 || raw === '2' || raw === 'band2' || raw === 'bottomRight') return '2';
  if (raw === 3 || raw === '3' || raw === 'band3' || raw === 'bottomLeft') return '3';
  if (raw === 4 || raw === '4' || raw === 'band4' || raw === 'topLeft') return '4';
  if (typeof raw === 'string' && MB_ROLE_SET.has(raw)) return raw;
  return 'all';
}

export const MB_ANIMATION_META = [
  { key: 'E90C', label: 'Show FX (Taste the Rainbow)' },
  { key: 'E90E', label: 'Flash' },
  { key: 'E90F', label: 'Animation F' },
  { key: 'E910', label: 'Animation 10' },
  { key: 'E911', label: 'Cross-fade' },
  { key: 'E912', label: 'Circle' },
  { key: 'E913', label: 'Pulse' },
  { key: 'wand', label: 'Starlight Wand cast (legacy)' },
];

export const SW_ANIMATION_META = [
  { key: 'wand', label: 'Color cast', hint: 'CF0B / CF9B palette transfer' },
  { key: 'rainbow', label: 'rainbow', hint: 'E90C Taste the Rainbow' },
  { key: 'blink', label: 'blink', hint: 'E90C white blink' },
  { key: 'palette5', label: 'palette5', hint: 'E90C five-palette cycle' },
  { key: 'flash', label: 'flash', hint: 'E90E purple/white flash' },
  { key: 'sparkle', label: 'sparkle', hint: 'E910 blue sparkle' },
  { key: 'pulse', label: 'pulse', hint: 'E913 purple pulse' },
  { key: 'circle', label: 'circle', hint: 'E912 blue circle' },
  { key: 'fade', label: 'fade', hint: 'E911 cyan → pink' },
  { key: 'fade2', label: 'fade2', hint: 'E911 pink → green' },
];

export const MB_PATTERN_META = [
  { key: '3', label: 'Spin (palette B)' },
  { key: '4', label: 'Solid palette A' },
  { key: '5', label: 'All LEDs on' },
  { key: '8', label: 'Four / five corners' },
  { key: 'B', label: 'All on palette B' },
];

export const STRIP_LED_COUNT = 100;

/**
 * WLED v16 segment blend modes (`seg.bm`).
 * See https://kno.wled.ge/features/effects/ — Overlay section.
 * `id` is stored on segment maps / rule overrides; `bm` is sent to WLED.
 * `normal` is accepted as an alias of `top` for older configs.
 */
export const WLED_SEG_BLEND_MODES = [
  { id: 'top', bm: 0, label: 'Top / Default', aliases: ['normal'] },
  { id: 'bottom', bm: 1, label: 'Bottom / None', aliases: ['none'] },
  { id: 'add', bm: 2, label: 'Add' },
  { id: 'subtract', bm: 3, label: 'Subtract' },
  { id: 'difference', bm: 4, label: 'Difference' },
  { id: 'average', bm: 5, label: 'Average' },
  { id: 'multiply', bm: 6, label: 'Multiply' },
  { id: 'divide', bm: 7, label: 'Divide' },
  { id: 'lighten', bm: 8, label: 'Lighten' },
  { id: 'darken', bm: 9, label: 'Darken' },
  { id: 'screen', bm: 10, label: 'Screen' },
  { id: 'overlay', bm: 11, label: 'Overlay' },
  { id: 'hardLight', bm: 12, label: 'Hard Light' },
  { id: 'softLight', bm: 13, label: 'Soft Light' },
  { id: 'dodge', bm: 14, label: 'Dodge' },
  { id: 'burn', bm: 15, label: 'Burn' },
  { id: 'stencil', bm: 32, label: 'Stencil' },
];

export function normalizeBlendModeId(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const byBm = WLED_SEG_BLEND_MODES.find((m) => m.bm === Number(raw));
    return byBm ? byBm.id : 'top';
  }
  if (typeof raw !== 'string' || !raw.trim()) return 'top';
  const key = raw.trim();
  const hit = WLED_SEG_BLEND_MODES.find(
    (m) => m.id === key || (m.aliases && m.aliases.includes(key)),
  );
  return hit ? hit.id : 'top';
}

export function blendModeIdToBm(id) {
  const hit = WLED_SEG_BLEND_MODES.find(
    (m) => m.id === id || (m.aliases && m.aliases.includes(id)),
  );
  return hit ? hit.bm : 0;
}

export function bmToBlendModeId(bm) {
  const hit = WLED_SEG_BLEND_MODES.find((m) => m.bm === Number(bm));
  return hit ? hit.id : 'top';
}

export const BLEND_MODE_SELECT_OPTS = WLED_SEG_BLEND_MODES.map((m) => ({
  value: m.id,
  label: m.label,
  searchText: `${m.label} ${m.id} bm${m.bm}`,
}));

export const MB_SEGMENT_SIM_COMMAND = {
  all: 'test all',
  inner: 'test inner',
  outer: 'test outer',
  topLeft: 'test topLeft',
  topRight: 'test topRight',
  bottomLeft: 'test bottomLeft',
  bottomRight: 'test bottomRight',
  center: 'test center',
  band0: 'test band0',
  band1: 'test band1',
  band2: 'test band2',
  band3: 'test band3',
  band4: 'test band4',
  band5: 'test band5',
  band6: 'test band6',
  band7: 'test band7',
};

export const SIM_FIVE_CORNERS = 'test five';

export const FIVE_CORNER_IDS = ['topLeft', 'bottomLeft', 'bottomRight', 'topRight', 'center'];

export const FIVE_CORNER_RGB = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 255],
  [255, 255, 0],
];
