/**
 * Mapping of the API chapters (api-chapters.md) onto the radio model: six
 * stations, three lanes, a dynamic time axis. Pure functions, no Vue.
 */
import { filterVisible } from "../chapters";
import { STATIONS, stationPos } from "../stations";
import type { Chapter, RadioPerson } from "../types";
import { durOf } from "./duration";
import { durationText, formatDate, monthsBetween, parseIso } from "./format";
import { DEFAULT_PROFILE, type StaticProfile } from "./profile";
import { speakList, speakable, stripParens } from "./speakable";
import type { SeqItem } from "./machine";
import { msg, type Lang } from "./text";
import {
  TIME_LANES,
  type Episode,
  type Geometry,
  type RadioModel,
  type StationEntry,
  type TimeAxis,
  type TimeLane,
} from "./types";

/** First year of the axis unless an earlier chapter starts before. */
export const AXIS_START_YEAR = 1984;

/** Lane of the kinds work, education, hobby. `project` and `milestone` have their own lanes (#138). */
export const KIND_LANE: Readonly<Record<"work" | "education" | "hobby", TimeLane>> = {
  work: "work",
  education: "education",
  hobby: "hobby",
};

/** Calendar position of a date: `year + (month - 1) / 12`. */
export function ordOf(iso: string): number | null {
  const d = parseIso(iso);
  return d === null ? null : d.year + (d.month - 1) / 12;
}

/** End of a chapter on the axis: end of its last month; `null` end = end of the axis. */
function endOrd(chapter: Chapter, y1: number): number {
  const d = parseIso(chapter.end);
  return d === null ? y1 : d.year + d.month / 12;
}

function pick(base: string, de: string, lang: Lang): string {
  return lang === "de" && de ? de : base;
}

/** Title in the language (`title_de` falls back to English). */
export function titleOf(chapter: Chapter, lang: Lang): string {
  return pick(chapter.title, chapter.title_de, lang);
}

/**
 * Short title of a station on the axis: `short_title`, else the organisation for
 * work chapters, else the title.
 */
export function shortTitleOf(chapter: Chapter, lang: Lang): string {
  const short = pick(chapter.short_title, chapter.short_title_de, lang);
  if (short) return short;
  if (chapter.kind === "work" && chapter.organisation) return chapter.organisation;
  return titleOf(chapter, lang);
}

/** Time axis from the visible chapters: `y0 = min(1984, earliest start)`, `y1 = year + 1`. */
export function buildAxis(chapters: readonly Chapter[], now: Date): TimeAxis {
  let y0 = AXIS_START_YEAR;
  for (const c of chapters) {
    const d = parseIso(c.start);
    if (d !== null && d.year < y0) y0 = d.year;
  }
  const y1 = now.getFullYear() + 1;
  const ticks: number[] = [];
  for (let y = Math.floor(y0 / 10) * 10 + 10; y < y1; y += 10) ticks.push(y);
  return { y0, y1, ticks };
}

interface Draft {
  chapter: Chapter;
  lane: TimeLane;
  ord: number;
  /** Start and end position on the axis [years]. */
  from: number;
  to: number;
}

/** Lane of a chapter: milestones and projects have their own lanes (#138). */
export function directLane(chapter: Pick<Chapter, "kind" | "subtype">): TimeLane {
  switch (chapter.kind) {
    case "work":
    case "education":
    case "hobby":
      return KIND_LANE[chapter.kind];
    case "project":
      return "project";
    default:
      return "milestone";
  }
}

function compareDrafts(a: Draft, b: Draft): number {
  if (a.ord !== b.ord) return a.ord - b.ord;
  if (a.chapter.order !== b.chapter.order) return a.chapter.order - b.chapter.order;
  return a.chapter.id - b.chapter.id;
}

/** Position of hobbies without start: points near the end of the axis, deterministic by id. */
const UNDATED_FIRST_OFFSET = 0.15;
const UNDATED_STEP = 0.3;

