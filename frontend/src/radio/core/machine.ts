/**
 * State machine of the player (show and time travel). Pure: `reduce(state,
 * event)` returns the next state and the effects that the controller runs
 * (timers, noise, speech). No Vue, no real time.
 *
 * Timings from the POC (design/poc/shared/show.js): swap 230 ms, signal dip
 * 360 ms, tune 520 ms, hold 260 ms, warp step 60 ms, signal jitter 1300 ms.
 */
import type { FxCall } from "./effects";
import { clamp, easeInOutQuad } from "./math";
import { warpTarget } from "./warp";

export const SWAP_MS = 230;
export const DIP_MS = 360;
export const TUNE_MS = 520;
export const HOLD_MS = 260;
export const JITTER_MS = 1300;
export const FOCUS_MS = 400;
export const ROLL_MS = 380;
/** Longest frame step that counts [ms] (background tabs). */
export const DT_CAP_MS = 100;

export type Mode = "cv" | "time";

/** Item of the playing sequence. */
export interface SeqItem {
  id: number | string;
  /** Duration in auto mode [ms]: the clip length while a clip speaks, else `base`. */
  dur: number;
  /** Duration from the text length [ms] (`durOf`); missing = `dur`. */
  base?: number;
  /** Year shown on the flip clock [year]; 0 for the show. */
  year: number;
}

export interface TuneState {
  token: number;
  from: number;
  to: number;
  start: number;
  ms: number;
  then: PlayerEvent | null;
}

export interface PlayerState {
  open: boolean;
  mode: Mode;
  auto: boolean;
  held: boolean;
  /** Warp direction: -1 back, 0 off, 1 forward. */
  warp: -1 | 0 | 1;
  warpYear: number;
  shownYear: number;
  seq: SeqItem[];
  /** Index of the current chapter; `seq.length` after the end. */
  index: number;
  elapsed: number;
  dur: number;
  /** Speech finished; constantly true while no speech is attached. */
  audioDone: boolean;
  /** Speech is attached (`audioDone` follows it); updated by `SPEECH_ACTIVE_CHANGED`. */
  speech: boolean;
  spoken: boolean;
  /** Invalidates pending hand-overs. */
  token: number;
  /** Content is blurred out (hand-over in progress). */
  out: boolean;
  /** Counter of grain starts (restart of the animation). */
  grain: number;
  /** Signal level 0..5. */
  signal: number;
  ended: boolean;
  reduce: boolean;
  /** Axis start and current year, limits of the warp [year]. */
  y0: number;
  nowYear: number;
  /** Needle of the home dial [0..1]. */
  needle: number;
  tune: TuneState | null;
  tuneToken: number;
}

export interface OpenEvent {
  type: "OPEN";
  mode: Mode;
  seq: SeqItem[];
  index: number;
  auto: boolean;
  reduce: boolean;
  y0: number;
  nowYear: number;
  speech?: boolean;
}

export type PlayerEvent =
  | OpenEvent
  | { type: "LEAVE" }
  | { type: "SHOW"; index: number; instant?: boolean; quiet?: boolean }
  | { type: "NEXT" }
  | { type: "PREV" }
  /** Frame step; `speech` = position of the running say (it drives the time while it plays). */
  | { type: "TICK"; dt: number; speech?: { ms: number; total: number } | null }
  /** Move inside the current chapter to `ms` (progress bar). */
  | { type: "SEEK"; ms: number }
  | { type: "TIMER"; name: TimerName; token: number }
  | { type: "UNBLUR"; token: number }
  | { type: "TOGGLE_PLAY" }
  | { type: "HOLD_START" }
  | { type: "HOLD_END" }
  | { type: "WARP_START"; dir: 1 | -1 }
  | { type: "WARP_TICK" }
  | { type: "WARP_STOP" }
  | { type: "PICK_END" }
  | { type: "FILTER_CHANGED"; seq: SeqItem[]; index: number }
  | { type: "DATA_CHANGED"; seq: SeqItem[] }
  | { type: "SPEECH_DONE"; token: number }
  /**
   * The speech port can (or can no longer) make sound: sound switch, audio block,
   * language. `seq` carries the durations that follow from it (clip or text length).
   */
  | { type: "SPEECH_ACTIVE_CHANGED"; speech: boolean; seq?: SeqItem[] }
  | { type: "SIG_JITTER"; rnd: number }
  | { type: "REDUCE_CHANGED"; reduce: boolean }
  | {
      type: "TUNE_START";
      from: number;
      to: number;
      now: number;
      reduce: boolean;
      burst: boolean;
      then?: PlayerEvent;
    }
  | { type: "TUNE_FRAME"; now: number; token: number };

