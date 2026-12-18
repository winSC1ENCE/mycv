<template>
  <label class="switch">
    <input
      type="checkbox"
      role="switch"
      :checked="modelValue"
      :disabled="disabled"
      @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
    <span class="track" aria-hidden="true"></span>
    <span v-if="label" class="switch__label">{{ label }}</span>
    <slot />
  </label>
</template>

<script setup lang="ts">
defineProps<{ modelValue: boolean; label?: string; disabled?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();
</script>

<style scoped>
.switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.9rem;
}
.switch input {
  position: absolute;
  opacity: 0;
  /* Covers the track: it receives the clicks (and the e2e pointer checks). */
  left: 0;
  top: 50%;
  width: 46px;
  height: 28px;
  margin: -14px 0 0;
  z-index: 1;
  cursor: pointer;
}
.track {
  width: 46px;
  height: 28px;
  border-radius: 999px;
  background: var(--line);
  position: relative;
  transition: background 0.15s;
  flex: none;
}
.track::after {
  content: "";
  position: absolute;
  top: 3px;
  left: 3px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: var(--shadow);
  transition: transform 0.15s;
}
input:checked + .track {
  background: var(--accent);
}
input:checked + .track::after {
  transform: translateX(18px);
}
input:focus-visible + .track {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}
input:disabled + .track {
  opacity: 0.5;
}
</style>
