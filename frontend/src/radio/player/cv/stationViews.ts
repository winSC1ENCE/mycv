/**
 * View models of the six station views of the show. Pure functions: the
 * visible chapters (without access key the key chapters are missing), the
 * person and the static profile go in, display rows come out. Texts that are
 * labels stay in the `radioplayer` i18n namespace and are added by the views.
 */
import { formatDate, monthsBetween, parseIso } from "../../core/format";
import {
  DEFAULT_PROFILE,
  type ProfileLanguage,
  type ProfileSkill,
  type SkillScale,
  type StaticProfile,
} from "../../core/profile";
import { msg, type Lang } from "../../core/text";
import type { Episode, RadioModel } from "../../core/types";
import type { RadioLink, RadioPerson } from "../../types";

/** Shortest work engagement shown in the experience list [months]. */
export const EXP_MIN_MONTHS = 6;
/** Shortest education that counts as a degree and is listed before short courses [months]. */
export const DEGREE_MIN_MONTHS = 12;

export interface ExpRow {
  id: number;
  /** Start year, e.g. `2023`. */
  from: string;
  /** End year or the word for "today". */
  to: string;
  ongoing: boolean;
  title: string;
  organisation: string;
  durationText: string;
  /** Duration relative to the longest row [0..1]. */
  share: number;
}

export interface EduRow {
  id: number;
  /** `2018-2021`, or the single year. */
  years: string;
  /** Title, organisation. */
  label: string;
}

export interface Fact {
  value: string;
  label: string;
}

export interface RoleView {
  kicker: string;
  headline: string;
  summary: string;
  /** Years of experience and first year. */
  years: { count: number; since: string } | null;
  stationCount: number;
  /** Newest education: first word as value, rest as label. */
  degree: Fact | null;
  now: { title: string; organisation: string; since: string } | null;
}

export interface SkillLevel {
  level: SkillScale;
  skills: ProfileSkill[];
}

export interface LanguageRow {
  code: string;
  cefr: string;
  name: string;
  level: number;
}

export interface ContactLink {
  label: string;
  href: string;
}

export interface ContactView {
  links: ContactLink[];
}

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

/** True for `http(s)` and `mailto` targets; everything else (javascript:, tel:) is dropped. */
export function isSafeContactUrl(url: string): boolean {
  return SAFE_URL.test(url.trim());
}

function onlyWork(episodes: readonly Episode[]): Episode[] {
  return episodes.filter((e) => e.lane === "work" && !e.point);
}

/**
 * Experience rows: work chapters with an organisation and at least
 * `EXP_MIN_MONTHS` months, newest first (short engagements and undefined
 * employers stay in the time travel only).
 */
export function expRows(model: RadioModel, lang: Lang): ExpRow[] {
  const picked = onlyWork(model.episodes)
    .filter((e) => e.organisation !== "" && (e.months ?? 0) >= EXP_MIN_MONTHS)
    .sort((a, b) => b.ord - a.ord || a.id - b.id);
  const longest = Math.max(1, ...picked.map((e) => e.months ?? 0));
  const present = msg(lang, "present");
  return picked.map((e) => {
    const start = parseIso(e.chapter.start);
    const end = parseIso(e.chapter.end);
    return {
      id: e.id,
      from: String(start?.year ?? e.year),
      to: end === null ? present : String(end.year),
      ongoing: end === null,
      title: e.title,
      organisation: e.organisation,
      durationText: e.durationText ?? "",
      share: (e.months ?? 0) / longest,
    };
  });
}

/**
 * Education rows: education chapters with an organisation (named once when the
 * title already contains it); degrees (at least
 * `DEGREE_MIN_MONTHS` months) first, then short courses, each newest first.
 */
export function eduRows(model: RadioModel): EduRow[] {
  const picked = model.episodes.filter(
    (e) => e.lane === "education" && !e.point && e.organisation !== "",
  );
  const degree = (e: Episode): boolean => (e.months ?? 0) >= DEGREE_MIN_MONTHS;
  const sorted = [...picked].sort(
    (a, b) => Number(degree(b)) - Number(degree(a)) || b.ord - a.ord || a.id - b.id,
  );
  return sorted.map((e) => {
    const y1 = parseIso(e.chapter.start)?.year ?? e.year;
    const y2 = parseIso(e.chapter.end)?.year ?? null;
    return {
      id: e.id,
      years: y2 === null || y2 === y1 ? String(y1) : `${y1}-${y2}`,
      label: e.title.includes(e.organisation) ? e.title : `${e.title}, ${e.organisation}`,
    };
  });
}

/** Summary of the first station from the admin (#159) in `lang`; null when empty. */
export function personSummary(person: RadioPerson, lang: Lang): string | null {
  const text = (lang === "de" ? person.radio_summary_de : person.radio_summary)?.trim() ?? "";
  return text === "" ? null : text;
}

/** Role view: person line, summary, three facts and the current position. */
export function roleView(
  model: RadioModel,
  person: RadioPerson,
  lang: Lang,
  now: Date,
  profile: StaticProfile = DEFAULT_PROFILE,
): RoleView {
  const rows = expRows(model, lang);
  const first = rows[rows.length - 1];
  const firstEpisode = model.episodes.find((e) => e.id === first?.id);
  const months = monthsBetween(firstEpisode?.chapter.start ?? null, null, now);
  const title = lang === "de" && person.title_de ? person.title_de : person.title;
  const tagline = lang === "de" && person.tagline_de ? person.tagline_de : person.tagline;
  const education = eduRows(model)[0];
  const [word = "", ...rest] = (education?.label.split(", ")[0] ?? "").split(" ");
  const current = rows[0];
  const currentEpisode = model.episodes.find((e) => e.id === current?.id);
  return {
    kicker: [person.full_name, title].filter(Boolean).join(", "),
    headline: tagline,
    summary: personSummary(person, lang) ?? profile.summary[lang],
    years:
      first === undefined || months === null
        ? null
        : { count: Math.floor(months / 12), since: first.from },
    stationCount: rows.length,
    degree: education === undefined ? null : { value: word, label: rest.join(" ") },
    now:
      current === undefined || currentEpisode === undefined
        ? null
        : {
            title: current.title,
            organisation: current.organisation,
            since: formatDate(
              currentEpisode.chapter.start ?? "",
              currentEpisode.chapter.start_precision,
              lang,
            ),
          },
  };
}

/** Skills grouped by level 5 down to 1 (empty levels omitted; admin order inside a level). */
export function skillLevels(profile: StaticProfile = DEFAULT_PROFILE): SkillLevel[] {
  return ([5, 4, 3, 2, 1] as const)
    .map((level) => ({ level, skills: profile.skills.filter((s) => s.level === level) }))
    .filter((l) => l.skills.length > 0);
}

/** Language rows with the name in the current language. */
export function languageRows(lang: Lang, profile: StaticProfile = DEFAULT_PROFILE): LanguageRow[] {
  return profile.languages.map((l: ProfileLanguage) => ({
    code: l.code,
    cefr: l.cefr,
    name: l[lang],
    level: l.level,
  }));
}

/** Contact targets: public e-mail and links of the person; only `mailto` and `http(s)`. */
export function contactView(person: RadioPerson, mailLabel: string): ContactView {
  const links: ContactLink[] = [];
  if (person.email !== undefined && person.email.trim() !== "") {
    links.push({ label: mailLabel, href: `mailto:${person.email.trim()}` });
  }
  for (const link of (person.links ?? []) as RadioLink[]) {
    if (isSafeContactUrl(link.url)) links.push({ label: link.label, href: link.url.trim() });
  }
  return { links };
}
