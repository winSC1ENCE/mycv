import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import de from "@/locales/de.json";
import en from "@/locales/en.json";
import poc from "@/radio/fixtures/poc-chapters.json";
import { registerAllRadioMessages } from "@/radio/i18n";
import { FakeClock } from "@/radio/core/clock";
import type { NoiseEngine } from "@/radio/audio/engine";
import { noopFx } from "@/radio/player/ports";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({ fetchCv: () => fetchCvMock() }));

import PlayerOverlay from "@/radio/player/PlayerOverlay.vue";
import { isTimeChromeMounted } from "@/radio/time/chrome";
import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioPlayerStore } from "@/radio/stores/player";
import { useRadioSoundStore } from "@/radio/stores/sound";
import { useRadioTimeStore } from "@/radio/time/store";

type Chapters = (typeof poc.chapters)[number][];

function cvBody(withKey: boolean, edit?: (c: Chapters) => void): Record<string, unknown> {
  const chapters = poc.chapters
    .filter((c) => withKey || c.visibility === "public")
    .map((c) => structuredClone(c)) as Chapters;
  edit?.(chapters);
  return {
    full_name: "Test",
    title: "T",
    title_de: "T",
    tagline: "Tag",
    tagline_de: "Tag",
    email: "a@example.org",
    social_links: [],
    access_granted: withKey,
    chapters,
  };
}

let mounted: VueWrapper | null = null;

async function setup(withKey = true, lang: "de" | "en" = "de", edit?: (c: Chapters) => void) {
  localStorage.clear();
  localStorage.setItem("mycv:locale", lang);
  setActivePinia(createPinia());
  fetchCvMock.mockResolvedValue(cvBody(withKey, edit));
  await useRadioChaptersStore().load();
  useRadioSoundStore().setLoader(() =>
    Promise.resolve({
      init: () => undefined,
      ready: false,
      level: () => undefined,
      burst: () => undefined,
      stop: () => undefined,
      setOn: () => undefined,
      resume: () => undefined,
    } as unknown as NoiseEngine),
  );
  const player = useRadioPlayerStore();
  const clock = new FakeClock();
  player.configure({ clock, fx: noopFx });
  const i18n = createI18n({
    legacy: false,
    locale: lang,
    fallbackLocale: "en",
    messages: { en, de },
  });
  registerAllRadioMessages(i18n.global);
  const host = document.createElement("div");
  document.body.appendChild(host);
  const Root = defineComponent({
    render: () => h("div", { class: "radio-root" }, [h("main", { id: "home" }), h(PlayerOverlay)]),
  });
  mounted = mount(Root, { attachTo: host, global: { plugins: [i18n] } });
  return { player, clock, time: useRadioTimeStore(), chapters: useRadioChaptersStore() };
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fetchCvMock.mockReset();
});

const q = <T extends Element = HTMLElement>(sel: string): T => document.querySelector(sel) as T;
const qa = (sel: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(sel));
const flipText = (): string =>
  qa(".dg")
    .map((d) => d.textContent ?? "")
    .join("")
    .trim();
const chip = (lane: string): HTMLElement => q(`[data-testid="radio-tl-lane-${lane}"]`);
const title = (): string => q(".stage h1").textContent ?? "";

/** Run the hand-over (230 ms swap plus the next frame) and the roll of the flip clock (380 ms). */
async function settle(clock: FakeClock): Promise<void> {
  clock.advance(400);
  await nextTick();
  await nextTick();
}

