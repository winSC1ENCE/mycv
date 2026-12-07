/** Clamp `value` into `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Ease in-out quadratic: `p < .5 ? 2p^2 : 1 - (-2p + 2)^2 / 2` (needle sweep of
 * the POC, design/poc/shared/show.js `tuneHome`).
 *
 * @param p Progress [0..1].
 */
export function easeInOutQuad(p: number): number {
  return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
}
