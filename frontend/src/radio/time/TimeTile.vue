<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { MEDIA_PREFIX } from "../testids";
import { useRadioChaptersStore } from "../stores/chapters";
import type { ChapterMedia } from "../types";

/**
 * One of the two fixed media tiles. The frame is always there (invisible when
 * empty, otherwise loading, error), so nothing moves when an image arrives or fails.
 * Signed URLs stay in the props and in the DOM; nothing is stored.
 */
const props = defineProps<{
  /** Content of the tile; null: invisible reserved frame. */
  item: ChapterMedia | null;
  /** Placeholder label (already translated). */
  label: string;
  /** Tile 2: own ratio on wide screens. */
  doc: boolean;
  /** Placeholder with document icon and PDF badge (work and education lanes). */
  pdf: boolean;
  n: 1 | 2;
}>();

const { t } = useI18n();
const chapters = useRadioChaptersStore();

// URL that failed to load. Signed URLs expire: the first failure reloads the chapters once.
const failedUrl = ref<string | null>(null);
const isImage = computed(() => props.item?.kind === "image");
const broken = computed(() => props.item !== null && failedUrl.value === props.item.url);
const linkLabel = computed(() => {
  const item = props.item;
  if (item === null) return "";
  if (item.alt_text) return item.alt_text;
  return item.kind === "video"
    ? t("radiomedia.media.video", { n: 1 })
    : t("radiomedia.media.attachment", { n: 1 });
});

function onError(): void {
  failedUrl.value = props.item?.url ?? null;
  void chapters.reloadForMedia();
}
</script>

<template>
  <div
    v-if="item !== null && isImage && !broken"
    class="md has-img"
    :class="doc ? 'doc' : 'photo'"
    :data-testid="`${MEDIA_PREFIX}tile-${n}`"
  >
    <img
      :key="item.url ?? ''"
      :data-testid="`${MEDIA_PREFIX}img-${n}`"
      :src="item.url ?? ''"
      :alt="item.alt_text"
      decoding="async"
      @error="onError"
    />
  </div>
  <a
    v-else-if="item !== null && !isImage"
    class="md doc has-link"
    :href="item.url ?? ''"
    target="_blank"
    rel="noopener noreferrer"
    :data-testid="`${MEDIA_PREFIX}link-${n}`"
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
    <span>{{ linkLabel }}</span>
    <em v-if="item.kind === 'document'">{{ t("radiomedia.tile.pdf") }}</em>
    <span class="sr">{{ t("radiomedia.media.opens") }}</span>
  </a>
  <!-- No media: the frame keeps its space but is invisible (no placeholder, no layout shift). -->
  <div
    v-else-if="item === null"
    class="md ph empty"
    :class="doc ? 'doc' : 'photo'"
    aria-hidden="true"
    :data-testid="`${MEDIA_PREFIX}tile-${n}`"
  ></div>
  <div
    v-else
    class="md ph"
    :class="doc ? 'doc' : 'photo'"
    :data-testid="`${MEDIA_PREFIX}tile-${n}`"
  >
    <template v-if="broken">
      <span :data-testid="`${MEDIA_PREFIX}missing`">{{ t("radiomedia.media.unavailable") }}</span>
    </template>
    <template v-else>
      <svg
        v-if="pdf"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </svg>
      <svg
        v-else
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="11" r="2" />
        <path d="m21 16-5-5-8 8" />
      </svg>
      <span>{{ label }}</span>
      <em v-if="pdf">{{ t("radiomedia.tile.pdf") }}</em>
    </template>
  </div>
</template>
