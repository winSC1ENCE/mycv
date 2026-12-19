import type { ApiLanguage, ApiStackEntry } from "./core/profile";
import type { RadioPalette } from "./core/palette";
import type { TimeLane } from "./core/types";
import type { StationId } from "./stations";

/**
 * Types for the Radio start page. `Chapter` mirrors the frozen API contract in
 * docs/concept/api-chapters.md (field `chapters` of `GET /api/cv/`).
 */

export type ChapterKind = "work" | "education" | "hobby" | "milestone" | "project";
export type DatePrecision = "year" | "month" | "day";
export type ChapterVisibility = "public" | "key";

export interface ChapterTechnology {
  slug: string;
  name: string;
}

export interface ChapterMedia {
  id: number;
  role: "cover" | "attachment" | "gallery";
  kind: "image" | "document" | "video";
  /** `null` when the media is only available with an access key. */
  url: string | null;
  alt_text: string;
  /** PDF first-page preview (same access as `url`); null or absent when there is none. */
  preview_url: string | null;
  /** Scaled WebP variants for `srcset`; empty without access. */
  variants: ChapterMediaVariant[];
  /** Pixel size of the original (images). */
  width: number | null;
  height: number | null;
  /** Resolved fit, `cover` or `contain` (`auto` is resolved by the API). */
  fit: string;
  /** Focal point 0..1 (object-position). */
  focal_x: number;
  focal_y: number;
  /** Photo needs an access key even as cover or gallery (#147). */
  requires_key: boolean;
  /** Tiny blurred WebP data URI of a key-only photo while `url` is null (#147). */
  blur: string | null;
  /** Author, source and licence of a third-party image (#153); null for own images. */
  credit: MediaCredit | null;
}

/** Credit of a third-party image (#153). */
export interface MediaCredit {
  author: string;
  source_url: string;
  license: string;
  license_label: string;
  /** Empty for public domain. */
  license_url: string;
  /** The image was edited (share-alike licences). */
  modified: boolean;
}

/** One scaled variant of an image. */
export interface ChapterMediaVariant {
  width: number;
  url: string;
}

/** Certificate of a chapter; `url` is null without access key or without file. */
export interface ChapterCertificate {
  id: number;
  name: string;
  name_de?: string;
  issuer: string;
  /** ISO `YYYY-MM-DD`. */
  issue_date: string;
  url: string | null;
  preview_url: string | null;
  /** True when a file exists, also without access key (`url` is then null: locked). */
  has_file: boolean;
}

export interface Chapter {
  id: number;
  kind: ChapterKind;
  /** `award`, `transition`, `other` (milestone), `code`, `woodwork` (project), else empty. */
  subtype: string;
  /** Unique per person for `project` chapters, empty for all other kinds. */
  slug: string;
  title: string;
  title_de: string;
  short_title: string;
  short_title_de: string;
  organisation: string;
  location: string;
  /** ISO `YYYY-MM-DD`; `null` only for hobbies without a known start. */
  start: string | null;
  start_precision: DatePrecision;
  /** ISO `YYYY-MM-DD`; `null` means "until today". */
  end: string | null;
  end_precision: DatePrecision;
  summary: string;
  summary_de: string;
  details: string;
  details_de: string;
  visibility: ChapterVisibility;
  technologies: ChapterTechnology[];
  media: ChapterMedia[];
  certificates: ChapterCertificate[];
  url: string;
  repo_url: string;
  order: number;
}

/** A lane (station) of the radio; one per chapter kind. */
export type Lane = ChapterKind;

/** Person fields shown on the display. */
export interface RadioPerson {
  full_name: string;
  title: string;
  title_de: string;
  tagline: string;
  tagline_de: string;
  /** Text of the first CV-show station from the admin (#159); empty keeps the static text. */
  radio_summary?: string;
  radio_summary_de?: string;
  /** Public contact e-mail from `public_email` (rendered as mailto: link). */
  email?: string;
  /** Public profile links from the API (no phone, no address). */
  links?: RadioLink[];
}

export interface RadioLink {
  label: string;
  url: string;
}

/** Language of a spoken clip. */
export type AudioLang = "de" | "en";
/** Intro variant: `all` or the single lane of the time travel filter. */
export type AudioIntroKey = "all" | TimeLane;
/** Clip URL per language; a missing clip is a missing key (never null or ""). */
export type AudioUrls = Partial<Record<AudioLang, string>>;

/**
 * Block `audio` of `GET /api/cv/` (docs/concept/audio-contract.md, section 3);
 * `null` while both admin switches are off. `stations` is empty while `show`
 * is off; `chapters`, `intro` and `outro` are empty while `timetravel` is off.
 */
export interface RadioAudio {
  /** Station speech on ("Sendung starten"). */
  show: boolean;
  /** Time travel speech on (episodes, intro, outro). */
  timetravel: boolean;
  langs: AudioLang[];
  stations: Partial<Record<StationId, AudioUrls>>;
  /** Key = chapter id as string. */
  chapters: Record<string, AudioUrls>;
  intro: Partial<Record<AudioIntroKey, AudioUrls>>;
  outro: AudioUrls;
  /** Length of a clip by its URL [ms]; only clips whose length is known (optional in fixtures). */
  durations?: Record<string, number>;
}

export interface RadioData {
  person: RadioPerson;
  chapters: Chapter[];
  accessGranted: boolean;
  /** API `stack` (technologies of the radio, admin order); empty from the fixture. */
  stack: ApiStackEntry[];
  /** API `languages` (admin order); empty from the fixture. */
  languages: ApiLanguage[];
  /** API `palette` (tokens of `Person.radio_palette`); null from the fixture or without field. */
  palette: RadioPalette | null;
  /** API `audio` (spoken track); null when off, without field or from the fixture. */
  audio: RadioAudio | null;
  /** `fixture` when the development fallback was used instead of the API. */
  source: "api" | "fixture";
}
