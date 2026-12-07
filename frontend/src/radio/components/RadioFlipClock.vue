<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  /** Calendar year, `null` shows placeholders. */
  year: number | null;
  label: string;
}>();

const digits = computed(() =>
  props.year === null ? ["-", "-", "-", "-"] : String(props.year).padStart(4, "0").split(""),
);
// The announcement lives in the timeline's aria-live region; the digits are decoration.
</script>

<template>
  <div class="radio-flip" data-testid="radio-flip">
    <span class="radio-flip__label">{{ label }}</span>
    <span class="radio-flip__digits" aria-hidden="true">
      <span v-for="(digit, i) in digits" :key="`${i}-${digit}`" class="radio-flip__digit">
        {{ digit }}
      </span>
    </span>
    <span class="radio-sr-only" data-testid="radio-flip-text">{{ year ?? "-" }}</span>
  </div>
</template>