export type TimerName = "swap" | "dip" | "hold" | "focus";
export type IntervalName = "warp" | "sig";

export type Effect =
  | { type: "timer"; name: TimerName; ms: number; token: number }
  | { type: "cancelTimer"; name: TimerName }
  | { type: "interval"; name: IntervalName; ms: number }
  | { type: "cancelInterval"; name: IntervalName }
  /** Show the content of chapter `index` (`>= count` = end screen). */
  | { type: "render"; index: number }
  /** Run `UNBLUR` on the next frame. */
  | { type: "nextFrame"; token: number }
  | { type: "roll"; year: number; ms: number }
  | { type: "flip"; year: number }
  | { type: "fx"; call: FxCall }
  /** Speak chapter `index`; `at` = start position inside its clips [ms]. */
  | { type: "speechSay"; index: number; token: number; quiet: boolean; at?: number }
  | { type: "speechStop" }
  | { type: "speechSeek"; ms: number }
  /** Speak the outro (end of an automatic time travel with speech); no `SPEECH_DONE`. */
  | { type: "speechOutro" }
  | { type: "speechPause" }
  | { type: "speechResume" }
  | { type: "startLoop" }
  | { type: "stopLoop" }
  | { type: "startTune"; token: number }
  | { type: "focusClose" }
  | { type: "dispatch"; event: PlayerEvent };

export interface Result {
  state: PlayerState;
  effects: Effect[];
}

export function initialState(): PlayerState {
  return {
    open: false,
    mode: "cv",
    auto: false,
    held: false,
    warp: 0,
    warpYear: 0,
    shownYear: 0,
    seq: [],
    index: 0,
    elapsed: 0,
    dur: 0,
    audioDone: true,
    speech: false,
    spoken: false,
    token: 0,
    out: false,
    grain: 0,
    signal: 0,
    ended: false,
    reduce: false,
    y0: 1984,
    nowYear: 1984,
    needle: 0,
    tune: null,
    tuneToken: 0,
  };
}

const done = (state: PlayerState, effects: Effect[] = []): Result => ({ state, effects });

/** Hand-over to chapter `n` (POC `show`). */
function show(s: PlayerState, n: number, opt: { instant?: boolean; quiet?: boolean }): Result {
  const token = s.token + 1;
  const effects: Effect[] = [{ type: "cancelTimer", name: "swap" }];
  if (n >= s.seq.length) {
    effects.push({ type: "speechStop" });
    if (s.mode === "time" && s.auto && s.speech) effects.push({ type: "speechOutro" });
    effects.push({ type: "render", index: s.seq.length });
    return done(
      { ...s, token, index: s.seq.length, ended: true, auto: false, elapsed: 0, out: false },
      effects,
    );
  }
  const index = Math.max(0, n);
  const item = s.seq[index] as SeqItem;
  const visual = opt.instant !== true && !s.reduce;
  let next: PlayerState = {
    ...s,
    token,
    index,
    ended: false,
    elapsed: 0,
    dur: item.dur,
    spoken: false,
    audioDone: true,
    out: visual,
  };
  if (visual) {
    if (s.auto) {
      next = { ...next, grain: s.grain + 1, signal: 2 };
      effects.push(
        { type: "cancelTimer", name: "dip" },
        { type: "timer", name: "dip", ms: DIP_MS, token },
      );
    }
    effects.push({ type: "timer", name: "swap", ms: SWAP_MS, token });
  } else {
    effects.push({ type: "render", index });
  }
  if (s.mode === "time") {
    next = { ...next, shownYear: item.year };
    effects.push({ type: "roll", year: item.year, ms: opt.instant === true ? 0 : ROLL_MS });
  }
  effects.push({ type: "speechStop" });
  if (s.auto && opt.instant !== true) {
    effects.push({
      type: "fx",
      call: { name: "chapterChange", auto: true, quiet: opt.quiet === true },
    });
  }
  if (s.auto && opt.quiet !== true) {
    next = { ...next, spoken: true, audioDone: !s.speech };
    effects.push({ type: "speechSay", index, token, quiet: false });
  }
  return done(next, effects);
}

