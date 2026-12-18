import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import de from "@/locales/de.json";
import en from "@/locales/en.json";
import privacyDe from "@/radio/locales/privacy.de.json";
import privacyEn from "@/radio/locales/privacy.en.json";
import router from "@/router";
import { useLocaleStore } from "@/stores/locale";
import { useRadioThemeStore } from "@/radio/stores/theme";

vi.mock("@unhead/vue", () => ({ useHead: vi.fn() }));
const credits = vi.hoisted(() => vi.fn());
const cvMock = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ fetchMediaCredits: credits, fetchCv: cvMock }));

const sectionsMock = vi.hoisted(() => vi.fn());
vi.mock("@/radio/privacy/sections", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchPrivacySections: sectionsMock,
}));

import RadioPrivacyView from "@/radio/views/RadioPrivacyView.vue";

async function render(locale: "de" | "en") {
  const pinia = createPinia();
  setActivePinia(pinia);
  useLocaleStore().set(locale);
  const i18n = createI18n({ legacy: false, locale, messages: { de, en } });
  const testRouter = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: { template: "<div />" } },
      { path: "/datenschutz", name: "privacy", component: { template: "<div />" } },
    ],
  });
  await testRouter.push("/datenschutz");
  sectionsMock.mockClear();
  const wrapper = mount(RadioPrivacyView, { global: { plugins: [pinia, i18n, testRouter] } });
  // Wait for the sections request only; credits and imprint stay in their loading state.
  await Promise.resolve(sectionsMock.mock.results[0]?.value).catch(() => undefined);
  await nextTick();
  return wrapper;
}

