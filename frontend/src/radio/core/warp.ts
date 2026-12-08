/** Hold time of Next/Previous before the warp starts [ms]. */
export const WARP_HOLD_MS = 420;
/** Time between two years while warping [ms]. */
export const WARP_STEP_MS = 60;

/**
 * Chapter shown when the warp is released at `year` (POC `stopWarp`): forward
 * the first chapter from that year on, backward the last chapter up to that
 * year (index 0 when none). Past the end: the last chapter.
 *
 * @param years Years of the sequence in order [year].
 * @param year Year at release [year].
 * @param dir +1 forward, -1 backward.
 * @returns Index in the sequence, -1 for an empty sequence.
 */
export function warpTarget(years: readonly number[], year: number, dir: 1 | -1): number {
  if (years.length === 0) return -1;
  if (dir > 0) {
    const n = years.findIndex((y) => y >= year);
    return n < 0 ? years.length - 1 : n;
  }
  return years.reduce((acc, y, k) => (y <= year ? k : acc), 0);
}
