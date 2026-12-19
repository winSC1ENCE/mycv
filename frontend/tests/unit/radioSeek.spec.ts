import { describe, expect, it, vi } from "vitest";
import { createClipSpeech, showDurationMs, type ClipSpeechDeps } from "@/radio/audio/clipSpeech";
import { FakeClock } from "@/radio/core/clock";
import { createController } from "@/radio/core/controller";
import {
  initialState,
  reduce,
  type PlayerEvent,
  type PlayerState,
  type SeqItem,
} from "@/radio/core/machine";
import type { SpeechCue, SpeechPort } from "@/radio/player/ports";
import type { AudioIntroKey, RadioAudio } from "@/radio/types";

/** Fake audio element with a settable position and length. */
class FakeAudio extends EventTarget {
  src = "";
  preload = "auto";
  currentTime = 0;
  duration = Number.NaN;
  plays: string[] = [];
  play(): Promise<void> {
    this.plays.push(this.src);
    return Promise.resolve();
  }
  pause(): void {}
  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }
  load(): void {}
  fire(type: "ended" | "error"): void {
    this.dispatchEvent(new Event(type));
  }
}

const AUDIO: RadioAudio = {
  show: true,
  timetravel: true,
  langs: ["de", "en"],
  stations: { role: { de: "/a/role.mp3" }, stack: { de: "/a/stack.mp3" } },
  chapters: { "12": { de: "/a/c12.mp3" } },
  intro: { all: { de: "/a/intro.mp3" } },
  outro: { de: "/a/outro.mp3" },
  durations: { "/a/role.mp3": 20000, "/a/intro.mp3": 4000, "/a/c12.mp3": 10000 },
};

