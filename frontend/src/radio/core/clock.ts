/**
 * Time source of the radio core. All timers of the state machine go through
 * this interface so tests can run with `FakeClock` instead of real time.
 */

/** Opaque timer handle. */
export type TimerHandle = number;

export interface Clock {
  /** Current time [ms], monotonic. */
  now(): number;
  setTimeout(callback: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
  setInterval(callback: () => void, ms: number): TimerHandle;
  clearInterval(handle: TimerHandle): void;
  /** Next animation frame; the callback receives the frame time [ms]. */
  requestFrame(callback: (now: number) => void): TimerHandle;
  cancelFrame(handle: TimerHandle): void;
}

/** Clock backed by the browser (`performance.now`, `setTimeout`, `requestAnimationFrame`). */
export const realClock: Clock = {
  now: () => performance.now(),
  setTimeout: (cb, ms) => window.setTimeout(cb, ms),
  clearTimeout: (h) => window.clearTimeout(h),
  setInterval: (cb, ms) => window.setInterval(cb, ms),
  clearInterval: (h) => window.clearInterval(h),
  requestFrame: (cb) => window.requestAnimationFrame(cb),
  cancelFrame: (h) => window.cancelAnimationFrame(h),
};

interface Scheduled {
  id: number;
  at: number;
  /** Repeat period [ms]; 0 for one-shot timers and frames. */
  every: number;
  frame: boolean;
  run: (now: number) => void;
}

/** Duration of one fake animation frame [ms] (60 Hz, rounded). */
export const FAKE_FRAME_MS = 16;

/** Deterministic clock for tests: time moves only through `advance`. */
export class FakeClock implements Clock {
  private time = 0;
  private nextId = 1;
  private queue: Scheduled[] = [];

  now(): number {
    return this.time;
  }

  setTimeout(callback: () => void, ms: number): TimerHandle {
    return this.add(ms, 0, false, () => callback());
  }

  clearTimeout(handle: TimerHandle): void {
    this.remove(handle);
  }

  setInterval(callback: () => void, ms: number): TimerHandle {
    return this.add(ms, ms, false, () => callback());
  }

  clearInterval(handle: TimerHandle): void {
    this.remove(handle);
  }

  requestFrame(callback: (now: number) => void): TimerHandle {
    const next = (Math.floor(this.time / FAKE_FRAME_MS) + 1) * FAKE_FRAME_MS;
    return this.add(next - this.time, 0, true, callback);
  }

  cancelFrame(handle: TimerHandle): void {
    this.remove(handle);
  }

  /** Number of pending timers, intervals and frames (cleanup checks). */
  get pending(): number {
    return this.queue.length;
  }

  /** Move time forward by `ms` and run everything that falls due, in order. */
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      const due = this.queue
        .filter((s) => s.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (due === undefined) break;
      this.time = due.at;
      if (due.every > 0) due.at += due.every;
      else this.remove(due.id);
      due.run(this.time);
    }
    this.time = target;
  }

  private add(ms: number, every: number, frame: boolean, run: (now: number) => void): TimerHandle {
    const id = this.nextId++;
    this.queue.push({ id, at: this.time + Math.max(0, ms), every, frame, run });
    return id;
  }

  private remove(id: number): void {
    this.queue = this.queue.filter((s) => s.id !== id);
  }
}