describe("RadioPrivacyView", () => {
  beforeEach(() => {
    window.localStorage.clear();
    // Default: the sections API fails, so the static fallback texts are shown.
    sectionsMock.mockReset().mockRejectedValue(new Error("offline"));
    credits.mockReset().mockResolvedValue([]);
    cvMock.mockReset().mockResolvedValue({ full_name: "", location: "" });
  });

  it("renders all sections in German", async () => {
    const w = await render("de");
    expect(w.find("h1").text()).toBe("Datenschutz");
    expect(w.findAll("h2")).toHaveLength(9);
    expect(w.text()).toContain("Bildnachweise");
    expect(w.text()).toContain("Externe Links");
    expect(w.text()).toContain("keine Cookies");
    expect(w.text()).toContain("Hetzner");
  });

  it("labels credit lines without a prior radio visit", async () => {
    credits.mockResolvedValue([
      {
        credit: {
          author: "Lucide Icons",
          source_url: "https://lucide.dev/",
          license: "other",
          license_label: "ISC License",
          license_url: "https://lucide.dev/license",
          modified: true,
        },
        chapters: [{ title: "METAS", title_de: "METAS" }],
      },
    ]);
    const w = await render("de");
    await flushPromises();
    expect(w.text()).toContain("Bild:");
    expect(w.text()).toContain("bearbeitet");
    expect(w.text()).not.toContain("radiomedia.");
  });

  describe("sections from the admin API (#176)", () => {
    const rows = [
      {
        key: "overview",
        title: "In short",
        title_de: "Kurz",
        body: "English body.\n\nSecond [link](https://example.ch) paragraph.",
        body_de: "Deutscher Text.",
      },
      { key: "credits", title: "Credits", title_de: "", body: "", body_de: "" },
      {
        key: "custom",
        title: "Custom",
        title_de: "",
        body: "Mail [me](mailto:a@b.ch) and [bad](javascript:alert(1))",
        body_de: "",
      },
    ];

    it("renders the API sections plus credits and imprint", async () => {
      sectionsMock.mockResolvedValue(rows);
      const w = await render("de");
      const heads = w.findAll("h2").map((h) => h.text());
      expect(heads).toEqual(["Kurz", "Credits", "Custom", "Impressum"]);
      expect(w.get("[data-testid=radio-privacy-sec-overview]").text()).toContain("Deutscher Text.");
      expect(w.text()).not.toContain("Hetzner");
      expect(w.find("[data-testid=radio-privacy-credits-empty], .pv-sec p").exists()).toBe(true);
      await flushPromises();
      expect(
        w
          .find("[data-testid=radio-privacy-sec-credits] [data-testid=radio-privacy-credits-empty]")
          .exists(),
      ).toBe(true);
    });

    it("uses English text, paragraphs and falls back to the other language", async () => {
      sectionsMock.mockResolvedValue(rows);
      const w = await render("en");
      const overview = w.get("[data-testid=radio-privacy-sec-overview]");
      expect(overview.findAll("p")).toHaveLength(2);
      expect(overview.get("a").attributes("href")).toBe("https://example.ch");
      expect(w.findAll("h2")[0]?.text()).toBe("In short");
    });

    it("links only http(s) and mailto, never as HTML", async () => {
      sectionsMock.mockResolvedValue([
        { ...rows[2], body: "<b>x</b> [m](mailto:a@b.ch) [bad](javascript:alert(1))" },
      ]);
      const w = await render("en");
      const sec = w.get("[data-testid=radio-privacy-sec-custom]");
      expect(sec.findAll("a").map((a) => a.attributes("href"))).toEqual(["mailto:a@b.ch"]);
      expect(sec.find("b").exists()).toBe(false);
      expect(sec.text()).toContain("<b>x</b>");
    });

    it("shows only the imprint when the admin hides every section", async () => {
      sectionsMock.mockResolvedValue([]);
      const w = await render("en");
      expect(w.findAll("h2").map((h) => h.text())).toEqual(["Imprint"]);
    });

    it("falls back to the static texts when the API fails", async () => {
      const w = await render("en");
      expect(w.findAll("h2")).toHaveLength(9);
      expect(w.text()).toContain("Hetzner");
    });
  });

  it("renders English text", async () => {
    const w = await render("en");
    expect(w.find("h1").text()).toBe("Privacy");
    expect(w.text()).toContain("no cookies");
  });

  it("lists the image credits with the localized chapter title (#153)", async () => {
    const entries = [
      {
        chapters: [{ title: "Born", title_de: "Geboren" }],
        credit: {
          author: "Roland zh",
          source_url: "https://commons.wikimedia.org/wiki/File:X.jpg",
          license: "cc-by-sa-3.0",
          license_label: "CC BY-SA 3.0",
          license_url: "https://creativecommons.org/licenses/by-sa/3.0/",
          modified: false,
        },
      },
      {
        chapters: [{ title: "Lake", title_de: "" }],
        credit: {
          author: "A",
          source_url: "https://a.example/",
          license: "pd",
          license_label: "Public domain",
          license_url: "",
          modified: false,
        },
      },
    ];
    let release: (v: unknown) => void = () => undefined;
    credits.mockReturnValue(new Promise((resolve) => (release = resolve)));
    const w = await render("de");
    expect(w.text()).toContain("Bildnachweise werden geladen.");
    release(entries);
    await flushPromises();
    const items = w.findAll("[data-testid=radio-privacy-credits] li");
    expect(items).toHaveLength(2);
    expect(items[0]?.text()).toContain("Geboren");
    expect(items[0]?.text()).toContain("Roland zh");
    expect(items[1]?.text()).toContain("Lake");
  });

  it("shows an empty and a failed credits list", async () => {
    const empty = await render("en");
    await flushPromises();
    expect(empty.get("[data-testid=radio-privacy-credits-empty]").text()).toContain(
      "No third-party images",
    );
    credits.mockRejectedValue(new Error("offline"));
    const failed = await render("en");
    await flushPromises();
    expect(failed.find("[data-testid=radio-privacy-credits-failed]").exists()).toBe(true);
  });

  it("has no draft notice (#161)", async () => {
    const de = await render("de");
    expect(de.text()).not.toContain("Entwurf");
    expect(de.text()).not.toContain("Rechtsrat");
    const en = await render("en");
    expect(en.text()).not.toContain("not legal advice");
  });

  describe("imprint (#161)", () => {
    const cv = {
      full_name: "Nicolas M.",
      location: "Bern",
      public_email: "hi@example.ch",
      email: "private@example.ch",
      phone: "+41 79 000 00 00",
      address: "Secret Street 1",
      imprint: "English text\n[Site](https://example.ch)",
      imprint_de: "",
    };

    it("shows name, location, mailto link and the imprint text", async () => {
      let release: (v: unknown) => void = () => undefined;
      cvMock.mockReturnValue(new Promise((resolve) => (release = resolve)));
      const w = await render("en");
      expect(w.text()).toContain("Loading imprint.");
      release(cv);
      await flushPromises();
      const box = w.get("[data-testid=radio-privacy-imprint]");
      expect(box.text()).toContain("Nicolas M.");
      expect(box.text()).toContain("Bern");
      expect(w.get("[data-testid=radio-privacy-imprint-mail]").attributes("href")).toBe(
        "mailto:hi@example.ch",
      );
      expect(box.get("[data-testid=radio-privacy-imprint-text] a").attributes("href")).toBe(
        "https://example.ch",
      );
      expect(box.text()).not.toContain("private@example.ch");
      expect(box.text()).not.toContain("+41");
      expect(box.text()).not.toContain("Secret Street");
    });

    it("falls back to the other language when the text is empty", async () => {
      cvMock.mockResolvedValue(cv);
      const w = await render("de");
      await flushPromises();
      expect(w.get("[data-testid=radio-privacy-imprint-text]").text()).toContain("English text");
    });

    it("prefers the text of the current language", async () => {
      cvMock.mockResolvedValue({ ...cv, imprint_de: "Deutscher Text" });
      const w = await render("de");
      await flushPromises();
      expect(w.get("[data-testid=radio-privacy-imprint-text]").text()).toBe("Deutscher Text");
    });

    it("omits the mail link and the text when they are empty", async () => {
      cvMock.mockResolvedValue({ full_name: "Nicolas M.", location: "", imprint: "" });
      const w = await render("en");
      await flushPromises();
      expect(w.find("[data-testid=radio-privacy-imprint-mail]").exists()).toBe(false);
      expect(w.find("[data-testid=radio-privacy-imprint-text]").exists()).toBe(false);
    });

    it("shows a neutral fallback without data or when loading fails", async () => {
      const empty = await render("de");
      await flushPromises();
      expect(empty.get("[data-testid=radio-privacy-imprint-empty]").text()).toContain(
        "keine Angaben",
      );
      cvMock.mockRejectedValue(new Error("offline"));
      const failed = await render("en");
      await flushPromises();
      expect(failed.get("[data-testid=radio-privacy-imprint-empty]").text()).toContain(
        "No imprint details",
      );
    });

    it("does not link unsafe targets", async () => {
      cvMock.mockResolvedValue({ ...cv, imprint: "[x](javascript:alert(1))" });
      const w = await render("en");
      await flushPromises();
      expect(w.find("[data-testid=radio-privacy-imprint-text] a").exists()).toBe(false);
    });
  });

  it("links back to the radio home", async () => {
    const w = await render("en");
    const back = w.get('[data-testid="radio-privacy-back"]');
    expect(back.attributes("href")).toBe("/");
    expect(back.text()).toBe("Back to home");
  });

  it("toggles the radio theme and the language", async () => {
    const w = await render("de");
    expect(w.get(".radio-root").attributes("data-radio-theme")).toBe("light");
    await w.get('[data-testid="radio-theme"]').trigger("click");
    expect(w.get(".radio-root").attributes("data-radio-theme")).toBe("dark");
    expect(useRadioThemeStore().theme).toBe("dark");
    await w.get('[data-testid="radio-lang"]').trigger("click");
    expect(w.find("h1").text()).toBe("Privacy");
  });

  it("has the same keys in both locale files", () => {
    expect(Object.keys(privacyDe.radioprivacy)).toEqual(Object.keys(privacyEn.radioprivacy));
    expect(Object.keys(privacyDe.radioprivacy.sections)).toEqual(
      Object.keys(privacyEn.radioprivacy.sections),
    );
  });

  it("serves /datenschutz in the radio layout", () => {
    const r = router.resolve("/datenschutz");
    expect(r.name).toBe("privacy");
    expect(r.meta.layout).toBe("radio");
  });
});
