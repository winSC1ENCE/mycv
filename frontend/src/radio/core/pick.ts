import { clamp } from "./math";
import { TIME_LANES, type Episode, type TimeLane } from "./types";

/** Default row height of a lane [px] when it cannot be measured. */
export const DEFAULT_ROW_HEIGHT = 24;

/** Default bar height [px] when it cannot be measured. */
export const DEFAULT_BAR_HEIGHT = 5;
/** Gap between two sub-tracks of a lane [px]. */
export const TRACK_GAP = 1.5;
/** Cost of one sub-track of vertical distance, as a fraction of the axis span. */
const TRACK_WEIGHT = 0.03;

/**
 * Vertical distance of two neighbouring sub-tracks [px]: bar height plus a gap,
 * squeezed so that all sub-tracks stay inside the (constant) row. Keep in sync
 * with the CSS in `markStyle`.
 */
export function trackPitch(tracks: number, rowHeight: number, barHeight: number): number {
  if (tracks <= 1) return 0;
  return Math.min(barHeight + TRACK_GAP, (rowHeight - barHeight - 2) / (tracks - 1));
}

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
  /** Height of a bar [px]; sets the sub-track pitch. */
  barHeight?: number;
}

/**
 * Chapter picked by a pointer on the lane box (POC `lanes().pick`): the row
 * gives the lane; within that lane (or the whole sequence when it is empty) the
 * chapter whose range is nearest to the horizontal position wins, ties go to
 * the narrower range. Overlapping bars sit on sub-tracks (`Episode.track`): the
 * vertical position inside the row favours the sub-track under the pointer.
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
  const tracks = same.length > 0 ? Math.max(...same.map((e) => e.tracks)) : 1;
  const pitch = trackPitch(tracks, input.rowHeight, input.barHeight ?? DEFAULT_BAR_HEIGHT);
  const slot = pitch > 0 ? (input.y - (row + 0.5) * input.rowHeight) / pitch : 0;
  let best: Episode | null = null;
  let bestDistance = 9;
  for (const e of list) {
    const { a, b } = e.geo;
    const h = p < a ? a - p : p > b ? p - b : 0;
    const own = same.length > 0 && !e.point ? e.track - (tracks - 1) / 2 : 0;
    const dist = h + (same.length > 0 ? TRACK_WEIGHT * Math.abs(own - slot) : 0);
    const narrower = best !== null && b - a < best.geo.b - best.geo.a;
    if (dist < bestDistance || (dist === bestDistance && narrower)) {
      bestDistance = dist;
      best = e;
    }
  }
  return best;
}
