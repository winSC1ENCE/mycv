import { realClock, type Clock, type TimerHandle } from "../core/clock";
import { clamp, easeInOutQuad } from "../core/math";

/** Duration of the needle sweep on the home dial [ms]. */
export const TUNE_SWEEP_MS = 520;

/** One frame of the sweep. */
export interface SweepFrame {
  /** Linear progress [0..1]. */
  progress: number;
  /** Eased needle position [0..1] on the dial scale. */
  position: number;
}

export interface TuneSweepOptions {
  /** Called for every frame, the first one synchronously with progress 0. */
  onFrame: (frame: SweepFrame) => void;
  /** True when motion is reduced: the sweep takes 0 ms and ends immediately. */
  isReduced: () => boolean;
  clock?: Clock;
}

export interface TuneSweep {
  /**
   * Sweeps the needle from `from` to `to`. A new call cancels a running sweep
   * (token): the `done` callback of the superseded sweep is never called.
   */
  start(from: number, to: number, done: () => void): void;
  /** Cancels a running sweep without calling `done`. */
  cancel(): void;
  /** True while a sweep is running. */
  readonly active: boolean;
}

/**
 * Needle sweep of the home dial: 520 ms ease-in-out quadratic
 * (`p < .5 ? 2p^2 : 1 - (-2p + 2)^2 / 2`), 0 ms under reduced motion.
 *
 * References: POC design/poc/shared/show.js `tuneHome`. The easing is the standard
 * quadratic ease-in-out; no further source.
 */
export function createTuneSweep(options: TuneSweepOptions): TuneSweep {
  const clock = options.clock ?? realClock;
  let token = 0;
  let frame: TimerHandle | null = null;
  let active = false;

  function cancel(): void {
    token += 1;
    if (frame !== null) clock.cancelFrame(frame);
    frame = null;
    active = false;
  }

  function start(from: number, to: number, done: () => void): void {
    cancel();
    const mine = token;
    const ms = options.isReduced() ? 0 : TUNE_SWEEP_MS;
    const t0 = clock.now();
    active = true;
    const step = (now: number): void => {
      if (mine !== token) return;
      const progress = ms > 0 ? clamp((now - t0) / ms, 0, 1) : 1;
      const position = from + (to - from) * easeInOutQuad(progress);
      options.onFrame({ progress, position });
      if (progress < 1) {
        frame = clock.requestFrame(step);
        return;
      }
      frame = null;
      active = false;
      done();
    };
    step(t0);
  }

  return {
    start,
    cancel,
    get active() {
      return active;
    },
  };
}
