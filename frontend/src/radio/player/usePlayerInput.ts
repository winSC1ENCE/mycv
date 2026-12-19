import { onBeforeUnmount, onMounted, type Ref } from "vue";
import { useRadioPlayerStore } from "../stores/player";
import { useSwipe } from "./useSwipe";

/** Tap zones of the body: left third back, right third forward, middle play/pause. */
export const TAP_BACK_UNTIL = 1 / 3;
export const TAP_FORWARD_FROM = 2 / 3;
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

/** Action of a tap at `x` on a box: `prev` (left third), `next` (right third), else `toggle`. */
export function tapAction(x: number, left: number, width: number): "prev" | "next" | "toggle" {
  const share = (x - left) / width;
  if (share < TAP_BACK_UNTIL) return "prev";
  if (share > TAP_FORWARD_FROM) return "next";
  return "toggle";
}

/** Elements of the player the input needs. */
export interface InputTargets {
  root: Ref<HTMLElement | null>;
  body: Ref<HTMLElement | null>;
  /** True when the body scrolls (then only horizontal swipes count). */
  scrolls: () => boolean;
}

/**
 * Input of the player (POC `show.js`): tap right third forward, left third back,
 * middle play/pause (deviation from the POC: saves the buttons on phones), hold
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
    ignore: (e) =>
      (e.target as Element | null)?.closest("button,a,input,.tlbox,[role=slider]") != null,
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
    const action = tapAction(e.clientX, r.left, r.width);
    if (action === "next") player.showNext();
    else if (action === "prev") player.showPrev();
    else player.togglePlay();
  }

  function onKeydown(e: KeyboardEvent): void {
    if (!player.open || document.querySelector("dialog[open]") !== null) return;
    const target = e.target as Element | null;
    if (target?.closest?.(".tlbox") != null) return;
    // The progress slider uses the arrow keys to seek.
    if (e.key !== "Escape" && target?.closest?.("[role=slider]") != null) return;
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
