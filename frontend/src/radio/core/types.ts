import type { Chapter } from "../types";
import type { StationId } from "../stations";
import type { Lang } from "./text";

/** The four lanes of the time travel (Beruf, Ausbildung, Hobby, Meilensteine). */
export type TimeLane = "work" | "education" | "hobby" | "project" | "milestone";

export const TIME_LANES: readonly TimeLane[] = [
  "work",
  "education",
  "hobby",
  "project",
  "milestone",
];

/** Position of a chapter on the axis as fractions [0..1] of the axis span. */
export interface Geometry {
  a: number;
  b: number;
}

/** One chapter of the time travel, ready for display (language dependent). */
export interface Episode {
  id: number;
  chapter: Chapter;
  lane: TimeLane;
  /** Axis position `year + (month - 1) / 12`. */
  ord: number;
  /** Floor of `ord`; the year shown on the flip clock. */
  year: number;
  /** True for milestones, projects (own lanes) and hobbies without a start (drawn as a point). */
  point: boolean;
  /** 1-based number in the visible, sorted list. */
  num: number;
  /** Hue [deg] `(index * 47) % 360`. */
  hue: number;
  title: string;
  shortTitle: string;
  /** Header text: `role, short` for work, else the title. */
  display: string;
  organisation: string;
  /** Date range with precision, e.g. `August 1984 - Juli 1993`. */
  range: string;
  months: number | null;
  durationText: string | null;
  /** Caption and basis of the duration. */
  line: string;
  /** Duration in auto mode [ms]. */
  dur: number;
  geo: Geometry;
  /** Sub-track of a bar inside its lane (0 = first); points use 0. */
  track: number;
  /** Number of sub-tracks of the lane of this episode (at least 1). */
  tracks: number;
}

export interface TimeAxis {
  y0: number;
  y1: number;
  /** Decade ticks strictly inside `(y0, y1)`. */
  ticks: number[];
}

/** One of the six fixed stations of the radio. */
export interface StationEntry {
  id: StationId;
  num: number;
  /** Frequency [MHz]. */
  frequency: number;
  /** Dial position [0..1]. */
  pos: number;
  hue: number;
  name: string;
  teaser: string;
  line: string;
  /** Duration in auto mode [ms]. */
  dur: number;
}

export interface RadioModel {
  lang: Lang;
  stations: StationEntry[];
  /** Visible chapters in sequence order (ord ascending). */
  episodes: Episode[];
  axis: TimeAxis;
  /** Lanes that contain at least one episode, fixed order. */
  lanes: TimeLane[];
}
