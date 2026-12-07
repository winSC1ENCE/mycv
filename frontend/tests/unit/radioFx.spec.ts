import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { createFxPort } from "@/radio/fx/fxPort";
import { DIP_MS, JITTER_MS, SIGNAL_HEIGHTS, useSignal } from "@/radio/fx/signal";
import GrainOverlay from "@/radio/fx/GrainOverlay.vue";
import SignalBars from "@/radio/fx/SignalBars.vue";
import { useReducedMotion } from "@/radio/motion";

function mockMedia(initial: boolean) {
  let listener: ((e: MediaQueryListEvent) => void) | null = null;
  const removed = vi.fn();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: initial,
      addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => (listener = l),
      removeEventListener: removed,
    })),
  );
  return {
    fire: (m: boolean) => listener?.({ matches: m } as MediaQueryListEvent),
    removed,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("useReducedMotion", () => {
  it("is live and cleans up", () => {
    const m = mockMedia(false);
    const scope = effectScope();
    const r = scope.run(() => useReducedMotion())!;
    expect(r.value).toBe(false);
    m.fire(true);
    expect(r.value).toBe(true);
    scope.stop();
    expect(m.removed).toHaveBeenCalled();
  });

  it("works without matchMedia and outside a scope", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(useReducedMotion().value).toBe(false);
    mockMedia(true);
    expect(useReducedMotion().value).toBe(true);
  });
});

describe("signal", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("jitters every 1300 ms with 18 % to level 4", () => {
    const values = [0.1, 0.5, 0.18];
    const sig = useSignal({
      isActive: () => true,
      isReduced: () => false,
      random: () => values.shift() ?? 1,
    });
    sig.set(5);
    sig.startJitter();
    vi.advanceTimersByTime(JITTER_MS - 1);
    expect(sig.level.value).toBe(5);
    vi.advanceTimersByTime(1);
    expect(sig.level.value).toBe(4);
    vi.advanceTimersByTime(JITTER_MS);
    expect(sig.level.value).toBe(5);
    vi.advanceTimersByTime(JITTER_MS);
    expect(sig.level.value).toBe(5);
    sig.stop();
  });

  it("no jitter when reduced or inactive", () => {
    let reduced = true;
    const sig = useSignal({ isActive: () => true, isReduced: () => reduced, random: () => 0 });
    sig.set(5);
    sig.startJitter();
    sig.startJitter();
    vi.advanceTimersByTime(JITTER_MS * 2);
    expect(sig.level.value).toBe(5);
    reduced = false;
    const idle = useSignal({ isActive: () => false, isReduced: () => false, random: () => 0 });
    idle.set(5);
    idle.startJitter();
    vi.advanceTimersByTime(JITTER_MS);
    expect(idle.level.value).toBe(5);
  });

  it("dip 2 for 360 ms, tune ramp, stop", () => {
    const sig = useSignal({ isActive: () => true, isReduced: () => false });
    sig.dip();
    sig.dip();
    expect(sig.level.value).toBe(2);
    vi.advanceTimersByTime(DIP_MS - 1);
    expect(sig.level.value).toBe(2);
    vi.advanceTimersByTime(1);
    expect(sig.level.value).toBe(5);
    sig.tune(0.5);
    expect(sig.level.value).toBe(3);
    sig.dip();
    sig.stop();
    vi.advanceTimersByTime(1000);
    expect(sig.level.value).toBe(2);
  });

  it("disposes with its scope", () => {
    const scope = effectScope();
    const sig = scope.run(() => useSignal({ isActive: () => true, isReduced: () => false }))!;
    sig.dip();
    scope.stop();
    vi.advanceTimersByTime(1000);
    expect(sig.level.value).toBe(2);
  });
});

describe("SignalBars", () => {
  it("renders heights 4/7/10/12/15 and label", async () => {
    expect(SIGNAL_HEIGHTS).toEqual([4, 7, 10, 12, 15]);
    const w = mount(SignalBars, { props: { level: 3 } });
    const bars = w.findAll("i");
    expect(bars.map((b) => b.attributes("style"))).toEqual(
      ["4px", "7px", "10px", "12px", "15px"].map((h) => `height: ${h};`),
    );
    expect(bars.filter((b) => b.classes("on"))).toHaveLength(3);
    expect(w.attributes("aria-label")).toBe("Signal 3/5");
    expect(w.attributes("role")).toBe("img");
    await w.setProps({ decorative: true });
    expect(w.attributes("aria-hidden")).toBe("true");
    expect(w.attributes("role")).toBeUndefined();
  });
});

