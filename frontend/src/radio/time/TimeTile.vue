<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { isSafeMediaUrl } from "../media";
import { useReducedMotion } from "../motion";
import { MEDIA_PREFIX } from "../testids";
import { useRadioChaptersStore } from "../stores/chapters";
import { useRadioSoundStore } from "../stores/sound";
import type { ChapterMedia } from "../types";
import { KEY_REQUEST_KEY } from "./keyRequest";
import { TILE_SIZES, pageLines, tilePosition, tileSrcset } from "./mediaView";
import { isLocked } from "./tiles";

/** Ids of tiles that were shown locked; when one gets its real content the tile "tunes in". */
const LOCKED_SEEN = new Set<number>();
/** Length of the tune-in grain flash (same as the station-change grain). */
const TUNE_MS = 550;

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
const sound = useRadioSoundStore();
const reduced = useReducedMotion();
const requestKey = inject(KEY_REQUEST_KEY, () => undefined);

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

const locked = computed(() => isLocked(props.item));
const lines = computed(() => pageLines(props.item?.id ?? 0));
const srcset = computed(() => (props.item === null ? "" : tileSrcset(props.item)));
const position = computed(() => (props.item === null ? undefined : tilePosition(props.item)));
const previewUrl = computed(() => {
  const url = props.item?.preview_url ?? null;
  return isSafeMediaUrl(url) ? url : null;
});

// Tune in: the tile that was locked gets its content after unlocking. Short grain,
// plus the noise burst of a station change when sound is on; no animation under
// reduced motion. Works across a remount of the stage (module-level id set).
const tuning = ref(false);
let tuneTimer: ReturnType<typeof setTimeout> | null = null;
watch(
  () => [props.item?.id, locked.value] as const,
  ([id, isLockedNow]) => {
    if (id === undefined) return;
    if (isLockedNow) {
      LOCKED_SEEN.add(id);
    } else if (LOCKED_SEEN.delete(id)) {
      if (sound.on) sound.burst(420, 0.3);
      if (reduced.value) return;
      tuning.value = true;
      tuneTimer = setTimeout(() => (tuning.value = false), TUNE_MS);
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (tuneTimer !== null) clearTimeout(tuneTimer);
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
    :class="[doc ? 'doc' : 'photo', { tuning }]"
    :data-testid="`${MEDIA_PREFIX}tile-${n}`"
  >
    <img
      :key="item.url ?? ''"
      :data-testid="`${MEDIA_PREFIX}img-${n}`"
      :class="{ 'fit-contain': item.fit === 'contain' }"
      :src="item.url ?? ''"
      :srcset="srcset || undefined"
      :sizes="srcset ? TILE_SIZES : undefined"
      :style="{ objectPosition: position }"
      :alt="item.alt_text"
      decoding="async"
      @error="onError"
    />
  </div>
  <!-- Locked document (no access key): stylized page behind radio noise, never real content. -->
  <button
    v-else-if="item !== null && locked"
    type="button"
    class="md doc locked"
    :aria-label="`${label}: ${t('radiomedia.tile.locked')}`"
    :data-testid="`${MEDIA_PREFIX}locked-${n}`"
    @click="requestKey()"
  >
    <svg class="pg" viewBox="0 0 60 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="60" height="80" fill="#fff" />
      <rect x="8" y="8" width="26" height="4" fill="#9aa3a0" />
      <rect
        v-for="(w, i) in lines"
        :key="i"
        x="8"
        :y="18 + i * 5.2"
        :width="(w * 44) / 100"
        height="2.2"
        fill="#c3c9c6"
      />
    </svg>
    <span class="nz" aria-hidden="true"></span>
    <span class="lk">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <span>{{ t("radiomedia.tile.locked") }}</span>
    </span>
    <em>{{ t("radiomedia.tile.pdf") }}</em>
  </button>
  <a
    v-else-if="item !== null && !isImage"
    class="md doc has-link"
    :class="{ 'has-img': previewUrl !== null, tuning }"
    :title="linkLabel"
    :href="item.url ?? ''"
    target="_blank"
    rel="noopener noreferrer"
    :data-testid="`${MEDIA_PREFIX}link-${n}`"
  >
    <img
      v-if="previewUrl !== null"
      class="pv"
      :data-testid="`${MEDIA_PREFIX}preview-${n}`"
      :src="previewUrl"
      alt=""
      decoding="async"
    />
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
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
    <span :class="{ sr: previewUrl !== null }">{{ linkLabel }}</span>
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
