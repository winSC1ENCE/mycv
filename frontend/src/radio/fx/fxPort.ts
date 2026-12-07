import type { ChapterChangeOptions, FxPort } from "../player/ports";

/** Sink for sound calls (sound store). */
export interface SoundSink {
  level(v: number, bright?: number, whistle?: number, whistleFrequency?: number): void;
  burst(ms?: number, v?: number): void;
  stop(): void;
}

export interface FxDeps {
  sound: SoundSink;
  /** Restarts the grain flash. */
  grain: () => void;
  /** Signal dip (2 for 360 ms). */
  dip: () => void;
  /** Stops signal timers and sets the signal to 0. */
  signalOff: () => void;
}

/**
 * `FxPort` implementation: grain, signal dip and noise burst. Independent of `SpeechPort`.
 *
 * References: POC design/poc/shared/show.js (show, startWarp, leave).
 */
export function createFxPort(deps: FxDeps): FxPort {
  return {
    onTune: () => {
      deps.sound.stop();
      deps.sound.burst(420, 0.4);
    },
    onChapterChange: ({ auto, quiet }: ChapterChangeOptions) => {
      if (auto) {
        deps.grain();
        deps.dip();
      }
      if (auto && !quiet) deps.sound.burst(420, 0.3);
    },
    warpStart: () => deps.sound.level(0.35, 0.6, 0, 500),
    warpStop: () => deps.sound.level(0),
    pause: () => deps.sound.level(0),
    leave: () => {
      deps.sound.stop();
      deps.sound.level(0);
      deps.signalOff();
    },
    sigDip: () => deps.dip(),
  };
}
