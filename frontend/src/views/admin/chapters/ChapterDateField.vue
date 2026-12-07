<template>
  <fieldset class="date-field">
    <legend>{{ label }}</legend>
    <select
      :value="precision"
      :aria-label="`${label} - ${$t('adminChapters.precision.' + precision)}`"
      @change="$emit('update:precision', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="p in PRECISIONS" :key="p" :value="p">
        {{ $t("adminChapters.precision." + p) }}
      </option>
    </select>
    <template v-if="!disabled">
      <input
        v-if="precision === 'day'"
        :value="modelValue.day"
        inputmode="numeric"
        maxlength="2"
        :placeholder="$t('adminChapters.day')"
        :aria-label="`${label} ${$t('adminChapters.day')}`"
        @input="patch('day', $event)"
      />
      <input
        v-if="precision !== 'year'"
        :value="modelValue.month"
        inputmode="numeric"
        maxlength="2"
        :placeholder="$t('adminChapters.month')"
        :aria-label="`${label} ${$t('adminChapters.month')}`"
        @input="patch('month', $event)"
      />
      <input
        :value="modelValue.year"
        inputmode="numeric"
        maxlength="4"
        :placeholder="$t('adminChapters.year')"
        :aria-label="`${label} ${$t('adminChapters.year')}`"
        @input="patch('year', $event)"
      />
    </template>
    <slot />
    <small v-if="error" class="form-error">{{ error }}</small>
  </fieldset>
</template>

<script setup lang="ts">
import type { DateParts } from "./chapterForm";

const PRECISIONS = ["year", "month", "day"];
const props = defineProps<{
  label: string;
  modelValue: DateParts;
  precision: string;
  disabled?: boolean;
  error?: string;
}>();
const emit = defineEmits<{
  "update:modelValue": [DateParts];
  "update:precision": [string];
}>();

function patch(key: keyof DateParts, ev: Event): void {
  emit("update:modelValue", {
    ...props.modelValue,
    [key]: (ev.target as HTMLInputElement).value,
  });
}
</script>

<style scoped>
.date-field {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  border: 0;
  padding: 0;
  margin: 0;
}
.date-field legend {
  font-size: 0.85rem;
  margin-bottom: var(--space-1);
}
.date-field input {
  width: 5rem;
}
</style>
