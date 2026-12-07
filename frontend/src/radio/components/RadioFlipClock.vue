<script setup lang="ts">
import { computed } from "vue";
import { clockKeyDelta } from "../timeline";

const props = defineProps<{
  /** Calendar year, `null` shows placeholders. */
  year: number | null;
  label: string;
}>();
const emit = defineEmits<{
  /** Step the station by a delta (negative: newer, positive: older). */
  (e: "step", delta: number): void;
  /** A press on a step button started (delta) or ended (null) holding. */
  (e: "hold", delta: number | null): void;
}>();

const digits = computed(() =>
  props.year === null ? ["-", "-", "-", "-"] : String(props.year).padStart(4, "0").split(""),
);
// The announcement lives in the timeline's aria-live region; the digits are decoration.

function onKeydown(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const delta = clockKeyDelta(event.key);
  if (delta === null) return;
  event.preventDefault();
  emit("step", delta);
}

// Mouse and touch: press steps at once, holding warps (handled by the parent).
// Keyboard activation (click without pointer, detail 0) steps once per click.
function onPointerDown(event: PointerEvent, delta: number): void {
  if (event.button !== 0) return;
  emit("hold", delta);
}
function onClick(event: MouseEvent, delta: number): void {
  if (event.detail === 0) emit("step", delta);
}
</script>

<template>
  <div class="radio-flip" data-testid="radio-flip">
    <span class="radio-flip__label">{{ label }}</span>
    <button
      type="button"
      class="radio-btn radio-btn--tool"
      :aria-label="$t('radiomedia.clock.prev')"
      data-testid="radio-flip-prev"
      @pointerdown="onPointerDown($event, -1)"
      @pointerup="emit('hold', null)"
      @pointercancel="emit('hold', null)"
      @pointerleave="emit('hold', null)"
      @blur="emit('hold', null)"
      @click="onClick($event, -1)"
    >
      &#9650;
    </button>
    <span
      class="radio-flip__digits"
      role="group"
      tabindex="0"
      :aria-label="$t('radiomedia.clock.group')"
      data-testid="radio-flip-clock"
      @keydown="onKeydown"
    >
      <span class="radio-flip__digit-row" aria-hidden="true">
        <span v-for="(digit, i) in digits" :key="`${i}-${digit}`" class="radio-flip__digit">
          {{ digit }}
        </span>
      </span>
      <span class="radio-sr-only" data-testid="radio-flip-text">{{ year ?? "-" }}</span>
    </span>
    <button
      type="button"
      class="radio-btn radio-btn--tool"
      :aria-label="$t('radiomedia.clock.next')"
      data-testid="radio-flip-next"
      @pointerdown="onPointerDown($event, 1)"
      @pointerup="emit('hold', null)"
      @pointercancel="emit('hold', null)"
      @pointerleave="emit('hold', null)"
      @blur="emit('hold', null)"
      @click="onClick($event, 1)"
    >
      &#9660;
    </button>
  </div>
</template>