describe("GrainOverlay", () => {
  it("plays with 550 ms and restarts", async () => {
    mockMedia(false);
    const w = mount(GrainOverlay);
    const el = w.element as HTMLElement;
    expect(w.attributes("data-testid")).toBe("radio-grain");
    (w.vm as unknown as { play(): void }).play();
    await nextTick();
    expect(el.classList.contains("on")).toBe(true);
    expect(el.style.getPropertyValue("--gd")).toBe("550ms");
  });

  it("does nothing under reduced motion", () => {
    mockMedia(true);
    const w = mount(GrainOverlay);
    (w.vm as unknown as { play(): void }).play();
    expect((w.element as HTMLElement).classList.contains("on")).toBe(false);
  });

  it("css: ease-in-out, keyframes 0/35/100, dark invert, reduce none", () => {
    const src = readFileSync("src/radio/fx/GrainOverlay.vue", "utf8");
    expect(src).toContain("ease-in-out 1");
    expect(src).toMatch(/0% \{\s*opacity: 0;\s*background-position: 0 0;/);
    expect(src).toMatch(/35% \{\s*opacity: 0\.5;\s*background-position: 50px 30px;/);
    expect(src).toMatch(/100% \{\s*opacity: 0;\s*background-position: -40px 80px;/);
    expect(src).toContain('[data-radio-theme="dark"] .rfx-grain');
    expect(src).toContain("invert(1)");
    expect(src).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*animation: none/);
    expect(src).toContain("z-index: 30");
    expect(src).toContain("baseFrequency='.8'");
  });
});

describe("FxPort", () => {
  function make() {
    const sound = { level: vi.fn(), burst: vi.fn(), stop: vi.fn() };
    const grain = vi.fn();
    const dip = vi.fn();
    const signalOff = vi.fn();
    const port = createFxPort({ sound, grain, dip, signalOff });
    return { sound, grain, dip, signalOff, port };
  }

  it("tune bursts with v .4", () => {
    const { port, sound } = make();
    port.onTune();
    expect(sound.burst).toHaveBeenCalledWith(420, 0.4);
  });

  it("auto change: grain, dip, burst .3; quiet: no burst; manual: nothing", () => {
    const a = make();
    a.port.onChapterChange({ auto: true, quiet: false });
    expect(a.grain).toHaveBeenCalled();
    expect(a.dip).toHaveBeenCalled();
    expect(a.sound.burst).toHaveBeenCalledWith(420, 0.3);
    const q = make();
    q.port.onChapterChange({ auto: true, quiet: true });
    expect(q.sound.burst).not.toHaveBeenCalled();
    expect(q.grain).toHaveBeenCalled();
    const m = make();
    m.port.onChapterChange({ auto: false, quiet: false });
    expect(m.grain).not.toHaveBeenCalled();
    expect(m.sound.burst).not.toHaveBeenCalled();
  });

  it("warp, pause, leave, sigDip", () => {
    const { port, sound, dip, signalOff } = make();
    port.warpStart();
    expect(sound.level).toHaveBeenCalledWith(0.35, 0.6, 0, 500);
    port.warpStop();
    port.pause();
    expect(sound.level).toHaveBeenCalledWith(0);
    port.leave();
    expect(sound.stop).toHaveBeenCalled();
    expect(signalOff).toHaveBeenCalled();
    port.sigDip();
    expect(dip).toHaveBeenCalled();
  });

  it("has no ping and no fx flash", () => {
    const keys = Object.keys(make().port);
    expect(keys).not.toContain("ping");
    expect(keys).not.toContain("flash");
    expect(keys.sort()).toEqual(
      ["leave", "onChapterChange", "onTune", "pause", "sigDip", "warpStart", "warpStop"].sort(),
    );
  });
});