function rig(audio: RadioAudio | null = AUDIO) {
  const created: FakeAudio[] = [];
  const state = { audio, on: true, gesture: true, introKey: "all" as AudioIntroKey };
  const deps: ClipSpeechDeps = {
    audio: () => state.audio,
    soundOn: () => state.on,
    gesture: () => state.gesture,
    introKey: () => state.introKey,
    lang: () => "de",
    createAudio: () => {
      const a = new FakeAudio();
      created.push(a);
      return a as unknown as HTMLAudioElement;
    },
  };
  return { speech: createClipSpeech(deps), created, state };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("clip speech: lengths, position and seek", () => {
  it("clipMs sums the clips of a cue and is null when silent or unknown", () => {
    const { speech, state } = rig();
    expect(speech.clipMs({ kind: "station", id: "role" }, "de")).toBe(20000);
    expect(speech.clipMs({ kind: "episode", id: 12, intro: true }, "de")).toBe(14000);
    expect(speech.clipMs({ kind: "episode", id: 12, intro: false }, "de")).toBe(10000);
    expect(speech.clipMs({ kind: "station", id: "stack" }, "de")).toBeNull(); // length unknown
    expect(speech.clipMs({ kind: "station", id: "exp" }, "de")).toBeNull(); // no clip
    expect(speech.clipMs({ kind: "station", id: "role" }, "en")).toBeNull();
    state.on = false;
    expect(speech.clipMs({ kind: "station", id: "role" }, "de")).toBeNull();
    state.on = true;
    state.gesture = false;
    expect(speech.clipMs({ kind: "station", id: "role" }, "de")).toBeNull();
    state.gesture = true;
    state.audio = { ...AUDIO, durations: undefined };
    expect(speech.clipMs({ kind: "station", id: "role" }, "de")).toBeNull();
    state.audio = { ...AUDIO, durations: { "/a/role.mp3": 0 } };
    expect(speech.clipMs({ kind: "station", id: "role" }, "de")).toBeNull();
  });

  it("position covers intro and episode; the loaded element's length wins", async () => {
    const { speech, created } = rig();
    expect(speech.position()).toBeNull();
    expect(speech.seek(1000)).toBe(false);
    void speech.say("", "de", { kind: "episode", id: 12, intro: true });
    const a = created[0] as FakeAudio;
    a.currentTime = 1;
    expect(speech.position()).toEqual({ ms: 1000, total: 14000 });
    a.duration = 5; // the intro is really 5 s long
    expect(speech.position()).toEqual({ ms: 1000, total: 15000 });
    a.fire("ended");
    a.duration = Number.NaN;
    a.currentTime = 2;
    expect(a.src).toBe("/a/c12.mp3");
    expect(speech.position()).toEqual({ ms: 6000, total: 14000 });
    await flush();
  });

  it("position is null without known lengths and capped at the total", () => {
    const { speech, created, state } = rig();
    state.audio = { ...AUDIO, durations: {} };
    void speech.say("", "de", { kind: "station", id: "role" });
    expect(speech.position()).toBeNull();
    state.audio = AUDIO;
    (created[0] as FakeAudio).currentTime = 99;
    expect(speech.position()).toEqual({ ms: 20000, total: 20000 });
  });

  it("seek moves inside the clip or loads the other clip at the offset", () => {
    const { speech, created } = rig();
    void speech.say("", "de", { kind: "episode", id: 12, intro: true });
    const a = created[0] as FakeAudio;
    expect(speech.seek(2500)).toBe(true);
    expect(a.src).toBe("/a/intro.mp3");
    expect(a.currentTime).toBe(2.5);
    expect(speech.seek(7000)).toBe(true);
    expect(a.src).toBe("/a/c12.mp3");
    expect(a.currentTime).toBe(3);
    expect(a.plays.at(-1)).toBe("/a/c12.mp3");
    expect(speech.seek(99999)).toBe(true); // past the end: end of the last clip
    expect(a.currentTime).toBe(10);
    expect(speech.seek(-5)).toBe(true);
    expect(a.src).toBe("/a/intro.mp3");
    expect(a.currentTime).toBe(0);
  });

  it("seek while paused moves without playing; resume plays from there", () => {
    const { speech, created } = rig();
    void speech.say("", "de", { kind: "episode", id: 12, intro: true });
    const a = created[0] as FakeAudio;
    speech.pause();
    const plays = a.plays.length;
    speech.seek(8000);
    expect(a.src).toBe("/a/c12.mp3");
    expect(a.currentTime).toBe(4);
    expect(a.plays.length).toBe(plays);
    speech.resume();
    expect(a.plays.at(-1)).toBe("/a/c12.mp3");
  });

  it("say starts at an offset", () => {
    const { speech, created } = rig();
    void speech.say("", "de", { kind: "episode", id: 12, intro: true }, 5000);
    const a = created[0] as FakeAudio;
    expect(a.src).toBe("/a/c12.mp3");
    expect(a.currentTime).toBe(1);
    void speech.say("", "de", { kind: "station", id: "role" }, 0);
    expect(a.src).toBe("/a/role.mp3");
  });
});

// ---------------------------------------------------------------- machine

const SEQ: SeqItem[] = [
  { id: 1, dur: 6000, year: 0 },
  { id: 2, dur: 8000, year: 0 },
];

function opened(over: Partial<PlayerState> = {}): PlayerState {
  const { state } = reduce(initialState(), {
    type: "OPEN",
    mode: "cv",
    seq: SEQ,
    index: 0,
    auto: true,
    reduce: true,
    y0: 1990,
    nowYear: 2025,
    speech: true,
  });
  return { ...state, ...over };
}

describe("machine: seek and clip time", () => {
  it("a playing clip drives elapsed and dur", () => {
    const s = opened({ spoken: true, audioDone: false });
    const { state } = reduce(s, { type: "TICK", dt: 16, speech: { ms: 3000, total: 21000 } });
    expect([state.elapsed, state.dur]).toEqual([3000, 21000]);
    // Once the clip is done the frame time takes over.
    const after = reduce({ ...state, audioDone: true }, { type: "TICK", dt: 16, speech: null });
    expect(after.state.elapsed).toBe(3016);
  });

  it("SEEK clamps and moves a running clip along", () => {
    const s = opened({ spoken: true, audioDone: false, dur: 10000 });
    const r = reduce(s, { type: "SEEK", ms: 12000 });
    expect(r.state.elapsed).toBe(10000);
    expect(r.effects).toEqual([{ type: "speechSeek", ms: 10000 }]);
    expect(reduce(s, { type: "SEEK", ms: -1 }).state.elapsed).toBe(0);
  });

  it("SEEK after the clip ended speaks again (auto) or on play (paused)", () => {
    const s = opened({ spoken: true, audioDone: true, dur: 10000, elapsed: 9000 });
    const auto = reduce(s, { type: "SEEK", ms: 2000 });
    expect(auto.state.audioDone).toBe(false);
    expect(auto.effects).toEqual([
      { type: "speechSay", index: 0, token: s.token, quiet: true, at: 2000 },
    ]);
    const paused = reduce({ ...s, auto: false }, { type: "SEEK", ms: 2000 });
    expect(paused.state.spoken).toBe(false);
    expect(paused.effects).toEqual([]);
    const play = reduce(paused.state, { type: "TOGGLE_PLAY" });
    expect(play.effects).toContainEqual({
      type: "speechSay",
      index: 0,
      token: s.token,
      quiet: true,
      at: 2000,
    });
    // At the very end there is nothing left to say.
    expect(reduce(s, { type: "SEEK", ms: 10000 }).effects).toEqual([]);
  });

  it("SEEK without speech only moves the time; ignored when closed, at the end or warping", () => {
    const s = opened({ speech: false, spoken: true, audioDone: true });
    const r = reduce(s, { type: "SEEK", ms: 3000 });
    expect([r.state.elapsed, r.effects]).toEqual([3000, []]);
    for (const over of [{ open: false }, { index: 2 }, { warp: 1 as const }]) {
      const before = opened(over);
      expect(reduce(before, { type: "SEEK", ms: 1000 }).state).toBe(before);
    }
  });

  it("SPEECH_ACTIVE_CHANGED takes the new durations unless a clip is speaking", () => {
    const seq = SEQ.map((i) => ({ ...i, base: i.dur, dur: i.dur + 1000 }));
    const quiet = reduce(opened({ spoken: false, audioDone: true }), {
      type: "SPEECH_ACTIVE_CHANGED",
      speech: true,
      seq,
    });
    expect([quiet.state.dur, quiet.state.seq]).toEqual([7000, seq]);
    const speaking = opened({ spoken: true, audioDone: false, dur: 4321 });
    const r = reduce(speaking, { type: "SPEECH_ACTIVE_CHANGED", speech: true, seq });
    expect(r.state.dur).toBe(4321);
    const shorter = reduce(opened(), { type: "SPEECH_ACTIVE_CHANGED", speech: false, seq: [] });
    expect(shorter.state.seq).toEqual(SEQ);
    const ended = reduce(opened({ index: 2 }), {
      type: "SPEECH_ACTIVE_CHANGED",
      speech: true,
      seq,
    });
    expect(ended.state.dur).toBe(6000);
  });
});

// ---------------------------------------------------------------- controller

function controllerRig(withClips = true) {
  const clock = new FakeClock();
  const speech: SpeechPort & { [k: string]: unknown } = {
    say: vi.fn(() => new Promise<void>(() => undefined)),
    stop: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    ...(withClips
      ? {
          clipMs: vi.fn((cue: SpeechCue) =>
            cue.kind === "station" && (cue.id as unknown) === 1 ? 20000 : null,
          ),
          position: vi.fn(() => ({ ms: 1500, total: 20000 })),
          seek: vi.fn(() => true),
        }
      : {}),
  };
  const fx = {
    onTune: vi.fn(),
    onChapterChange: vi.fn(),
    warpStart: vi.fn(),
    warpStop: vi.fn(),
    pause: vi.fn(),
    leave: vi.fn(),
    sigDip: vi.fn(),
  };
  const ctl = createController({ clock, fx, speech, lang: () => "de" });
  const open = (mode: "cv" | "time", auto = true): void =>
    ctl.dispatch({
      type: "OPEN",
      mode,
      seq: SEQ,
      index: 0,
      auto,
      reduce: true,
      y0: 1990,
      nowYear: 2025,
      speech: true,
    });
  return { clock, speech, ctl, open };
}

describe("controller: clip durations, position and seek", () => {
  it("gives a chapter with a clip the clip length and keeps the text length as base", () => {
    const { ctl, open, speech } = controllerRig();
    open("cv");
    expect(ctl.state.seq).toEqual([
      { id: 1, dur: 20000, base: 6000, year: 0 },
      { id: 2, dur: 8000, base: 8000, year: 0 },
    ]);
    expect(ctl.state.dur).toBe(20000);
    expect(speech.clipMs).toHaveBeenCalledWith({ kind: "station", id: 1 }, "de");
    // Sound off: the next SPEECH_ACTIVE_CHANGED brings the text lengths back.
    (speech.clipMs as ReturnType<typeof vi.fn>).mockReturnValue(null);
    ctl.dispatch({ type: "SPEECH_ACTIVE_CHANGED", speech: false });
    expect(ctl.state.seq.map((i) => i.dur)).toEqual([6000, 8000]);
  });

  it("counts the pending intro into the starting episode; filter and data changes too", () => {
    const { ctl, open, speech } = controllerRig();
    const clipMs = speech.clipMs as ReturnType<typeof vi.fn>;
    open("time", false);
    expect(clipMs).toHaveBeenCalledWith({ kind: "episode", id: 1, intro: true }, "de");
    expect(clipMs).toHaveBeenCalledWith({ kind: "episode", id: 2, intro: false }, "de");
    clipMs.mockClear();
    ctl.dispatch({ type: "FILTER_CHANGED", seq: [SEQ[1] as SeqItem], index: 0 });
    expect(clipMs).toHaveBeenCalledWith({ kind: "episode", id: 2, intro: true }, "de");
    clipMs.mockClear();
    ctl.dispatch({ type: "DATA_CHANGED", seq: SEQ });
    expect(clipMs).toHaveBeenCalledWith({ kind: "episode", id: 1, intro: true }, "de");
    expect(ctl.state.seq.every((i) => i.base !== undefined)).toBe(true);
  });

  it("drops the intro from the durations once it has been spoken", () => {
    const { ctl, open, speech } = controllerRig();
    const clipMs = speech.clipMs as ReturnType<typeof vi.fn>;
    open("time");
    clipMs.mockClear();
    ctl.dispatch({ type: "SPEECH_ACTIVE_CHANGED", speech: true });
    expect(clipMs).toHaveBeenCalledWith({ kind: "episode", id: 1, intro: false }, "de");
    expect(clipMs).not.toHaveBeenCalledWith(expect.objectContaining({ intro: true }), "de");
  });

  it("feeds the clip position into TICK and runs seek and say with an offset", () => {
    const { clock, ctl, open, speech } = controllerRig();
    open("cv");
    clock.advance(50);
    expect(speech.position).toHaveBeenCalled();
    expect(ctl.state.elapsed).toBe(1500);
    ctl.dispatch({ type: "SEEK", ms: 4000 });
    expect(speech.seek).toHaveBeenCalledWith(4000);
    ctl.dispatch({ type: "SPEECH_DONE", token: ctl.state.token });
    ctl.dispatch({ type: "SEEK", ms: 3000 });
    expect(speech.say).toHaveBeenLastCalledWith("", "de", { kind: "station", id: 1 }, 3000);
  });

  it("a port without clip lengths leaves the sequence alone", () => {
    const { ctl, open } = controllerRig(false);
    open("cv");
    expect(ctl.state.seq).toEqual(SEQ);
    ctl.dispatch({ type: "SPEECH_ACTIVE_CHANGED", speech: true });
    expect(ctl.state.seq).toEqual(SEQ);
    ctl.dispatch({ type: "SEEK", ms: 1000 }); // no seek member: nothing breaks
  });
});

describe("home: expected length of the show", () => {
  const stations = [
    { id: "role" as const, dur: 9000 },
    { id: "stack" as const, dur: 8000 },
  ];

  it("uses the clip length where the show would speak, else the text duration", () => {
    expect(showDurationMs(stations, AUDIO, "de", true)).toBe(20000 + 8000);
  });

  it("falls back to the text duration when the show switch or the sound is off", () => {
    expect(showDurationMs(stations, { ...AUDIO, show: false }, "de", true)).toBe(17000);
    expect(showDurationMs(stations, AUDIO, "de", false)).toBe(17000);
    expect(showDurationMs(stations, null, "de", true)).toBe(17000);
  });

  it("ignores clips without a known length and languages without a clip", () => {
    expect(showDurationMs(stations, { ...AUDIO, durations: undefined }, "de", true)).toBe(17000);
    expect(
      showDurationMs(stations, { ...AUDIO, durations: { "/a/role.mp3": 0 } }, "de", true),
    ).toBe(17000);
    expect(showDurationMs(stations, AUDIO, "en", true)).toBe(17000);
  });
});
