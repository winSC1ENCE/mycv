/**
 * Runs the effects of the state machine: timers on the `Clock`, noise on the
 * `FxPort`, speech on the `SpeechPort`. Vue-free; the Pinia store wraps it.
 */
import type { Clock, TimerHandle } from "./clock";
import {
  DT_CAP_MS,
  initialState,
  reduce,
  type Effect,
  type IntervalName,
  type Mode,
  type PlayerEvent,
  type PlayerState,
  type SeqItem,
  type TimerName,
} from "./machine";
import type { FxPort, SpeechCue, SpeechPort } from "../player/ports";
import type { StationId } from "../stations";
import { rollSteps } from "./roll";
import type { Lang } from "./text";

export interface ControllerOptions {
  clock: Clock;
  fx: FxPort;
  speech: SpeechPort;
  /** Text of chapter `index` for the speech port. */
  lineAt?: (index: number) => string;
  lang?: () => Lang;
  /** Random number [0..1) for the signal jitter. */
  random?: () => number;
  /** Called after every state change. */
  onState?: (state: PlayerState) => void;
  /** The content of chapter `index` has to be shown (`>= count` = end screen). */
  onRender?: (index: number) => void;
  /** The flip clock shows `year` (warp or roll step). */
  onFlip?: (year: number) => void;
  /** Focus the close button. */
  onFocusClose?: () => void;
}

export interface PlayerController {
  readonly state: PlayerState;
  dispatch(event: PlayerEvent): void;
  /** Cancel every timer, interval and frame (unmount). */
  dispose(): void;
}

