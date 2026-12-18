import type { components } from "@/api/generated";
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
 * languages come from the CV payload (`profileFromApi`, contract admin-umbau item 3),
 * without fallback; the static `DEFAULT_PROFILE` is only for fixtures and tests.
 * The summary fallback stays static (decision Nicolas 2026-12-07).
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

/** Stack entry of the API (`stack` of `GET /api/cv/`). */
export type ApiStackEntry = components["schemas"]["StackEntry"];
/** Language entry of the API (`languages` of `GET /api/cv/`). */
export type ApiLanguage = components["schemas"]["PublicLanguage"];

/** Bars (1..5) of the language pips per CEFR level; C1 and C2 both fill all five (as in the PDF). */
const LEVEL_BY_CEFR: Record<string, SkillScale> = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 5 };

function clampLevel(level: number): SkillScale {
  return Math.min(5, Math.max(1, Math.round(level))) as SkillScale;
}

/**
 * Stack and languages from the CV payload (`stack`, `languages`).
 *
 * - Stack: the technologies as delivered (the backend filters `show_in_radio` and published and
 *   sends them in admin order). Sorting: by level descending, a stable sort, so entries of the
 *   same level keep the admin order (unchanged from the former `skill_categories` mapping). The
 *   level is clamped to 1..5, a missing level counts as 3 (the model default).
 * - Languages: in the delivered (admin) order, no sorting. Name from `name` / `name_de` (German
 *   falls back to English), pips from the CEFR level (`LEVEL_BY_CEFR`).
 *
 * There is no fallback: an empty stack or language list stays empty (the stations show "no
 * data"). `DEFAULT_PROFILE` is only for fixtures and tests.
 */
export function profileFromApi(
  stack: readonly ApiStackEntry[] | undefined,
  languages: readonly ApiLanguage[] | undefined,
  summary: StaticProfile["summary"] = DEFAULT_PROFILE.summary,
): StaticProfile {
  const skills: ProfileSkill[] = (stack ?? [])
    .map((e) => ({ name: e.name, level: clampLevel(e.level ?? 3) }))
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.level - a.s.level || a.i - b.i)
    .map(({ s }) => s);
  const langs: ProfileLanguage[] = (languages ?? []).map((l) => {
    const cefr = l.cefr ?? "B1";
    return {
      code: l.code.toUpperCase(),
      de: l.name_de || l.name,
      en: l.name,
      level: LEVEL_BY_CEFR[cefr] ?? 3,
      cefr,
    };
  });
  return { skills, languages: langs, summary };
}
