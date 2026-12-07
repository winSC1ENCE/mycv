<script setup lang="ts">
import { computed } from "vue";
import { SIGNAL_HEIGHTS } from "./signal";

const props = defineProps<{ level: number; decorative?: boolean }>();
const label = computed(() => `Signal ${props.level}/5`);
</script>

<template>
  <span
    class="rfx-sig"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : label"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <i
      v-for="(h, k) in SIGNAL_HEIGHTS"
      :key="k"
      :class="{ on: k < level }"
      :style="{ height: `${h}px` }"
    />
  </span>
</template>

<style>
.rfx-sig {
  display: inline-flex;
  gap: 2px;
  align-items: flex-end;
  height: 15px;
  color: var(--accent, currentColor);
}
.rfx-sig i {
  width: 4px;
  border-radius: 1px;
  background: currentColor;
  opacity: 0.2;
  transition: opacity 0.15s;
}
.rfx-sig i.on {
  opacity: 1;
}
</style>
