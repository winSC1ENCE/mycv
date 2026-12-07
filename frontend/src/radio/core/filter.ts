import { TIME_LANES, type Episode, type TimeLane } from "./types";

/** All lanes selected (initial state of every show). */
export function allLanes(): Set<TimeLane> {
  return new Set(TIME_LANES);
}

/**
 * Filter automaton of the lane chips (POC `setFilter`):
 * all -> only `k`; `k` selected with others -> `k` off; last selected `k` -> all;
 * `k` not selected -> `k` added. Does not mutate the input.
 *
 * @param active Currently selected lanes.
 * @param lane Toggled lane.
 */
export function toggleLane(active: ReadonlySet<TimeLane>, lane: TimeLane): Set<TimeLane> {
  if (active.size === TIME_LANES.length) return new Set([lane]);
  const next = new Set(active);
  if (next.has(lane)) {
    if (next.size > 1) next.delete(lane);
    else return allLanes();
  } else {
    next.add(lane);
  }
  return next;
}

/** Episodes of the selected lanes, order kept. */
export function filterEpisodes(
  episodes: readonly Episode[],
  active: ReadonlySet<TimeLane>,
): Episode[] {
  return episodes.filter((e) => active.has(e.lane));
}

/**
 * Index in the new sequence after a filter change: the same chapter when it is
 * still there, else the chapter nearest in time to the old one (ties: first).
 *
 * @param seq New sequence.
 * @param currentId Id of the chapter shown before, or null.
 * @param currentOrd Axis position of that chapter [years]; used when it is gone.
 * @param fallbackOrd Position to use when there was no chapter [years].
 */
export function reselect(
  seq: readonly Pick<Episode, "id" | "ord">[],
  currentId: number | null,
  currentOrd: number | null,
  fallbackOrd: number,
): number {
  const same = currentId === null ? -1 : seq.findIndex((e) => e.id === currentId);
  if (same >= 0) return same;
  const target = currentOrd ?? fallbackOrd;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  seq.forEach((e, k) => {
    const dist = Math.abs(e.ord - target);
    if (dist < bestDistance) {
      bestDistance = dist;
      best = k;
    }
  });
  return best;
}
