import { describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { FakeClock } from "@/radio/core/clock";
import { buildRadioModel } from "@/radio/core/mapping";
import type { Lang } from "@/radio/core/text";
import { rdsDurationOf, useHomeRadio } from "@/radio/components/home/useHomeRadio";
import { lockScroll, unlockScroll } from "@/radio/composables/useScrollLock";

function setup(reduced = false) {
  const lang = ref<Lang>("de");
  const person = { full_name: "T", title: "T", title_de: "T", tagline: "", tagline_de: "" };
  const model = computed(() =>
    buildRadioModel({ person, chapters: [], accessGranted: false }, lang.value, new Date()),
  );
  const clock = new FakeClock();
  const home = useHomeRadio({
    lang,
    stations: computed(() => model.value.stations),
    idleText: computed(() => (lang.value === "de" ? "RADIO IDLE DE" : "RADIO IDLE EN")),
    isReduced: () => reduced,
    clock,
  });
  return { lang, clock, home, model };
}

describe("rds duration", () => {
  it("is max(9, length * 0.17) seconds", () => {
    expect(rdsDurationOf("")).toBe(9);
    expect(rdsDurationOf("x".repeat(52))).toBe(9);
    expect(rdsDurationOf("x".repeat(100))).toBe(17);
    expect(rdsDurationOf("x".repeat(53))).toBeCloseTo(9.01, 10);
  });
});

describe("home radio state", () => {
  it("starts idle: 87.5 MHz, no station, idle RDS", () => {
    const { home } = setup();
    expect(home.needle.value).toBe(0);
    expect(home.frequency.value).toBe("87,5");
    expect(home.stationName.value).toBe("");
    expect(home.rdsText.value).toBe("RADIO IDLE DE");
    expect(home.rdsDuration.value).toBe(9);
    expect(home.signal.level.value).toBe(0);
  });

  it("sweeps to a station: name empty until the end, then name, RDS line and 5 bars", () => {
    const { clock, home, model } = setup();
    const done = vi.fn();
    const exp = model.value.stations.find((s) => s.id === "exp");
    expect(exp).toBeDefined();
    home.tuneTo("exp", done);
    expect(home.sweeping.value).toBe(true);
    clock.advance(256);
    expect(home.stationName.value).toBe("");
    expect(home.signal.level.value).toBeGreaterThan(0);
    expect(home.signal.level.value).toBeLessThan(5);
    clock.advance(300);
    expect(done).toHaveBeenCalledTimes(1);
    expect(home.sweeping.value).toBe(false);
    expect(home.stationName.value).toBe("Erfahrung");
    expect(home.rdsText.value).toBe(exp?.line);
    expect(home.needle.value).toBeCloseTo(exp?.pos ?? -1, 12);
    expect(home.frequency.value).toBe("97,3");
    expect(home.signal.level.value).toBe(5);
    expect(home.live.value).toBe(exp?.line);
  });

  it("formats the frequency per language without moving the needle", () => {
    const { clock, home, lang } = setup();
    home.tuneTo("edu", () => undefined);
    clock.advance(600);
    expect(home.frequency.value).toBe("100,9");
    lang.value = "en";
    expect(home.frequency.value).toBe("100.9");
    expect(home.stationName.value).toBe("Education");
  });

  it("a language change resets only the RDS to idle", () => {
    const { clock, home, lang } = setup();
    home.tuneTo("role", () => undefined);
    clock.advance(600);
    const needle = home.needle.value;
    const seq = home.rdsSeq.value;
    lang.value = "en";
    home.resetRds();
    expect(home.rdsText.value).toBe("RADIO IDLE EN");
    expect(home.rdsSeq.value).toBe(seq + 1);
    expect(home.needle.value).toBe(needle);
    expect(home.stationName.value).toBe("Role");
    expect(home.live.value).toBe("");
  });

  it("the second tune supersedes the first", () => {
    const { clock, home } = setup();
    const first = vi.fn();
    const second = vi.fn();
    home.tuneTo("role", first);
    clock.advance(100);
    home.tuneTo("contact", second);
    clock.advance(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(home.stationName.value).toBe("Kontakt");
  });

  it("reduced motion tunes at once", () => {
    const { home } = setup(true);
    const done = vi.fn();
    home.tuneTo("lang", done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(home.stationName.value).toBe("Sprachen");
  });

  it("the player mirrors a station without a sweep, leave clears signal and ON AIR", () => {
    const { clock, home } = setup();
    home.showStation("stack");
    expect(home.stationName.value).toBe("Stack");
    expect(home.frequency.value).toBe("93,7");
    home.onAir.value = true;
    home.signal.set(5);
    home.leave();
    expect(home.onAir.value).toBe(false);
    expect(home.signal.level.value).toBe(0);
    home.tuneTo("role", () => undefined);
    home.dispose();
    expect(clock.pending).toBe(0);
  });

  it("ignores an unknown station", () => {
    const { home } = setup();
    const done = vi.fn();
    home.tuneTo("nope" as never, done);
    home.showStation("nope" as never);
    expect(done).not.toHaveBeenCalled();
    expect(home.stationName.value).toBe("");
  });
});

describe("scroll lock", () => {
  it("is counted: the class stays until the last holder leaves", () => {
    lockScroll();
    lockScroll();
    expect(document.documentElement.classList.contains("radio-lock")).toBe(true);
    expect(document.body.classList.contains("radio-lock")).toBe(true);
    unlockScroll();
    expect(document.documentElement.classList.contains("radio-lock")).toBe(true);
    unlockScroll();
    expect(document.documentElement.classList.contains("radio-lock")).toBe(false);
    expect(document.body.classList.contains("radio-lock")).toBe(false);
    unlockScroll();
    expect(document.documentElement.classList.contains("radio-lock")).toBe(false);
  });
});
