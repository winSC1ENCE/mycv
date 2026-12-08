import { describe, expect, it, vi } from "vitest";
import { FakeClock } from "@/radio/core/clock";
import { easeInOutQuad } from "@/radio/core/math";
import { TUNE_SWEEP_MS, createTuneSweep, type SweepFrame } from "@/radio/home/useTuneSweep";

function setup(reduced = false) {
  const clock = new FakeClock();
  const frames: SweepFrame[] = [];
  const sweep = createTuneSweep({
    clock,
    isReduced: () => reduced,
    onFrame: (f) => frames.push(f),
  });
  return { clock, frames, sweep };
}

describe("tune sweep", () => {
  it("takes 520 ms and eases in and out (quadratic)", () => {
    const { clock, frames, sweep } = setup();
    const done = vi.fn();
    sweep.start(0.1, 0.9, done);
    expect(TUNE_SWEEP_MS).toBe(520);
    expect(frames[0]).toEqual({ progress: 0, position: 0.1 });
    expect(sweep.active).toBe(true);
    clock.advance(512);
    expect(done).not.toHaveBeenCalled();
    clock.advance(16);
    expect(done).toHaveBeenCalledTimes(1);
    expect(sweep.active).toBe(false);
    const last = frames[frames.length - 1];
    expect(last).toEqual({ progress: 1, position: 0.9 });
    // Every frame follows the easing curve exactly.
    for (const f of frames) {
      expect(f.position).toBeCloseTo(0.1 + 0.8 * easeInOutQuad(f.progress), 12);
    }
    // The curve is slow at both ends and fast in the middle.
    const early = frames.find((f) => f.progress > 0.2 && f.progress < 0.3);
    expect(early).toBeDefined();
    expect((early?.position ?? 0) - 0.1).toBeLessThan(0.8 * (early?.progress ?? 0));
    expect(clock.pending).toBe(0);
  });

  it("a second start supersedes the first (token)", () => {
    const { clock, sweep } = setup();
    const first = vi.fn();
    const second = vi.fn();
    sweep.start(0, 0.5, first);
    clock.advance(200);
    sweep.start(0.2, 1, second);
    clock.advance(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(clock.pending).toBe(0);
  });

  it("cancel stops the sweep without calling done", () => {
    const { clock, sweep } = setup();
    const done = vi.fn();
    sweep.start(0, 1, done);
    clock.advance(100);
    sweep.cancel();
    expect(sweep.active).toBe(false);
    clock.advance(1000);
    expect(done).not.toHaveBeenCalled();
    expect(clock.pending).toBe(0);
  });

  it("takes 0 ms under reduced motion: one frame at the target, done at once", () => {
    const { clock, frames, sweep } = setup(true);
    const done = vi.fn();
    sweep.start(0.2, 0.7, done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(frames).toEqual([{ progress: 1, position: 0.7 }]);
    expect(clock.pending).toBe(0);
  });

  it("sweeps backwards too", () => {
    const { clock, frames, sweep } = setup();
    sweep.start(0.8, 0.2, () => undefined);
    clock.advance(600);
    expect(frames[frames.length - 1]?.position).toBeCloseTo(0.2, 12);
    expect(Math.min(...frames.map((f) => f.position))).toBeGreaterThanOrEqual(0.2 - 1e-12);
  });
});
