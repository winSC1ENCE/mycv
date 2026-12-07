import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import {
  SWIPE_DOWN_DISTANCE,
  SWIPE_DOWN_SPEED,
  SWIPE_X_DISTANCE,
  SWIPE_X_SPEED,
  TAP_FORWARD_FROM,
  swipeAction,
  tapGoesForward,
} from "@/radio/player/usePlayerInput";
import { WARP_HOLD_MS, useHoldButton } from "@/radio/player/useHoldButton";
import { HOLD_MS } from "@/radio/core/machine";

describe("thresholds of the POC", () => {
  it("has the documented values", () => {
    expect(TAP_FORWARD_FROM).toBe(0.35);
    expect(HOLD_MS).toBe(260);
    expect(SWIPE_X_DISTANCE).toBe(60);
    expect(SWIPE_X_SPEED).toBe(0.5);
    expect(SWIPE_DOWN_DISTANCE).toBe(120);
    expect(SWIPE_DOWN_SPEED).toBe(0.6);
    expect(WARP_HOLD_MS).toBe(420);
  });

  it("tap: right of 35 percent forward, else back", () => {
    expect(tapGoesForward(100 + 34, 100, 100)).toBe(false);
    expect(tapGoesForward(100 + 35, 100, 100)).toBe(false);
    expect(tapGoesForward(100 + 36, 100, 100)).toBe(true);
    expect(tapGoesForward(10, 0, 390)).toBe(false);
    expect(tapGoesForward(300, 0, 390)).toBe(true);
  });

  it("horizontal swipe: distance over 60 px or speed over 0.5 px/ms", () => {
    expect(swipeAction("x", -61, 0, -0.1)).toBe("next");
    expect(swipeAction("x", 61, 0, 0.1)).toBe("prev");
    expect(swipeAction("x", -60, 0, -0.5)).toBe("none");
    expect(swipeAction("x", -20, 0, -0.51)).toBe("next");
    expect(swipeAction("x", 20, 0, 0.51)).toBe("prev");
  });

  it("swipe down: distance over 120 px or speed over 0.6 px/ms; up does not close", () => {
    expect(swipeAction("y", 0, 121, 0.1)).toBe("close");
    expect(swipeAction("y", 0, 120, 0.6)).toBe("none");
    expect(swipeAction("y", 0, 30, 0.61)).toBe("close");
    expect(swipeAction("y", 0, -200, -0.1)).toBe("none");
  });
});

describe("hold button (tap, warp)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function make(warpEnabled: boolean): {
    handlers: ReturnType<typeof useHoldButton>;
    log: string[];
  } {
    const log: string[] = [];
    let handlers: ReturnType<typeof useHoldButton> | undefined;
    mount(
      defineComponent({
        setup() {
          handlers = useHoldButton({
            dir: 1,
            warpEnabled: () => warpEnabled,
            onTap: () => log.push("tap"),
            onWarpStart: (d) => log.push(`warp ${d}`),
            onWarpStop: () => log.push("stop"),
          });
          return () => h("span");
        },
      }),
    );
    if (handlers === undefined) throw new Error("no handlers");
    return { handlers, log };
  }

  it("a short press steps once; the click that follows is swallowed", () => {
    const { handlers, log } = make(true);
    handlers.onPointerdown();
    vi.advanceTimersByTime(100);
    handlers.onPointerup();
    handlers.onClick(new MouseEvent("click", { detail: 1 }));
    expect(log).toEqual(["tap"]);
  });

  it("a click without pointer (keyboard) steps", () => {
    const { handlers, log } = make(true);
    handlers.onClick(new MouseEvent("click", { detail: 0 }));
    expect(log).toEqual(["tap"]);
  });

  it("holding 420 ms starts the warp, release stops it without a step", () => {
    const { handlers, log } = make(true);
    handlers.onPointerdown();
    vi.advanceTimersByTime(419);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(["warp 1"]);
    handlers.onPointerup();
    expect(log).toEqual(["warp 1", "stop"]);
  });

  it("leaving the button also stops the warp; cancel before 420 ms starts nothing", () => {
    const { handlers, log } = make(true);
    handlers.onPointerdown();
    vi.advanceTimersByTime(500);
    handlers.onPointerleave();
    expect(log).toEqual(["warp 1", "stop"]);
    log.length = 0;
    handlers.onPointerdown();
    handlers.onPointercancel();
    vi.advanceTimersByTime(1000);
    expect(log).toEqual([]);
  });

  it("no warp in the show, only taps", () => {
    const { handlers, log } = make(false);
    handlers.onPointerdown();
    vi.advanceTimersByTime(1000);
    handlers.onPointerup();
    expect(log).toEqual(["tap"]);
    const prevented = new Event("contextmenu", { cancelable: true });
    handlers.onContextmenu(prevented);
    expect(prevented.defaultPrevented).toBe(true);
  });
});
