<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { mmss, restMs } from "../core/duration";
import { clamp } from "../core/math";
import { useRadioPlayerStore } from "../stores/player";

/** Step of the arrow keys on the progress slider [ms]. */
const KEY_STEP_MS = 5000;

/**
 * Elapsed time, bar, total and remaining time; the rest line is reserved from the start.
 * The bar is a slider: click, drag (mouse, finger, pen) or arrow keys move inside the
 * current chapter, and a speaking clip jumps along (`SEEK`).
 */
const player = useRadioPlayerStore();
const { t } = useI18n();
const bar = ref<HTMLElement | null>(null);
/** Pointer that drags the bar, or null. */
const dragging = ref<number | null>(null);
const fill = computed(() =>
  player.ended ? 1 : player.dur === 0 ? 0 : Math.min(1, Math.max(0, player.elapsed / player.dur)),
);
// The current chapter counts with its live length (a speaking clip reports its own total).
const rest = computed(() =>
  restMs(
    player.state.seq.map((item, i) => (i === player.seqIndex ? player.dur : item.dur)),
    player.seqIndex,
    player.elapsed,
  ),
);
const seekable = computed(() => !player.ended && player.dur > 0);

function seekTo(ms: number): void {
  if (!seekable.value) return;
  player.dispatch({ type: "SEEK", ms: clamp(ms, 0, player.dur) });
}

/** Position on the bar of a pointer at `clientX` [ms]. */
function msAt(clientX: number): number {
  const el = bar.value;
  if (el === null) return 0;
  const r = el.getBoundingClientRect();
  return r.width <= 0 ? 0 : clamp((clientX - r.left) / r.width, 0, 1) * player.dur;
}

function onPointerdown(e: PointerEvent): void {
  if (e.button > 0 || !seekable.value) return;
  e.preventDefault();
  dragging.value = e.pointerId;
  try {
    bar.value?.setPointerCapture(e.pointerId);
  } catch {
    /* pointer already gone */
  }
  seekTo(msAt(e.clientX));
}

function onPointermove(e: PointerEvent): void {
  if (dragging.value === e.pointerId) seekTo(msAt(e.clientX));
}

function onPointerup(e: PointerEvent): void {
  if (dragging.value !== e.pointerId) return;
  dragging.value = null;
}

function onKeydown(e: KeyboardEvent): void {
  const moves: Record<string, () => number> = {
    ArrowRight: () => player.elapsed + KEY_STEP_MS,
    ArrowUp: () => player.elapsed + KEY_STEP_MS,
    ArrowLeft: () => player.elapsed - KEY_STEP_MS,
    ArrowDown: () => player.elapsed - KEY_STEP_MS,
    Home: () => 0,
    End: () => player.dur,
  };
  const move = moves[e.key];
  if (move === undefined) return;
  e.preventDefault();
  e.stopPropagation();
  seekTo(move());
}
</script>

<template>
  <div class="prog">
    <span class="tm">{{ mmss(player.elapsed) }}</span>
    <div
      ref="bar"
      class="pbar"
      :class="{ drag: dragging !== null }"
      role="slider"
      :tabindex="seekable ? 0 : -1"
      :aria-label="t('radioplayer.seek')"
      :aria-valuemin="0"
      :aria-valuemax="Math.round(player.dur / 1000)"
      :aria-valuenow="Math.round(player.elapsed / 1000)"
      :aria-valuetext="`${mmss(player.elapsed)} / ${mmss(player.dur)}`"
      :aria-disabled="!seekable || undefined"
      data-testid="radio-player-seek"
      @pointerdown="onPointerdown"
      @pointermove="onPointermove"
      @pointerup="onPointerup"
      @pointercancel="onPointerup"
      @keydown="onKeydown"
    >
      <u :style="{ width: `${fill * 100}%` }" />
      <i class="knob" :style="{ left: `${fill * 100}%` }" />
    </div>
    <span class="tm">{{ mmss(player.dur) }}</span>
    <span class="rest">{{ t("radioplayer.rest", { time: mmss(rest) }) }}</span>
  </div>
</template>
