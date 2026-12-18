<template>
  <div class="focal">
    <div class="lbl" :id="labelId">{{ t("adminMedia.focal") }}</div>
    <div
      ref="box"
      class="box"
      role="group"
      tabindex="0"
      :aria-labelledby="labelId"
      :aria-description="t('adminMedia.focalHelp')"
      data-testid="focal-picker"
      @click="onClick"
      @keydown="onKey"
    >
      <img :src="src" alt="" draggable="false" />
      <span class="dot" :style="{ left: `${x * 100}%`, top: `${y * 100}%` }" aria-hidden="true" />
    </div>
    <p class="hint">
      {{ t("adminMedia.focalValue", { x: Math.round(x * 100), y: Math.round(y * 100) }) }}
      <button type="button" class="btn ghost" @click="emit('change', 0.5, 0.5)">
        {{ t("adminMedia.focalReset") }}
      </button>
    </p>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { clampFocal } from "./mediaRules";

const props = defineProps<{ src: string; x: number; y: number }>();
const emit = defineEmits<{ change: [x: number, y: number] }>();
const { t } = useI18n();
const box = ref<HTMLElement | null>(null);
const labelId = `focal-${Math.random().toString(36).slice(2, 8)}`;
const STEP = 0.05;

function onClick(e: MouseEvent): void {
  const el = box.value;
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return;
  emit(
    "change",
    clampFocal((e.clientX - r.left) / r.width),
    clampFocal((e.clientY - r.top) / r.height),
  );
}

function onKey(e: KeyboardEvent): void {
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-STEP, 0],
    ArrowRight: [STEP, 0],
    ArrowUp: [0, -STEP],
    ArrowDown: [0, STEP],
  };
  const move = moves[e.key];
  if (!move) return;
  e.preventDefault();
  emit("change", clampFocal(props.x + move[0]), clampFocal(props.y + move[1]));
}
</script>

<style scoped>
.lbl {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 6px;
}
.box {
  position: relative;
  display: inline-block;
  max-width: 100%;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--line);
  cursor: crosshair;
  line-height: 0;
  touch-action: manipulation;
}
.box:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}
.box img {
  display: block;
  max-width: 100%;
  max-height: 320px;
  user-select: none;
}
.dot {
  position: absolute;
  width: 26px;
  height: 26px;
  margin: -13px 0 0 -13px;
  border-radius: 50%;
  border: 3px solid #fff;
  background: var(--accent);
  box-shadow: 0 0 0 2px rgb(0 0 0 / 55%);
  pointer-events: none;
}
.hint {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 0.8rem;
  color: var(--muted);
  margin: 6px 0 0;
}
</style>
