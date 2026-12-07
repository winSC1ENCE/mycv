import type { Locale } from "@/stores/locale";
import type { Chapter, DatePrecision, Lane } from "./types";

/** Fixed display order of the lanes (stations). */
export const LANES: readonly Lane[] = ["work", "education", "hobby", "project", "milestone"];

const KIND_TO_LANE: Record<Chapter["kind"], Lane> = {
  work: "work",
  education: "education",
  hobby: "hobby",
  project: "project",
  milestone: "milestone",
};

/** Map a chapter kind to its lane (work = Beruf, education = Ausbildung, hobby = Hobby). */
export function laneOf(chapter: Pick<Chapter, "kind">): Lane {
  return KIND_TO_LANE[chapter.kind];
}

/** Keep only what the visitor may see; `key` chapters need `accessGranted`. */
export function filterVisible(chapters: readonly Chapter[], accessGranted: boolean): Chapter[] {
  return chapters.filter((c) => c.visibility === "public" || accessGranted);
}

function compareStart(a: string | null, b: string | null): number {
  // Descending by start; a missing start (hobby without known beginning) counts as oldest.
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? 1 : -1;
}

/**
 * Stable sort per API contract: `order` ascending, then `start` descending,
 * then ongoing (`end` null) first, finally `id`. Does not mutate the input.
 */
export function sortChapters(chapters: readonly Chapter[]): Chapter[] {
  return [...chapters].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    const byStart = compareStart(a.start, b.start);
    if (byStart !== 0) return byStart;
    if ((a.end === null) !== (b.end === null)) return a.end === null ? -1 : 1;
    return a.id - b.id;
  });
}

/** Group chapters by lane (input order is kept inside each lane). */
export function groupByLane(chapters: readonly Chapter[]): Record<Lane, Chapter[]> {
  const groups: Record<Lane, Chapter[]> = {
    work: [],
    education: [],
    hobby: [],
    project: [],
    milestone: [],
  };
  for (const c of chapters) groups[laneOf(c)].push(c);
  return groups;
}

/** Lanes that contain at least one chapter, in fixed display order. */
export function activeLanes(chapters: readonly Chapter[]): Lane[] {
  const groups = groupByLane(chapters);
  return LANES.filter((lane) => groups[lane].length > 0);
}

/**
 * Format a date with its precision: `1998`, `03/1998` or `04.03.1998`
 * (as fixed in the API contract, independent of the locale).
 */
export function formatPrecise(iso: string, precision: DatePrecision): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  if (precision === "year") return y;
  if (precision === "month") return `${m}/${y}`;
  return `${d}.${m}.${y}`;
}

export interface RangeLabels {
  /** Shown instead of the end date when `end` is null ("bis heute" / "present"). */
  present: string;
  /** Prefix when the start is unknown ("bis" / "until"). */
  until: string;
}

/** Date range of a chapter, e.g. `11/2023 - bis heute` or `bis 1988` (no start). */
export function formatChapterRange(
  chapter: Pick<Chapter, "start" | "start_precision" | "end" | "end_precision">,
  labels: RangeLabels,
): string {
  const end =
    chapter.end === null ? labels.present : formatPrecise(chapter.end, chapter.end_precision);
  if (chapter.start === null) {
    return chapter.end === null ? labels.present : `${labels.until} ${end}`;
  }
  const start = formatPrecise(chapter.start, chapter.start_precision);
  if (chapter.end !== null && end === start) return start;
  return `${start} - ${end}`;
}

function pick(base: string, de: string, locale: Locale): string {
  return locale === "de" && de ? de : base;
}

export function chapterTitle(chapter: Chapter, locale: Locale): string {
  return pick(chapter.title, chapter.title_de, locale);
}

/** Short station name: `short_title`, else organisation, else the full title. */
export function chapterShortTitle(chapter: Chapter, locale: Locale): string {
  return (
    pick(chapter.short_title, chapter.short_title_de, locale) ||
    chapter.organisation ||
    chapterTitle(chapter, locale)
  );
}

export function chapterSummary(chapter: Chapter, locale: Locale): string {
  return pick(chapter.summary, chapter.summary_de, locale);
}
