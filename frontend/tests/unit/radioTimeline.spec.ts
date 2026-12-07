import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import { createHead } from "@unhead/vue";
import en from "@/locales/en.json";
import de from "@/locales/de.json";
import fixture from "@/radio/fixtures/chapters.json";
import { buildTimeline, clockYear, filterByLanes, rovingIndex, yearOf } from "@/radio/timeline";
import { registerTimelineMessages } from "@/radio/i18n";
import radioDe from "@/radio/locales/de.json";
import radioEn from "@/radio/locales/en.json";
import type { Chapter, Lane } from "@/radio/types";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({
  fetchCv: () => fetchCvMock(),
  getStoredAccessKey: () => "",
  storeAccessKey: vi.fn(),
}));

import RadioView from "@/radio/views/RadioView.vue";
import { useLocaleStore } from "@/stores/locale";

const chapters = fixture.chapters as unknown as Chapter[];

describe("timeline logic", () => {
  it("reads the year of an ISO date", () => {
    expect(yearOf("1998-03-04")).toBe(1998);
    expect(yearOf(null)).toBeNull();
    expect(yearOf("abcd")).toBeNull();
  });

  it("splits dated and undated, newest first, ongoing first on ties", () => {
    const { dated, undated } = buildTimeline(chapters);
    expect(undated.map((i) => i.chapter.id)).toEqual([8]);
    const starts = dated.map((i) => i.chapter.start);
    expect(starts).toEqual([...starts].sort().reverse());
    const a = { ...chapters[0], id: 100, start: "2020-01-01", end: "2021-01-01" } as Chapter;
    const b = { ...chapters[0], id: 101, start: "2020-01-01", end: null } as Chapter;
    const c = { ...chapters[0], id: 102, start: "2020-01-01", end: "2022-01-01" } as Chapter;
    const d = { ...chapters[0], id: 99, start: "2020-01-01", end: "2022-01-01" } as Chapter;
    expect(buildTimeline([a, c, b, d]).dated.map((i) => i.chapter.id)).toEqual([101, 99, 102, 100]);
  });

  it("filters by lane and may return nothing", () => {
    expect(filterByLanes(chapters, new Set<Lane>(["hobby"])).every((c) => c.kind === "hobby")).toBe(
      true,
    );
    expect(filterByLanes(chapters, new Set<Lane>())).toEqual([]);
  });

  it("picks the clock year", () => {
    const { dated, undated } = buildTimeline(chapters);
    expect(clockYear(null, dated)).toBe(dated[0]?.year);
    expect(clockYear(dated[1] ?? null, dated)).toBe(dated[1]?.year);
    expect(clockYear(null, [])).toBeNull();
    const noStart = { ...undated[0]!, chapter: { ...undated[0]!.chapter, end: "1990-05-05" } };
    expect(clockYear(noStart, dated)).toBe(1990);
    expect(clockYear(undated[0] ?? null, dated)).toBeNull();
  });

  it("moves the roving index", () => {
    expect(rovingIndex("ArrowDown", 0, 3)).toBe(1);
    expect(rovingIndex("ArrowDown", 2, 3)).toBe(0);
    expect(rovingIndex("ArrowUp", 0, 3)).toBe(2);
    expect(rovingIndex("Home", 2, 3)).toBe(0);
    expect(rovingIndex("End", 0, 3)).toBe(2);
    expect(rovingIndex("a", 0, 3)).toBeNull();
    expect(rovingIndex("Home", 0, 0)).toBeNull();
  });

  it("registers the namespace for both locales", () => {
    const calls: string[] = [];
    registerTimelineMessages({ mergeLocaleMessage: (l) => calls.push(l) });
    expect(calls).toEqual(["en", "de"]);
    expect(Object.keys(radioDe.radiotimeline)).toEqual(Object.keys(radioEn.radiotimeline));
  });
});

function mountView() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    fallbackLocale: "en",
    messages: { en, de },
  });
  const wrapper = mount(RadioView, {
    global: { plugins: [pinia, i18n, createHead()] },
    attachTo: document.body,
  });
  return { wrapper, i18n };
}

