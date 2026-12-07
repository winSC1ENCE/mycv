import { onBeforeUnmount, onMounted, type Ref } from "vue";

export type SwipeAxis = "x" | "y";

export interface SwipeOptions {
  /** Axes that react; `x`, `y` or both (`xy`). Read at every pointerdown. */
  axes: () => "x" | "y" | "xy";
  /** True for events that must not start a swipe (buttons, links, the timeline). */
  ignore: (event: PointerEvent) => boolean;
  start: () => void;
  drag: (axis: SwipeAxis, dx: number, dy: number) => void;
  /** Swipe finished; `v` is the speed along the axis [px/ms], signed. */
  end: (axis: SwipeAxis, dx: number, dy: number, v: number) => void;
  cancel: () => void;
}

/** Movement before the axis is decided [px]. */
export const SWIPE_SLOP = 9;
/** One axis must exceed the other by this factor. */
export const SWIPE_AXIS_RATIO = 1.2;

interface Gesture {
  x: number;
  y: number;
  t: number;
  axis: SwipeAxis | null;
  id: number;
  axes: "x" | "y" | "xy";
}

/**
 * Swipe recogniser on pointer events (port of POC `RM.swipe`). Sets
 * `touch-action` from the allowed axes, captures the pointer once the axis is
 * known and swallows the click that follows a swipe.
 *
 * @param target Element that receives the pointer events.
 * @param options Callbacks and axis rule.
 * @returns `refresh` re-reads the axis rule (after the content changed).
 */
export function useSwipe(
  target: Ref<HTMLElement | null>,
  options: SwipeOptions,
): { refresh: () => void } {
  let gesture: Gesture | null = null;

  function refresh(): void {
    const el = target.value;
    if (el === null) return;
    const axes = options.axes();
    el.style.touchAction = axes === "xy" ? "none" : axes === "x" ? "pan-y" : "pan-x";
  }

  function onDown(e: PointerEvent): void {
    if (e.button > 0 || options.ignore(e)) return;
    refresh();
    gesture = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      axis: null,
      id: e.pointerId,
      axes: options.axes(),
    };
  }

  function onMove(e: PointerEvent): void {
    const g = gesture;
    if (g === null || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.axis === null) {
      if (Math.abs(dx) < SWIPE_SLOP && Math.abs(dy) < SWIPE_SLOP) return;
      const axis: SwipeAxis | null =
        Math.abs(dx) > Math.abs(dy) * SWIPE_AXIS_RATIO
          ? "x"
          : Math.abs(dy) > Math.abs(dx) * SWIPE_AXIS_RATIO
            ? "y"
            : null;
      if (axis === null) return;
      if (!g.axes.includes(axis)) {
        gesture = null;
        return;
      }
      g.axis = axis;
      try {
        target.value?.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      options.start();
    }
    options.drag(g.axis, dx, dy);
  }

  function finish(e: PointerEvent, cancelled: boolean): void {
    const g = gesture;
    const el = target.value;
    if (g === null || el === null || e.pointerId !== g.id) return;
    gesture = null;
    if (g.axis === null) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const dt = Math.max(1, performance.now() - g.t);
    const v = (g.axis === "x" ? dx : dy) / dt;
    const kill = (ev: Event): void => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    el.addEventListener("click", kill, { capture: true, once: true });
    window.setTimeout(() => el.removeEventListener("click", kill, { capture: true }), 60);
    if (cancelled) options.cancel();
    else options.end(g.axis, dx, dy, v);
  }

  const up = (e: PointerEvent): void => finish(e, false);
  const cancel = (e: PointerEvent): void => finish(e, true);

  onMounted(() => {
    const el = target.value;
    if (el === null) return;
    refresh();
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
  });
  onBeforeUnmount(() => {
    const el = target.value;
    if (el === null) return;
    el.removeEventListener("pointerdown", onDown);
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", cancel);
  });

  return { refresh };
}
