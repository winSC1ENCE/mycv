<template>
  <div
    ref="root"
    class="level"
    :class="{ tipping: shown !== null }"
    role="group"
    :aria-label="label ?? t('adminUi.levelGroup')"
    @mouseleave="hover = null"
    @focusout="onFocusOut"
    @keydown="onKeydown"
  >
    <button
      v-for="n in levels"
      :key="n"
      type="button"
      :data-on="n <= modelValue"
      :data-pre="shown !== null && n <= shown"
      :aria-label="t('adminUi.levelOption', { n, name: name(n) })"
      :aria-pressed="n === modelValue"
      :tabindex="n === focusable ? 0 : -1"
      :disabled="disabled"
      @click="select(n)"
      @mouseenter="hover = n"
      @focus="focused = n"
    >
      <span></span>
    </button>
    <span class="lvl-tip" aria-hidden="true">{{
      shown !== null ? `${shown} ${name(shown)}` : ""
    }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

const props = withDefaults(
  defineProps<{
    /** Current level 1..5 (0 = none). */
    modelValue: number;
    /** Accessible group label, e.g. "Level Python". */
    label?: string;
    disabled?: boolean;
  }>(),
  { label: undefined },
);
const emit = defineEmits<{ "update:modelValue": [value: number] }>();
const { t } = useI18n();

const levels = [1, 2, 3, 4, 5];
const root = ref<HTMLElement | null>(null);
const hover = ref<number | null>(null);
const focused = ref<number | null>(null);
const shown = computed(() => hover.value ?? focused.value);
const focusable = computed(() =>
  props.modelValue >= 1 && props.modelValue <= 5 ? props.modelValue : 1,
);

function name(n: number): string {
  return t(`adminUi.levels.${n}`);
}

function select(n: number): void {
  if (n !== props.modelValue) emit("update:modelValue", n);
}

function onFocusOut(e: FocusEvent): void {
  if (!root.value?.contains(e.relatedTarget as Node | null)) focused.value = null;
}

function onKeydown(e: KeyboardEvent): void {
  const step =
    e.key === "ArrowRight" || e.key === "ArrowUp"
      ? 1
      : e.key === "ArrowLeft" || e.key === "ArrowDown"
        ? -1
        : 0;
  if (!step || props.disabled) return;
  e.preventDefault();
  const base = focused.value ?? focusable.value;
  const next = Math.min(5, Math.max(1, base + step));
  select(next);
  const buttons = root.value?.querySelectorAll<HTMLButtonElement>("button");
  buttons?.[next - 1]?.focus();
}
</script>

<style scoped>
.level {
  display: inline-flex;
  gap: 4px;
  position: relative;
}
.level button {
  width: 30px;
  height: 44px;
  border: 0;
  background: none;
  padding: 0;
  display: grid;
  align-items: end;
  justify-items: center;
}
.level button span {
  display: block;
  width: 18px;
  border-radius: 5px;
  background: var(--line);
  transition: background 0.12s;
}
.level button[data-on="true"] span {
  background: var(--accent);
}
.level button:nth-child(1) span {
  height: 12px;
}
.level button:nth-child(2) span {
  height: 18px;
}
.level button:nth-child(3) span {
  height: 24px;
}
.level button:nth-child(4) span {
  height: 30px;
}
.level button:nth-child(5) span {
  height: 36px;
}
.level button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.lvl-tip {
  position: absolute;
  right: calc(100% + 10px);
  top: 50%;
  transform: translateY(-50%);
  padding: 3px 8px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.1s;
}
.level.tipping .lvl-tip {
  opacity: 1;
}
.level.tipping button span {
  background: var(--line);
}
.level.tipping button[data-pre="true"] span {
  background: var(--accent);
}
@media (max-width: 720px) {
  .lvl-tip {
    right: auto;
    left: calc(100% + 10px);
  }
}
</style>
