/**
 * Contracts between the radio UI and its side-effect layers. Both ports have a
 * no-op default so the UI works without an implementation (tests, SSR-free
 * builds). Wiring via provide/inject is done in the integration step.
 */
import type { InjectionKey } from "vue";
import type { StationId } from "../stations";

/** Why a chapter changed; controls whether the noise burst is skipped. */
export interface ChapterChangeOptions {
  /** True when the change came from the automatic advance, not from a user action. */
  auto: boolean;
  /** True suppresses the noise burst (e.g. restoring a chapter after data change). */
  quiet: boolean;
}

/**
 * Visual and audio noise effects (WebAudio noise, burst, warp, signal dip).
 * Independent from speech: the burst must never be coupled to `SpeechPort`.
 */
export interface FxPort {
  /** Needle sweep started on the home dial (burst v 0.4 when a show is started). */
  onTune(): void;
  /** Chapter or station changed: grain, signal dip and burst (v 0.3 for auto, not quiet). */
  onChapterChange(options: ChapterChangeOptions): void;
  /** Hold of Next/Previous on the time travel started: continuous warp noise. */
  warpStart(): void;
  /** Warp released. */
  warpStop(): void;
  /** Player paused: silence the noise level. */
  pause(): void;
  /** Player left (closed): stop all effects and pending timers. */
  leave(): void;
  /** Short signal dip (level 2 for 360 ms). */
  sigDip(): void;
}

/**
 * What a `say` call speaks: a station of the show, an episode of the time travel
 * (`intro` = the filter intro comes first) or the outro at the end of the time travel.
 */
export type SpeechCue =
  | { kind: "station"; id: StationId }
  | { kind: "episode"; id: number; intro: boolean }
  | { kind: "outro" };

/** Position of the running `say` over all its clips (intro and main clip). */
export interface SpeechPosition {
  /** Played time [ms]. */
  ms: number;
  /** Length of all clips of the say [ms]. */
  total: number;
}

/** Spoken track (pre-generated mp3 clips); `noopSpeech` without audio. */
export interface SpeechPort {
  /**
   * Speak the line of the current chapter; resolves when finished.
   *
   * @param at Start position inside the clips [ms] (seek before the start); default 0.
   */
  say(line: string, lang: "de" | "en", cue?: SpeechCue, at?: number): Promise<void>;
  /** Stop speaking. */
  stop(): void;
  /** Pause speaking. */
  pause(): void;
  /** Resume speaking. */
  resume(): void;
  /** True when say() can make sound now (audio on, a clip in this language, sound on). */
  active?(): boolean;
  /**
   * Length of what `say` would play for `cue` now [ms], or null when it would stay
   * silent or a length is unknown (the chapter then keeps its text duration).
   */
  clipMs?(cue: SpeechCue, lang: "de" | "en"): number | null;
  /** Position of the running say, or null when nothing is playing. */
  position?(): SpeechPosition | null;
  /** Move the running say to `ms`; false when no say is running. */
  seek?(ms: number): boolean;
}

/** No-op `FxPort`. */
export const noopFx: FxPort = {
  onTune: () => undefined,
  onChapterChange: () => undefined,
  warpStart: () => undefined,
  warpStop: () => undefined,
  pause: () => undefined,
  leave: () => undefined,
  sigDip: () => undefined,
};

/** No-op `SpeechPort`; `say` resolves immediately so that `audioDone` is constantly true. */
export const noopSpeech: SpeechPort = {
  say: () => Promise.resolve(),
  stop: () => undefined,
  pause: () => undefined,
  resume: () => undefined,
};

export const FX_KEY: InjectionKey<FxPort> = Symbol("radio-fx");
export const SPEECH_KEY: InjectionKey<SpeechPort> = Symbol("radio-speech");
