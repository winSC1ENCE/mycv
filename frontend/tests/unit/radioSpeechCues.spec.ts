import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import poc from "@/radio/fixtures/poc-chapters.json";
import { FakeClock } from "@/radio/core/clock";
import { createController, type PlayerController } from "@/radio/core/controller";
import {
  initialState,
  reduce,
  type Effect,
  type PlayerEvent,
  type SeqItem,
} from "@/radio/core/machine";
import { noopFx, noopSpeech, type SpeechCue, type SpeechPort } from "@/radio/player/ports";
import type { RadioAudio } from "@/radio/types";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({ fetchCv: () => fetchCvMock() }));

import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioPlayerStore } from "@/radio/stores/player";
import { useRadioSoundStore } from "@/radio/stores/sound";

const SEQ: SeqItem[] = [
  { id: 1, dur: 6000, year: 1990 },
  { id: 2, dur: 6000, year: 2000 },
];
const STATIONS: SeqItem[] = [
  { id: "role", dur: 6000, year: 0 },
  { id: "stack", dur: 6000, year: 0 },
];

const openEvent = (over: Partial<Extract<PlayerEvent, { type: "OPEN" }>> = {}): PlayerEvent => ({
  type: "OPEN",
  mode: "time",
  seq: SEQ,
  index: 0,
  auto: true,
  reduce: true,
  y0: 1982,
  nowYear: 2026,
  ...over,
});

const AUDIO: RadioAudio = {
  show: true,
  timetravel: true,
  langs: ["de", "en"],
  stations: { role: { en: "/a/role-en.mp3" } },
  chapters: {},
  intro: {},
  outro: {},
};

describe("machine: speechOutro", () => {
  const atEnd = (over: Partial<Extract<PlayerEvent, { type: "OPEN" }>>): Effect["type"][] => {
    const s = reduce(initialState(), openEvent({ index: 1, ...over })).state;
    return reduce(s, { type: "NEXT" }).effects.map((e) => e.type);
  };

  it("follows speechStop at the end of an automatic time travel with speech", () => {
    const types = atEnd({ speech: true });
    const stop = types.indexOf("speechStop");
    expect(stop).toBeGreaterThanOrEqual(0);
    expect(types[stop + 1]).toBe("speechOutro");
    expect(types.at(-1)).toBe("render");
  });

  it("is missing without speech, in manual mode and in the show", () => {
    expect(atEnd({ speech: false })).not.toContain("speechOutro");
    expect(atEnd({ speech: true, auto: false })).not.toContain("speechOutro");
    expect(atEnd({ speech: true, mode: "cv", seq: STATIONS })).not.toContain("speechOutro");
  });
});

interface Rig {
  ctl: PlayerController;
  says: { line: string; lang: string; cue: SpeechCue | undefined }[];
  resolvers: (() => void)[];
}

function rig(): Rig {
  const says: Rig["says"] = [];
  const resolvers: (() => void)[] = [];
  const speech: SpeechPort = {
    ...noopSpeech,
    say: (line, lang, cue) => {
      says.push({ line, lang, cue });
      return new Promise<void>((r) => resolvers.push(r));
    },
  };
  const ctl = createController({
    clock: new FakeClock(),
    fx: noopFx,
    speech,
    lineAt: (i) => `line ${i}`,
    lang: () => "en",
  });
  return { ctl, says, resolvers };
}

describe("controller: speech cues", () => {
  let r: Rig;
  beforeEach(() => {
    r = rig();
  });

  it("speaks stations in the show", () => {
    r.ctl.dispatch(openEvent({ mode: "cv", seq: STATIONS }));
    r.ctl.dispatch({ type: "NEXT" });
    expect(r.says.map((s) => s.cue)).toEqual([
      { kind: "station", id: "role" },
      { kind: "station", id: "stack" },
    ]);
    expect(r.says[0]?.line).toBe("line 0");
    expect(r.says[0]?.lang).toBe("en");
  });

  it("marks only the first episode after OPEN with the intro", () => {
    r.ctl.dispatch(openEvent());
    r.ctl.dispatch({ type: "NEXT" });
    expect(r.says.map((s) => s.cue)).toEqual([
      { kind: "episode", id: 1, intro: true },
      { kind: "episode", id: 2, intro: false },
    ]);
    r.ctl.dispatch(openEvent());
    expect(r.says[2]?.cue).toEqual({ kind: "episode", id: 1, intro: true });
  });

  it("keeps the intro for the first spoken episode when opened in manual mode", () => {
    r.ctl.dispatch(openEvent({ auto: false }));
    expect(r.says).toHaveLength(0);
    r.ctl.dispatch({ type: "TOGGLE_PLAY" });
    expect(r.says[0]?.cue).toEqual({ kind: "episode", id: 1, intro: true });
  });

  it("speaks the intro again after a filter change", () => {
    r.ctl.dispatch(openEvent());
    r.ctl.dispatch({ type: "FILTER_CHANGED", seq: [SEQ[1] as SeqItem], index: 0 });
    expect(r.says[1]?.cue).toEqual({ kind: "episode", id: 2, intro: true });
    r.ctl.dispatch({ type: "LEAVE" });
    r.ctl.dispatch(openEvent({ mode: "cv", seq: STATIONS, auto: false }));
    r.ctl.dispatch({ type: "FILTER_CHANGED", seq: STATIONS, index: 0 });
    r.ctl.dispatch({ type: "TOGGLE_PLAY" });
    r.ctl.dispatch({ type: "LEAVE" });
    r.ctl.dispatch({ type: "FILTER_CHANGED", seq: SEQ, index: 0 });
    expect(r.says.slice(2).map((s) => s.cue)).toEqual([{ kind: "station", id: "role" }]);
  });

  it("has no cue for an index outside the sequence", () => {
    r.ctl.dispatch(openEvent({ seq: [], auto: false }));
    r.ctl.dispatch({ type: "PICK_END" });
    expect(r.says).toHaveLength(0);
  });

  it("speaks the outro at the end without SPEECH_DONE", async () => {
    r.ctl.dispatch(openEvent({ speech: true, index: 1 }));
    r.ctl.dispatch({ type: "NEXT" });
    expect(r.ctl.state.ended).toBe(true);
    expect(r.says.at(-1)).toEqual({ line: "", lang: "en", cue: { kind: "outro" } });
    const token = r.ctl.state.token;
    r.resolvers.at(-1)?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.ctl.state.token).toBe(token);
    expect(r.ctl.state.ended).toBe(true);
  });
});

