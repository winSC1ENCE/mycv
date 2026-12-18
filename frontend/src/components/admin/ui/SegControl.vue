<template>
  <div class="seg" :class="{ mini }" role="group" :aria-label="ariaLabel">
    <button
      v-for="opt in options"
      :key="String(opt.value)"
      type="button"
      :aria-pressed="opt.value === modelValue"
      :disabled="opt.disabled"
      @click="emit('update:modelValue', opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>

<script setup lang="ts" generic="V extends string | number">
export interface SegOption<V> {
  value: V;
  label: string;
  disabled?: boolean;
}

defineProps<{
  modelValue: V;
  options: SegOption<V>[];
  ariaLabel?: string;
  /** Smaller variant for inline use (still 44 px on mobile). */
  mini?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: V] }>();
</script>

<style scoped>
.seg {
  display: inline-flex;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  overflow: hidden;
  flex-wrap: wrap;
}
.seg button {
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  background: none;
  font-weight: 600;
  font-size: 0.88rem;
}
.seg button + button {
  border-left: 1px solid var(--line);
}
.seg button[aria-pressed="true"] {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.seg button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.seg.mini {
  border-radius: 10px;
}
.seg.mini button {
  min-height: 32px;
  padding: 0 10px;
  font-size: 0.78rem;
}
@media (max-width: 720px) {
  .seg {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    width: 100%;
  }
  .seg button {
    padding: 0 4px;
  }
  .seg.mini button {
    min-height: 44px;
  }
}
</style>
