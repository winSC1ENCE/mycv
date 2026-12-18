<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { MediaCredit } from "../types";

/** Text of a credit line: "Image: author, licence (modified)", links already checked. */
defineProps<{
  credit: MediaCredit;
  source: string | null;
  licence: string | null;
  chapters?: string;
}>();
const { t } = useI18n();
</script>

<template>
  {{ t("radiomedia.credit.photo") }}:
  <a v-if="source" :href="source" target="_blank" rel="noopener noreferrer">{{ credit.author }}</a>
  <template v-else>{{ credit.author }}</template
  >,
  <a v-if="licence" :href="licence" target="_blank" rel="noopener noreferrer license">{{
    credit.license_label
  }}</a>
  <template v-else>{{ credit.license_label }}</template>
  <template v-if="credit.modified"> ({{ t("radiomedia.credit.modified") }})</template>
  <template v-if="chapters">: {{ chapters }}</template>
</template>
