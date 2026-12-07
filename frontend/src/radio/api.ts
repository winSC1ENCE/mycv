import { fetchCv } from "@/api/client";
import type { Cv } from "@/api/types";
import fixture from "./fixtures/chapters.json";
import type { Chapter, RadioData, RadioPerson } from "./types";

type CvWithChapters = Cv & { chapters?: Chapter[] };

const fixtureData = fixture as unknown as {
  access_granted: boolean;
  person: RadioPerson;
  chapters: Chapter[];
};

function fixtureResult(): RadioData {
  return {
    person: fixtureData.person,
    chapters: fixtureData.chapters,
    accessGranted: fixtureData.access_granted,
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
          email: cv.email ?? "",
          links: (cv.social_links ?? [])
            .filter((l) => l.is_published !== false && /^https?:\/\//i.test(l.url))
            .map((l) => ({ label: l.label || l.platform, url: l.url })),
        },
        chapters: cv.chapters,
        accessGranted: cv.access_granted,
        source: "api",
      };
    }
  } catch (err) {
    if (import.meta.env.PROD) throw err;
  }
  if (import.meta.env.PROD) {
    throw new Error("API response has no chapters");
  }
  return fixtureResult();
}
