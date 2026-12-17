import type { SkillCategory } from "@/api/types";
import type { Lang } from "./text";

/** Skill level on the 1..5 scale of the admin (5 = expert, 4 = solid practice, 3 = first practice). */
export type SkillScale = 1 | 2 | 3 | 4 | 5;

/** Technology with its self-rated level. */
export interface ProfileSkill {
  name: string;
  level: SkillScale;
}

/** Language with CEFR level and a 1..5 pip count. */
export interface ProfileLanguage {
  /** Two-letter code shown in the preset teaser. */
  code: string;
  de: string;
  en: string;
  level: 1 | 2 | 3 | 4 | 5;
  cefr: string;
}

/**
 * Profile data of the stations Stack, Sprachen and the summary. Stack and
 * languages come from the API `skill_categories` (`profileFromSkillCategories`,
 * #121); the static `DEFAULT_PROFILE` is the fallback when the API delivers
 * none. The summary stays static (decision Nicolas 2026-12-07).
 */
export interface StaticProfile {
  skills: readonly ProfileSkill[];
  languages: readonly ProfileLanguage[];
  summary: Record<Lang, string>;
}

/** Static profile from the POC (design/poc/shared/rm.js `CV`); summary updated 2026-12-10 (Nicolas). */
export const DEFAULT_PROFILE: StaticProfile = {
  skills: [
    { name: "Python", level: 5 },
    { name: "PySpark", level: 5 },
    { name: "T-SQL", level: 5 },
    { name: "Airflow", level: 5 },
    { name: "NiFi", level: 5 },
    { name: "Spark", level: 5 },
    { name: ".NET / C#", level: 4 },
    { name: "Docker", level: 4 },
    { name: "Kubernetes", level: 3 },
  ],
  languages: [
    { code: "DE", de: "Deutsch", en: "German", level: 5, cefr: "C2" },
    { code: "EN", de: "Englisch", en: "English", level: 4, cefr: "B2" },
    { code: "FR", de: "Französisch", en: "French", level: 3, cefr: "B1" },
  ],
  summary: {
    de: "Senior Data-Platform Engineer mit Hintergrund in Medizintechnik, Softwareentwicklung und MAS in Data Science. Baut und betreibt klinische und öffentliche Datenplattformen samt Frontends, mit Python und Open-Source-Tools auf Docker und Kubernetes.",
    en: "Senior data platform engineer with a background in medical technology, software development and an MAS in Data Science. Builds and operates clinical and public-sector data platforms, frontends included, with Python and open-source tooling on Docker and Kubernetes.",
  },
};

/** Name of the skill category (English `name` or German `name_de`) that holds the languages. */
export const LANGUAGES_CATEGORY = "languages";

const LANGUAGE_CODES: Record<string, string> = {
  german: "DE",
  deutsch: "DE",
  english: "EN",
  englisch: "EN",
  french: "FR",
  franzoesisch: "FR",
  französisch: "FR",
  italian: "IT",
  italienisch: "IT",
  spanish: "ES",
  spanisch: "ES",
};

/** CEFR label per 1..5 level; 5, 4, 3 equal the POC (C2, B2, B1). */
const CEFR_BY_LEVEL: Record<SkillScale, string> = { 1: "A1", 2: "A2", 3: "B1", 4: "B2", 5: "C2" };

function clampLevel(level: number): SkillScale {
  return Math.min(5, Math.max(1, Math.round(level))) as SkillScale;
}

function isLanguagesCategory(c: SkillCategory): boolean {
  return [c.name, c.name_de].some((n) => n.trim().toLowerCase() === LANGUAGES_CATEGORY);
}

/**
 * Stack and languages from the API `skill_categories`.
 *
 * - Stack: every technology with `show_in_radio` of every category except the
 *   languages category. Level = level of the skill that carries it (the
 *   highest when it sits in several skills). Order as in the admin: level
 *   descending, then category, skill and technology order of the API.
 * - Languages: the skills of the category named "Languages" (or "languages"
 *   in `name_de`). Name from `name` / `name_de`, level from the skill; the CEFR
 *   label is derived from the level (1 A1, 2 A2, 3 B1, 4 B2, 5 C2) because the
 *   API carries no CEFR field.
 *
 * A part without data (no flagged technology, no languages category) keeps the
 * `fallback` value, so an empty admin shows the static profile.
 */
export function profileFromSkillCategories(
  categories: readonly SkillCategory[] | undefined,
  fallback: StaticProfile = DEFAULT_PROFILE,
): StaticProfile {
  const list = categories ?? [];
  const best = new Map<string, ProfileSkill>();
  for (const category of list.filter((c) => !isLanguagesCategory(c))) {
    for (const skill of category.skills) {
      for (const tech of skill.technologies) {
        if (!tech.show_in_radio) continue;
        const level = clampLevel(skill.level);
        const known = best.get(tech.slug);
        if (known === undefined) best.set(tech.slug, { name: tech.name, level });
        else if (level > known.level) known.level = level;
      }
    }
  }
  const skills = [...best.values()]
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.level - a.s.level || a.i - b.i)
    .map(({ s }) => s);
  const languages: ProfileLanguage[] = list
    .filter(isLanguagesCategory)
    .flatMap((c) => c.skills)
    .map((skill) => {
      const level = clampLevel(skill.level);
      const en = skill.name;
      const de = skill.name_de || skill.name;
      return {
        code: LANGUAGE_CODES[en.trim().toLowerCase()] ?? en.trim().slice(0, 2).toUpperCase(),
        de,
        en,
        level,
        cefr: CEFR_BY_LEVEL[level],
      };
    });
  return {
    skills: skills.length > 0 ? skills : fallback.skills,
    languages: languages.length > 0 ? languages : fallback.languages,
    summary: fallback.summary,
  };
}
