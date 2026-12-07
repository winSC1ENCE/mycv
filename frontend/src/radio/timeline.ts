import type { Chapter, Lane } from "./types";
import { laneOf } from "./chapters";

/** One station on the time travel axis. */
export interface TimelineItem {
  chapter: Chapter;
  lane: Lane;
  /** Calendar year of `start`; `null` when the chapter has no start. */
  year: number | null;
}

export interface TimelineGroups {
  /** Chapters with a start, newest first. */
  dated: TimelineItem[];
  /** Chapters without a start (hobbies), in input order. */
  undated: TimelineItem[];
}

/** Calendar year of an ISO date (`YYYY-MM-DD`), `null` when missing or malformed. */
export function yearOf(iso: string | null): number | null {
  if (iso === null) return null;
  const year = Number.parseInt(iso.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

/** Keep chapters whose lane is selected; an empty selection shows nothing. */
export function filterByLanes(chapters: readonly Chapter[], active: ReadonlySet<Lane>): Chapter[] {
  return chapters.filter((c) => active.has(laneOf(c)));
}

function compareItems(a: TimelineItem, b: TimelineItem): number {
  const sa = a.chapter.start ?? "";
  const sb = b.chapter.start ?? "";
  if (sa !== sb) return sa < sb ? 1 : -1;
  const ea = a.chapter.end;
  const eb = b.chapter.end;
  if ((ea === null) !== (eb === null)) return ea === null ? -1 : 1;
  if (ea !== eb && ea !== null && eb !== null) return ea < eb ? 1 : -1;
  return a.chapter.id - b.chapter.id;
}

/**
 * Split chapters into the dated axis (newest start first, ongoing first on ties)
 * and the group without start date. Does not mutate the input.
 */
export function buildTimeline(chapters: readonly Chapter[]): TimelineGroups {
  const dated: TimelineItem[] = [];
  const undated: TimelineItem[] = [];
  for (const chapter of chapters) {
    const item: TimelineItem = { chapter, lane: laneOf(chapter), year: yearOf(chapter.start) };
    (chapter.start === null ? undated : dated).push(item);
  }
  dated.sort(compareItems);
  return { dated, undated };
}

/**
 * Year shown on the flip clock: the start year of the selection, else the
 * newest start year on the axis, else `null`.
 */
export function clockYear(
  selected: TimelineItem | null,
  dated: readonly TimelineItem[],
): number | null {
  if (selected !== null) return selected.year ?? yearOf(selected.chapter.end);
  return dated[0]?.year ?? null;
}

/** Next index for roving focus: arrows step with wrap-around, Home/End jump. */
export function rovingIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowUp":
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** Stations skipped by PageUp / PageDown on the flip clock. */
export const PAGE_STEP = 5;

/**
 * Station step for a key on the flip clock: ArrowDown / PageDown go to older
 * stations (positive), ArrowUp / PageUp to newer ones (negative). `null` for
 * every other key.
 */
export function clockKeyDelta(key: string): number | null {
  switch (key) {
    case "ArrowDown":
      return 1;
    case "ArrowUp":
      return -1;
    case "PageDown":
      return PAGE_STEP;
    case "PageUp":
      return -PAGE_STEP;
    default:
      return null;
  }
}

/**
 * Index after moving `delta` stations, clamped to the axis (no wrap-around, so
 * the end of the show can be reached). Without a selection (`current` < 0) a
 * forward step starts at the first station. `null` when there is no station.
 */
export function stepIndex(current: number, delta: number, count: number): number | null {
  if (count === 0) return null;
  const from = current < 0 ? (delta > 0 ? -1 : 0) : current;
  return Math.min(count - 1, Math.max(0, from + delta));
}
