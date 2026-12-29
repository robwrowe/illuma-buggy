export const WLED_EFFECTS_CACHE_KEY = 'wled-effects-cache';

export const WLED_PALETTES_CACHE_KEY = 'wled-palettes-cache';

export const WLED_MAGICBAND_CACHE_KEY = 'wled-magicband-cache';

export function loadCachedWledCatalog() {
  try {
    return {
      effects: JSON.parse(localStorage.getItem(WLED_EFFECTS_CACHE_KEY) || '[]'),
      palettes: JSON.parse(localStorage.getItem(WLED_PALETTES_CACHE_KEY) || '[]'),
      magicband: JSON.parse(localStorage.getItem(WLED_MAGICBAND_CACHE_KEY) || 'null'),
    };
  } catch {
    return { effects: [], palettes: [], magicband: null };
  }
}

function magicBandIds(info) {
  const firstFx = Number(info?.magicband?.firstFx);
  const pal = Number(info?.magicband?.pal);
  if (!Number.isFinite(firstFx) || firstFx < 0 || !Number.isFinite(pal) || pal < 0) return null;
  return { firstFx: Math.round(firstFx), pal: Math.round(pal) };
}

/** Built-in palettes from /json/pal, plus usermod palettes from /json/info. */
export function appendUsermodPalettes(palettes, info) {
  const next = Array.isArray(palettes) ? palettes.slice() : [];
  const ids = magicBandIds(info);
  (info?.umpalnames || []).forEach((name, i) => {
    const id = 255 - i;
    const label = ids && id === ids.pal ? 'magicband' : String(name || `Palette ${id}`);
    const existing = next.findIndex((p) => p.id === id);
    if (existing >= 0) next[existing] = { id, name: label };
    else next.push({ id, name: label });
  });
  return next;
}

export async function fetchWledCatalog(ip) {
  const host = ip.trim();
  const [effRes, palRes, infoRes] = await Promise.all([
    fetch(`http://${host}/json/eff`),
    fetch(`http://${host}/json/pal`),
    fetch(`http://${host}/json/info`).catch(() => null),
  ]);
  if (!effRes.ok || !palRes.ok) throw new Error('Bad response');
  const effs = await effRes.json();
  const pals = await palRes.json();
  const effects = effs.map((name, id) => ({ id, name })).filter(e => e.name !== 'RSVD' && e.name !== '-');
  let palettes = pals.map((name, id) => ({ id, name }));
  let magicband = null;
  if (infoRes?.ok) {
    try {
      const info = await infoRes.json();
      palettes = appendUsermodPalettes(palettes, info);
      magicband = magicBandIds(info);
    } catch {
      magicband = null;
    }
  }
  localStorage.setItem(WLED_EFFECTS_CACHE_KEY, JSON.stringify(effects));
  localStorage.setItem(WLED_PALETTES_CACHE_KEY, JSON.stringify(palettes));
  localStorage.setItem(WLED_MAGICBAND_CACHE_KEY, JSON.stringify(magicband));
  return { effects, palettes, magicband };
}

export async function fetchMagicBandIds(ip) {
  const host = String(ip || '').trim();
  if (!host) return null;
  const info = await (await fetch(`http://${host}/json/info`)).json();
  return magicBandIds(info);
}
