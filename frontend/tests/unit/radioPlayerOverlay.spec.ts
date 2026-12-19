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
import { FX_KEY, noopFx, type FxPort } from "@/radio/player/ports";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({ fetchCv: () => fetchCvMock() }));

import PlayerOverlay from "@/radio/player/PlayerOverlay.vue";
import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioPlayerStore } from "@/radio/stores/player";
import { useRadioSoundStore } from "@/radio/stores/sound";

function cvBody(): Record<string, unknown> {
  return {
    full_name: "Test",
    title: "T",
    title_de: "T",
    tagline: "Tag",
    tagline_de: "Tag",
    email: "a@example.org",
    social_links: [],
    access_granted: true,
    chapters: poc.chapters,
  };
}

interface Harness {
  wrapper: VueWrapper;
  player: ReturnType<typeof useRadioPlayerStore>;
  clock: FakeClock;
  home: HTMLElement;
  fxCalls: string[];
}

let mounted: VueWrapper | null = null;

async function setup(lang: "de" | "en" = "de", provideFx = false): Promise<Harness> {
  localStorage.clear();
  localStorage.setItem("mycv:locale", lang);
  setActivePinia(createPinia());
  fetchCvMock.mockResolvedValue(cvBody());
  await useRadioChaptersStore().load();
  const sound = useRadioSoundStore();
  sound.setLoader(() =>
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
  const fxCalls: string[] = [];
  const fx: FxPort = { ...noopFx, onChapterChange: () => fxCalls.push("change") };
  player.configure({ clock, fx: provideFx ? undefined : fx });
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
  const wrapper = mount(Root, {
    attachTo: host,
    global: {
      plugins: [i18n],
      provide: provideFx ? { [FX_KEY as symbol]: fx } : {},
    },
  });
  mounted = wrapper;
  const home = document.getElementById("home") as HTMLElement;
  return { wrapper, player, clock, home, fxCalls };
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  fetchCvMock.mockReset();
});

const overlay = (): HTMLElement => document.querySelector(".pl") as HTMLElement;
const body = (): HTMLElement => document.querySelector(".pbody") as HTMLElement;

