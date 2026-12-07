import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "@/radio/core/clock";
import { createController, type PlayerController } from "@/radio/core/controller";
import { durOf } from "@/radio/core/duration";
import {
  DIP_MS,
  SWAP_MS,
  TUNE_MS,
  initialState,
  reduce,
  type PlayerEvent,
  type SeqItem,
} from "@/radio/core/machine";
import type { FxPort, SpeechPort } from "@/radio/player/ports";

const SEQ: SeqItem[] = [
  { id: 1, dur: 6000, year: 1990 },
  { id: 2, dur: 6000, year: 2000 },
  { id: 3, dur: 7000, year: 2010 },
];

interface Rig {
  clock: FakeClock;
  fx: { [K in keyof FxPort]: ReturnType<typeof vi.fn> };
  speech: { [K in keyof SpeechPort]: ReturnType<typeof vi.fn> };
  render: ReturnType<typeof vi.fn>;
  flip: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
  ctl: PlayerController;
}

function rig(speechImpl?: () => Promise<void>): Rig {
  const clock = new FakeClock();
  const fx = {
    onTune: vi.fn(),
    onChapterChange: vi.fn(),
    warpStart: vi.fn(),
    warpStop: vi.fn(),
    pause: vi.fn(),
    leave: vi.fn(),
    sigDip: vi.fn(),
  };
  const speech = {
    say: vi.fn(speechImpl ?? (() => Promise.resolve())),
    stop: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
  const render = vi.fn();
  const flip = vi.fn();
  const focus = vi.fn();
  const ctl = createController({
    clock,
    fx,
    speech,
    onRender: render,
    onFlip: flip,
    onFocusClose: focus,
    random: () => 0.5,
  });
  return { clock, fx, speech, render, flip, focus, ctl };
}

function open(r: Rig, over: Partial<Extract<PlayerEvent, { type: "OPEN" }>> = {}): void {
  r.ctl.dispatch({
    type: "OPEN",
    mode: "cv",
    seq: SEQ,
    index: 0,
    auto: false,
    reduce: false,
    y0: 1982,
    nowYear: 2026,
    ...over,
  });
}

describe("durOf", () => {
  it("clamps to 6000 and 10500 ms", () => {
    expect(durOf("")).toBe(6000);
    expect(durOf("x".repeat(10))).toBe(6000);
    expect(durOf("x".repeat(100))).toBe(9000);
    expect(durOf("x".repeat(500))).toBe(10500);
  });
});

describe("hand-over with FakeClock", () => {
  let r: Rig;
  beforeEach(() => {
    r = rig();
  });

  it("opens instantly and focuses the close button after 400 ms", () => {
    open(r);
    expect(r.render).toHaveBeenCalledWith(0);
    expect(r.ctl.state.open).toBe(true);
    expect(r.ctl.state.signal).toBe(5);
    r.clock.advance(399);
    expect(r.focus).not.toHaveBeenCalled();
    r.clock.advance(1);
    expect(r.focus).toHaveBeenCalledTimes(1);
  });

  it("swaps content after exactly 230 ms and unblurs on the next frame", () => {
    open(r);
    r.render.mockClear();
    r.ctl.dispatch({ type: "NEXT" });
    expect(r.ctl.state.out).toBe(true);
    expect(r.ctl.state.index).toBe(1);
    r.clock.advance(SWAP_MS - 1);
    expect(r.render).not.toHaveBeenCalled();
    r.clock.advance(1);
    expect(r.render).toHaveBeenCalledWith(1);
    expect(r.ctl.state.out).toBe(true);
    r.clock.advance(16);
    expect(r.ctl.state.out).toBe(false);
  });

  it("drops a stale swap when the next change comes in (token)", () => {
    open(r);
    r.render.mockClear();
    r.ctl.dispatch({ type: "NEXT" });
    r.clock.advance(100);
    r.ctl.dispatch({ type: "NEXT" });
    r.clock.advance(SWAP_MS);
    expect(r.render.mock.calls).toEqual([[2]]);
  });

  it("ignores a late timer event with an old token", () => {
    const s = { ...initialState(), open: true, seq: SEQ, token: 5 };
    const result = reduce(s, { type: "TIMER", name: "swap", token: 4 });
    expect(result.effects).toEqual([]);
    expect(reduce(s, { type: "UNBLUR", token: 4 }).state).toBe(s);
  });

  it("shows grain, dip and noise only in auto mode", () => {
    open(r, { auto: true });
    r.fx.onChapterChange.mockClear();
    r.ctl.dispatch({ type: "NEXT" });
    expect(r.ctl.state.grain).toBe(1);
    expect(r.ctl.state.signal).toBe(2);
    expect(r.fx.onChapterChange).toHaveBeenCalledWith({ auto: true, quiet: false });
    r.clock.advance(DIP_MS - 1);
    expect(r.ctl.state.signal).toBe(2);
    r.clock.advance(1);
    expect(r.ctl.state.signal).toBe(5);

    const m = rig();
    open(m, { auto: false });
    m.ctl.dispatch({ type: "NEXT" });
    expect(m.ctl.state.grain).toBe(0);
    expect(m.fx.onChapterChange).not.toHaveBeenCalled();
  });

  it("does not hand over visually with instant or reduced motion", () => {
    open(r);
    r.render.mockClear();
    r.ctl.dispatch({ type: "SHOW", index: 2, instant: true, quiet: true });
    expect(r.render).toHaveBeenCalledWith(2);
    expect(r.ctl.state.out).toBe(false);
    r.ctl.dispatch({ type: "REDUCE_CHANGED", reduce: true });
    r.ctl.dispatch({ type: "PREV" });
    expect(r.ctl.state.out).toBe(false);
    expect(r.render).toHaveBeenLastCalledWith(1);
  });

  it("advances automatically after durOf and stops at the end", () => {
    open(r, { auto: true });
    r.clock.advance(5984);
    expect(r.ctl.state.index).toBe(0);
    r.clock.advance(32);
    expect(r.ctl.state.index).toBe(1);
    expect(r.ctl.state.dur).toBe(6000);
    r.clock.advance(6000 + 100);
    expect(r.ctl.state.index).toBe(2);
    r.clock.advance(7200);
    expect(r.ctl.state.ended).toBe(true);
    expect(r.ctl.state.auto).toBe(false);
    expect(r.ctl.state.index).toBe(3);
    expect(r.render).toHaveBeenLastCalledWith(3);
  });

  it("does not advance in manual mode, while held or at the end", () => {
    open(r);
    r.clock.advance(20000);
    expect(r.ctl.state.index).toBe(0);
    expect(r.ctl.state.elapsed).toBe(0);
  });

  it("caps a long frame at 100 ms", () => {
    const s = { ...initialState(), open: true, auto: true, seq: SEQ, dur: 6000 };
    expect(reduce(s, { type: "TICK", dt: 5000 }).state.elapsed).toBe(100);
  });

  it("waits for speech when attached (audioDone)", async () => {
    let finish: () => void = () => undefined;
    const sp = rig(() => new Promise<void>((resolve) => (finish = resolve)));
    open(sp, { auto: true, speech: true });
    expect(sp.speech.say).toHaveBeenCalledTimes(1);
    expect(sp.ctl.state.audioDone).toBe(false);
    sp.clock.advance(7000);
    expect(sp.ctl.state.index).toBe(0);
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(sp.ctl.state.audioDone).toBe(true);
    sp.clock.advance(100);
    expect(sp.ctl.state.index).toBe(1);
  });

  it("keeps audioDone true without speech", () => {
    open(r, { auto: true });
    expect(r.ctl.state.audioDone).toBe(true);
    expect(r.ctl.state.spoken).toBe(true);
  });

  it("cleans every timer on LEAVE, also mid hand-over", () => {
    open(r, { auto: true });
    r.ctl.dispatch({ type: "NEXT" });
    r.ctl.dispatch({ type: "HOLD_START" });
    r.render.mockClear();
    r.ctl.dispatch({ type: "LEAVE" });
    expect(r.clock.pending).toBe(0);
    r.clock.advance(5000);
    expect(r.render).not.toHaveBeenCalled();
    expect(r.fx.leave).toHaveBeenCalledTimes(1);
    expect(r.speech.stop).toHaveBeenCalled();
    expect(r.ctl.state).toMatchObject({ open: false, auto: false, signal: 0, out: false });
  });

  it("dispose clears everything and ignores later events", () => {
    open(r, { auto: true });
    r.ctl.dispatch({ type: "WARP_START", dir: 1 });
    r.ctl.dispose();
    expect(r.clock.pending).toBe(0);
    r.ctl.dispatch({ type: "NEXT" });
    expect(r.ctl.state.index).toBe(0);
  });

  it("ignores navigation while closed", () => {
    for (const type of ["NEXT", "PREV", "TOGGLE_PLAY", "PICK_END"] as const) {
      r.ctl.dispatch({ type });
    }
    r.ctl.dispatch({ type: "SHOW", index: 1 });
    r.ctl.dispatch({ type: "WARP_START", dir: 1 });
    r.ctl.dispatch({ type: "TIMER", name: "hold", token: 0 });
    r.ctl.dispatch({ type: "TIMER", name: "dip", token: 0 });
    r.ctl.dispatch({ type: "SIG_JITTER", rnd: 0 });
    expect(r.ctl.state.open).toBe(false);
    expect(r.ctl.state.index).toBe(0);
    expect(r.ctl.state.signal).toBe(0);
  });
});

describe("tune", () => {
  it("sweeps the needle for 520 ms, then runs the follow-up event", () => {
    const r = rig();
    const then: PlayerEvent = {
      type: "OPEN",
      mode: "cv",
      seq: SEQ,
      index: 1,
      auto: true,
      reduce: false,
      y0: 1982,
      nowYear: 2026,
    };
    r.ctl.dispatch({
      type: "TUNE_START",
      from: 0,
      to: 0.5,
      now: 0,
      reduce: false,
      burst: true,
      then,
    });
    expect(r.fx.onTune).toHaveBeenCalledTimes(1);
    expect(r.ctl.state.signal).toBe(0);
    r.clock.advance(256);
    expect(r.ctl.state.needle).toBeCloseTo(0.5 * (2 * (256 / TUNE_MS) ** 2), 5);
    expect(r.ctl.state.open).toBe(false);
    r.clock.advance(TUNE_MS);
    expect(r.ctl.state.needle).toBe(0.5);
    expect(r.ctl.state.signal).toBe(5);
    expect(r.ctl.state.tune).toBeNull();
    expect(r.ctl.state.open).toBe(true);
    expect(r.ctl.state.index).toBe(1);
  });

  it("is instant with reduced motion and without burst for presets", () => {
    const r = rig();
    r.ctl.dispatch({ type: "TUNE_START", from: 0, to: 0.3, now: 0, reduce: true, burst: false });
    expect(r.ctl.state.needle).toBe(0.3);
    expect(r.ctl.state.tune).toBeNull();
    expect(r.fx.onTune).not.toHaveBeenCalled();
    expect(r.clock.pending).toBe(0);
  });

  it("aborts the older sweep when a new one starts (token)", () => {
    const r = rig();
    r.ctl.dispatch({
      type: "TUNE_START",
      from: 0,
      to: 1,
      now: 0,
      reduce: false,
      burst: false,
      then: { type: "SHOW", index: 1 },
    });
    r.clock.advance(100);
    r.ctl.dispatch({
      type: "TUNE_START",
      from: 0.2,
      to: 0.4,
      now: r.clock.now(),
      reduce: false,
      burst: false,
    });
    r.clock.advance(1000);
    expect(r.ctl.state.needle).toBe(0.4);
    // stale frame events do nothing
    const before = r.ctl.state;
    r.ctl.dispatch({ type: "TUNE_FRAME", now: 9999, token: 1 });
    expect(r.ctl.state).toEqual(before);
  });

  it("LEAVE aborts a running sweep", () => {
    const r = rig();
    r.ctl.dispatch({ type: "TUNE_START", from: 0, to: 1, now: 0, reduce: false, burst: false });
    r.ctl.dispatch({ type: "LEAVE" });
    expect(r.ctl.state.tune).toBeNull();
    expect(r.clock.pending).toBe(0);
  });
});

describe("play, hold, jitter", () => {
  it("toggles play and tells the ports", () => {
    const r = rig();
    open(r);
    r.ctl.dispatch({ type: "TOGGLE_PLAY" });
    expect(r.ctl.state.auto).toBe(true);
    expect(r.speech.say).toHaveBeenCalledTimes(1);
    r.ctl.dispatch({ type: "TOGGLE_PLAY" });
    expect(r.speech.pause).toHaveBeenCalled();
    expect(r.fx.pause).toHaveBeenCalled();
    expect(r.ctl.state.auto).toBe(false);
  });

  it("resumes unfinished speech", () => {
    const r = rig(() => new Promise<void>(() => undefined));
    open(r, { auto: true, speech: true });
    r.ctl.dispatch({ type: "TOGGLE_PLAY" });
    r.ctl.dispatch({ type: "TOGGLE_PLAY" });
    expect(r.speech.resume).toHaveBeenCalledTimes(1);
  });

  it("speaks after a pick ends in auto mode", () => {
    const r = rig();
    open(r, { auto: true });
    r.speech.say.mockClear();
    r.ctl.dispatch({ type: "PICK_END" });
    expect(r.speech.say).toHaveBeenCalledTimes(1);
  });

  it("pauses after a 260 ms hold and resumes on release", () => {
    const r = rig();
    open(r, { auto: true });
    r.ctl.dispatch({ type: "HOLD_START" });
    r.clock.advance(259);
    expect(r.ctl.state.held).toBe(false);
    r.clock.advance(1);
    expect(r.ctl.state.held).toBe(true);
    expect(r.speech.pause).toHaveBeenCalledTimes(1);
    const elapsed = r.ctl.state.elapsed;
    r.clock.advance(1000);
    expect(r.ctl.state.elapsed).toBe(elapsed);
    r.ctl.dispatch({ type: "HOLD_END" });
    expect(r.speech.resume).toHaveBeenCalledTimes(1);
    expect(r.ctl.state.held).toBe(false);
  });

  it("a short press does not pause", () => {
    const r = rig();
    open(r, { auto: true });
    r.ctl.dispatch({ type: "HOLD_START" });
    r.clock.advance(100);
    r.ctl.dispatch({ type: "HOLD_END" });
    r.clock.advance(1000);
    expect(r.speech.pause).not.toHaveBeenCalled();
    expect(r.speech.resume).not.toHaveBeenCalled();
  });

  it("jitters the signal to 4 with 18 percent, not with reduced motion", () => {
    const s = { ...initialState(), open: true, signal: 5 };
    expect(reduce(s, { type: "SIG_JITTER", rnd: 0.1 }).state.signal).toBe(4);
    expect(reduce(s, { type: "SIG_JITTER", rnd: 0.5 }).state.signal).toBe(5);
    expect(reduce({ ...s, reduce: true }, { type: "SIG_JITTER", rnd: 0.1 }).state.signal).toBe(5);
    const r = rig();
    open(r);
    r.clock.advance(1300);
    expect(r.ctl.state.signal).toBe(5);
  });
});

describe("warp and flip clock", () => {
  it("steps the year every 60 ms and jumps to the target on release", () => {
    const r = rig();
    open(r, { mode: "time", index: 0 });
    expect(r.ctl.state.shownYear).toBe(1990);
    r.ctl.dispatch({ type: "WARP_START", dir: 1 });
    expect(r.fx.warpStart).toHaveBeenCalled();
    r.clock.advance(60 * 12);
    expect(r.ctl.state.warpYear).toBe(2002);
    r.ctl.dispatch({ type: "WARP_STOP" });
    expect(r.fx.warpStop).toHaveBeenCalled();
    expect(r.ctl.state.index).toBe(2);
    expect(r.ctl.state.warp).toBe(0);
    expect(r.flip).toHaveBeenCalledWith(2002);
  });

  it("goes backward and stops at the axis start", () => {
    const r = rig();
    open(r, { mode: "time", index: 1 });
    r.ctl.dispatch({ type: "WARP_START", dir: -1 });
    r.clock.advance(60 * 30);
    expect(r.ctl.state.warp).toBe(0);
    expect(r.ctl.state.warpYear).toBe(1982);
    expect(r.ctl.state.index).toBe(0);
  });

  it("stops at the current year when going forward", () => {
    const r = rig();
    open(r, { mode: "time", index: 2 });
    r.ctl.dispatch({ type: "WARP_START", dir: 1 });
    r.clock.advance(60 * 40);
    expect(r.ctl.state.warpYear).toBe(2026);
    expect(r.ctl.state.index).toBe(2);
  });

  it("only warps in time mode and ignores ticks without warp", () => {
    const r = rig();
    open(r);
    r.ctl.dispatch({ type: "WARP_START", dir: 1 });
    expect(r.ctl.state.warp).toBe(0);
    r.ctl.dispatch({ type: "WARP_TICK" });
    r.ctl.dispatch({ type: "WARP_STOP" });
    expect(r.fx.warpStop).not.toHaveBeenCalled();
  });

  it("rolls the flip clock in at most 7 steps over 380 ms", () => {
    const r = rig();
    open(r, { mode: "time", index: 0 });
    r.flip.mockClear();
    r.ctl.dispatch({ type: "SHOW", index: 2 });
    r.clock.advance(379);
    expect(r.flip).toHaveBeenCalledTimes(6);
    r.clock.advance(1);
    expect(r.flip).toHaveBeenCalledTimes(7);
    expect(r.flip).toHaveBeenLastCalledWith(2010);
  });

  it("cancels an older roll when a new one starts", () => {
    const r = rig();
    open(r, { mode: "time", index: 0 });
    r.flip.mockClear();
    r.ctl.dispatch({ type: "SHOW", index: 2 });
    r.clock.advance(100);
    r.ctl.dispatch({ type: "SHOW", index: 0, instant: true, quiet: true });
    r.clock.advance(1000);
    expect(r.flip).toHaveBeenLastCalledWith(1990);
  });
});

describe("data and filter changes", () => {
  it("keeps the current chapter on DATA_CHANGED, without hand-over or noise", () => {
    const r = rig();
    open(r, { auto: true, index: 1 });
    r.fx.onChapterChange.mockClear();
    r.render.mockClear();
    const token = r.ctl.state.token;
    const grown: SeqItem[] = [{ id: 0, dur: 6000, year: 1985 }, ...SEQ];
    r.ctl.dispatch({ type: "DATA_CHANGED", seq: grown });
    expect(r.ctl.state.index).toBe(2);
    expect(grown[r.ctl.state.index]?.id).toBe(2);
    expect(r.ctl.state.token).toBe(token);
    expect(r.ctl.state.out).toBe(false);
    expect(r.render).toHaveBeenCalledWith(2);
    expect(r.fx.onChapterChange).not.toHaveBeenCalled();
  });

  it("clamps when the current chapter is gone and handles an empty list", () => {
    const r = rig();
    open(r, { index: 2 });
    r.ctl.dispatch({ type: "DATA_CHANGED", seq: [SEQ[0] as SeqItem, SEQ[1] as SeqItem] });
    expect(r.ctl.state.index).toBe(1);
    r.ctl.dispatch({ type: "DATA_CHANGED", seq: [] });
    expect(r.ctl.state.ended).toBe(true);
  });

  it("only stores the list when closed or at the end", () => {
    const s = reduce(initialState(), { type: "DATA_CHANGED", seq: SEQ }).state;
    expect(s.seq).toBe(SEQ);
    const r = rig();
    open(r);
    r.ctl.dispatch({ type: "SHOW", index: 3 });
    r.ctl.dispatch({ type: "DATA_CHANGED", seq: SEQ });
    expect(r.ctl.state.ended).toBe(true);
  });

  it("shows the selected chapter after a filter change with hand-over", () => {
    const r = rig();
    open(r, { mode: "time" });
    r.ctl.dispatch({
      type: "FILTER_CHANGED",
      seq: [SEQ[1] as SeqItem, SEQ[2] as SeqItem],
      index: 1,
    });
    expect(r.ctl.state.index).toBe(1);
    expect(r.ctl.state.out).toBe(true);
    expect(r.ctl.state.seq).toHaveLength(2);
    const closed = reduce(initialState(), { type: "FILTER_CHANGED", seq: SEQ, index: 0 });
    expect(closed.state.seq).toBe(SEQ);
  });

  it("ignores speech completion of an old chapter", () => {
    const s = { ...initialState(), token: 3, audioDone: false };
    expect(reduce(s, { type: "SPEECH_DONE", token: 2 }).state.audioDone).toBe(false);
    expect(reduce(s, { type: "SPEECH_DONE", token: 3 }).state.audioDone).toBe(true);
  });
});
