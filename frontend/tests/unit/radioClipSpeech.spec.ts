import { beforeEach, describe, expect, it } from "vitest";
import {
  clipUrl,
  createClipSpeech,
  cueOn,
  introKeyOf,
  introUrl,
  type ClipSpeechDeps,
} from "@/radio/audio/clipSpeech";
import type { AudioIntroKey, AudioLang, RadioAudio } from "@/radio/types";

/** Fake audio element: records src and play/pause, events are fired by the test. */
class FakeAudio extends EventTarget {
  src = "";
  preload = "auto";
  /** `src` at every play() call. */
  plays: string[] = [];
  pauses = 0;
  loads = 0;
  /** Next play() result: resolve, reject (blocked autoplay) or throw synchronously. */
  mode: "resolve" | "reject" | "throw" | "undefined" = "resolve";

  play(): Promise<void> | undefined {
    this.plays.push(this.src);
    if (this.mode === "throw") throw new Error("not supported");
    if (this.mode === "undefined") return undefined;
    return this.mode === "reject"
      ? Promise.reject(new DOMException("blocked", "NotAllowedError"))
      : Promise.resolve();
  }

  pause(): void {
    this.pauses += 1;
  }

  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }

  load(): void {
    this.loads += 1;
  }

  fire(type: "ended" | "error"): void {
    this.dispatchEvent(new Event(type));
  }
}

const AUDIO: RadioAudio = {
  show: true,
  timetravel: true,
  langs: ["de", "en"],
  stations: { role: { de: "/a/role-de.mp3", en: "/a/role-en.mp3" }, stack: { de: "" } },
  chapters: { "12": { de: "/a/c12-de.mp3" }, "13": { de: "/a/c13-de.mp3", en: "/a/c13-en.mp3" } },
  intro: { all: { de: "/a/intro-all-de.mp3" }, work: { de: "/a/intro-work-de.mp3" } },
  outro: { de: "/a/outro-de.mp3" },
};

interface Rig {
  deps: Required<Omit<ClipSpeechDeps, "lang">> & Pick<ClipSpeechDeps, "lang">;
  created: FakeAudio[];
  state: {
    audio: RadioAudio | null;
    on: boolean;
    gesture: boolean;
    introKey: AudioIntroKey;
    lang: AudioLang;
  };
}

function rig(withLang = true): Rig {
  const created: FakeAudio[] = [];
  const state: Rig["state"] = {
    audio: AUDIO,
    on: true,
    gesture: true,
    introKey: "all",
    lang: "de",
  };
  const deps = {
    audio: () => state.audio,
    soundOn: () => state.on,
    gesture: () => state.gesture,
    introKey: () => state.introKey,
    lang: withLang ? () => state.lang : undefined,
    createAudio: () => {
      const a = new FakeAudio();
      created.push(a);
      return a as unknown as HTMLAudioElement;
    },
  };
  return { deps, created, state };
}

/** Settles pending promise callbacks (play() rejections, say() resolution). */
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function tracked(p: Promise<void>): { done: boolean } {
  const s = { done: false };
  void p.then(() => {
    s.done = true;
  });
  return s;
}

describe("clipUrl and introUrl", () => {
  it("maps stations, chapters by id string and the outro", () => {
    expect(clipUrl(AUDIO, { kind: "station", id: "role" }, "en", "all")).toBe("/a/role-en.mp3");
    expect(clipUrl(AUDIO, { kind: "station", id: "exp" }, "de", "all")).toBeNull();
    expect(clipUrl(AUDIO, { kind: "station", id: "stack" }, "de", "all")).toBeNull();
    expect(clipUrl(AUDIO, { kind: "episode", id: 12, intro: true }, "de", "work")).toBe(
      "/a/c12-de.mp3",
    );
    expect(clipUrl(AUDIO, { kind: "episode", id: 12, intro: false }, "en", "all")).toBeNull();
    expect(clipUrl(AUDIO, { kind: "outro" }, "de", "all")).toBe("/a/outro-de.mp3");
    expect(clipUrl(AUDIO, { kind: "outro" }, "en", "all")).toBeNull();
  });

  it("takes the intro of the filter, else the intro of all", () => {
    expect(introUrl(AUDIO, "de", "work")).toBe("/a/intro-work-de.mp3");
    expect(introUrl(AUDIO, "de", "hobby")).toBe("/a/intro-all-de.mp3");
    expect(introUrl(AUDIO, "en", "work")).toBeNull();
  });
});

