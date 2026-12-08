import type { Lang } from "./text";

/** Skill with a self-rated level (5 = expert, 4 = solid practice, 3 = first practice). */
export interface ProfileSkill {
  name: string;
  level: 3 | 4 | 5;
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
 * Profile data the API does not deliver yet (stack levels, languages, summary).
 * Static for now (decision Nicolas 2026-12-07); a later additive backend field
 * replaces this source behind the same interface.
 */
export interface StaticProfile {
  skills: readonly ProfileSkill[];
  languages: readonly ProfileLanguage[];
  summary: Record<Lang, string>;
}

/** Static profile from the POC (design/poc/shared/rm.js `CV`, `T.summary`). */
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
    de: "Senior Data-Platform Engineer mit Hintergrund in Medizintechnik, Softwareentwicklung und MAS in Data Science. Baut und betreibt klinische und öffentliche Datenplattformen mit Python, .NET C# und Open-Source-Tools auf Kubernetes.",
    en: "Senior data platform engineer with a background in medical technology, software development and an MAS in Data Science. Builds and operates clinical and public-sector data platforms with Python, .NET C# and open-source tooling on Kubernetes.",
  },
};
