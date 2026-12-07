import { clamp } from "./math";

/** Lower bound of the duration of a chapter [ms]. */
export const DUR_MIN_MS = 6000;
/** Upper bound of the duration of a chapter [ms]. */
export const DUR_MAX_MS = 10500;
/** Reading time per character [ms]. */
export const DUR_PER_CHAR_MS = 55;
/** Fixed part of the duration [ms]. */
export const DUR_BASE_MS = 3500;

/**
 * Duration of a chapter in auto mode: `clamp(len(line) * 55 + 3500, 6000, 10500)`
 * (design/poc/shared/show.js `durOf`; empirical POC values, no external source).
 *
 * @param line Text of the chapter in the current language [characters].
 * @returns Duration [ms].
 */
export function durOf(line: string): number {
  return clamp(line.length * DUR_PER_CHAR_MS + DUR_BASE_MS, DUR_MIN_MS, DUR_MAX_MS);
}

/** Format milliseconds as `m:ss` (rounded to whole seconds). */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Remaining time of the show [ms]: rest of the current chapter plus the full
 * duration of all following chapters.
 */
export function restMs(durations: readonly number[], index: number, elapsed: number): number {
  const current = durations[index] ?? 0;
  let rest = Math.max(0, current - elapsed);
  for (let k = index + 1; k < durations.length; k++) rest += durations[k] ?? 0;
  return rest;
}