const ALL_TIMERS: TimerName[] = ["swap", "dip", "hold", "focus"];
const ALL_INTERVALS: IntervalName[] = ["warp", "sig"];

function open(s: PlayerState, e: OpenEvent): Result {
  const base: PlayerState = {
    ...initialState(),
    needle: s.needle,
    grain: s.grain,
    token: s.token + 1,
    tuneToken: s.tuneToken,
    open: true,
    mode: e.mode,
    auto: e.auto,
    seq: e.seq,
    reduce: e.reduce,
    y0: e.y0,
    nowYear: e.nowYear,
    speech: e.speech === true,
    signal: 5,
    shownYear: e.y0,
  };
  const effects: Effect[] = [
    { type: "speechStop" },
    { type: "startLoop" },
    { type: "interval", name: "sig", ms: JITTER_MS },
    { type: "timer", name: "focus", ms: FOCUS_MS, token: base.token },
  ];
  const shown = show(base, e.index, { instant: true });
  return done({ ...shown.state, auto: e.auto }, [...effects, ...shown.effects]);
}

function leave(s: PlayerState): Result {
  const effects: Effect[] = [
    ...ALL_TIMERS.map((name): Effect => ({ type: "cancelTimer", name })),
    ...ALL_INTERVALS.map((name): Effect => ({ type: "cancelInterval", name })),
    { type: "stopLoop" },
    { type: "speechStop" },
    { type: "fx", call: { name: "leave" } },
  ];
  return done(
    {
      ...s,
      open: false,
      auto: false,
      held: false,
      warp: 0,
      out: false,
      signal: 0,
      ended: false,
      token: s.token + 1,
      tune: null,
      tuneToken: s.tuneToken + 1,
    },
    effects,
  );
}

function stopWarp(s: PlayerState): Result {
  if (s.warp === 0) return done(s);
  const dir = s.warp;
  const effects: Effect[] = [
    { type: "cancelInterval", name: "warp" },
    { type: "fx", call: { name: "warpStop" } },
  ];
  const n = warpTarget(
    s.seq.map((i) => i.year),
    s.warpYear,
    dir,
  );
  const shown = show({ ...s, warp: 0 }, n < 0 ? s.seq.length : n, {});
  return done(shown.state, [...effects, ...shown.effects]);
}

function togglePlay(s: PlayerState): Result {
  const auto = !s.auto;
  const effects: Effect[] = [];
  if (!auto) {
    effects.push({ type: "speechPause" }, { type: "fx", call: { name: "pause" } });
  } else if (s.spoken && !s.audioDone) {
    effects.push({ type: "speechResume" });
  } else if (!s.spoken && s.index < s.seq.length) {
    effects.push({ type: "speechSay", index: s.index, token: s.token, quiet: true, at: s.elapsed });
    return done({ ...s, auto, spoken: true, audioDone: !s.speech }, effects);
  }
  return done({ ...s, auto }, effects);
}