describe("introKeyOf", () => {
  const episodes = [
    { id: 1, lane: "work" as const },
    { id: 2, lane: "work" as const },
    { id: 3, lane: "hobby" as const },
  ];
  const seq = (ids: number[]): { id: number; dur: number; year: number }[] =>
    ids.map((id) => ({ id, dur: 1, year: 2000 }));

  it("is the single lane of a filtered sequence", () => {
    expect(introKeyOf(seq([1, 2]), episodes, ["work", "hobby"])).toBe("work");
  });

  it("is all for several lanes, a one-lane model, an empty or unknown sequence", () => {
    expect(introKeyOf(seq([1, 3]), episodes, ["work", "hobby"])).toBe("all");
    expect(introKeyOf(seq([1, 2]), episodes, ["work"])).toBe("all");
    expect(introKeyOf(seq([]), episodes, ["work", "hobby"])).toBe("all");
    expect(introKeyOf(seq([99]), episodes, ["work", "hobby"])).toBe("all");
  });
});

describe("createClipSpeech without sound", () => {
  let r: Rig;
  beforeEach(() => {
    r = rig();
  });

  it("creates no element without audio, while off, muted, before a gesture or without a clip", async () => {
    const speech = createClipSpeech(r.deps);
    const station = { kind: "station", id: "role" } as const;
    r.state.audio = null;
    await speech.say("x", "de", station);
    r.state.audio = { ...AUDIO, show: false, timetravel: false };
    await speech.say("x", "de", station);
    r.state.audio = AUDIO;
    r.state.on = false;
    await speech.say("x", "de", station);
    r.state.on = true;
    r.state.gesture = false;
    await speech.say("x", "de", station);
    r.state.gesture = true;
    await speech.say("x", "de", { kind: "station", id: "exp" });
    await speech.say("x", "de");
    await speech.say("x", "en", { kind: "episode", id: 12, intro: true });
    speech.stop();
    speech.pause();
    speech.resume();
    expect(r.created).toHaveLength(0);
  });

  it("is active only with audio on, sound on and a clip in the current language", () => {
    const speech = createClipSpeech(r.deps);
    expect(speech.active()).toBe(true);
    r.state.lang = "en";
    expect(speech.active()).toBe(true);
    r.state.audio = { ...AUDIO, stations: {}, chapters: { "12": { de: "/x.mp3" } } };
    expect(speech.active()).toBe(false);
    r.state.lang = "de";
    expect(speech.active()).toBe(true);
    r.state.on = false;
    expect(speech.active()).toBe(false);
    r.state.on = true;
    r.state.audio = { ...AUDIO, show: false, timetravel: false };
    expect(speech.active()).toBe(false);
    r.state.audio = null;
    expect(speech.active()).toBe(false);
    r.state.audio = {
      show: true,
      timetravel: true,
      langs: [],
      stations: {},
      chapters: {},
      intro: {},
      outro: {},
    };
    expect(speech.active()).toBe(false);
  });

  it("speaks stations only with show and episodes, intro, outro only with time travel", async () => {
    const station = { kind: "station", id: "role" } as const;
    const episode = { kind: "episode", id: 12, intro: true } as const;
    const outro = { kind: "outro" } as const;
    expect(cueOn({ ...AUDIO, timetravel: false }, station)).toBe(true);
    expect(cueOn({ ...AUDIO, timetravel: false }, episode)).toBe(false);
    expect(cueOn({ ...AUDIO, show: false }, station)).toBe(false);
    expect(cueOn({ ...AUDIO, show: false }, outro)).toBe(true);

    const speech = createClipSpeech(r.deps);
    r.state.audio = { ...AUDIO, timetravel: false };
    await speech.say("x", "de", episode);
    await speech.say("x", "de", outro);
    expect(r.created).toHaveLength(0);
    r.state.audio = { ...AUDIO, show: false };
    await speech.say("x", "de", station);
    expect(r.created).toHaveLength(0);
    void speech.say("x", "de", outro);
    expect((r.created[0] as FakeAudio).plays).toEqual(["/a/outro-de.mp3"]);
    speech.stop();
  });

  it("is active only with a clip in a switched-on part", () => {
    const speech = createClipSpeech(r.deps);
    r.state.audio = { ...AUDIO, show: false, timetravel: false };
    expect(speech.active()).toBe(false);
    r.state.audio = { ...AUDIO, timetravel: false, stations: {} };
    expect(speech.active()).toBe(false);
    r.state.audio = { ...AUDIO, timetravel: false };
    expect(speech.active()).toBe(true);
    r.state.audio = { ...AUDIO, show: false, chapters: {}, intro: {}, outro: {} };
    expect(speech.active()).toBe(false);
    r.state.audio = { ...AUDIO, show: false };
    expect(speech.active()).toBe(true);
  });

  it("counts a clip in any language when no language is given", () => {
    const r2 = rig(false);
    const speech = createClipSpeech(r2.deps);
    r2.state.audio = {
      show: true,
      timetravel: true,
      langs: ["en"],
      stations: { role: { de: "" } },
      chapters: {},
      intro: {},
      outro: { en: "/o.mp3" },
    };
    expect(speech.active()).toBe(true);
    r2.state.audio = { ...r2.state.audio, outro: {} };
    expect(speech.active()).toBe(false);
  });
});

