import { fetchCv } from "@/api/client";
import type { Cv } from "@/api/types";
import type { ApiLanguage, ApiStackEntry } from "./core/profile";
import type { RadioPalette } from "./core/palette";
import type { Chapter, RadioAudio, RadioData, RadioPerson } from "./types";

type CvWithChapters = Cv & {
  chapters?: Chapter[];
  stack?: ApiStackEntry[];
  languages?: ApiLanguage[];
  palette?: RadioPalette;
  audio?: RadioAudio | null;
};

interface FixtureFile {
  access_granted: boolean;
  person: RadioPerson;
  chapters: Chapter[];
}

/**
 * Development fixture, loaded on demand. The `import.meta.env.PROD` guard is
 * replaced by a constant at build time, so the fixture never reaches a
 * production chunk.
 */
async function fixtureResult(): Promise<RadioData> {
  const module = await import("./fixtures/chapters.json");
  const data = module.default as unknown as FixtureFile;
  return {
    person: data.person,
    chapters: data.chapters,
    accessGranted: data.access_granted,
    stack: [],
    languages: [],
    palette: null,
    audio: null,
    source: "fixture",
  };
}

/**
 * Load person and chapters via `GET /api/cv/`. Outside production, a missing
 * `chapters` field or a failing request falls back to the fixture.
 */
export async function loadRadioData(): Promise<RadioData> {
  try {
    const cv: CvWithChapters = await fetchCv();
    if (Array.isArray(cv.chapters)) {
      return {
        person: {
          full_name: cv.full_name,
          title: cv.title,
          title_de: cv.title_de,
          tagline: cv.tagline,
          tagline_de: cv.tagline_de,
          radio_summary: cv.radio_summary ?? "",
          radio_summary_de: cv.radio_summary_de ?? "",
          // Only the public contact address; the private `email` is masked without key
          // and never used by the radio (decision 2026-12-08, #117).
          email: cv.public_email ?? "",
          links: (cv.social_links ?? [])
            .filter((l) => l.is_published !== false && /^https?:\/\//i.test(l.url))
            .map((l) => ({ label: l.label || l.platform, url: l.url })),
        },
        chapters: cv.chapters,
        accessGranted: cv.access_granted,
        stack: cv.stack ?? [],
        languages: cv.languages ?? [],
        palette: cv.palette ?? null,
        audio: cv.audio ?? null,
        source: "api",
      };
    }
  } catch (err) {
    if (import.meta.env.PROD) throw err;
  }
  if (import.meta.env.PROD) {
    throw new Error("API response has no chapters");
  }
  return await fixtureResult();
}
