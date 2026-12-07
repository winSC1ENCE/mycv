import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import { createHead } from "@unhead/vue";
import { h, type VNode } from "vue";
import en from "@/locales/en.json";
import de from "@/locales/de.json";
import fixture from "@/radio/fixtures/chapters.json";
import { groupMedia, isSafeMediaUrl } from "@/radio/media";
import { clockKeyDelta, stepIndex } from "@/radio/timeline";
import { registerMediaMessages } from "@/radio/i18n";
import mediaDe from "@/radio/locales/media.de.json";
import mediaEn from "@/radio/locales/media.en.json";
import { useWarp, WARP_DELAY_MS, WARP_INTERVAL_MS } from "@/radio/warp";
import type { Chapter, ChapterMedia } from "@/radio/types";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({
  fetchCv: () => fetchCvMock(),
  getStoredAccessKey: () => "",
  storeAccessKey: vi.fn(),
}));

import RadioView from "@/radio/views/RadioView.vue";
import RadioChapterMedia from "@/radio/components/RadioChapterMedia.vue";
import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioTimelineStore } from "@/radio/stores/timeline";
import { useLocaleStore } from "@/stores/locale";

function m(over: Partial<ChapterMedia> & { id: number }): ChapterMedia {
  return {
    role: "gallery",
    kind: "image",
    url: `https://media.example/${over.id}.jpg`,
    alt_text: `alt ${over.id}`,
    ...over,
  };
}

function makeI18n() {
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    fallbackLocale: "en",
    messages: { en, de },
  });
  registerMediaMessages(i18n.global);
  return i18n;
}

const RouterLinkStub = {
  props: ["to"],
  render(this: { $slots: { default?: () => VNode[] } }) {
    return h("a", { href: "#" }, this.$slots.default?.());
  },
};

describe("media logic", () => {
  it("accepts only http(s) and root-relative URLs", () => {
    expect(isSafeMediaUrl("https://a.example/x.jpg")).toBe(true);
    expect(isSafeMediaUrl("/media/x.jpg")).toBe(true);
    expect(isSafeMediaUrl("//evil.example/x")).toBe(false);
    expect(isSafeMediaUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMediaUrl(null)).toBe(false);
  });

  it("groups by role and counts media without usable URL", () => {
    const g = groupMedia([
      m({ id: 1, role: "cover" }),
      m({ id: 2, role: "cover" }),
      m({ id: 3, role: "gallery" }),
      m({ id: 4, role: "attachment", kind: "document" }),
      m({ id: 5, role: "gallery", url: null }),
      m({ id: 6, role: "cover", url: "javascript:x" }),
    ]);
    expect(g.cover?.id).toBe(1);
    expect(g.gallery.map((i) => i.id)).toEqual([2, 3]);
    expect(g.attachments.map((i) => i.id)).toEqual([4]);
    expect(g.hidden).toBe(2);
  });

  it("maps clock keys and clamps steps", () => {
    expect(clockKeyDelta("ArrowDown")).toBe(1);
    expect(clockKeyDelta("ArrowUp")).toBe(-1);
    expect(clockKeyDelta("PageDown")).toBe(5);
    expect(clockKeyDelta("PageUp")).toBe(-5);
    expect(clockKeyDelta("x")).toBeNull();
    expect(stepIndex(0, 1, 0)).toBeNull();
    expect(stepIndex(3, 5, 6)).toBe(5);
    expect(stepIndex(1, -5, 6)).toBe(0);
    expect(stepIndex(-1, 1, 6)).toBe(0);
    expect(stepIndex(-1, -1, 6)).toBe(0);
    expect(stepIndex(-1, 5, 6)).toBe(4);
  });

  it("has the same media keys in DE and EN", () => {
    expect(Object.keys(mediaDe.radiomedia.media)).toEqual(Object.keys(mediaEn.radiomedia.media));
    expect(Object.keys(mediaDe.radiomedia.end)).toEqual(Object.keys(mediaEn.radiomedia.end));
    expect(Object.keys(mediaDe.radiomedia.clock)).toEqual(Object.keys(mediaEn.radiomedia.clock));
  });
});

