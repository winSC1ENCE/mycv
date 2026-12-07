import { onScopeDispose, getCurrentScope, ref, type Ref } from "vue";

/** Bar heights in px. */
export const SIGNAL_HEIGHTS = [4, 7, 10, 12, 15] as const;
/** Jitter interval in milliseconds. */
export const JITTER_MS = 1300;
/** Probability of a jitter drop. */
export const JITTER_PROBABILITY = 0.18;
/** Level during a jitter drop. */
export const JITTER_LEVEL = 4;
/** Dip duration in milliseconds. */
export const DIP_MS = 360;
/** Dip level (bars lit). */
export const DIP_LEVEL = 2;
/** Full signal. */
export const FULL_LEVEL = 5;

export interface SignalOptions {
  /** True while jitter must run (player open and playing). */
  isActive: () => boolean;
  /** True when motion is reduced: jitter is off. */
  isReduced: () => boolean;
  random?: () => number;
}

export interface SignalController {
  /** Lit bars 0..5. */
  level: Ref<number>;
  set(n: number): void;
  /** Signal dips to 2 and returns to 5 after 360 ms. */
  dip(): void;
  /** Starts the 1300 ms jitter. */
  startJitter(): void;
  /** Stops jitter and dip timers. */
  stop(): void;
  /** Needle sweep: bars = round(p * 5) for p in 0..1. */
  tune(p: number): void;
}

/** Signal bar state: jitter (18 % chance of level 4 every 1300 ms), dip, tune ramp. */
export function useSignal(options: SignalOptions): SignalController {
  const level = ref(0);
  const random = options.random ?? Math.random;
  let jitter: ReturnType<typeof setInterval> | null = null;
  let dipTimer: ReturnType<typeof setTimeout> | null = null;

  function set(n: number): void {
    level.value = n;
  }

  function stop(): void {
    if (jitter !== null) clearInterval(jitter);
    if (dipTimer !== null) clearTimeout(dipTimer);
    jitter = null;
    dipTimer = null;
  }

  function dip(): void {
    set(DIP_LEVEL);
    if (dipTimer !== null) clearTimeout(dipTimer);
    dipTimer = setTimeout(() => {
      dipTimer = null;
      set(FULL_LEVEL);
    }, DIP_MS);
  }

  function startJitter(): void {
    if (jitter !== null) clearInterval(jitter);
    jitter = setInterval(() => {
      if (options.isReduced() || !options.isActive()) return;
      set(random() < JITTER_PROBABILITY ? JITTER_LEVEL : FULL_LEVEL);
    }, JITTER_MS);
  }

  function tune(p: number): void {
    set(Math.round(p * FULL_LEVEL));
  }

  if (getCurrentScope()) onScopeDispose(stop);
  return { level, set, dip, startJitter, stop, tune };
}
