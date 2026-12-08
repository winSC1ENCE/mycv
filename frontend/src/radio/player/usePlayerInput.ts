import { onBeforeUnmount, onMounted, type Ref } from "vue";
import { useRadioPlayerStore } from "../stores/player";
import { useSwipe } from "./useSwipe";

/** Tap on the right of this share of the width goes forward, left goes back. */
export const TAP_FORWARD_FROM = 0.35;
/** Horizontal swipe: distance [px] or speed [px/ms] that turns the page. */
export const SWIPE_X_DISTANCE = 60;
export const SWIPE_X_SPEED = 0.5;
/** Swipe down: distance [px] or speed [px/ms] that closes the player. */
export const SWIPE_DOWN_DISTANCE = 120;
export const SWIPE_DOWN_SPEED = 0.6;

/** Decision of a finished swipe: `next`, `prev`, `close` or `none`. */
export function swipeAction(
  axis: "x" | "y",
  dx: number,
  dy: number,
  v: number,
): "next" | "prev" | "close" | "none" {
  if (axis === "y") return dy > SWIPE_DOWN_DISTANCE || v > SWIPE_DOWN_SPEED ? "close" : "none";
  if (Math.abs(dx) > SWIPE_X_DISTANCE || Math.abs(v) > SWIPE_X_SPEED)
    return dx < 0 ? "next" : "prev";
  return "none";
}

/** True when the tap at `x` (relative to the box) goes forward. */
export function tapGoesForward(x: number, left: number, width: number): boolean {
  return (x - left) / width > TAP_FORWARD_FROM;
}

/** Elements of the player the input needs. */
export interface InputTargets {
  root: Ref<HTMLElement | null>;
  body: Ref<HTMLElement | null>;
  /** True when the body scrolls (then only horizontal swipes count). */
  scrolls: () => boolean;
}

/**
 * Input of the player (POC `show.js`): tap right forward and left back, hold
 * 260 ms pauses (the machine starts the timer), swipe horizontal turns the
 * page, swipe down closes (the overlay follows the finger), Escape closes,
 * arrow keys and Space step and toggle while the player is open and no dialog
 * is open.
 */
export function usePlayerInput(targets: InputTargets): { refresh: () => void } {
  const player = useRadioPlayerStore();
  let wasHold = false;

  const swipe = useSwipe(targets.root, {
    axes: () => (targets.scrolls() ? "x" : "xy"),
    ignore: (e) => (e.target as Element | null)?.closest("button,a,input,.tlbox") != null,
    start: () => {
      player.dispatch({ type: "HOLD_END" });
    },
    drag: (axis, _dx, dy) => {
      const root = targets.root.value;
      if (root === null || axis !== "y" || dy <= 0) return;
      root.classList.add("drag");
      root.style.transform = `translateY(${dy}px)`;
    },
    end: (axis, dx, dy, v) => {
      const root = targets.root.value;
      root?.classList.remove("drag");
      const action = swipeAction(axis, dx, dy, v);
      if (root !== null && axis === "y") root.style.transform = "";
      if (action === "close") player.leave();
      if (action === "next") player.showNext();
      else if (action === "prev") player.showPrev();
    },
    cancel: () => {
      const root = targets.root.value;
      root?.classList.remove("drag");
      if (root !== null) root.style.transform = "";
    },
  });

  function release(): void {
    if (player.held) wasHold = true;
    player.dispatch({ type: "HOLD_END" });
  }

  function onPointerdown(e: PointerEvent): void {
    if ((e.target as Element | null)?.closest("button") != null) return;
    wasHold = false;
    player.dispatch({ type: "HOLD_START" });
  }

  function onClick(e: MouseEvent): void {
    const body = targets.body.value;
    if (body === null) return;
    if ((e.target as Element | null)?.closest("button,a") != null || wasHold) {
      wasHold = false;
      return;
    }
    const r = body.getBoundingClientRect();
    if (tapGoesForward(e.clientX, r.left, r.width)) player.showNext();
    else player.showPrev();
  }

  function onKeydown(e: KeyboardEvent): void {
    if (!player.open || document.querySelector("dialog[open]") !== null) return;
    const target = e.target as Element | null;
    if (target?.closest?.(".tlbox") != null) return;
    if (e.key === "Escape") player.leave();
    else if (e.key === "ArrowRight") player.showNext();
    else if (e.key === "ArrowLeft") player.showPrev();
    else if (e.key === " " && target?.closest?.("button") == null) {
      e.preventDefault();
      player.togglePlay();
    }
  }

  onMounted(() => {
    const body = targets.body.value;
    body?.addEventListener("pointerdown", onPointerdown);
    body?.addEventListener("pointerup", release);
    body?.addEventListener("pointercancel", release);
    body?.addEventListener("pointerleave", release);
    body?.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeydown);
  });
  onBeforeUnmount(() => {
    const body = targets.body.value;
    body?.removeEventListener("pointerdown", onPointerdown);
    body?.removeEventListener("pointerup", release);
    body?.removeEventListener("pointercancel", release);
    body?.removeEventListener("pointerleave", release);
    body?.removeEventListener("click", onClick);
    document.removeEventListener("keydown", onKeydown);
  });

  return swipe;
}
