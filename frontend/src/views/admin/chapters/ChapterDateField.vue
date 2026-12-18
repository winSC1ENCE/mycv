<template>
  <div class="field date-field" :class="{ invalid: !!error }" role="group" :aria-labelledby="lid">
    <span :id="lid" class="lbl">{{ label }}</span>
    <div v-if="!disabled" class="date-inputs">
      <input
        v-if="precision === 'day'"
        :value="modelValue.day"
        inputmode="numeric"
        maxlength="2"
        :placeholder="t('adminChapters.day')"
        :aria-label="`${label} ${t('adminChapters.day')}`"
        @input="patch('day', $event)"
      />
      <input
        v-if="precision !== 'year'"
        :value="modelValue.month"
        inputmode="numeric"
        maxlength="2"
        :placeholder="t('adminChapters.month')"
        :aria-label="`${label} ${t('adminChapters.month')}`"
        @input="patch('month', $event)"
      />
      <input
        :value="modelValue.year"
        inputmode="numeric"
        maxlength="4"
        :placeholder="t('adminChapters.year')"
        :aria-label="`${label} ${t('adminChapters.year')}`"
        @input="patch('year', $event)"
      />
    </div>
    <SegControl
      :model-value="precision"
      :options="options"
      :aria-label="`${label} - ${t('adminChapters.precision.label')}`"
      mini
      :class="{ off: disabled }"
      @update:model-value="emit('update:precision', $event)"
    />
    <slot />
    <span v-if="error" class="error" role="alert">{{ error }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import SegControl from "@/components/admin/ui/SegControl.vue";
import type { DatePrecision } from "@/api/adminChapters";
import type { DateParts } from "./chapterForm";

const props = defineProps<{
  label: string;
  modelValue: DateParts;
  precision: DatePrecision;
  disabled?: boolean;
  error?: string;
}>();
const emit = defineEmits<{
  "update:modelValue": [DateParts];
  "update:precision": [DatePrecision];
}>();

const { t } = useI18n();
const lid = `date-${Math.random().toString(36).slice(2, 7)}`;
const options = computed(() =>
  (["year", "month", "day"] as DatePrecision[]).map((p) => ({
    value: p,
    label: t("adminChapters.precision." + p),
    disabled: props.disabled,
  })),
);

function patch(key: keyof DateParts, ev: Event): void {
  emit("update:modelValue", {
    ...props.modelValue,
    [key]: (ev.target as HTMLInputElement).value,
  });
}
</script>

<style scoped>
.date-inputs {
  display: flex;
  gap: 8px;
}
.date-inputs input {
  flex: 1 1 0;
  min-width: 0;
}
.off {
  opacity: 0.5;
}
</style>