/**
 * Next state and effects for an event.
 *
 * @param s Current state.
 * @param e Event.
 */
export function reduce(s: PlayerState, e: PlayerEvent): Result {
  switch (e.type) {
    case "OPEN":
      return open(s, e);
    case "LEAVE":
      return leave(s);
    case "SHOW":
      return s.open ? show(s, e.index, e) : done(s);
    case "NEXT":
      return s.open && s.index < s.seq.length ? show(s, s.index + 1, {}) : done(s);
    case "PREV":
      return s.open ? show(s, Math.max(0, s.index - 1), {}) : done(s);
    case "TICK": {
      if (!s.open || s.held || s.warp !== 0 || !s.auto || s.index >= s.seq.length) return done(s);
      // A playing clip drives the time; the chapter lasts exactly as long as its clips.
      if (e.speech && s.spoken && !s.audioDone) {
        return done({ ...s, elapsed: e.speech.ms, dur: e.speech.total });
      }
      const elapsed = s.elapsed + Math.min(DT_CAP_MS, e.dt);
      if (elapsed >= s.dur && s.audioDone) return show({ ...s, elapsed }, s.index + 1, {});
      return done({ ...s, elapsed });
    }
    case "SEEK":
      return seek(s, e.ms);
    case "TIMER":
      return timer(s, e.name, e.token);
    case "UNBLUR":
      return done(e.token === s.token && s.out ? { ...s, out: false } : s);
    case "TOGGLE_PLAY":
      return s.open ? togglePlay(s) : done(s);
    case "HOLD_START":
      return done(s, [
        { type: "cancelTimer", name: "hold" },
        { type: "timer", name: "hold", ms: HOLD_MS, token: s.token },
      ]);
    case "HOLD_END": {
      const effects: Effect[] = [{ type: "cancelTimer", name: "hold" }];
      if (s.held) effects.push({ type: "speechResume" });
      return done({ ...s, held: false }, effects);
    }
    case "WARP_START":
      if (!s.open || s.mode !== "time") return done(s);
      return done({ ...s, warp: e.dir, warpYear: s.seq[s.index]?.year ?? s.y0 }, [
        { type: "speechStop" },
        { type: "fx", call: { name: "warpStart" } },
        { type: "interval", name: "warp", ms: 60 },
      ]);
    case "WARP_TICK": {
      if (s.warp === 0) return done(s);
      const year = clamp(s.warpYear + s.warp, s.y0, s.nowYear);
      const moved: PlayerState = { ...s, warpYear: year, shownYear: year };
      const flip: Effect = { type: "flip", year };
      if (year <= s.y0 || year >= s.nowYear) {
        const stopped = stopWarp(moved);
        return done(stopped.state, [flip, ...stopped.effects]);
      }
      return done(moved, [flip]);
    }
    case "WARP_STOP":
      return stopWarp(s);
    case "PICK_END":
      return s.open && s.auto && s.index < s.seq.length
        ? done({ ...s, spoken: true, audioDone: !s.speech }, [
            { type: "speechSay", index: s.index, token: s.token, quiet: true },
          ])
        : done(s);
    case "FILTER_CHANGED":
      return s.open ? show({ ...s, seq: e.seq }, e.index, {}) : done({ ...s, seq: e.seq });
    case "DATA_CHANGED":
      return dataChanged(s, e.seq);
    case "SPEECH_DONE":
      return done(e.token === s.token ? { ...s, audioDone: true } : s);
    case "SPEECH_ACTIVE_CHANGED": {
      // Applies from the next spoken chapter on; a running say ends with its SPEECH_DONE.
      if (e.seq === undefined || e.seq.length !== s.seq.length)
        return done({ ...s, speech: e.speech });
      const item = e.seq[s.index];
      const speaking = s.spoken && !s.audioDone;
      const dur = item === undefined || speaking ? s.dur : item.dur;
      return done({ ...s, speech: e.speech, seq: e.seq, dur });
    }
    case "SIG_JITTER":
      return s.open && !s.reduce && s.warp === 0 && s.tune === null
        ? done({ ...s, signal: e.rnd < 0.18 ? 4 : 5 })
        : done(s);
    case "REDUCE_CHANGED":
      return done({ ...s, reduce: e.reduce });
    case "TUNE_START":
      return tuneStart(s, e);
    case "TUNE_FRAME":
      return tuneFrame(s, e.now, e.token);
  }
}