describe("time travel: parts in the fixed zones", () => {
  it("renders flip clock, caption, lanes, slider and the stage on open", async () => {
    const { player } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    expect(flipText()).toBe("1984");
    expect(q(".fl .cap").textContent).toBe(`Zeitreise Podcast · Folge 1/${player.count}`);
    expect(qa(".ln").map((b) => b.textContent)).toEqual([
      "Beruf",
      "Ausbildung",
      "Hobby",
      "Projekte",
      "Meilensteine",
    ]);
    expect(qa(".ln[aria-pressed=true]")).toHaveLength(5);
    const slider = q('[role="slider"]');
    expect(slider.getAttribute("aria-valuemin")).toBe("1984");
    expect(slider.getAttribute("aria-valuemax")).toBe(String(player.model.axis.y1 - 1));
    expect(slider.getAttribute("aria-valuenow")).toBe("1984");
    expect(slider.getAttribute("aria-valuetext")).toMatch(/^Folge 1 von \d+: Grundschule, 1984$/);
    expect(title()).toBe("Grundschule");
    expect(q(".stage .chip").textContent).toBe("Ausbildung");
    expect(qa(".stage .md")).toHaveLength(2);
    expect(q("#radio-pl-tlbox").contains(slider)).toBe(true);
    expect(q("#radio-pl-flip").contains(q(".dgs"))).toBe(true);
  });

  it("keeps the same DOM across a change of chapter (no rebuild)", async () => {
    const { player, clock } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    const bars = q(".bars");
    const dgs = q(".dgs");
    const first = q(".bar.cur, .d.cur");
    player.showNext();
    await settle(clock);
    expect(q(".bars")).toBe(bars);
    expect(q(".dgs")).toBe(dgs);
    expect(q(".bar.cur, .d.cur")).not.toBe(first);
    expect(flipText()).toBe("1985");
    expect(title()).toBe("Kindheit");
    expect(q(".ln.cur").textContent).toBe("Hobby");
  });

  it("flips only the digits that changed, not at all for reduced motion", async () => {
    const { player, clock } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    player.showNext();
    await settle(clock);
    // 1984 -> 1985: only the last digit changed
    expect(qa(".dg").map((d) => d.classList.contains("flip"))).toEqual([false, false, false, true]);
  });

  it("does not flip with reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { player, clock } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    player.showNext();
    await settle(clock);
    expect(flipText()).toBe("1985");
    expect(qa(".dg.flip")).toHaveLength(0);
  });

  it("clears the highlight while warping", async () => {
    const { player, clock } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    expect(qa(".bar.cur, .d.cur")).toHaveLength(1);
    player.dispatch({ type: "WARP_START", dir: 1 });
    clock.advance(130);
    await nextTick();
    expect(qa(".bar.cur, .d.cur")).toHaveLength(0);
    expect(flipText()).toBe("1986");
    expect(q('[role="slider"]').getAttribute("aria-valuenow")).toBe("1986");
    player.dispatch({ type: "WARP_STOP" });
    await settle(clock);
    expect(qa(".bar.cur, .d.cur")).toHaveLength(1);
  });

  it("removes the parts when the mode changes and renders them again", async () => {
    const { player } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    expect(isTimeChromeMounted()).toBe(true);
    player.leave();
    player.begin("cv", 0, false);
    await nextTick();
    await nextTick();
    expect(isTimeChromeMounted()).toBe(false);
    expect(q("#radio-pl-flip").children).toHaveLength(0);
    expect(q("#radio-pl-tlbox").children).toHaveLength(0);
    player.leave();
    player.begin("time", 0, false);
    await nextTick();
    expect(isTimeChromeMounted()).toBe(true);
    expect(flipText()).toBe("1984");
  });

  it("removes the parts when the overlay is unmounted", async () => {
    const { player } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    mounted?.unmount();
    mounted = null;
    await Promise.resolve();
    expect(isTimeChromeMounted()).toBe(false);
  });

  it("speaks English", async () => {
    const { player } = await setup(true, "en");
    player.begin("time", 0, false);
    await nextTick();
    expect(q(".fl .cap").textContent).toMatch(/^Time Travel Podcast · Episode 1\//);
    expect(qa(".ln").map((b) => b.textContent)).toEqual([
      "Work",
      "Education",
      "Hobby",
      "Projects",
      "Milestones",
    ]);
    expect(q(".stage .chip").textContent).toBe("Education");
  });
});

