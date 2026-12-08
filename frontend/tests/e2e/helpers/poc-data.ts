import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(resolve(here, "../fixtures/poc-chapters.json"), "utf-8"),
) as {
  person: Record<string, string>;
  chapters: PocChapter[];
};

/** Accepted test key; any non-empty `?key=` value unlocks the key chapters. */
export const POC_KEY = "e2e-poc-key";

interface PocChapter {
  visibility: string;
  media: { role: string; url: string | null }[];
  [field: string]: unknown;
}

/**
 * Build the `GET /api/cv/` body from the POC fixture. Without key, chapters
 * with `visibility: key` are removed entirely (api-chapters.md, Entscheid 17)
 * and media of role attachment/gallery have `url: null`.
 */
export function pocCvBody(withKey: boolean): Record<string, unknown> {
  const person = fixture.person;
  const chapters = fixture.chapters
    .filter((c) => withKey || c.visibility === "public")
    .map((c) => ({
      ...c,
      media: c.media.map((m) => (withKey || m.role === "cover" ? m : { ...m, url: null })),
    }));
  return {
    id: 1,
    slug: "poc",
    first_name: "Nicolas",
    last_name: "Mischler",
    full_name: person.full_name,
    title: person.title,
    title_de: person.title_de,
    // The API masks `email` without key; the radio shows only `public_email`.
    email: withKey ? person.email : "***@***.***",
    public_email: person.email,
    phone: "",
    location: "",
    address: "",
    zivilstand: "",
    zivilstand_de: "",
    date_of_birth: null,
    access_granted: withKey,
    summary: "",
    summary_de: "",
    tagline: person.tagline,
    tagline_de: person.tagline_de,
    photo: null,
    photo_funny: null,
    active_funny_theme: "",
    pdf_design: "classic",
    pdf_variant: "full",
    pdf_palette: "",
    experiences: [],
    educations: [],
    certificates: [],
    projects: [],
    social_links: [],
    timeline_entries: [],
    skill_categories: [],
    chapters,
  };
}

/**
 * Mock `GET /api/cv/` with the POC fixture, without backend. The key is
 * evaluated per request: `?key=POC_KEY` returns all chapters, else only public ones.
 */
export async function mockPocCv(page: Page): Promise<void> {
  await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
    const key = new URL(route.request().url()).searchParams.get("key");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pocCvBody(key === POC_KEY)),
    });
  });
}