function draftsOf(chapters: readonly Chapter[], axis: TimeAxis): Draft[] {
  const undated = chapters.filter((c) => parseIso(c.start) === null).sort((a, b) => a.id - b.id);
  const drafts = chapters.map((chapter): Draft => {
    const start = ordOf(chapter.start ?? "");
    if (start === null) {
      const k = undated.indexOf(chapter);
      const ord = Math.max(axis.y0, axis.y1 - UNDATED_FIRST_OFFSET - k * UNDATED_STEP);
      return { chapter, lane: directLane(chapter), ord, from: ord, to: ord };
    }
    const to = chapter.kind === "milestone" ? start : Math.max(start, endOrd(chapter, axis.y1));
    return { chapter, lane: directLane(chapter), ord: start, from: start, to };
  });
  return drafts.sort(compareDrafts);
}

/** Smallest bar width on the axis [fraction of the span]. */
export const MIN_BAR = 0.012;
/** Half width of a point on the axis [fraction of the span]. */
export const POINT_HALF = 0.01;

function geometryOf(draft: Draft, point: boolean, axis: TimeAxis): Geometry {
  const span = axis.y1 - axis.y0;
  if (point) {
    const p = (draft.ord - axis.y0) / span;
    return { a: p - POINT_HALF, b: p + POINT_HALF };
  }
  const a = (draft.from - axis.y0) / span;
  return { a, b: Math.max(a + MIN_BAR, (draft.to - axis.y0) / span) };
}

/** Spoken or caption time part of a chapter (POC `spWhen`). */
function whenPart(chapter: Chapter, lang: Lang): string {
  // A milestone is a date, not a range: only the start, never "seit ..." or an end.
  if (chapter.kind === "milestone") {
    return chapter.start === null ? "" : formatDate(chapter.start, chapter.start_precision, lang);
  }
  const start = parseIso(chapter.start);
  const end = parseIso(chapter.end);
  if (start === null) {
    return end === null ? "" : msg(lang, "line.whenUntil", { to: String(end.year) });
  }
  if (end === null) {
    return msg(lang, "line.whenSince", {
      from: formatDate(chapter.start ?? "", chapter.start_precision, lang),
    });
  }
  if (start.year === end.year) {
    return msg(lang, "line.whenSameYear", {
      from: msg(lang, `months.${start.month - 1}`),
      to: msg(lang, `months.${end.month - 1}`),
      year: start.year,
    });
  }
  return msg(lang, "line.whenFromTo", { from: start.year, to: end.year });
}

/**
 * Display range, e.g. `August 1984 - Juli 1993`, `November 2023 - heute`; a
 * milestone shows only its start date.
 */
function rangeOf(chapter: Chapter, lang: Lang): string {
  if (chapter.kind === "milestone" && chapter.start !== null) {
    return formatDate(chapter.start, chapter.start_precision, lang);
  }
  const present = msg(lang, "present");
  const end = chapter.end === null ? present : formatDate(chapter.end, chapter.end_precision, lang);
  if (chapter.start === null) {
    return chapter.end === null ? present : `${msg(lang, "until")} ${end}`;
  }
  const start = formatDate(chapter.start, chapter.start_precision, lang);
  return chapter.end !== null && end === start ? start : `${start} - ${end}`;
}

/** Caption line of a chapter in the current language (POC `RM.line`). */
export function chapterLine(chapter: Chapter, lang: Lang): string {
  const title = speakable(titleOf(chapter, lang), lang);
  const when = whenPart(chapter, lang);
  const tail = when ? `, ${when}` : "";
  if (chapter.kind === "work") {
    const org = stripParens(chapter.organisation);
    const who = org ? msg(lang, "line.workAt", { role: title, org }) : title;
    return `${who}${tail}.`;
  }
  const inst =
    chapter.organisation && !titleOf(chapter, lang).includes(chapter.organisation)
      ? `, ${chapter.organisation}`
      : "";
  return `${title}${inst}${tail}.`;
}

