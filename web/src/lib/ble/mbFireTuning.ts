/**
 * Optional stroller-safe tuning on MagicBand WLED payloads.
 */

function activeSegs(payload) {
  return (payload?.seg || []).filter((s) => Number(s.stop) > Number(s.start ?? 0));
}

/** Softer motion and peak brightness; also flags the usermod when supported. */
export function applyReduceAnimation(payload, reduceAnimation: boolean) {
  if (!payload) return payload;
  payload.magicband = {
    ...(payload.magicband || {}),
    reduceAnimation: !!reduceAnimation,
  };
  if (!reduceAnimation) return payload;

  for (const seg of activeSegs(payload)) {
    if (seg.ix != null && Number.isFinite(seg.ix)) {
      seg.ix = Math.min(255, Math.max(0, Math.round(Number(seg.ix) * 0.55)));
    }
    if (seg.c1 != null && Number.isFinite(seg.c1)) {
      seg.c1 = Math.min(255, Math.max(0, Math.round(Number(seg.c1) * 0.72)));
    }
  }
  return payload;
}