describe("player overlay: dialog behaviour", () => {
  it("is a named dialog, hidden and inert while closed", async () => {
    await setup("de");
    expect(overlay().getAttribute("role")).toBe("dialog");
    expect(overlay().getAttribute("aria-modal")).toBe("true");
    expect(overlay().getAttribute("aria-label")).toBe("Radiosendung: Lebenslauf");
    expect(overlay().getAttribute("aria-hidden")).toBe("true");
    expect(overlay().hasAttribute("inert")).toBe(true);
    expect(overlay().classList.contains("open")).toBe(false);
  });

  it("names the dialog in English", async () => {
    await setup("en");
    expect(overlay().getAttribute("aria-label")).toBe("Radio show: CV");
  });

  it("opens: home inert, focus on close after 400 ms, Escape closes and returns the focus", async () => {
    const { player, clock, home } = await setup();
    const trigger = document.createElement("button");
    home.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    player.begin("cv", 2, false);
    await nextTick();
    expect(overlay().classList.contains("open")).toBe(true);
    expect(overlay().hasAttribute("inert")).toBe(false);
    expect(overlay().hasAttribute("aria-hidden")).toBe(false);
    expect(home.hasAttribute("inert")).toBe(true);
    clock.advance(399);
    expect(document.activeElement).not.toBe(
      document.querySelector('[data-testid="radio-player-close"]'),
    );
    clock.advance(1);
    expect(document.activeElement).toBe(
      document.querySelector('[data-testid="radio-player-close"]'),
    );
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(player.open).toBe(false);
    expect(home.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("does not touch an element that was inert before", async () => {
    const { player, home } = await setup();
    home.setAttribute("inert", "");
    player.begin("cv", 0, false);
    await nextTick();
    player.leave();
    await nextTick();
    expect(home.hasAttribute("inert")).toBe(true);
  });

  it("keeps a toast marked data-overlay-keep usable while open", async () => {
    const { player, home } = await setup();
    const toast = document.createElement("p");
    toast.setAttribute("data-overlay-keep", "");
    home.parentElement?.appendChild(toast);
    player.begin("cv", 0, false);
    await nextTick();
    expect(home.hasAttribute("inert")).toBe(true);
    expect(toast.hasAttribute("inert")).toBe(false);
    toast.remove();
  });

  it("has exactly one live region with the caption and a hidden caption box", async () => {
    const { player } = await setup();
    player.begin("cv", 2, false);
    await nextTick();
    const live = document.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live.textContent).toContain("Die Erfahrung");
    expect(document.querySelector(".pcap")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("CV show: caption box is blank; time travel shows the skills of the stage episode", async () => {
    const { player } = await setup();
    player.begin("cv", 2, false);
    await nextTick();
    expect(document.querySelector(".pcap")?.classList.contains("blank")).toBe(true);
    player.leave();
    await nextTick();
    player.begin("time", 0, false);
    await nextTick();
    const box = document.querySelector(".pcap");
    expect(box?.classList.contains("tags")).toBe(true);
    const episode = player.model.episodes[0];
    const names = episode.chapter.technologies.map((t) => t.name);
    const shown = [...document.querySelectorAll(".ptags li")].map((li) => li.textContent);
    expect(shown).toEqual(names);
    expect(box?.classList.contains("blank")).toBe(names.length === 0);
  });
});

const seekBar = (): HTMLElement =>
  document.querySelector('[data-testid="radio-player-seek"]') as HTMLElement;

/** Pointer event in jsdom (no PointerEvent constructor): a MouseEvent with a pointer id. */
function pointer(type: string, clientX: number, button = 0): MouseEvent {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button });
  Object.defineProperty(e, "pointerId", { value: 7 });
  return e;
}

describe("player overlay: seek slider", () => {
  it("is a named slider with the time of the chapter", async () => {
    const { player } = await setup();
    player.begin("cv", 0, false);
    await nextTick();
    const bar = seekBar();
    expect(bar.getAttribute("role")).toBe("slider");
    expect(bar.getAttribute("aria-label")).toBe("Position im Kapitel");
    expect(bar.getAttribute("tabindex")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe(String(Math.round(player.dur / 1000)));
    expect(bar.getAttribute("aria-valuetext")).toMatch(/^0:00 \/ 0:\d\d$/);
  });

  it("click and drag seek, the swipe of the player ignores the bar", async () => {
    const { player } = await setup();
    player.begin("cv", 0, false);
    await nextTick();
    const bar = seekBar();
    bar.getBoundingClientRect = () => ({ left: 100, width: 200 }) as DOMRect;
    bar.setPointerCapture = vi.fn();
    bar.dispatchEvent(pointer("pointerdown", 200));
    expect(player.elapsed).toBe(player.dur / 2);
    expect(bar.setPointerCapture).toHaveBeenCalledWith(7);
    await nextTick();
    expect(bar.classList.contains("drag")).toBe(true);
    bar.dispatchEvent(pointer("pointermove", 400));
    expect(player.elapsed).toBe(player.dur);
    bar.dispatchEvent(pointer("pointerup", 400));
    bar.dispatchEvent(pointer("pointermove", 100));
    expect(player.elapsed).toBe(player.dur);
    expect(player.seqIndex).toBe(0);
    // Right button and a lost capture change nothing / do not throw.
    bar.dispatchEvent(pointer("pointerdown", 100, 2));
    expect(player.elapsed).toBe(player.dur);
    bar.setPointerCapture = () => {
      throw new Error("gone");
    };
    bar.dispatchEvent(pointer("pointerdown", 100));
    expect(player.elapsed).toBe(0);
    bar.dispatchEvent(pointer("pointercancel", 100));
    bar.getBoundingClientRect = () => ({ left: 0, width: 0 }) as DOMRect;
    bar.dispatchEvent(pointer("pointerdown", 50));
    expect(player.elapsed).toBe(0);
  });

  it("arrow keys, Home and End seek without changing the chapter", async () => {
    const { player } = await setup();
    player.begin("cv", 0, false);
    await nextTick();
    const bar = seekBar();
    const key = (k: string): KeyboardEvent => {
      const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
      bar.dispatchEvent(e);
      return e;
    };
    expect(key("ArrowRight").defaultPrevented).toBe(true);
    expect(player.elapsed).toBe(Math.min(5000, player.dur));
    key("End");
    expect(player.elapsed).toBe(player.dur);
    key("ArrowDown");
    key("ArrowLeft");
    expect(player.elapsed).toBe(Math.max(0, player.dur - 10000));
    key("ArrowUp");
    key("Home");
    expect(player.elapsed).toBe(0);
    expect(key("a").defaultPrevented).toBe(false);
    expect(player.seqIndex).toBe(0);
    // A key event from the slider that reaches the document does not page either.
    const e = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true });
    Object.defineProperty(e, "target", { value: bar });
    document.dispatchEvent(e);
    expect(player.seqIndex).toBe(0);
  });

  it("is disabled on the end screen", async () => {
    const { player } = await setup();
    player.begin("cv", 0, false);
    player.dispatch({ type: "SHOW", index: 99, instant: true });
    await nextTick();
    const bar = seekBar();
    expect(bar.getAttribute("aria-disabled")).toBe("true");
    expect(bar.getAttribute("tabindex")).toBe("-1");
    bar.dispatchEvent(pointer("pointerdown", 10));
    bar.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(player.ended).toBe(true);
  });
});

describe("player overlay: keys and taps", () => {
  it("arrow keys step, Space toggles AUTO and MANUAL", async () => {
    const { player, clock } = await setup();
    player.begin("cv", 0, false);
    await nextTick();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(player.seqIndex).toBe(1);
    clock.advance(500);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(player.seqIndex).toBe(0);
    const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    document.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(player.auto).toBe(true);
    await nextTick();
    expect(document.querySelector(".tag2")?.textContent).toBe("AUTO");
  });

  it("ignores keys while an access key dialog is open or the player is closed", async () => {
    const { player } = await setup();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(player.seqIndex).toBe(0);
    player.begin("cv", 0, false);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.appendChild(dialog);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(player.open).toBe(true);
  });

  it("a tap in the right third goes forward, left third back, middle toggles play", async () => {
    const { player, clock } = await setup();
    player.begin("cv", 1, false);
    await nextTick();
    vi.spyOn(body(), "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 100,
      right: 100,
      top: 0,
      bottom: 100,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    body().dispatchEvent(new MouseEvent("click", { clientX: 80, bubbles: true }));
    expect(player.seqIndex).toBe(2);
    clock.advance(500);
    body().dispatchEvent(new MouseEvent("click", { clientX: 10, bubbles: true }));
    expect(player.seqIndex).toBe(1);
    const auto = player.auto;
    body().dispatchEvent(new MouseEvent("click", { clientX: 50, bubbles: true }));
    expect(player.auto).toBe(!auto);
    expect(player.seqIndex).toBe(1);
  });

  it("holding the body pauses; the click after a hold does not step", async () => {
    const { player, clock } = await setup();
    player.begin("cv", 1, true);
    await nextTick();
    body().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    clock.advance(260);
    expect(player.held).toBe(true);
    body().dispatchEvent(new Event("pointerup", { bubbles: true }));
    body().dispatchEvent(new MouseEvent("click", { clientX: 90, bubbles: true }));
    expect(player.held).toBe(false);
    expect(player.seqIndex).toBe(1);
  });
});

describe("player overlay: content and hand-over", () => {
  it("shows the six stations one after another, then the end screen", async () => {
    const { player, clock } = await setup();
    player.begin("cv", 0, false);
    await nextTick();
    const stations = ["role", "stack", "exp", "edu", "lang", "contact"];
    for (const id of stations) {
      expect(document.querySelector(`[data-station="${id}"]`)).not.toBeNull();
      player.showNext();
      clock.advance(600);
      await nextTick();
    }
    expect(document.querySelector('[data-testid="radio-player-end"]')).not.toBeNull();
    expect(document.querySelector(".end h1")?.textContent).toBe("Ende der Sendung");
    (document.querySelector('[data-testid="radio-player-again"]') as HTMLElement).click();
    await nextTick();
    expect(player.auto).toBe(true);
    expect(player.seqIndex).toBe(0);
    for (let i = 0; i < 6; i++) player.showNext();
    clock.advance(600);
    await nextTick();
    (document.querySelector('[data-testid="radio-player-back"]') as HTMLElement).click();
    expect(player.open).toBe(false);
  });

  it("blurs the body out during the hand-over; the grain only in auto mode", async () => {
    const { player, clock } = await setup();
    player.begin("cv", 0, false);
    await nextTick();
    player.showNext();
    await nextTick();
    expect(body().classList.contains("out")).toBe(true);
    clock.advance(260);
    await nextTick();
    expect(body().classList.contains("out")).toBe(false);
    const grain = document.querySelector('[data-testid="radio-grain"]') as HTMLElement;
    expect(grain.classList.contains("on")).toBe(false);
    player.togglePlay();
    player.showNext();
    await nextTick();
    expect(grain.classList.contains("on")).toBe(true);
  });

  it("uses the injected noise port", async () => {
    const { player, fxCalls } = await setup("de", true);
    player.begin("cv", 0, true);
    player.showNext();
    expect(fxCalls).toEqual(["change"]);
  });

  it("tints the background by the station hue", async () => {
    const { player } = await setup();
    player.begin("cv", 2, false);
    await nextTick();
    expect(overlay().getAttribute("style")).toContain("hsl(30 45% 55%)");
  });

  it("makes a taller body a labelled scroll region and measures again on resize", async () => {
    const { player } = await setup();
    player.begin("cv", 1, false);
    await nextTick();
    expect(body().classList.contains("scrolls")).toBe(false);
    Object.defineProperty(body(), "scrollHeight", { configurable: true, value: 900 });
    Object.defineProperty(body(), "clientHeight", { configurable: true, value: 500 });
    window.dispatchEvent(new Event("resize"));
    await nextTick();
    await nextTick();
    expect(body().classList.contains("scrolls")).toBe(true);
    expect(body().getAttribute("tabindex")).toBe("0");
    expect(body().getAttribute("role")).toBe("region");
    Object.defineProperty(body(), "scrollHeight", { configurable: true, value: 500 });
    window.dispatchEvent(new Event("resize"));
    await nextTick();
    await nextTick();
    expect(body().classList.contains("scrolls")).toBe(false);
  });

  it("controls: labels follow the language and the mode", async () => {
    const { player } = await setup("en");
    player.begin("cv", 0, false);
    await nextTick();
    expect(
      document.querySelector('[data-testid="radio-player-play"]')?.getAttribute("aria-label"),
    ).toBe("Play");
    expect(
      document.querySelector('[data-testid="radio-player-next"]')?.getAttribute("aria-label"),
    ).toBe("Next station");
    expect(document.querySelector(".tag2")?.textContent).toBe("MANUAL");
    player.togglePlay();
    await nextTick();
    expect(
      document.querySelector('[data-testid="radio-player-play"]')?.getAttribute("aria-label"),
    ).toBe("Pause");
  });
});
