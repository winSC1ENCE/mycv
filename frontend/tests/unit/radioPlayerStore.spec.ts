import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import poc from "@/radio/fixtures/poc-chapters.json";
import { FakeClock } from "@/radio/core/clock";
import { noopFx, type ChapterChangeOptions, type FxPort } from "@/radio/player/ports";
import { useLocaleStore } from "@/stores/locale";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({ fetchCv: () => fetchCvMock() }));

import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioPlayerStore } from "@/radio/stores/player";

function body(): Record<string, unknown> {
  return {
    full_name: "Test",
    title: "T",
    title_de: "T",
    tagline: "",
    tagline_de: "",
    email: "a@example.org",
    social_links: [],
    access_granted: true,
    chapters: poc.chapters,
  };
}

interface Recorder {
  fx: FxPort;
  calls: string[];
  changes: ChapterChangeOptions[];
}

function recorder(): Recorder {
  const calls: string[] = [];
  const changes: ChapterChangeOptions[] = [];
  const fx: FxPort = {
    ...noopFx,
    onTune: () => calls.push("tune"),
    onChapterChange: (o) => {
      calls.push("change");
      changes.push(o);
    },
    leave: () => calls.push("leave"),
    pause: () => calls.push("pause"),
  };
  return { fx, calls, changes };
}

async function setup(reduced = false): Promise<{
  player: ReturnType<typeof useRadioPlayerStore>;
  clock: FakeClock;
  rec: Recorder;
}> {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: reduced && query.includes("reduce"),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  setActivePinia(createPinia());
  fetchCvMock.mockResolvedValue(body());
  await useRadioChaptersStore().load();
  const player = useRadioPlayerStore();
  const clock = new FakeClock();
  const rec = recorder();
  player.configure({ clock, fx: rec.fx });
  return { player, clock, rec };
}

beforeEach(() => {
  localStorage.clear();
  fetchCvMock.mockReset();
  vi.unstubAllGlobals();
});

describe("player store: open and hand-over", () => {
  it("opens at the station without a hand-over and focuses close after 400 ms", async () => {
    const { player, clock } = await setup();
    const focus = vi.fn();
    player.onFocusClose(focus);
    player.begin("cv", 2, false);
    expect(player.open).toBe(true);
    expect(player.seqIndex).toBe(2);
    expect(player.shownIndex).toBe(2);
    expect(player.out).toBe(false);
    clock.advance(399);
    expect(focus).not.toHaveBeenCalled();
    clock.advance(1);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("manual: blurs out, swaps after 230 ms, no grain, no burst", async () => {
    const { player, clock, rec } = await setup();
    player.begin("cv", 0, false);
    player.showNext();
    expect(player.seqIndex).toBe(1);
    expect(player.shownIndex).toBe(0);
    expect(player.out).toBe(true);
    clock.advance(229);
    expect(player.shownIndex).toBe(0);
    clock.advance(1);
    expect(player.shownIndex).toBe(1);
    clock.advance(20);
    expect(player.out).toBe(false);
    expect(player.grain).toBe(0);
    expect(rec.calls).toEqual([]);
  });

  it("auto: grain, signal dip for 360 ms and a noise change", async () => {
    const { player, clock, rec } = await setup();
    player.begin("cv", 0, true);
    player.showNext();
    expect(player.grain).toBe(1);
    expect(player.signal).toBe(2);
    expect(rec.changes).toEqual([{ auto: true, quiet: false }]);
    clock.advance(359);
    expect(player.signal).toBe(2);
    clock.advance(1);
    expect(player.signal).toBe(5);
  });

  it("reduced motion: instant swap without blur or grain", async () => {
    const { player } = await setup(true);
    player.begin("cv", 0, true);
    player.showNext();
    expect(player.shownIndex).toBe(1);
    expect(player.out).toBe(false);
    expect(player.grain).toBe(0);
  });

  it("changes chapter by itself after its duration and stops at the end", async () => {
    const { player, clock } = await setup();
    player.begin("cv", 0, true);
    const first = player.dur;
    expect(first).toBeGreaterThanOrEqual(6000);
    clock.advance(first + 200);
    expect(player.seqIndex).toBe(1);
    for (let i = 0; i < 6; i++) player.showNext();
    expect(player.ended).toBe(true);
    expect(player.auto).toBe(false);
    clock.advance(300);
    expect(player.shownIndex).toBe(player.count);
  });

  it("leave cancels every timer and frame", async () => {
    const { player, clock, rec } = await setup();
    player.begin("cv", 0, true);
    player.showNext();
    player.leave();
    expect(player.open).toBe(false);
    expect(clock.pending).toBe(0);
    expect(rec.calls).toContain("leave");
  });

  it("toggles pause and auto with the noise pause call", async () => {
    const { player, rec } = await setup();
    player.begin("cv", 0, true);
    player.togglePlay();
    expect(player.auto).toBe(false);
    expect(rec.calls).toContain("pause");
    player.togglePlay();
    expect(player.auto).toBe(true);
  });

  it("restart opens the first chapter in auto mode", async () => {
    const { player } = await setup();
    player.begin("cv", 0, false);
    for (let i = 0; i < 6; i++) player.showNext();
    expect(player.ended).toBe(true);
    player.restart();
    expect(player.ended).toBe(false);
    expect(player.seqIndex).toBe(0);
    expect(player.auto).toBe(true);
  });
});

describe("player store: home dial", () => {
  it("sweeps the needle in 520 ms, then opens the show; the burst only for the start", async () => {
    const { player, clock, rec } = await setup();
    player.tuneAndBegin(2, true);
    expect(player.open).toBe(false);
    expect(rec.calls).toEqual(["tune"]);
    clock.advance(500);
    expect(player.open).toBe(false);
    clock.advance(40);
    expect(player.open).toBe(true);
    expect(player.seqIndex).toBe(2);
    expect(player.needle).toBeCloseTo(player.model.stations[2]?.pos ?? -1, 6);
  });

  it("preset: no burst", async () => {
    const { player, clock, rec } = await setup();
    player.tuneAndBegin(1, false);
    clock.advance(600);
    expect(rec.calls).toEqual([]);
    expect(player.open).toBe(true);
    expect(player.auto).toBe(false);
  });

  it("remembers the last station and forgets it on a language change", async () => {
    const { player } = await setup();
    expect(player.lastStation).toBeNull();
    player.begin("cv", 3, false);
    await Promise.resolve();
    expect(player.lastStation).toBe(3);
    useLocaleStore().set("de");
    await Promise.resolve();
    expect(player.lastStation).toBeNull();
  });

  it("keeps the chapter and makes no noise when the data changes", async () => {
    const { player, rec } = await setup();
    player.begin("cv", 3, true);
    useLocaleStore().set("de");
    await Promise.resolve();
    expect(player.seqIndex).toBe(3);
    expect(rec.changes).toEqual([]);
  });

  it("does not open the time travel without episodes", () => {
    setActivePinia(createPinia());
    const player = useRadioPlayerStore();
    player.begin("time", 0, false);
    expect(player.open).toBe(false);
    player.tuneAndBegin(99, false);
    expect(player.open).toBe(false);
  });
});
