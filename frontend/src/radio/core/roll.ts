import { clamp } from "./math";

/** One step of the flip clock: show `value` after `at` ms. */
export interface RollStep {
  value: number;
  at: number;
}

/** Longest roll in steps (POC `rollTo`). */
export const ROLL_MAX_STEPS = 7;

/**
 * Intermediate years of the flip clock between two years (POC `rollTo`):
 * `n = clamp(|to - from|, 1, 7)` steps at `ms * k / n`, values rounded.
 * An instant change (reduced motion, same year, `ms <= 0`) is one step at 0.
 *
 * @param from Year shown now [year].
 * @param to Target year [year].
 * @param ms Total duration [ms].
 * @param reduce True when reduced motion is requested.
 */
export function rollSteps(from: number, to: number, ms: number, reduce: boolean): RollStep[] {
  if (reduce || from === to || ms <= 0) return [{ value: to, at: 0 }];
  const n = clamp(Math.abs(to - from), 1, ROLL_MAX_STEPS);
  const steps: RollStep[] = [];
  for (let k = 1; k <= n; k++) {
    steps.push({ value: Math.round(from + ((to - from) * k) / n), at: (ms * k) / n });
  }
  return steps;
}
