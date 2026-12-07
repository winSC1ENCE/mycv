import { fillPinkNoise, seededRandom } from "./pinkNoise";
import type { AudioContextLike, FilterLike, GainLike, OscillatorLike } from "./types";

/** Master gain when sound is on. */
export const MASTER_GAIN = 0.9;
/** Loop length of the noise buffer in seconds. */
export const NOISE_LOOP_SECONDS = 3;
/** Seed of the noise buffer. */
export const NOISE_SEED = 20261207;

export interface NoiseEngineOptions {
  /** Creates the context; returns null when WebAudio is unavailable. */
  createContext: () => AudioContextLike | null;
  /** Uniform random source for the noise buffer; defaults to a seeded generator. */
  random?: () => number;
}

export interface NoiseEngine {
  /** Builds the graph once; no-op while muted or without WebAudio. */
  init(): void;
  /** Resumes a suspended context (call on every user gesture); no-op when running or absent. */
  resume(): void;
  /** True once the graph exists. */
  readonly ready: boolean;
  /**
   * Sets noise level.
   *
   * @param v Noise level, dimensionless (gain = v * 0.2).
   * @param bright Low-pass brightness 0..1 (cutoff 1200 + 5000 * bright Hz).
   * @param whistle Whistle level, dimensionless (gain = whistle * 0.03).
   * @param whistleFrequency Whistle frequency in Hz.
   */
  level(v: number, bright?: number, whistle?: number, whistleFrequency?: number): void;
  /**
   * Short static burst with a falling whistle. Cancelled by `level(0)` and `stop()`.
   *
   * @param ms Duration in milliseconds.
   * @param v Noise level, dimensionless.
   */
  burst(ms?: number, v?: number): void;
  /** Cancels a pending burst and silences the noise. */
  stop(): void;
  /** Mutes (master 0, tau .03 s) or unmutes (master .9, tau .05 s). */
  setOn(on: boolean): void;
}

/**
 * Noise engine of the radio: looped pink noise through HP 240 Hz and LP into a
 * gain, plus a 600 Hz sine whistle. Port of `A.init/level/burst` of the POC.
 *
 * References: POC design/poc/shared/rm.js (A.init, A.level, A.burst). Noise
 * filter coefficients: "Kellet" pink noise (source not verified).
 */
export function createNoiseEngine(options: NoiseEngineOptions): NoiseEngine {
  let ctx: AudioContextLike | null = null;
  let master: GainLike | null = null;
  let noiseGain: GainLike | null = null;
  let lowPass: FilterLike | null = null;
  let whistleGain: GainLike | null = null;
  let osc: OscillatorLike | null = null;
  let on = true;
  let burstTimers: ReturnType<typeof setTimeout>[] = [];

  function clearBurst(): void {
    for (const timer of burstTimers) clearTimeout(timer);
    burstTimers = [];
  }

  function apply(v: number, bright: number, whistle: number, wf: number): void {
    if (ctx === null || !on || noiseGain === null) return;
    const tc = ctx.currentTime;
    noiseGain.gain.setTargetAtTime(v * 0.2, tc, 0.03);
    lowPass?.frequency.setTargetAtTime(1200 + 5000 * bright, tc, 0.04);
    whistleGain?.gain.setTargetAtTime(whistle * 0.03, tc, 0.04);
    osc?.frequency.setTargetAtTime(wf, tc, 0.05);
  }

  function resume(): void {
    if (ctx === null || ctx.state === "running" || ctx.resume === undefined) return;
    try {
      ctx.resume().catch(() => undefined);
    } catch {
      /* resume is best effort */
    }
  }

  function init(): void {
    if (ctx !== null || !on) return;
    try {
      const c = options.createContext();
      if (c === null) return;
      const random = options.random ?? seededRandom(NOISE_SEED);
      const m = c.createGain();
      m.gain.value = MASTER_GAIN;
      m.connect(c.destination);
      const length = Math.round(c.sampleRate * NOISE_LOOP_SECONDS);
      const buffer = c.createBuffer(1, length, c.sampleRate);
      fillPinkNoise(buffer.getChannelData(0), random);
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 240;
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3000;
      const ng = c.createGain();
      ng.gain.value = 0;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(ng);
      ng.connect(m);
      src.start();
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = 600;
      const wg = c.createGain();
      wg.gain.value = 0;
      o.connect(wg);
      wg.connect(m);
      o.start();
      ctx = c;
      master = m;
      noiseGain = ng;
      lowPass = lp;
      whistleGain = wg;
      osc = o;
    } catch {
      ctx = null;
      return;
    }
    resume();
  }

  function level(v: number, bright = 0.5, whistle = 0, whistleFrequency = 600): void {
    if (v === 0) clearBurst();
    apply(v, bright, whistle, whistleFrequency);
  }

  function burst(ms = 420, v = 0.4): void {
    if (ctx === null || !on) return;
    clearBurst();
    apply(v, 0.8, 1, 1500);
    burstTimers = [
      setTimeout(() => apply(v * 0.7, 0.6, 1, 300), ms * 0.5),
      setTimeout(() => {
        burstTimers = [];
        apply(0, 0.5, 0, 600);
      }, ms),
    ];
  }

  function stop(): void {
    clearBurst();
    apply(0, 0.5, 0, 600);
  }

  function setOn(next: boolean): void {
    if (!next) clearBurst();
    on = next;
    if (ctx === null || master === null) return;
    if (next) resume();
    master.gain.setTargetAtTime(next ? MASTER_GAIN : 0, ctx.currentTime, next ? 0.05 : 0.03);
  }

  return {
    init,
    resume,
    get ready() {
      return ctx !== null;
    },
    level,
    burst,
    stop,
    setOn,
  };
}