describe("warp", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function mountWarp(step: (d: number) => boolean, settled = vi.fn()) {
    let api!: ReturnType<typeof useWarp>;
    const wrapper = mount({
      setup() {
        api = useWarp(step, settled);
        return () => h("div");
      },
    });
    return { api, wrapper, settled };
  }

  it("steps at once, repeats after the delay and settles on stop", () => {
    const step = vi.fn(() => true);
    const { api, settled } = mountWarp(step);
    api.start(1);
    expect(step).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(WARP_DELAY_MS - 1);
    expect(step).toHaveBeenCalledTimes(1);
    expect(api.warping.value).toBe(false);
    vi.advanceTimersByTime(1 + WARP_INTERVAL_MS * 3);
    expect(api.warping.value).toBe(true);
    expect(step).toHaveBeenCalledTimes(4);
    api.stop();
    expect(api.warping.value).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(step).toHaveBeenCalledTimes(4);
    api.stop();
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("stops by itself at the end of the axis", () => {
    const step = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false);
    const { api, settled } = mountWarp(step);
    api.start(1);
    vi.advanceTimersByTime(WARP_DELAY_MS + WARP_INTERVAL_MS * 3);
    expect(api.warping.value).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledTimes(3);
  });

  it("does nothing more when the first step did not move", () => {
    const step = vi.fn(() => false);
    const { api } = mountWarp(step);
    api.start(1);
    vi.advanceTimersByTime(5000);
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("does not warp with prefers-reduced-motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const step = vi.fn(() => true);
    const { api } = mountWarp(step);
    api.start(1);
    vi.advanceTimersByTime(5000);
    expect(step).toHaveBeenCalledTimes(1);
    expect(api.warping.value).toBe(false);
  });

  it("clears timers on unmount", () => {
    const step = vi.fn(() => true);
    const { api, wrapper } = mountWarp(step);
    api.start(1);
    wrapper.unmount();
    vi.advanceTimersByTime(5000);
    expect(step).toHaveBeenCalledTimes(1);
  });
});

describe("RadioChapterMedia", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    fetchCvMock.mockReset();
  });

  function mountMedia(media: ChapterMedia[]) {
    const pinia = createPinia();
    setActivePinia(pinia);
    return mount(RadioChapterMedia, {
      props: { media },
      global: { plugins: [pinia, makeI18n()] },
    });
  }

  it("renders nothing without media", () => {
    expect(mountMedia([]).find('[data-testid="radio-media"]').exists()).toBe(false);
  });

  it("renders cover, gallery and attachments", () => {
    const w = mountMedia([
      m({ id: 1, role: "cover" }),
      m({ id: 2 }),
      m({ id: 3 }),
      m({ id: 4, role: "attachment", kind: "document", alt_text: "" }),
      m({ id: 5, role: "attachment", kind: "video", alt_text: "Clip" }),
      m({ id: 6, role: "gallery", kind: "video", alt_text: "" }),
    ]);
    const cover = w.get('[data-testid="radio-media-cover"] img');
    expect(cover.attributes("loading")).toBe("lazy");
    expect(cover.attributes("alt")).toBe("alt 1");
    expect(cover.attributes("src")).toBe("https://media.example/1.jpg");
    const thumbs = w.findAll('[data-testid="radio-media-gallery"] img');
    expect(thumbs.map((i) => i.attributes("alt"))).toEqual(["alt 2", "alt 3"]);
    expect(w.get('[data-testid="radio-media-gallery"]').text()).toContain("Video 3");
    const links = w.findAll('[data-testid="radio-media-attachments"] a');
    expect(links.map((a) => a.text())).toEqual([
      "Attachment 1 (opens in a new tab)",
      "Clip (opens in a new tab)",
    ]);
    expect(links[0]!.attributes("rel")).toBe("noopener noreferrer");
    expect(links[0]!.attributes("target")).toBe("_blank");
    expect(w.find('[data-testid="radio-media-locked"]').exists()).toBe(false);
  });

  it("renders a non-image cover as link", () => {
    const w = mountMedia([m({ id: 1, role: "cover", kind: "document", alt_text: "" })]);
    expect(w.get('[data-testid="radio-media-cover"] a').text()).toContain("Attachment 1");
  });

  it("shows only one text line when all URLs are null", () => {
    const w = mountMedia([
      m({ id: 1, role: "cover", url: null }),
      m({ id: 2, url: null }),
      m({ id: 3, role: "attachment", kind: "document", url: null }),
    ]);
    expect(w.find("img").exists()).toBe(false);
    expect(w.find("a").exists()).toBe(false);
    expect(w.findAll('[data-testid="radio-media-locked"]').length).toBe(1);
    expect(w.text()).toContain("More media is only visible with an access key.");
  });

  it("reloads the chapters once on an image error, then shows a placeholder", async () => {
    fetchCvMock.mockResolvedValue({
      ...fixture.person,
      access_granted: true,
      chapters: [],
    });
    const w = mountMedia([m({ id: 1, role: "cover" }), m({ id: 2 })]);
    await w.get('[data-testid="radio-media-cover"] img').trigger("error");
    await w.get('[data-testid="radio-media-gallery"] img').trigger("error");
    await flushPromises();
    expect(fetchCvMock).toHaveBeenCalledTimes(1);
    expect(w.findAll('[data-testid="radio-media-missing"]').length).toBe(2);
    expect(w.text()).toContain("Image not available.");
    expect(w.find("img").exists()).toBe(false);
  });

  it("shows the image again when the reload brings a fresh URL", async () => {
    const w = mountMedia([m({ id: 1, role: "cover", url: "https://s.example/old" })]);
    await w.get("img").trigger("error");
    expect(w.find("img").exists()).toBe(false);
    await w.setProps({ media: [m({ id: 1, role: "cover", url: "https://s.example/new" })] });
    expect(w.get("img").attributes("src")).toBe("https://s.example/new");
  });
});

