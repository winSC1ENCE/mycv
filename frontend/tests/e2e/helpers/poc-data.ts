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
    certificates: [],
    social_links: [],
    skill_categories: [],
    // Stack, languages and palette of the POC (Salbei), so the POC baselines still hold.
    stack: [
      ["Python", 5],
      ["PySpark", 5],
      ["T-SQL", 5],
      ["Airflow", 5],
      ["NiFi", 5],
      ["Spark", 5],
      [".NET / C#", 4],
      ["Docker", 4],
      ["Kubernetes", 3],
    ].map(([name, level]) => ({ name, level, category: "" })),
    languages: [
      { code: "DE", name: "German", name_de: "Deutsch", cefr: "C2" },
      { code: "EN", name: "English", name_de: "Englisch", cefr: "B2" },
      { code: "FR", name: "French", name_de: "Franzoesisch", cefr: "B1" },
    ],
    palette: {
      name: "Salbei",
      accent: "#6b8f71",
      work: "#5d7f98",
      school: "#6b8f71",
      life: "#c79563",
      bg: "#f4f6f1",
      surface: "#fdfefb",
      ink: "#1f2a22",
      muted: "#627066",
    },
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
