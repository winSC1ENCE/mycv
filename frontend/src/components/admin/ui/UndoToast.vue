<template>
  <div v-if="visible" class="toast" role="status" aria-live="polite">
    <span class="toast__text">{{ label }}</span>
    <button v-if="canUndo" type="button" @click="onUndo">{{ t("adminUi.undo") }}</button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useUndoToast } from "@/composables/useUndoToast";

const { t } = useI18n();
const { label, visible, canUndo, undo, notify } = useUndoToast();

async function onUndo(): Promise<void> {
  if (!(await undo())) notify(t("adminUi.undoFailed"));
}
</script>

<style scoped>
.toast {
  position: fixed;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  z-index: 50;
  display: flex;
  gap: 14px;
  align-items: center;
  padding: 10px 10px 10px 16px;
  border-radius: 16px;
  background: var(--ink);
  color: var(--bg);
  box-shadow: var(--shadow);
  max-width: calc(100vw - 24px);
}
.toast button {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 12px;
  border: 0;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 700;
}
</style>