describe("chapters store media reload", () => {
  beforeEach(() => {
    fetchCvMock.mockReset();
    setActivePinia(createPinia());
  });

  it("reloads silently once, shares concurrent calls and survives errors", async () => {
    const store = useRadioChaptersStore();
    fetchCvMock.mockResolvedValue({ ...fixture.person, access_granted: false, chapters: [] });
    const a = store.reloadForMedia();
    const b = store.reloadForMedia();
    await Promise.all([a, b]);
    expect(fetchCvMock).toHaveBeenCalledTimes(1);
    expect(store.loading).toBe(false);
    await store.reloadForMedia();
    expect(fetchCvMock).toHaveBeenCalledTimes(1);
    // load() re-arms the one-shot reload
    await store.load();
    fetchCvMock.mockRejectedValue(new Error("x"));
    await store.reloadForMedia();
    expect(store.error).toBeNull();
    expect(fetchCvMock).toHaveBeenCalledTimes(3);
  });
});

describe("time travel end screen and clock keys", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    fetchCvMock.mockReset();
    const chapters = (fixture.chapters as unknown as Chapter[]).map((c) =>
      c.id === 1
        ? {
            ...c,
            media: [m({ id: 91, role: "cover" }), m({ id: 92, role: "gallery", url: null })],
          }
        : c,
    );
    fetchCvMock.mockResolvedValue({
      ...fixture.person,
      email: "mail@example.org",
      access_granted: false,
      chapters,
    });
  });

  async function open() {
    const pinia = createPinia();
    setActivePinia(pinia);
    const wrapper = mount(RadioView, {
      global: {
        plugins: [pinia, makeI18n(), createHead()],
        stubs: { RouterLink: RouterLinkStub },
      },
      attachTo: document.body,
    });
    await flushPromises();
    await wrapper.get('[data-testid="radio-hero-timeline"]').trigger("click");
    await flushPromises();
    return wrapper;
  }

  it("keys on the clock step, page keys skip 5, ends clamp", async () => {
    const wrapper = await open();
    const clock = wrapper.get('[data-testid="radio-flip-clock"]');
    const stations = wrapper.findAll(".radio-axis__station");
    expect(clock.attributes("tabindex")).toBe("0");
    await clock.trigger("keydown", { key: "ArrowDown" });
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    await clock.trigger("keydown", { key: "PageDown" });
    expect(stations[5]!.attributes("aria-current")).toBe("true");
    await clock.trigger("keydown", { key: "ArrowUp" });
    expect(stations[4]!.attributes("aria-current")).toBe("true");
    await clock.trigger("keydown", { key: "PageUp" });
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    await clock.trigger("keydown", { key: "ArrowUp" });
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    await clock.trigger("keydown", { key: "x" });
    await clock.trigger("keydown", { key: "ArrowDown", ctrlKey: true });
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    await clock.trigger("keydown", { key: "PageDown" });
    await clock.trigger("keydown", { key: "PageDown" });
    await clock.trigger("keydown", { key: "PageDown" });
    expect(useRadioTimelineStore().atEnd).toBe(true);
    expect(stations[stations.length - 1]!.attributes("aria-current")).toBe("true");
    expect(wrapper.get('[data-testid="radio-timeline-live"]').text()).toContain("Selected:");
    wrapper.unmount();
  });

  it("buttons step by click (keyboard) and by press, hold ends settle", async () => {
    vi.useFakeTimers();
    const wrapper = await open();
    const next = wrapper.get('[data-testid="radio-flip-next"]');
    const stations = wrapper.findAll(".radio-axis__station");
    next.element.dispatchEvent(new MouseEvent("click", { detail: 0, bubbles: true }));
    await flushPromises();
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    next.element.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    await flushPromises();
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    next.element.dispatchEvent(new MouseEvent("pointerdown", { button: 2, bubbles: true }));
    await flushPromises();
    expect(stations[1]!.attributes("aria-current")).toBeUndefined();
    next.element.dispatchEvent(new MouseEvent("pointerdown", { button: 0, bubbles: true }));
    await flushPromises();
    expect(stations[1]!.attributes("aria-current")).toBe("true");
    vi.advanceTimersByTime(WARP_DELAY_MS + WARP_INTERVAL_MS * 2);
    await flushPromises();
    expect(wrapper.get('[data-testid="radio-timeline-live"]').text()).toBe("");
    await next.trigger("pointerup");
    expect(wrapper.get('[data-testid="radio-timeline-live"]').text()).toContain("Selected:");
    const prev = wrapper.get('[data-testid="radio-flip-prev"]');
    prev.element.dispatchEvent(new MouseEvent("pointerdown", { button: 0, bubbles: true }));
    await flushPromises();
    await prev.trigger("pointerleave");
    await prev.trigger("pointercancel");
    await prev.trigger("blur");
    vi.useRealTimers();
    wrapper.unmount();
  });

  it("shows the end screen with mail, privacy, restart and language hint", async () => {
    const wrapper = await open();
    const end = wrapper.get('[data-testid="radio-end"]');
    expect(end.get("h3").text()).toBe("End of the show");
    expect(end.get('[data-testid="radio-end-mail"]').attributes("href")).toBe(
      "mailto:mail@example.org",
    );
    expect(end.find('[data-testid="radio-end-privacy"]').exists()).toBe(true);
    expect(end.get('[data-testid="radio-end-language"]').text()).toContain("language switch");
    expect(end.text()).not.toMatch(/\+?\d{2,}\s?\d{3}/);
    // restart goes back to the first station
    const stations = wrapper.findAll(".radio-axis__station");
    await stations[stations.length - 1]!.trigger("click");
    await end.get('[data-testid="radio-end-restart"]').trigger("click");
    await flushPromises();
    expect(stations[0]!.attributes("aria-current")).toBe("true");
    expect(document.activeElement).toBe(stations[0]!.element);
    // German
    await wrapper.get('[data-testid="radio-lang"]').trigger("click");
    expect(useLocaleStore().locale).toBe("de");
    expect(wrapper.get("#radio-end-h").text()).toBe("Ende der Sendung");
    wrapper.unmount();
  });

  it("omits the mail link without an address and shows media in the detail", async () => {
    fetchCvMock.mockResolvedValue({
      ...fixture.person,
      access_granted: false,
      chapters: (fixture.chapters as unknown as Chapter[]).map((c) =>
        c.id === 1 ? { ...c, media: [m({ id: 91, role: "cover" })] } : c,
      ),
    });
    const wrapper = await open();
    expect(wrapper.find('[data-testid="radio-end-mail"]').exists()).toBe(false);
    await wrapper.findAll(".radio-axis__station")[0]!.trigger("click");
    expect(wrapper.find('#radio-timeline [data-testid="radio-media-cover"] img').exists()).toBe(
      true,
    );
    wrapper.unmount();
  });

  it("restart without stations selects nothing", async () => {
    setActivePinia(createPinia());
    expect(useRadioTimelineStore().restart()).toBeNull();
    expect(useRadioTimelineStore().step(1)).toBe(false);
  });
});
