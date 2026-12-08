import { onBeforeUnmount } from "vue";

/** Hold time of Next/Previous that starts the warp through the years [ms]. */
export const WARP_HOLD_MS = 420;

export interface HoldButtonOptions {
  /** Warp direction of this button. */
  dir: 1 | -1;
  /** True while the warp is available (time travel). */
  warpEnabled: () => boolean;
  /** Short press (and keyboard activation). */
  onTap: () => void;
  onWarpStart: (dir: 1 | -1) => void;
  onWarpStop: () => void;
}

/**
 * Press handling of Next/Previous (POC `holdBtn`): a short press steps, holding
 * for 420 ms in the time travel starts the warp, releasing stops it. Pointer
 * presses are handled on `pointerup`; the click that follows is swallowed, a
 * click without pointer (keyboard, `detail === 0`) steps as well.
 */
export function useHoldButton(options: HoldButtonOptions): {
  onPointerdown: () => void;
  onPointerup: () => void;
  onPointercancel: () => void;
  onPointerleave: () => void;
  onClick: (event: MouseEvent) => void;
  onContextmenu: (event: Event) => void;
} {
  let timer = 0;
  let warping = false;
  let tapped = false;

  function clear(): void {
    window.clearTimeout(timer);
    timer = 0;
  }

  function release(): void {
    clear();
    if (warping) {
      warping = false;
      options.onWarpStop();
    }
  }

  onBeforeUnmount(clear);

  return {
    onPointerdown: () => {
      warping = false;
      clear();
      if (options.warpEnabled()) {
        timer = window.setTimeout(() => {
          warping = true;
          options.onWarpStart(options.dir);
        }, WARP_HOLD_MS);
      }
    },
    onPointerup: () => {
      if (warping) {
        release();
        return;
      }
      clear();
      options.onTap();
      tapped = true;
    },
    onPointercancel: release,
    onPointerleave: release,
    onClick: (event) => {
      if (tapped) {
        tapped = false;
        return;
      }
      if (event.detail === 0) options.onTap();
    },
    onContextmenu: (event) => event.preventDefault(),
  };
}