describe("RadioTimeline in the view", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    fetchCvMock.mockReset();
    fetchCvMock.mockResolvedValue({
      ...fixture.person,
      access_granted: false,
      chapters: fixture.chapters,
    });
  });

  async function open() {
    const m = mountView();
    await flushPromises();
    await m.wrapper.get('[data-testid="radio-hero-timeline"]').trigger("click");
    await flushPromises();
    return m;
  }

  it("opens from the hero button, focuses the heading, lists public stations", async () => {
    const { wrapper } = await open();
    expect(wrapper.get('[data-testid="radio-hero-timeline"]').text()).toBe("Time travel podcast");
    expect(wrapper.get('[data-testid="radio-hero-timeline"]').attributes("aria-expanded")).toBe(
      "true",
    );
    expect(document.activeElement?.id).toBe("radio-timeline-h");
    // fixture: 14 chapters, 3 key-only are hidden, 1 hobby without start
    expect(wrapper.findAll(".radio-axis__station").length).toBe(11);
    expect(wrapper.get('[data-testid="radio-undated"]').findAll("button").length).toBe(1);
    expect(wrapper.get('[data-testid="radio-timeline-count"]').text()).toBe(
      "11 of 11 stations shown",
    );
    wrapper.unmount();
  });

  it("selects a station, shows details, flip year and announces", async () => {
    const { wrapper } = await open();
    const first = wrapper.get(".radio-axis__station");
    await first.trigger("click");
    expect(first.attributes("aria-current")).toBe("true");
    expect(wrapper.get('[data-testid="radio-flip-text"]').text()).toBe("2023");
    expect(wrapper.get('[data-testid="radio-timeline-live"]').text()).toContain("Selected:");
    expect(wrapper.get("#radio-timeline-detail-h").text()).toBe("Station details");
    expect(wrapper.find('#radio-timeline [data-testid="radio-next"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("filters by kind, resets and handles an empty result", async () => {
    const { wrapper } = await open();
    await wrapper.get('[data-filter="work"]').trigger("click");
    expect(wrapper.get('[data-filter="work"]').attributes("aria-pressed")).toBe("false");
    expect(wrapper.findAll('.radio-axis__station[data-lane="work"]').length).toBe(0);
    for (const lane of ["education", "hobby", "milestone"]) {
      await wrapper.get(`[data-filter="${lane}"]`).trigger("click");
    }
    expect(wrapper.get('[data-testid="radio-timeline-count"]').text()).toBe(
      "No stations for this filter.",
    );
    expect(wrapper.find('[data-testid="radio-axis"]').exists()).toBe(false);
    await wrapper.get('[data-testid="radio-filter-all"]').trigger("click");
    expect(wrapper.findAll(".radio-axis__station").length).toBe(11);
    wrapper.unmount();
  });

  it("drops the selection when its kind is filtered out", async () => {
    const { wrapper } = await open();
    await wrapper.get('.radio-axis__station[data-lane="work"]').trigger("click");
    await wrapper.get('[data-filter="work"]').trigger("click");
    expect(wrapper.find("#radio-timeline-detail-h").exists()).toBe(false);
    expect(wrapper.get("#radio-timeline").text()).toContain("No station selected.");
    wrapper.unmount();
  });

  it("uses roving tabindex and arrow keys across both groups", async () => {
    const { wrapper } = await open();
    const buttons = wrapper.findAll(".radio-axis__station");
    expect(buttons.filter((b) => b.attributes("tabindex") === "0").length).toBe(1);
    await buttons[0]!.trigger("keydown", { key: "End" });
    await flushPromises();
    const last = buttons[buttons.length - 1]!;
    expect(document.activeElement).toBe(last.element);
    await last.trigger("click");
    expect(last.attributes("tabindex")).toBe("0");
    expect(buttons[0]!.attributes("tabindex")).toBe("-1");
    await last.trigger("keydown", { key: "x" });
    wrapper.unmount();
  });

  it("shows the German texts and closes", async () => {
    const { wrapper } = await open();
    await wrapper.get('[data-testid="radio-lang"]').trigger("click");
    expect(useLocaleStore().locale).toBe("de");
    expect(wrapper.get("#radio-timeline-h").text()).toBe("Zeitreise Podcast");
    expect(wrapper.get('[data-testid="radio-undated"]').text()).toContain("Ohne Anfangsdatum");
    await wrapper.get('[data-testid="radio-timeline-close"]').trigger("click");
    expect(wrapper.find("#radio-timeline").exists()).toBe(false);
    wrapper.unmount();
  });

  it("disables the hero button without chapters", async () => {
    fetchCvMock.mockResolvedValue({ ...fixture.person, access_granted: false, chapters: [] });
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.get('[data-testid="radio-hero-timeline"]').attributes("disabled")).toBeDefined();
    wrapper.unmount();
  });
});
