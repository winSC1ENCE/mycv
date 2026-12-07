<script setup lang="ts">
import { computed, reactive } from "vue";
import { groupMedia } from "../media";
import { useRadioChaptersStore } from "../stores/chapters";
import type { ChapterMedia } from "../types";

const props = defineProps<{ media: ChapterMedia[] }>();
const store = useRadioChaptersStore();

const groups = computed(() => groupMedia(props.media));
const hasContent = computed(
  () =>
    groups.value.cover !== null ||
    groups.value.gallery.length > 0 ||
    groups.value.attachments.length > 0,
);

// URL that failed per media id. Signed URLs expire: the first failure reloads the
// chapters once; an image is shown again when it got a different (fresh) URL.
const failed = reactive<Record<number, string>>({});

function shown(item: ChapterMedia): boolean {
  return item.kind === "image" && failed[item.id] !== item.url;
}
function isImage(item: ChapterMedia): boolean {
  return item.kind === "image";
}
function onError(item: ChapterMedia): void {
  if (item.url !== null) failed[item.id] = item.url;
  void store.reloadForMedia();
}
function fallbackKey(item: ChapterMedia): string {
  return item.kind === "video" ? "radiomedia.media.video" : "radiomedia.media.attachment";
}
</script>

<template>
  <div
    v-if="hasContent || groups.hidden > 0"
    class="radio-media"
    role="group"
    :aria-label="$t('radiomedia.media.label')"
    data-testid="radio-media"
  >
    <figure v-if="groups.cover" class="radio-media__cover" data-testid="radio-media-cover">
      <img
        v-if="shown(groups.cover)"
        :key="groups.cover.url ?? ''"
        :src="groups.cover.url ?? ''"
        :alt="groups.cover.alt_text"
        loading="lazy"
        decoding="async"
        @error="onError(groups.cover)"
      />
      <a
        v-else-if="!isImage(groups.cover)"
        :href="groups.cover.url ?? ''"
        target="_blank"
        rel="noopener noreferrer"
        class="radio-media__link"
      >
        {{ groups.cover.alt_text || $t(fallbackKey(groups.cover), { n: 1 }) }}
        {{ $t("radiomedia.media.opens") }}
      </a>
      <span v-else class="radio-media__missing" data-testid="radio-media-missing">
        {{ $t("radiomedia.media.unavailable") }}
      </span>
    </figure>

    <ul
      v-if="groups.gallery.length > 0"
      class="radio-media__gallery"
      :aria-label="$t('radiomedia.media.gallery')"
      data-testid="radio-media-gallery"
    >
      <li v-for="(item, i) in groups.gallery" :key="item.id" class="radio-media__thumb">
        <img
          v-if="shown(item)"
          :key="item.url ?? ''"
          :src="item.url ?? ''"
          :alt="item.alt_text"
          loading="lazy"
          decoding="async"
          @error="onError(item)"
        />
        <a
          v-else-if="!isImage(item)"
          :href="item.url ?? ''"
          target="_blank"
          rel="noopener noreferrer"
          class="radio-media__link"
        >
          {{ item.alt_text || $t(fallbackKey(item), { n: i + 1 }) }}
          {{ $t("radiomedia.media.opens") }}
        </a>
        <span v-else class="radio-media__missing" data-testid="radio-media-missing">
          {{ $t("radiomedia.media.unavailable") }}
        </span>
      </li>
    </ul>

    <ul
      v-if="groups.attachments.length > 0"
      class="radio-media__attachments"
      :aria-label="$t('radiomedia.media.attachments')"
      data-testid="radio-media-attachments"
    >
      <li v-for="(item, i) in groups.attachments" :key="item.id">
        <a :href="item.url ?? ''" target="_blank" rel="noopener noreferrer">
          {{ item.alt_text || $t(fallbackKey(item), { n: i + 1 }) }}
          {{ $t("radiomedia.media.opens") }}
        </a>
      </li>
    </ul>

    <p
      v-if="groups.hidden > 0"
      class="radio-note radio-media__locked"
      data-testid="radio-media-locked"
    >
      {{ $t("radiomedia.media.locked") }}
    </p>
  </div>
</template>