function episodeOf(draft: Draft, index: number, axis: TimeAxis, lang: Lang, now: Date): Episode {
  const chapter = draft.chapter;
  // Projects are points at their start (#138), so overlapping ongoing projects stay
  // pickable one by one. A hobby with a start is a line (end empty = until today, #169);
  // a hobby without a start stays a point.
  const undatedPoint =
    chapter.kind === "milestone" || chapter.kind === "project" || chapter.start === null;
  const point = undatedPoint;
  const title = titleOf(chapter, lang);
  const shortTitle = shortTitleOf(chapter, lang);
  const months = monthsBetween(chapter.start, chapter.end, now);
  const line = chapterLine(chapter, lang);
  return {
    id: chapter.id,
    chapter,
    lane: draft.lane,
    ord: draft.ord,
    year: Math.floor(draft.ord),
    point,
    num: index + 1,
    hue: (index * 47) % 360,
    title,
    shortTitle,
    display: chapter.kind === "work" ? `${title}, ${shortTitle}` : title,
    organisation: chapter.organisation,
    range: rangeOf(chapter, lang),
    months,
    durationText: months === null || undatedPoint ? null : durationText(months, lang),
    line,
    dur: durOf(line),
    geo: geometryOf(draft, point, axis),
    track: 0,
    tracks: 1,
  };
}

/**
 * Give overlapping bars of one lane their own sub-track (greedy interval packing in
 * sequence order, so the result is stable). Sets `track` on every bar and `tracks`
 * (the track count of the lane) on all episodes of the lane; points stay on track 0.
 */
export function packTracks(episodes: Episode[]): void {
  const ends = new Map<TimeLane, number[]>();
  for (const e of episodes) {
    if (e.point) continue;
    const lane = ends.get(e.lane) ?? [];
    ends.set(e.lane, lane);
    let t = lane.findIndex((end) => end <= e.geo.a);
    if (t < 0) t = lane.length;
    lane[t] = e.geo.b;
    e.track = t;
  }
  for (const e of episodes) e.tracks = Math.max(1, ends.get(e.lane)?.length ?? 1);
}

/** Episodes of the visible chapters in sequence order (ord ascending). */
export function buildEpisodes(
  chapters: readonly Chapter[],
  accessGranted: boolean,
  lang: Lang,
  now: Date,
): { episodes: Episode[]; axis: TimeAxis } {
  const visible = filterVisible(chapters, accessGranted);
  const axis = buildAxis(visible, now);
  const drafts = draftsOf(visible, axis);
  const episodes = drafts.map((d, i) => episodeOf(d, i, axis, lang, now));
  packTracks(episodes);
  return { episodes, axis };
}

/** The newest chapter of a lane: ongoing first, else the latest start. */
function newest(episodes: readonly Episode[], lane: TimeLane): Episode[] {
  return episodes
    .filter((e) => e.lane === lane && !e.point)
    .sort((a, b) => b.ord - a.ord || a.id - b.id);
}