describe("time travel: filter", () => {
  it("filters to one lane, keeps the content until the swap, then shows the nearest chapter", async () => {
    const { player, clock, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    const all = player.count;
    chip("hobby").click();
    await nextTick();
    expect(qa(".ln[aria-pressed=true]").map((b) => b.textContent)).toEqual(["Hobby"]);
    expect(player.count).toBe(time.visible.length);
    expect(player.count).toBeLessThan(all);
    expect(time.visible.every((e) => e.lane === "hobby")).toBe(true);
    // hand-over running: the old content is still there
    expect(title()).toBe("Grundschule");
    await settle(clock);
    expect(title()).toBe("Kindheit");
    expect(q(".stage").classList.contains("late")).toBe(true);
    expect(qa(".bar.off, .d.off").length).toBeGreaterThan(0);
    expect(flipText()).toBe("1985");
    expect(q(".fl .cap").textContent).toBe(`Zeitreise Podcast · Folge 1/${player.count}`);
    // back to all: the same chapter stays
    chip("hobby").click();
    await nextTick();
    expect(player.count).toBe(all);
    await settle(clock);
    expect(title()).toBe("Kindheit");
    expect(qa(".ln[aria-pressed=true]")).toHaveLength(5);
  });

  it("single selection: one tap switches the lane, the same lane again shows all", async () => {
    const { player, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    time.toggle("work");
    expect([...time.active]).toEqual(["work"]);
    time.toggle("hobby");
    expect([...time.active]).toEqual(["hobby"]);
    await nextTick();
    expect(qa(".ln[aria-pressed=true]")).toHaveLength(1);
    time.toggle("hobby");
    expect(time.active.size).toBe(5);
  });

  it("a speech port that sets clip durations (copies the sequence) does not loop", async () => {
    const { player, time, clock } = await setup();
    const say = vi.fn(() => Promise.resolve());
    player.configure({
      clock,
      fx: noopFx,
      speech: {
        say,
        stop: () => undefined,
        pause: () => undefined,
        resume: () => undefined,
        clipMs: (cue) => (cue.kind === "episode" && cue.id === 5 ? 12000 : null),
      },
    });
    const dispatch = vi.spyOn(player, "dispatch");
    player.begin("time", 0, false);
    await nextTick();
    time.toggle("work");
    await nextTick();
    await nextTick();
    expect([...time.active]).toEqual(["work"]);
    expect(player.state.seq.every((i) => i.base !== undefined)).toBe(true);
    expect(player.state.seq.find((i) => i.id === 5)?.dur).toBe(12000);
    // One FILTER_CHANGED, no DATA_CHANGED ping-pong.
    const types = dispatch.mock.calls.map(([e]) => e.type);
    expect(types.filter((t) => t === "DATA_CHANGED")).toEqual([]);
  });

  it("ignores a lane without episodes (no key: no hobbies)", async () => {
    const { player, time } = await setup(false);
    player.begin("time", 0, false);
    await nextTick();
    const count = player.count;
    chip("hobby").click();
    await nextTick();
    expect(time.active.size).toBe(5);
    expect(player.count).toBe(count);
  });

  it("resets the filter when the show is opened again", async () => {
    const { player, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    time.toggle("hobby");
    expect(time.active.size).toBe(1);
    player.leave();
    player.begin("time", 0, false);
    await nextTick();
    expect(time.active.size).toBe(5);
    expect(player.count).toBe(player.model.episodes.length);
  });

  it("keeps the filter and the chapter when data arrives (key entered)", async () => {
    const { player, clock, time, chapters } = await setup(false);
    player.begin("time", 0, false);
    await nextTick();
    const id = time.current?.id;
    const before = player.count;
    fetchCvMock.mockResolvedValue(cvBody(true));
    await chapters.load();
    await nextTick();
    await nextTick();
    expect(player.count).toBeGreaterThan(before);
    expect(time.current?.id).toBe(id);
    expect(title()).toBe("Grundschule");
    expect(q(".stage").classList.contains("late")).toBe(false);
    // with an active filter the data change keeps the filter
    time.toggle("education");
    await settle(clock);
    fetchCvMock.mockResolvedValue(cvBody(true));
    await chapters.load();
    await nextTick();
    await nextTick();
    expect(time.visible.every((e) => e.lane === "education")).toBe(true);
  });
});

describe("time travel: scrub and keys", () => {
  function stubBars(): HTMLElement {
    const bars = q(".bars");
    bars.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 118, right: 400, bottom: 118 }) as DOMRect;
    return bars;
  }
  const pointer = (type: string, x: number, y: number): MouseEvent =>
    new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });

  it("jumps without hand-over to the chapter under the pointer", async () => {
    const { player, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    stubBars();
    const root = q(".tl");
    // row 0 (work), far right: the newest work chapter
    root.dispatchEvent(pointer("pointerdown", 390, 10));
    await nextTick();
    expect(time.current?.lane).toBe("work");
    expect(time.current?.year).toBeGreaterThan(2020);
    expect(player.out).toBe(false);
    expect(title()).toBe(time.current?.title);
    // drag to the hobby row, left
    root.dispatchEvent(pointer("pointermove", 20, 60));
    await nextTick();
    expect(time.current?.lane).toBe("hobby");
    root.dispatchEvent(pointer("pointerup", 20, 60));
  });

  it("ignores moves without a pressed pointer and presses on a chip", async () => {
    const { player, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    stubBars();
    const id = time.current?.id;
    q(".tl").dispatchEvent(pointer("pointermove", 390, 10));
    q(".tl").dispatchEvent(pointer("pointerup", 390, 10));
    chip("work").dispatchEvent(pointer("pointerdown", 5, 5));
    await nextTick();
    expect(time.current?.id).toBe(id);
  });

  it("scrub to the current chapter does nothing", async () => {
    const { player, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    const token = player.state.token;
    time.scrubTo(time.current);
    time.scrubTo(null);
    time.jump(0);
    expect(player.state.token).toBe(token);
  });

  it("keys on the slider: arrows step, Home and End jump, Escape closes", async () => {
    const { player, clock, time } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    const slider = q('[role="slider"]');
    const press = (key: string): void => {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    };
    press("ArrowRight");
    await settle(clock);
    expect(player.seqIndex).toBe(1);
    press("ArrowUp");
    await settle(clock);
    expect(player.seqIndex).toBe(2);
    press("ArrowLeft");
    await settle(clock);
    press("ArrowDown");
    await settle(clock);
    expect(player.seqIndex).toBe(0);
    press("End");
    await nextTick();
    expect(player.seqIndex).toBe(time.visible.length - 1);
    press("Home");
    await nextTick();
    expect(player.seqIndex).toBe(0);
    press("x");
    expect(player.open).toBe(true);
    press("Escape");
    expect(player.open).toBe(false);
  });

  it("shows the last episode in the slider text after the end", async () => {
    const { player, clock } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    for (let i = 0; i < player.count; i++) player.showNext();
    await settle(clock);
    expect(player.ended).toBe(true);
    expect(q(".fl .cap").textContent).toContain(`${player.count}/${player.count}`);
    expect(q('[role="slider"]').getAttribute("aria-valuetext")).toMatch(/^Folge \d+ von \d+:/);
    expect(q("#radio-pl-flip .dgs")).not.toBeNull();
  });
});

describe("time travel: stage and media tiles", () => {
  it("shows date range, duration and organisation as text", async () => {
    const { player } = await setup();
    player.begin("time", 0, false);
    await nextTick();
    expect(q(".stage .when").textContent).toBe("August 1984 - Juli 1993 · 9 Jahre");
    const work = player.model.episodes.findIndex((e) => e.lane === "work" && e.organisation !== "");
    player.dispatch({ type: "SHOW", index: work, instant: true, quiet: true });
    await nextTick();
    expect(q(".stage .org").textContent).toBe(player.model.episodes[work]?.organisation);
  });

  it("renders summary and details as text, never as markup", async () => {
    const { player } = await setup(true, "de", (c) => {
      const first = c[0];
      if (first === undefined) return;
      first.summary_de = "Kurz <b>fett</b>";
      first.details_de = "Zeile\n- eins\n- zwei";
    });
    player.begin("time", 0, false);
    await nextTick();
    expect(q(".stage").innerHTML).not.toContain("<b>");
    expect(q(".stage .cx").textContent).toContain("Kurz <b>fett</b>");
    expect(qa(".stage ul.bl li").map((l) => l.textContent)).toEqual(["eins", "zwei"]);
  });

  it("always two tiles; empty ones invisible; images only when safe", async () => {
    const { player } = await setup(true, "de", (c) => {
      const first = c[0];
      if (first === undefined) return;
      first.media = [
        { id: 1, role: "cover", kind: "image", url: "/m/cover.png", alt_text: "Cover" },
        {
          id: 2,
          role: "attachment",
          kind: "document",
          url: "https://x.example/a.pdf",
          alt_text: "Zeugnis",
        },
      ] as never;
    });
    player.begin("time", 0, false);
    await nextTick();
    expect(q("[data-testid=radio-media-img-1]").getAttribute("src")).toBe("/m/cover.png");
    const link = q("[data-testid=radio-media-link-2]");
    expect(link.getAttribute("href")).toBe("https://x.example/a.pdf");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent).toContain("Zeugnis");
    expect(qa(".stage .md")).toHaveLength(2);
    player.dispatch({ type: "SHOW", index: 1, instant: true, quiet: true });
    await nextTick();
    expect(qa(".stage .md").map((t) => t.textContent?.trim())).toEqual(["", ""]);
    player.dispatch({ type: "SHOW", index: 2, instant: true, quiet: true });
    await nextTick();
    expect(qa(".stage .md").map((t) => t.textContent?.trim())).toEqual(["", ""]);
    // Tiles without media are invisible reserved frames: hidden from assistive tech, no icon.
    for (const tile of qa(".stage .md.empty")) {
      expect(tile.getAttribute("aria-hidden")).toBe("true");
      expect(tile.querySelector("svg")).toBeNull();
    }
    expect(qa(".stage .md.empty")).toHaveLength(2);
  });

  it("without key cover and public gallery are shown; no URL is stored", async () => {
    const edit = (c: Chapters): void => {
      const first = c[0];
      if (first === undefined) return;
      first.media = [
        { id: 1, role: "cover", kind: "image", url: "/m/cover.png", alt_text: "C" },
        { id: 2, role: "gallery", kind: "image", url: "/m/g.png", alt_text: "G" },
      ] as never;
    };
    const { player } = await setup(false, "de", edit);
    player.begin("time", 0, false);
    await nextTick();
    expect(q("[data-testid=radio-media-img-1]")).not.toBeNull();
    expect(q("[data-testid=radio-media-img-2]")).not.toBeNull();
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("/m/");
  });

  it("without key a key-only photo is a blurred locked tile that asks for the key (#147)", async () => {
    const blur = "data:image/webp;base64,UklGRg==";
    const { player } = await setup(false, "de", (c) => {
      const first = c[0];
      if (first === undefined) return;
      first.media = [
        { id: 1, role: "cover", kind: "image", url: null, alt_text: "C", requires_key: true, blur },
        {
          id: 2,
          role: "gallery",
          kind: "image",
          url: null,
          alt_text: "G",
          requires_key: true,
          blur,
        },
      ] as never;
    });
    player.begin("time", 0, false);
    await nextTick();
    for (const n of [1, 2]) {
      const tile = q(`[data-testid=radio-media-locked-${n}]`);
      expect(tile.classList.contains("blurred")).toBe(true);
      expect(tile.classList.contains(n === 1 ? "photo" : "doc")).toBe(true);
      expect(q(`[data-testid=radio-media-blur-${n}]`).getAttribute("src")).toBe(blur);
      expect(tile.querySelector(".pg")).toBeNull();
      expect(tile.querySelector("em")).toBeNull();
    }
    expect(q("[data-testid=radio-media-img-1]")).toBeNull();
  });

  it("a broken image keeps its frame, shows the notice and reloads the chapters once", async () => {
    const { player } = await setup(true, "de", (c) => {
      const first = c[0];
      if (first === undefined) return;
      first.media = [
        { id: 1, role: "cover", kind: "image", url: "/m/x.png", alt_text: "x" },
      ] as never;
    });
    player.begin("time", 0, false);
    await nextTick();
    const calls = fetchCvMock.mock.calls.length;
    q("[data-testid=radio-media-img-1]").dispatchEvent(new Event("error"));
    await nextTick();
    expect(q("[data-testid=radio-media-missing]").textContent).toBe("Bild nicht verfuegbar.");
    expect(qa(".stage .md")).toHaveLength(2);
    await Promise.resolve();
    expect(fetchCvMock.mock.calls.length).toBe(calls + 1);
  });

  it("a video or document without image shows a link with a hint for the new tab", async () => {
    const { player } = await setup(true, "de", (c) => {
      const first = c[0];
      if (first === undefined) return;
      first.media = [
        { id: 1, role: "cover", kind: "video", url: "/m/v.mp4", alt_text: "" },
      ] as never;
    });
    player.begin("time", 0, false);
    await nextTick();
    const link = q("[data-testid=radio-media-link-1]");
    expect(link.textContent).toContain("Video 1");
    expect(link.textContent).toContain("(oeffnet in neuem Tab)");
  });

  it("an undated hobby says so instead of a date", async () => {
    const { player } = await setup(true, "de", (c) => {
      const hobby = c.find((x) => x.kind === "hobby");
      if (hobby === undefined) return;
      hobby.start = null as never;
      hobby.end = null as never;
    });
    player.begin("time", 0, false);
    await nextTick();
    const undated = player.model.episodes.findIndex((e) => e.chapter.start === null);
    expect(undated).toBeGreaterThanOrEqual(0);
    player.dispatch({ type: "SHOW", index: undated, instant: true, quiet: true });
    await nextTick();
    expect(q(".stage .when").textContent).toBe("Ohne Datum");
    expect(q(".stage .md.doc")).not.toBeNull();
  });
});

describe("time travel: gallery and large view (#140)", () => {
  const gallery = (c: Chapters): void => {
    const first = c[0];
    if (first === undefined) return;
    first.media = [
      { id: 1, role: "cover", kind: "image", url: "/m/c.png", alt_text: "Cover" },
      { id: 2, role: "gallery", kind: "image", url: "/m/g1.png", alt_text: "G1" },
      { id: 3, role: "gallery", kind: "image", url: "/m/g2.png", alt_text: "G2" },
      { id: 4, role: "gallery", kind: "image", url: "/m/g3.png", alt_text: "G3" },
    ] as never;
  };

  it("browses the gallery in tile 2 with wrap-around", async () => {
    const { player } = await setup(true, "de", gallery);
    player.begin("time", 0, false);
    await nextTick();
    const img2 = (): string | null => q("[data-testid=radio-media-img-2]").getAttribute("alt");
    expect(img2()).toBe("G1");
    expect(q("[data-testid=radio-media-gallery-count]").textContent).toBe("1/3");
    q<HTMLButtonElement>("[data-testid=radio-media-gallery-next]").click();
    await nextTick();
    expect(img2()).toBe("G2");
    q<HTMLButtonElement>("[data-testid=radio-media-gallery-prev]").click();
    q<HTMLButtonElement>("[data-testid=radio-media-gallery-prev]").click();
    await nextTick();
    expect(img2()).toBe("G3");
    expect(player.seqIndex).toBe(0);
  });

  it("opens the large view at the clicked image, steps with keys, pauses AUTO", async () => {
    const { player } = await setup(true, "de", gallery);
    player.begin("time", 0, true);
    await nextTick();
    expect(player.auto).toBe(true);
    q<HTMLButtonElement>("[data-testid=radio-media-zoom-open-2]").click();
    await nextTick();
    const zoom = q("[data-testid=radio-media-zoom]");
    expect(player.auto).toBe(false);
    const alt = (): string | null => q("[data-testid=radio-media-zoom-img]").getAttribute("alt");
    expect(alt()).toBe("G1");
    expect(q("[data-testid=radio-media-zoom-count]").textContent).toBe("2 / 4");
    zoom.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await nextTick();
    expect(alt()).toBe("G2");
    expect(player.seqIndex).toBe(0);
    q<HTMLButtonElement>("[data-testid=radio-media-zoom-close]").click();
    await nextTick();
    expect(document.querySelector("[data-testid=radio-media-zoom]")).toBeNull();
    expect(player.auto).toBe(true);
  });
});
