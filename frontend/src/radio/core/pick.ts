import { clamp } from "./math";
import { TIME_LANES, type Episode, type TimeLane } from "./types";

/** Default row height of a lane [px] when it cannot be measured. */
export const DEFAULT_ROW_HEIGHT = 32;

/** Pointer position relative to the bars box. */
export interface PickInput {
  /** Horizontal position inside the box [px]. */
  x: number;
  /** Vertical position inside the box [px]. */
  y: number;
  /** Width of the box [px]. */
  width: number;
  /** Height of one lane row [px]. */
  rowHeight: number;
}

/**
 * Chapter picked by a pointer on the lane box (POC `lanes().pick`): the row
 * gives the lane; within that lane (or the whole sequence when it is empty) the
 * chapter whose range is nearest to the horizontal position wins, ties go to
 * the narrower range.
 *
 * @param seq Visible sequence (filtered).
 * @param input Pointer position.
 * @param lanes Lanes in row order.
 * @returns The picked chapter, or null for an empty sequence or a zero width.
 */
export function pickEpisode(
  seq: readonly Episode[],
  input: PickInput,
  lanes: readonly TimeLane[] = TIME_LANES,
): Episode | null {
  if (input.width <= 0) return null;
  const p = clamp(input.x / input.width, 0, 1);
  const row = clamp(Math.floor(input.y / input.rowHeight), 0, lanes.length - 1);
  const lane = lanes[row];
  const same = seq.filter((e) => e.lane === lane);
  const list = same.length > 0 ? same : seq;
  let best: Episode | null = null;
  let bestDistance = 9;
  for (const e of list) {
    const { a, b } = e.geo;
    const dist = p < a ? a - p : p > b ? p - b : 0;
    const narrower = best !== null && b - a < best.geo.b - best.geo.a;
    if (dist < bestDistance || (dist === bestDistance && narrower)) {
      bestDistance = dist;
      best = e;
    }
  }
  return best;
}