/** Create a controller with its own state. */
export function createController(options: ControllerOptions): PlayerController {
  const { clock, fx, speech } = options;
  const timers = new Map<TimerName, TimerHandle>();
  const intervals = new Map<IntervalName, TimerHandle>();
  const rolls: TimerHandle[] = [];
  let state = initialState();
  let loopFrame: TimerHandle | null = null;
  let tuneFrameHandle: TimerHandle | null = null;
  let unblurFrame: TimerHandle | null = null;
  let lastFrame = 0;
  let disposed = false;
  /** The next episode cue carries the intro (time travel opened or filtered). */
  let introPending = false;

  function clearRolls(): void {
    for (const h of rolls) clock.clearTimeout(h);
    rolls.length = 0;
  }

  function cancelFrames(): void {
    if (tuneFrameHandle !== null) clock.cancelFrame(tuneFrameHandle);
    if (unblurFrame !== null) clock.cancelFrame(unblurFrame);
    tuneFrameHandle = null;
    unblurFrame = null;
  }

  function startLoop(): void {
    if (loopFrame !== null) clock.cancelFrame(loopFrame);
    lastFrame = clock.now();
    const step = (now: number): void => {
      const dt = Math.min(DT_CAP_MS, now - lastFrame);
      lastFrame = now;
      loopFrame = clock.requestFrame(step);
      dispatch({ type: "TICK", dt, speech: speech.position?.() ?? null });
    };
    loopFrame = clock.requestFrame(step);
  }

  function stopLoop(): void {
    if (loopFrame !== null) clock.cancelFrame(loopFrame);
    loopFrame = null;
  }

  function startTune(token: number): void {
    if (tuneFrameHandle !== null) clock.cancelFrame(tuneFrameHandle);
    const step = (now: number): void => {
      dispatch({ type: "TUNE_FRAME", now, token });
      if (state.tune !== null && state.tune.token === token) {
        tuneFrameHandle = clock.requestFrame(step);
      } else {
        tuneFrameHandle = null;
      }
    };
    tuneFrameHandle = clock.requestFrame(step);
  }

  /** Flip clock steps with the POC rule (`rollSteps`), earlier steps are cancelled. */
  function roll(year: number, ms: number): void {
    clearRolls();
    const from = lastShownYear;
    lastShownYear = year;
    for (const step of rollSteps(from, year, ms, state.reduce)) {
      if (step.at <= 0) options.onFlip?.(step.value);
      else rolls.push(clock.setTimeout(() => options.onFlip?.(step.value), step.at));
    }
  }
  let lastShownYear = 0;

  function run(effect: Effect): void {
    switch (effect.type) {
      case "timer": {
        const old = timers.get(effect.name);
        if (old !== undefined) clock.clearTimeout(old);
        timers.set(
          effect.name,
          clock.setTimeout(() => {
            timers.delete(effect.name);
            dispatch({ type: "TIMER", name: effect.name, token: effect.token });
          }, effect.ms),
        );
        break;
      }
      case "cancelTimer": {
        const old = timers.get(effect.name);
        if (old !== undefined) clock.clearTimeout(old);
        timers.delete(effect.name);
        break;
      }
      case "interval": {
        const old = intervals.get(effect.name);
        if (old !== undefined) clock.clearInterval(old);
        intervals.set(
          effect.name,
          clock.setInterval(() => {
            dispatch(
              effect.name === "warp"
                ? { type: "WARP_TICK" }
                : { type: "SIG_JITTER", rnd: (options.random ?? Math.random)() },
            );
          }, effect.ms),
        );
        break;
      }
      case "cancelInterval": {
        const old = intervals.get(effect.name);
        if (old !== undefined) clock.clearInterval(old);
        intervals.delete(effect.name);
        if (effect.name === "warp") clearRolls();
        break;
      }
      case "render":
        options.onRender?.(effect.index);
        break;
      case "nextFrame":
        if (unblurFrame !== null) clock.cancelFrame(unblurFrame);
        unblurFrame = clock.requestFrame(() => {
          unblurFrame = null;
          dispatch({ type: "UNBLUR", token: effect.token });
        });
        break;
      case "roll":
        roll(effect.year, effect.ms);
        break;
      case "flip":
        lastShownYear = effect.year;
        options.onFlip?.(effect.year);
        break;
      case "fx":
        runFx(effect.call);
        break;
      case "speechSay":
        void speech
          .say(
            options.lineAt?.(effect.index) ?? "",
            options.lang?.() ?? "de",
            cueAt(effect.index),
            effect.at ?? 0,
          )
          .then(() => dispatch({ type: "SPEECH_DONE", token: effect.token }));
        break;
      case "speechSeek":
        speech.seek?.(effect.ms);
        break;
      case "speechOutro":
        void speech.say("", options.lang?.() ?? "de", { kind: "outro" });
        break;
      case "speechStop":
        speech.stop();
        break;
      case "speechPause":
        speech.pause();
        break;
      case "speechResume":
        speech.resume();
        break;
      case "startLoop":
        startLoop();
        break;
      case "stopLoop":
        stopLoop();
        cancelFrames();
        clearRolls();
        break;
      case "startTune":
        startTune(effect.token);
        break;
      case "focusClose":
        options.onFocusClose?.();
        break;
      case "dispatch":
        dispatch(effect.event);
        break;
    }
  }

  /** Cue of a sequence item without touching the pending intro (`intro`: count it in). */
  function cueOf(mode: Mode, item: SeqItem, intro = false): SpeechCue {
    return mode === "cv"
      ? { kind: "station", id: item.id as StationId }
      : { kind: "episode", id: Number(item.id), intro };
  }

  /**
   * Durations of a sequence: the clip length where a clip would speak now, else
   * the text duration (`base`). Without `clipMs` the sequence stays as it is.
   */
  function withClipDur(mode: Mode, seq: SeqItem[], start: number): SeqItem[] {
    if (speech.clipMs === undefined) return seq;
    const lang = options.lang?.() ?? "de";
    // The episode that will carry the pending intro also lasts the intro clip.
    const introAt = mode === "time" && introPending ? start : -1;
    return seq.map((item, i) => {
      const base = item.base ?? item.dur;
      const clip = speech.clipMs?.(cueOf(mode, item, i === introAt), lang) ?? null;
      return { ...item, base, dur: clip ?? base };
    });
  }

  /** Events that bring a sequence get the clip durations. */
  function withDurations(event: PlayerEvent): PlayerEvent {
    switch (event.type) {
      case "OPEN":
        return { ...event, seq: withClipDur(event.mode, event.seq, event.index) };
      case "FILTER_CHANGED":
        return { ...event, seq: withClipDur(state.mode, event.seq, event.index) };
      case "DATA_CHANGED":
        return { ...event, seq: withClipDur(state.mode, event.seq, state.index) };
      case "SPEECH_ACTIVE_CHANGED":
        return speech.clipMs === undefined
          ? event
          : { ...event, seq: withClipDur(state.mode, state.seq, state.index) };
      default:
        return event;
    }
  }

  /** Cue of chapter `index`: a station of the show or an episode (first one with intro). */
  function cueAt(index: number): SpeechCue | undefined {
    const item = state.seq[index];
    if (item === undefined) return undefined;
    if (state.mode === "cv") return { kind: "station", id: item.id as StationId };
    const intro = introPending;
    introPending = false;
    return { kind: "episode", id: Number(item.id), intro };
  }

  function runFx(call: Extract<Effect, { type: "fx" }>["call"]): void {
    switch (call.name) {
      case "tune":
        fx.onTune();
        break;
      case "chapterChange":
        fx.onChapterChange({ auto: call.auto, quiet: call.quiet });
        break;
      case "warpStart":
        fx.warpStart();
        break;
      case "warpStop":
        fx.warpStop();
        break;
      case "pause":
        fx.pause();
        break;
      case "leave":
        fx.leave();
        break;
    }
  }

  function dispatch(event: PlayerEvent): void {
    if (disposed) return;
    // The intro is spoken once per start of the time travel and again after every filter
    // change, so each filter (all, one lane) gets its own intro variant.
    if (event.type === "OPEN") introPending = event.mode === "time";
    else if (event.type === "FILTER_CHANGED" && state.open && state.mode === "time") {
      introPending = true;
    }
    const result = reduce(state, withDurations(event));
    state = result.state;
    options.onState?.(state);
    for (const effect of result.effects) run(effect);
  }

  return {
    get state() {
      return state;
    },
    dispatch,
    dispose() {
      disposed = true;
      for (const h of timers.values()) clock.clearTimeout(h);
      for (const h of intervals.values()) clock.clearInterval(h);
      timers.clear();
      intervals.clear();
      clearRolls();
      stopLoop();
      cancelFrames();
    },
  };
}