/**
 * Move inside the current chapter (click or drag on the progress bar, arrow keys).
 * A running say jumps along; a finished one starts again at `ms` (auto) or when
 * play is pressed (paused).
 */
function seek(s: PlayerState, target: number): Result {
  if (!s.open || s.warp !== 0 || s.index >= s.seq.length) return done(s);
  const ms = clamp(target, 0, s.dur);
  const next: PlayerState = { ...s, elapsed: ms };
  if (s.spoken && !s.audioDone) return done(next, [{ type: "speechSeek", ms }]);
  if (s.spoken && s.speech && ms < s.dur) {
    if (!s.auto) return done({ ...next, spoken: false });
    return done({ ...next, audioDone: false }, [
      { type: "speechSay", index: s.index, token: s.token, quiet: true, at: ms },
    ]);
  }
  return done(next);
}

function timer(s: PlayerState, name: TimerName, token: number): Result {
  switch (name) {
    case "swap":
      if (token !== s.token || !s.open) return done(s);
      return done(s, [
        { type: "render", index: s.index },
        { type: "nextFrame", token },
      ]);
    case "dip":
      return done(s.open ? { ...s, signal: 5 } : s);
    case "hold":
      return s.open ? done({ ...s, held: true }, [{ type: "speechPause" }]) : done(s);
    case "focus":
      return done(s, s.open ? [{ type: "focusClose" }] : []);
  }
}

/** New data (key entered, reload): keep the current chapter, no hand-over, no noise. */
function dataChanged(s: PlayerState, seq: SeqItem[]): Result {
  const current = s.seq[s.index];
  if (!s.open || s.ended || current === undefined) return done({ ...s, seq });
  const found = seq.findIndex((i) => i.id === current.id);
  const index = found >= 0 ? found : Math.min(s.index, Math.max(0, seq.length - 1));
  const item = seq[index];
  if (item === undefined) return done({ ...s, seq, index: 0, dur: 0, ended: true, auto: false });
  return done({ ...s, seq, index, dur: item.dur }, [{ type: "render", index }]);
}

function tuneStart(s: PlayerState, e: Extract<PlayerEvent, { type: "TUNE_START" }>): Result {
  const token = s.tuneToken + 1;
  const ms = e.reduce ? 0 : TUNE_MS;
  const effects: Effect[] = [{ type: "speechStop" }];
  if (e.burst) effects.push({ type: "fx", call: { name: "tune" } });
  if (ms === 0) {
    if (e.then !== undefined) effects.push({ type: "dispatch", event: e.then });
    return done({ ...s, tuneToken: token, tune: null, needle: e.to, signal: 5 }, effects);
  }
  effects.push({ type: "startTune", token });
  return done(
    {
      ...s,
      tuneToken: token,
      signal: 0,
      tune: { token, from: e.from, to: e.to, start: e.now, ms, then: e.then ?? null },
    },
    effects,
  );
}

function tuneFrame(s: PlayerState, now: number, token: number): Result {
  const t = s.tune;
  if (t === null || t.token !== token) return done(s);
  const p = clamp((now - t.start) / t.ms, 0, 1);
  const needle = t.from + (t.to - t.from) * easeInOutQuad(p);
  const signal = Math.round(p * 5);
  if (p < 1) return done({ ...s, needle, signal });
  const effects: Effect[] = t.then === null ? [] : [{ type: "dispatch", event: t.then }];
  return done({ ...s, needle, signal, tune: null }, effects);
}