function body(audio: RadioAudio | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {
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
  if (audio !== undefined) out.audio = audio;
  return out;
}

describe("stores: audio block and speech flag", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      () =>
        ({
          matches: false,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    setActivePinia(createPinia());
    fetchCvMock.mockReset();
  });

  it("maps the audio block, null without field, and refreshes it with the media reload", async () => {
    const chapters = useRadioChaptersStore();
    fetchCvMock.mockResolvedValueOnce(body(undefined));
    await chapters.load();
    expect(chapters.audio).toBeNull();
    fetchCvMock.mockResolvedValueOnce(body(AUDIO));
    await chapters.load();
    expect(chapters.audio).toEqual(AUDIO);
    const fresh = { ...AUDIO, chapters: { "1": { de: "/a/c1.mp3?sig=new" } } };
    fetchCvMock.mockResolvedValueOnce(body(fresh));
    await chapters.reloadForMedia();
    expect(chapters.audio).toEqual(fresh);
    fetchCvMock.mockResolvedValueOnce(body(null));
    await chapters.load();
    expect(chapters.audio).toBeNull();
  });

  it("opens with speech when the port is active, else without", async () => {
    fetchCvMock.mockResolvedValue(body(null));
    await useRadioChaptersStore().load();
    const player = useRadioPlayerStore();
    player.configure({ clock: new FakeClock(), fx: noopFx });
    player.begin("cv", 0, false);
    expect(player.state.speech).toBe(false);
    let active = true;
    player.configure({ speech: { ...noopSpeech, active: () => active } });
    player.begin("time", 0, false);
    expect(player.state.speech).toBe(true);
    active = false;
    player.begin("time", 0, false);
    expect(player.state.speech).toBe(false);
    active = true;
    player.tuneAndBegin(1, false);
    player.dispatch({ type: "TUNE_FRAME", now: 1e9, token: player.state.tuneToken });
    expect(player.state.open).toBe(true);
    expect(player.state.speech).toBe(true);
  });

  it("waits for the clip after the sound is switched on in an open player", async () => {
    fetchCvMock.mockResolvedValue(body(AUDIO));
    await useRadioChaptersStore().load();
    const sound = useRadioSoundStore();
    sound.setOn(false);
    const resolvers: (() => void)[] = [];
    // Like the clip port: muted it resolves at once, with sound it plays until the clip ends.
    const speech: SpeechPort = {
      ...noopSpeech,
      say: () =>
        sound.on ? new Promise<void>((r) => resolvers.push(r)) : Promise.resolve(undefined),
      active: () => sound.on,
    };
    const player = useRadioPlayerStore();
    player.configure({ clock: new FakeClock(), fx: noopFx, speech });
    player.begin("cv", 0, true);
    expect(player.state.speech).toBe(false);
    sound.setOn(true);
    await nextTick();
    expect(player.state.speech).toBe(true);

    /** Ticks until the chapter changes; returns the number of ticks (cap 1000). */
    const tickUntilNext = (): number => {
      const start = player.state.index;
      let n = 0;
      while (player.state.index === start && n < 1000) {
        player.dispatch({ type: "TICK", dt: 100 });
        n += 1;
      }
      return n;
    };
    // The chapter spoken while muted moves on after its visual duration.
    await Promise.resolve();
    expect(tickUntilNext()).toBeLessThan(1000);
    expect(player.state.index).toBe(1);
    expect(player.state.audioDone).toBe(false);
    // Now the clip plays: no hand-over before SPEECH_DONE, however long the visual is over.
    expect(tickUntilNext()).toBe(1000);
    expect(player.state.index).toBe(1);
    resolvers.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(player.state.audioDone).toBe(true);
    player.dispatch({ type: "TICK", dt: 100 });
    expect(player.state.index).toBe(2);

    // Switched off again: the next chapters no longer wait.
    sound.setOn(false);
    await nextTick();
    expect(player.state.speech).toBe(false);
    player.leave();
    sound.setOn(true);
    await nextTick();
    expect(player.state.speech).toBe(false);
  });
});

describe("machine: SPEECH_ACTIVE_CHANGED", () => {
  it("sets the speech flag; the next say waits, the running one is untouched", () => {
    let s = reduce(initialState(), openEvent({ auto: true, speech: false })).state;
    expect(s.audioDone).toBe(true);
    s = reduce(s, { type: "SPEECH_ACTIVE_CHANGED", speech: true }).state;
    expect(s.speech).toBe(true);
    expect(s.audioDone).toBe(true);
    s = reduce(s, { type: "NEXT" }).state;
    expect(s.audioDone).toBe(false);
    s = reduce(s, { type: "SPEECH_ACTIVE_CHANGED", speech: false }).state;
    expect(s.speech).toBe(false);
    expect(s.audioDone).toBe(false);
  });
});
