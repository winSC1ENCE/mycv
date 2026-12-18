import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import mediaDe from "@/radio/locales/media.de.json";
import mediaEn from "@/radio/locales/media.en.json";
import CreditLine from "@/radio/time/CreditLine.vue";
import TimeTile from "@/radio/time/TimeTile.vue";
import { KEY_REQUEST_KEY } from "@/radio/time/keyRequest";
import type { ChapterMedia, MediaCredit } from "@/radio/types";
import { MEDIA_EXTRA } from "./helpers-media";

// Image credits of third-party images (#153).

const CC: MediaCredit = {
  author: "Roland zh",
  source_url: "https://commons.wikimedia.org/wiki/File:X.jpg",
  license: "cc-by-sa-3.0",
  license_label: "CC BY-SA 3.0",
  license_url: "https://creativecommons.org/licenses/by-sa/3.0/",
  modified: false,
};

const i18n = (locale = "en") =>
  createI18n({ legacy: false, locale, messages: { en: mediaEn, de: mediaDe } });

describe("CreditLine", () => {
  it("links author to the source and the licence to its text", () => {
    const w = mount(CreditLine, { props: { credit: CC, n: 1 }, global: { plugins: [i18n()] } });
    expect(w.text().replace(/\s+/g, " ")).toBe("Image: Roland zh, CC BY-SA 3.0");
    const [author, licence] = w.findAll("a");
    expect(author?.attributes()).toMatchObject({
      href: CC.source_url,
      target: "_blank",
      rel: "noopener noreferrer",
    });
    expect(licence?.attributes("href")).toBe(CC.license_url);
    expect(licence?.attributes("rel")).toContain("license");
    expect(w.attributes("data-testid")).toBe("radio-media-credit-1");
  });

  it("marks modified images and renders unsafe or missing URLs as text", () => {
    const credit = { ...CC, source_url: "javascript:alert(1)", license_url: "", modified: true };
    const w = mount(CreditLine, { props: { credit }, global: { plugins: [i18n("de")] } });
    expect(w.findAll("a")).toHaveLength(0);
    expect(w.text().replace(/\s+/g, " ")).toBe("Bild: Roland zh, CC BY-SA 3.0 (bearbeitet)");
    expect(w.attributes("data-testid")).toBe("radio-media-credit-0");
  });

  it("has the same credit keys in DE and EN", () => {
    expect(Object.keys(mediaDe.radiomedia.credit)).toEqual(Object.keys(mediaEn.radiomedia.credit));
  });
});

describe("credit at the tile", () => {
  beforeEach(() => setActivePinia(createPinia()));
  const image = (credit: MediaCredit | null): ChapterMedia => ({
    id: 1,
    role: "cover",
    kind: "image",
    url: "/media/born.jpg",
    alt_text: "Village",
    ...MEDIA_EXTRA,
    credit,
  });
  const tile = (item: ChapterMedia) =>
    mount(TimeTile, {
      props: { item, label: "Cover", doc: false, pdf: false, n: 1 },
      global: { plugins: [i18n()], provide: { [KEY_REQUEST_KEY as symbol]: vi.fn() } },
    });

  it("shows the credit of a third-party image outside the zoom button", () => {
    const w = tile(image(CC));
    const line = w.get("[data-testid=radio-media-credit-1]");
    expect(line.text()).toContain("Roland zh");
    expect(w.get("[data-testid=radio-media-zoom-open-1]").find(".credit").exists()).toBe(false);
  });

  it("shows only a small badge at the tile; a tap opens and Escape closes the line", async () => {
    const w = tile(image(CC));
    const wrap = w.get(".credit-wrap");
    const btn = w.get("[data-testid=radio-media-credit-btn-1]");
    expect(btn.text()).toBe("©");
    expect(btn.attributes("aria-expanded")).toBe("false");
    expect(btn.attributes("aria-label")).toBe("Show image credit");
    await btn.trigger("click");
    expect(wrap.classes()).toContain("open");
    expect(btn.attributes("aria-expanded")).toBe("true");
    await wrap.trigger("keydown", { key: "Escape" });
    expect(wrap.classes()).not.toContain("open");
  });

  it("shows nothing for own images", () => {
    expect(tile(image(null)).find(".credit").exists()).toBe(false);
  });
});
