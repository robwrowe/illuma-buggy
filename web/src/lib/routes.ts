/** Vite base path without trailing slash (e.g. /illuma-buggy). */
export const ROUTER_BASENAME = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || '/';

export const APP_TABS = [
  { path: 'map', label: 'Map & Zones', icon: '🗺' },
  { path: 'presets', label: 'Presets', icon: '✨' },
  { path: 'palettes', label: 'Palettes', icon: '🎨' },
  { path: 'shows', label: 'Shows', icon: '🎆' },
  { path: 'brightness', label: 'Brightness', icon: '💡' },
  { path: 'wandlab', label: 'Wand Lab', icon: '🪄' },
  { path: 'settings', label: 'Settings', icon: '⚙️' },
];

export const WAND_LAB_SECTIONS = [
  { path: 'quick', label: 'Quick' },
  { path: 'mb', label: 'Show builder' },
  { path: 'bytes', label: 'Byte editor' },
  { path: 'tail', label: 'Tail builder' },
  { path: 'fuzz', label: 'Fuzz' },
  { path: 'sequence', label: 'Packet sequence' },
  { path: 'analyze', label: 'Analyze' },
];

/** Top-level tab id from react-router location pathname. */
export function tabFromPathname(pathname) {
  const segment = (pathname || '/').replace(/^\//, '').split('/')[0];
  if (APP_TABS.some((t) => t.path === segment)) return segment;
  // Routes outside the main tab bar (e.g. /shotbox) — leave tabs unselected.
  if (segment === 'shotbox') return 'shotbox';
  return 'presets';
}