/** Resolved text parts of the six stations. */
function stationTexts(
  id: StationEntry["id"],
  episodes: readonly Episode[],
  person: RadioPerson,
  profile: StaticProfile,
  lang: Lang,
): { teaser: string; line: string } {
  const dots = msg(lang, "list.dots");
  const work = newest(episodes, "work");
  const edu = newest(episodes, "education");
  // Highest levels first (stable), so the teaser also works when no technology is level 5.
  const top = [...profile.skills].sort((a, b) => b.level - a.level);
  switch (id) {
    case "role": {
      const e = work[0];
      if (e === undefined)
        return {
          teaser: msg(lang, "empty"),
          line: msg(lang, "line.roleOnly", { role: msg(lang, "empty") }),
        };
      const role = speakable(e.title, lang);
      const org = stripParens(e.organisation);
      return {
        teaser: e.title,
        line: org ? msg(lang, "line.role", { role, org }) : msg(lang, "line.roleOnly", { role }),
      };
    }
    case "stack":
      return {
        teaser: top
          .slice(0, 3)
          .map((s) => s.name)
          .join(dots),
        line: msg(lang, "line.stack", {
          list: speakList(
            top.slice(0, 4).map((s) => speakable(s.name, lang)),
            lang,
          ),
        }),
      };
    case "exp": {
      const e = work[0];
      const teaser = work
        .slice(0, 3)
        .map((x) => x.shortTitle)
        .join(dots);
      if (e === undefined)
        return {
          teaser: msg(lang, "empty"),
          line: msg(lang, "line.expOnly", { role: msg(lang, "empty"), since: "" }),
        };
      const role = speakable(e.title, lang);
      const org = stripParens(e.organisation);
      const since = formatDate(e.chapter.start ?? "", e.chapter.start_precision, lang);
      return {
        teaser,
        line: org
          ? msg(lang, "line.exp", { role, org, since })
          : msg(lang, "line.expOnly", { role, since }),
      };
    }
    case "edu": {
      const e = edu[0];
      const teaser =
        edu
          .slice(0, 2)
          .map((x) => x.shortTitle)
          .join(dots) || msg(lang, "empty");
      if (e === undefined)
        return { teaser, line: msg(lang, "line.eduOnly", { title: msg(lang, "empty"), when: "" }) };
      const title = speakable(e.title, lang);
      const when = whenPart(e.chapter, lang);
      return {
        teaser,
        line: e.organisation
          ? msg(lang, "line.edu", { title, org: e.organisation, when })
          : msg(lang, "line.eduOnly", { title, when }),
      };
    }
    case "lang":
      return {
        teaser: profile.languages.map((l) => `${l.code} ${l.cefr}`).join(dots),
        line: msg(lang, "line.lang", {
          list: speakList(
            profile.languages.map((l) => l[lang]),
            lang,
          ),
        }),
      };
    default: {
      const hasContact = person.email !== undefined && person.email !== "";
      const hasLinks = (person.links ?? []).length > 0;
      return hasContact || hasLinks
        ? { teaser: "E-Mail", line: msg(lang, "line.contact") }
        : { teaser: msg(lang, "placeholder"), line: msg(lang, "line.contactNone") };
    }
  }
}

/** Six fixed stations with texts derived from the visible chapters and person. */
export function buildStations(
  episodes: readonly Episode[],
  person: RadioPerson,
  profile: StaticProfile,
  lang: Lang,
): StationEntry[] {
  return STATIONS.map((s) => {
    const { teaser, line } = stationTexts(s.id, episodes, person, profile, lang);
    return {
      id: s.id,
      num: s.num,
      frequency: s.frequency,
      pos: stationPos(s.frequency),
      hue: s.hue,
      name: msg(lang, `stations.${s.id}`),
      teaser,
      line,
      dur: durOf(line),
    };
  });
}

/** Input of `buildRadioModel`. */
export interface ModelInput {
  person: RadioPerson;
  chapters: readonly Chapter[];
  accessGranted: boolean;
}

/**
 * Whole display model. Without access key the key chapters are missing in
 * every part: list, numbering, durations, lanes and axis.
 */
export function buildRadioModel(
  input: ModelInput,
  lang: Lang,
  now: Date,
  profile: StaticProfile = DEFAULT_PROFILE,
): RadioModel {
  const { episodes, axis } = buildEpisodes(input.chapters, input.accessGranted, lang, now);
  const lanes = TIME_LANES.filter((l) => episodes.some((e) => e.lane === l));
  return {
    lang,
    stations: buildStations(episodes, input.person, profile, lang),
    episodes,
    axis,
    lanes,
  };
}

/** Sequence of the six stations for the player (show mode). */
export function stationSeq(stations: readonly StationEntry[]): SeqItem[] {
  return stations.map((s) => ({ id: s.id, dur: s.dur, year: 0 }));
}

/** Sequence of episodes for the player (time travel mode). */
export function episodeSeq(episodes: readonly Episode[]): SeqItem[] {
  return episodes.map((e) => ({ id: e.id, dur: e.dur, year: e.year }));
}
