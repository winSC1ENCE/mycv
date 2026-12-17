import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import mediaDe from "@/radio/locales/media.de.json";
import mediaEn from "@/radio/locales/media.en.json";
import privacyDe from "@/radio/locales/privacy.de.json";
import privacyEn from "@/radio/locales/privacy.en.json";

const credits = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ fetchMediaCredits: credits }));

import PrivacyCredits from "@/radio/privacy/PrivacyCredits.vue";

// Grouped image credits on the privacy page (#157).

const LUCIDE = {
  author: "Lucide Icons",
  source_url: "https://lucide.dev/",
  license: "other",
  license_label: "ISC License",
  license_url: "https://lucide.dev/license",
  modified: true,
};

async function render(locale: "de" | "en") {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { de: { ...mediaDe, ...privacyDe }, en: { ...mediaEn, ...privacyEn } },
  });
  const w = mount(PrivacyCredits, { props: { locale }, global: { plugins: [i18n] } });
  await flushPromises();
  return w;
}

describe("PrivacyCredits", () => {
  beforeEach(() => credits.mockReset());

  it("shows one line per group with all chapter titles", async () => {
    credits.mockResolvedValue([
      {
        credit: LUCIDE,
        chapters: [
          { title: "METAS", title_de: "" },
          { title: "Customs", title_de: "BAZG" },
          { title: "Hospital", title_de: "USZ" },
        ],
      },
    ]);
    const w = await render("de");
    const items = w.findAll("li");
    expect(items).toHaveLength(1);
    expect(items[0]?.text().replace(/\s+/g, " ")).toBe(
      "Bild: Lucide Icons, ISC License (bearbeitet): METAS, BAZG, USZ",
    );
    const [author, licence] = items[0]!.findAll("a");
    expect(author?.attributes("href")).toBe("https://lucide.dev/");
    expect(licence?.attributes("href")).toBe("https://lucide.dev/license");
  });

  it("uses English titles and the English label in English", async () => {
    credits.mockResolvedValue([
      {
        credit: { ...LUCIDE, modified: false },
        chapters: [{ title: "Customs", title_de: "BAZG" }],
      },
    ]);
    const w = await render("en");
    expect(w.get("li").text().replace(/\s+/g, " ")).toBe(
      "Image: Lucide Icons, ISC License: Customs",
    );
  });
});
