/**
 * Optional stroller-safe tuning on MagicBand WLED payloads.
 */

/** Flag the usermod. Packet bytes stay unchanged so Color Mix spread and 4895 fields keep their meaning. */
export function applyReduceAnimation(payload, reduceAnimation: boolean) {
  if (!payload) return payload;
  payload.magicband = {
    ...(payload.magicband || {}),
    reduceAnimation: !!reduceAnimation,
  };
  return payload;
}