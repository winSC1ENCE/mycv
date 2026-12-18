<template>
  <span class="save" :data-state="state" role="status" aria-live="polite">
    <span class="dot" aria-hidden="true"></span>
    <span class="txt">{{ text }}</span>
    <button v-if="status === 'error'" type="button" class="reload" @click="emit('reload')">
      {{ t("adminUi.saveStatus.reload") }}
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { SaveStatus } from "@/composables/useSaveStatus";

const props = defineProps<{
  status: SaveStatus;
  /** Time of the last successful save. */
  time?: Date | null;
  /** Error caused by a 409/412 conflict (text "changed in the meantime"). */
  conflict?: boolean;
}>();
const emit = defineEmits<{ reload: [] }>();
const { t, locale } = useI18n();

const state = computed(() => props.status);
const text = computed(() => {
  switch (props.status) {
    case "saving":
      return t("adminUi.saveStatus.saving");
    case "saved":
      return props.time
        ? t("adminUi.saveStatus.savedAt", {
            time: props.time.toLocaleTimeString(locale.value, {
              hour: "2-digit",
              minute: "2-digit",
            }),
          })
        : t("adminUi.saveStatus.saved");
    case "error":
      return props.conflict ? t("adminUi.saveStatus.conflict") : t("adminUi.saveStatus.error");
    default:
      return t("adminUi.saveStatus.idle");
  }
});
</script>

<style scoped>
.save {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--muted);
  white-space: nowrap;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}
.save[data-state="idle"] .dot {
  background: var(--line);
}
.save[data-state="saving"] .dot {
  background: var(--warn);
  animation: pulse 0.8s infinite alternate;
}
.save[data-state="error"] {
  color: var(--err);
}
.save[data-state="error"] .dot {
  background: var(--err);
}
.reload {
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: none;
  color: inherit;
  font-weight: 700;
  font-size: 0.78rem;
}
@keyframes pulse {
  to {
    opacity: 0.3;
  }
}
</style>
