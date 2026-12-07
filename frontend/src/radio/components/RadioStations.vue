<script setup lang="ts">
import type { Lane } from "../types";

const props = defineProps<{
  stations: Lane[];
  current: Lane | null;
  counts: Record<Lane, number>;
}>();
const emit = defineEmits<{
  (e: "select", lane: Lane): void;
  (e: "next"): void;
  (e: "prev"): void;
}>();

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    event.preventDefault();
    emit("next");
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    emit("prev");
  }
}

// Roving tabindex: the current station (or the first one when idle) is the tab stop.
function tabIndexFor(lane: Lane): number {
  const active = props.current ?? props.stations[0];
  return lane === active ? 0 : -1;
}
</script>

<template>
  <nav class="radio-stations" :aria-label="$t('radio.stations.label')">
    <ul class="radio-stations__list" @keydown="onKeydown">
      <li v-for="lane in stations" :key="lane">
        <button
          type="button"
          class="radio-station"
          :class="[`radio-station--${lane}`, { 'is-current': lane === current }]"
          :aria-current="lane === current ? 'true' : undefined"
          :tabindex="tabIndexFor(lane)"
          :data-lane="lane"
          @click="emit('select', lane)"
        >
          <span class="radio-station__name">{{ $t(`radio.lanes.${lane}`) }}</span>
          <span class="radio-station__count">{{ counts[lane] }}</span>
        </button>
      </li>
    </ul>
    <p class="radio-stations__hint">{{ $t("radio.stations.hint") }}</p>
  </nav>
</template>
