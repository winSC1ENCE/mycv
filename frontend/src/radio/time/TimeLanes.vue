<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { DEFAULT_BAR_HEIGHT, DEFAULT_ROW_HEIGHT } from "../core/pick";
import { TIME_LANES } from "../core/types";
import { useRadioPlayerStore } from "../stores/player";
import { TID, laneId } from "../testids";
import { LANE_TOKEN, axisLabels, isRing, markStyle } from "./lanes";
import { useRadioTimeStore } from "./store";

/**
 * Lanes of the time travel (POC `lanes`): five lanes (milestones and projects on their own) with filter chips, bars and
 * points of all episodes, decade labels and the scrub area. Fixed height
 * (5 rows plus 22 px), all marks are absolutely placed. The bars box is the
 * slider (keys: arrows step, Home/End jump, Escape closes).
 */
const { t } = useI18n();
const player = useRadioPlayerStore();
const time = useRadioTimeStore();

const root = ref<HTMLElement | null>(null);
const bars = ref<HTMLElement | null>(null);
let dragging = false;

const model = computed(() => player.model);
const labels = computed(() => axisLabels(model.value.axis));
const current = computed(() => (player.warp === 0 ? time.current : null));
const valueNow = computed(() =>
  Math.max(model.value.axis.y0, Math.min(model.value.axis.y1 - 1, player.flipYear)),
);
const valueText = computed(() => {
  const e = time.current ?? time.visible[time.visible.length - 1];
  return e === undefined
    ? t("radiotime.empty")
    : t("radiotime.sliderText", {
        n: time.position.n,
        total: time.position.total,
        title: e.title,
        year: e.year,
      });
});

function pointerPick(e: PointerEvent): void {
  const box = bars.value;
  const host = root.value;
  if (box === null || host === null) return;
  const r = box.getBoundingClientRect();
  const rowHeight =
    r.height > 0
      ? parseFloat(getComputedStyle(host).getPropertyValue("--rowh")) || DEFAULT_ROW_HEIGHT
      : DEFAULT_ROW_HEIGHT;
  const barHeight =
    r.height > 0
      ? parseFloat(getComputedStyle(host).getPropertyValue("--bh")) || DEFAULT_BAR_HEIGHT
      : DEFAULT_BAR_HEIGHT;
  time.scrubTo(
    time.pick({
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      width: r.width,
      rowHeight,
      barHeight,
    }),
  );
}

function onDown(e: PointerEvent): void {
  if ((e.target as Element | null)?.closest(".ln") != null) return;
  dragging = true;
  try {
    root.value?.setPointerCapture(e.pointerId);
  } catch {
    // The pointer is gone (synthetic event): the scrub still works without capture.
  }
  pointerPick(e);
}

function onMove(e: PointerEvent): void {
  if (dragging) pointerPick(e);
}

function onEnd(): void {
  if (!dragging) return;
  dragging = false;
  time.scrubEnd();
}

function onKeydown(e: KeyboardEvent): void {
  switch (e.key) {
    case "ArrowRight":
    case "ArrowUp":
      e.preventDefault();
      player.showNext();
      break;
    case "ArrowLeft":
    case "ArrowDown":
      e.preventDefault();
      player.showPrev();
      break;
    case "Home":
      e.preventDefault();
      time.jump(0);
      break;
    case "End":
      e.preventDefault();
      time.jump(time.visible.length - 1);
      break;
    case "Escape":
      e.preventDefault();
      player.leave();
      break;
  }
}
</script>

<template>
  <div
    ref="root"
    class="tl lanes"
    :data-testid="TID.tl"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onEnd"
    @pointercancel="onEnd"
  >
    <div class="lnl" role="group" :aria-label="t('radiotime.filter')">
      <button
        v-for="lane in TIME_LANES"
        :key="lane"
        type="button"
        class="ln"
        :class="{ cur: current?.lane === lane }"
        :style="{ '--kc': `var(--c-${LANE_TOKEN[lane]})` }"
        :data-testid="laneId(lane)"
        :aria-pressed="time.active.has(lane)"
        @click.stop="time.toggle(lane)"
      >
        <i />{{ t(`radiodomain.lane.${lane}`) }}
      </button>
    </div>
    <div
      ref="bars"
      class="bars"
      role="slider"
      tabindex="0"
      :aria-label="t('radiotime.slider')"
      :aria-valuemin="model.axis.y0"
      :aria-valuemax="model.axis.y1 - 1"
      :aria-valuenow="valueNow"
      :aria-valuetext="valueText"
      @keydown="onKeydown"
    >
      <span
        v-for="(lane, r) in TIME_LANES"
        :key="lane"
        class="band"
        :class="{ cur: current?.lane === lane }"
        :style="{ top: `calc(${r} * var(--rowh))`, '--kc': `var(--c-${LANE_TOKEN[lane]})` }"
      />
      <span
        v-for="e in model.episodes"
        :key="e.id"
        :class="[
          e.point ? 'd' : 'bar',
          { off: !time.active.has(e.lane), cur: current?.id === e.id, lock: isRing(e) },
        ]"
        :data-id="e.id"
        :style="markStyle(e)"
      />
      <span v-for="tick in labels" :key="tick.year" class="ax" :style="{ left: tick.left }">{{
        tick.year
      }}</span>
    </div>
  </div>
</template>
