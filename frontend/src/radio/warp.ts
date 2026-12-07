import { onBeforeUnmount, ref } from "vue";

/** Hold time before the repeat ("warp") starts, in milliseconds. */
export const WARP_DELAY_MS = 450;
/** Time between two warp steps, in milliseconds. */
export const WARP_INTERVAL_MS = 90;

/** True when the visitor asked for less motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Long-press repeat for the flip clock buttons. `start` steps once at once;
 * holding longer than `WARP_DELAY_MS` repeats every `WARP_INTERVAL_MS` until
 * `stop` or until `step` returns false (end of the axis). With
 * `prefers-reduced-motion` there is no warp: a press is a single step.
 *
 * @param step Moves the selection by a delta; returns false when it did not move.
 * @param onSettled Called once a warp ends (to announce the final station).
 */
export function useWarp(step: (delta: number) => boolean, onSettled: () => void = () => {}) {
  const warping = ref(false);
  let delayTimer: ReturnType<typeof setTimeout> | null = null;
  let repeatTimer: ReturnType<typeof setInterval> | null = null;

  function clear(): void {
    if (delayTimer !== null) clearTimeout(delayTimer);
    if (repeatTimer !== null) clearInterval(repeatTimer);
    delayTimer = null;
    repeatTimer = null;
  }

  function stop(): void {
    clear();
    if (warping.value) {
      warping.value = false;
      onSettled();
    }
  }

  function start(delta: number): void {
    clear();
    if (!step(delta) || prefersReducedMotion()) return;
    delayTimer = setTimeout(() => {
      warping.value = true;
      repeatTimer = setInterval(() => {
        if (!step(delta)) stop();
      }, WARP_INTERVAL_MS);
    }, WARP_DELAY_MS);
  }

  onBeforeUnmount(clear);
  return { warping, start, stop };
}
