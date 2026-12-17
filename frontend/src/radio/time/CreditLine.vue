<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { MEDIA_PREFIX } from "../testids";
import type { MediaCredit } from "../types";

/**
 * Credit of a third-party image (#153): "Image: author, licence (modified)", with links
 * to the source and the licence. Only http(s) links are rendered; others stay text.
 */
const props = defineProps<{ credit: MediaCredit; n?: number | string; chapters?: string }>();
const { t } = useI18n();

const isWeb = (url: string): boolean => /^https?:\/\/[^\s]+$/i.test(url);
const source = computed(() => (isWeb(props.credit.source_url) ? props.credit.source_url : null));
const licence = computed(() => (isWeb(props.credit.license_url) ? props.credit.license_url : null));
</script>

<template>
  <small class="credit" :data-testid="`${MEDIA_PREFIX}credit-${n ?? 0}`">
    {{ t("radiomedia.credit.photo") }}:
    <a v-if="source" :href="source" target="_blank" rel="noopener noreferrer">{{
      credit.author
    }}</a>
    <template v-else>{{ credit.author }}</template
    >,
    <a v-if="licence" :href="licence" target="_blank" rel="noopener noreferrer license">{{
      credit.license_label
    }}</a>
    <template v-else>{{ credit.license_label }}</template>
    <template v-if="credit.modified"> ({{ t("radiomedia.credit.modified") }})</template>
    <template v-if="chapters">: {{ chapters }}</template>
  </small>
</template>
