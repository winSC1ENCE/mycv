<template>
  <button
    type="button"
    class="chip"
    :aria-pressed="modelValue"
    :disabled="disabled"
    @click="emit('update:modelValue', !modelValue)"
  >
    <span v-if="color" class="sw" :style="{ background: color }" aria-hidden="true"></span>
    <slot>{{ label }}</slot>
  </button>
</template>

<script setup lang="ts">
defineProps<{ modelValue: boolean; label?: string; color?: string; disabled?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();
</script>

<style scoped>
.chip {
  min-height: 40px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  font-weight: 600;
  font-size: 0.88rem;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.chip[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
}
.chip:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.sw {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
@media (max-width: 720px) {
  .chip {
    min-height: 44px;
  }
}
</style>
