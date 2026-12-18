<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { MEDIA_PREFIX } from "../testids";
import CreditText from "./CreditText.vue";
import type { MediaCredit } from "../types";

/**
 * Credit of a third-party image (#153): "Image: author, licence (modified)", with links
 * to the source and the licence. Only http(s) links are rendered; others stay text.
 * `compact` (tile): only a small © badge; hover, focus or a tap shows the full line.
 */
const props = defineProps<{
  credit: MediaCredit;
  n?: number | string;
  chapters?: string;
  compact?: boolean;
}>();
const { t } = useI18n();
const open = ref(false);

const isWeb = (url: string): boolean => /^https?:\/\/[^\s]+$/i.test(url);
const source = computed(() => (isWeb(props.credit.source_url) ? props.credit.source_url : null));
const licence = computed(() => (isWeb(props.credit.license_url) ? props.credit.license_url : null));
</script>

<template>
  <span
    v-if="compact"
    class="credit-wrap"
    :class="{ open }"
    @keydown.esc="open = false"
    @mouseleave="open = false"
  >
    <button
      type="button"
      class="credit-badge"
      :aria-expanded="open"
      :aria-label="t('radiomedia.credit.show')"
      :data-testid="`${MEDIA_PREFIX}credit-btn-${n ?? 0}`"
      @click.stop="open = !open"
    >
      &copy;
    </button>
    <small class="credit" :data-testid="`${MEDIA_PREFIX}credit-${n ?? 0}`" @click.stop>
      <CreditText :credit="credit" :source="source" :licence="licence" :chapters="chapters" />
    </small>
  </span>
  <small v-else class="credit" :data-testid="`${MEDIA_PREFIX}credit-${n ?? 0}`">
    <CreditText :credit="credit" :source="source" :licence="licence" :chapters="chapters" />
  </small>
</template>