describe("createClipSpeech playing", () => {
  let r: Rig;
  beforeEach(() => {
    r = rig();
  });

  it("plays a station clip through one lazy element and resolves on ended", async () => {
    const speech = createClipSpeech(r.deps);
    const s = tracked(speech.say("line", "en", { kind: "station", id: "role" }));
    expect(r.created).toHaveLength(1);
    const a = r.created[0] as FakeAudio;
    expect(a.preload).toBe("none");
    expect(a.plays).toEqual(["/a/role-en.mp3"]);
    await flush();
    expect(s.done).toBe(false);
    a.fire("ended");
    await flush();
    expect(s.done).toBe(true);
  });

  it("reuses the element for the next say", async () => {
    const speech = createClipSpeech(r.deps);
    const first = speech.say("", "de", { kind: "outro" });
    const a = r.created[0] as FakeAudio;
    a.fire("ended");
    await first;
    const second = tracked(speech.say("", "de", { kind: "station", id: "role" }));
    expect(r.created).toHaveLength(1);
    expect(a.plays).toEqual(["/a/outro-de.mp3", "/a/role-de.mp3"]);
    a.fire("error");
    await flush();
    expect(second.done).toBe(true);
  });

  it("plays the intro of the filter before the first episode", async () => {
    r.state.introKey = "work";
    const speech = createClipSpeech(r.deps);
    const s = tracked(speech.say("", "de", { kind: "episode", id: 12, intro: true }));
    const a = r.created[0] as FakeAudio;
    expect(a.plays).toEqual(["/a/intro-work-de.mp3"]);
    a.fire("ended");
    expect(a.plays).toEqual(["/a/intro-work-de.mp3", "/a/c12-de.mp3"]);
    await flush();
    expect(s.done).toBe(false);
    a.fire("ended");
    await flush();
    expect(s.done).toBe(true);
  });

  it("plays only the intro when the episode has no clip, and none without intro flag", async () => {
    const speech = createClipSpeech(r.deps);
    const s = tracked(speech.say("", "de", { kind: "episode", id: 77, intro: true }));
    const a = r.created[0] as FakeAudio;
    expect(a.plays).toEqual(["/a/intro-all-de.mp3"]);
    a.fire("ended");
    await flush();
    expect(s.done).toBe(true);
    void speech.say("", "de", { kind: "episode", id: 13, intro: false });
    expect(a.plays).toEqual(["/a/intro-all-de.mp3", "/a/c13-de.mp3"]);
  });

  it("resolves when play() is rejected, throws or returns nothing and the clip errors", async () => {
    const speech = createClipSpeech(r.deps);
    const first = speech.say("", "de", { kind: "outro" });
    const a = r.created[0] as FakeAudio;
    a.mode = "reject";
    const s = tracked(speech.say("", "de", { kind: "station", id: "role" }));
    await first;
    await flush();
    expect(s.done).toBe(true);
    a.mode = "throw";
    await speech.say("", "de", { kind: "outro" });
    a.mode = "undefined";
    const t = tracked(speech.say("", "de", { kind: "outro" }));
    await flush();
    expect(t.done).toBe(false);
    a.fire("error");
    await flush();
    expect(t.done).toBe(true);
  });

  it("a new say ends the previous one first", async () => {
    const speech = createClipSpeech(r.deps);
    const first = tracked(speech.say("", "de", { kind: "outro" }));
    const a = r.created[0] as FakeAudio;
    void speech.say("", "de", { kind: "station", id: "role" });
    await flush();
    expect(first.done).toBe(true);
    expect(a.pauses).toBe(1);
    expect(a.plays).toEqual(["/a/outro-de.mp3", "/a/role-de.mp3"]);
  });

  it("stop() halts, clears src and resolves; late events and rejections are ignored", async () => {
    const speech = createClipSpeech(r.deps);
    const a0 = new FakeAudio();
    let reject: (e: Error) => void = () => undefined;
    r.deps.createAudio = () => {
      r.created.push(a0);
      return a0 as unknown as HTMLAudioElement;
    };
    a0.play = function play(this: FakeAudio): Promise<void> {
      this.plays.push(this.src);
      return new Promise((_res, rej) => {
        reject = rej;
      });
    };
    const s = tracked(speech.say("", "de", { kind: "episode", id: 13, intro: true }));
    speech.stop();
    await flush();
    expect(s.done).toBe(true);
    expect(a0.src).toBe("");
    expect(a0.pauses).toBe(1);
    expect(a0.loads).toBe(1);
    reject(new Error("aborted"));
    a0.fire("ended");
    await flush();
    expect(a0.plays).toEqual(["/a/intro-all-de.mp3"]);
  });

  it("pause() and resume() act on the element of the running say", async () => {
    const speech = createClipSpeech(r.deps);
    const s = tracked(speech.say("", "de", { kind: "episode", id: 12, intro: true }));
    const a = r.created[0] as FakeAudio;
    speech.resume();
    expect(a.plays).toHaveLength(1);
    speech.pause();
    expect(a.pauses).toBe(1);
    // The intro ends while paused (it was nearly done): the episode waits for resume.
    a.fire("ended");
    expect(a.src).toBe("/a/c12-de.mp3");
    expect(a.plays).toHaveLength(1);
    speech.resume();
    expect(a.plays).toEqual(["/a/intro-all-de.mp3", "/a/c12-de.mp3"]);
    a.fire("ended");
    await flush();
    expect(s.done).toBe(true);
    speech.pause();
    speech.resume();
    expect(a.pauses).toBe(1);
    expect(a.plays).toHaveLength(2);
  });

  it("a rejection caused by the own pause keeps the say open", async () => {
    const speech = createClipSpeech(r.deps);
    const first = speech.say("", "de", { kind: "outro" });
    const a = r.created[0] as FakeAudio;
    a.fire("ended");
    await first;
    a.mode = "reject";
    const s = tracked(speech.say("", "de", { kind: "station", id: "role" }));
    speech.pause();
    await flush();
    expect(s.done).toBe(false);
    a.mode = "resolve";
    speech.resume();
    a.fire("ended");
    await flush();
    expect(s.done).toBe(true);
  });

  it("uses new Audio() by default", () => {
    const created: unknown[] = [];
    class StubAudio extends FakeAudio {
      constructor() {
        super();
        created.push(this);
      }
    }
    const original = globalThis.Audio;
    globalThis.Audio = StubAudio as unknown as typeof Audio;
    try {
      const speech = createClipSpeech({ ...r.deps, createAudio: undefined });
      void speech.say("", "de", { kind: "outro" });
      expect(created).toHaveLength(1);
    } finally {
      globalThis.Audio = original;
    }
  });
});
