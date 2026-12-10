<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Episode } from "../core/types";
import { useRadioChaptersStore } from "../stores/chapters";
import { useRadioPlayerStore } from "../stores/player";
import type { ChapterMedia } from "../types";
import { LANE_TOKEN, detailBlocks } from "./lanes";
import MediaZoom from "./MediaZoom.vue";
import { galleryOf, pickTiles, wrapIndex, zoomImagesOf } from "./tiles";
import RichText from "./RichText.vue";
import TimeTile from "./TimeTile.vue";

/**
 * Stage of an episode (POC `stageHtml`): text on the left, two fixed media tiles
 * on the right (below the text on narrow screens). No v-html: all text is
 * rendered as text.
 */
const props = defineProps<{ episode: Episode; late: boolean }>();
const { t } = useI18n();
const chapters = useRadioChaptersStore();
const player = useRadioPlayerStore();

const token = computed(() => LANE_TOKEN[props.episode.lane]);
const kind = computed(() => t(`radiotime.kind.${props.episode.chapter.kind}`));
const lang = computed(() => chapters.model.lang);
const when = computed(() => {
  const e = props.episode;
  if (e.chapter.start === null) return t("radiotime.undated");
  return e.durationText === null ? e.range : `${e.range} · ${e.durationText}`;
});
const summary = computed(() => {
  const c = props.episode.chapter;
  return (lang.value === "de" && c.summary_de ? c.summary_de : c.summary).trim();
});
const blocks = computed(() => {
  const c = props.episode.chapter;
  return detailBlocks(lang.value === "de" && c.details_de ? c.details_de : c.details);
});
const tiles = computed(() =>
  pickTiles(
    props.episode.chapter.media,
    chapters.accessGranted,
    props.episode.chapter.certificates ?? [],
    lang.value,
  ),
);
// Gallery in tile 2 (#140): when tile 2 shows a gallery image, it browses all of them.
const gallery = computed(() => galleryOf(props.episode.chapter.media));
const galleryIndex = ref(0);
watch(
  () => props.episode.id,
  () => (galleryIndex.value = 0),
);
const browsing = computed(() => tiles.value.second?.role === "gallery" && gallery.value.length > 1);
const second = computed(() =>
  browsing.value ? (gallery.value[galleryIndex.value] ?? null) : tiles.value.second,
);
function stepGallery(delta: number): void {
  galleryIndex.value = wrapIndex(galleryIndex.value, delta, gallery.value.length);
}

// Large view (#140): all images of the chapter; the AUTO show pauses while it is open.
const zoomImages = computed(() => zoomImagesOf(props.episode.chapter.media));
const zoomStart = ref<number | null>(null);
function openZoom(item: ChapterMedia): void {
  const i = zoomImages.value.findIndex((m) => m.id === item.id);
  if (i < 0) return;
  if (player.auto) {
    resumeAuto = true;
    player.togglePlay();
  }
  zoomStart.value = i;
}
let resumeAuto = false;
function closeZoom(): void {
  zoomStart.value = null;
  if (resumeAuto && !player.auto) player.togglePlay();
  resumeAuto = false;
}

const secondLabel = computed(() => {
  if (props.episode.lane === "work") return t("radiomedia.tile.reference");
  if (props.episode.lane === "education") return t("radiomedia.tile.certificate");
  return t("radiomedia.tile.photo", { n: 2 });
});
</script>

<template>
  <div class="stage" :class="{ late }" :data-lane="episode.lane" data-mode-view="time">
    <div class="txt">
      <div class="cx cx-ch" :class="`k-${token}`">
        <span class="chip">{{ kind }}</span>
        <h1>{{ episode.title }}</h1>
        <p v-if="episode.organisation" class="org">{{ episode.organisation }}</p>
        <p class="when">{{ when }}</p>
        <p v-if="summary"><RichText :text="summary" /></p>
        <template v-for="(block, i) in blocks" :key="i">
          <p v-if="block.type === 'p'"><RichText :text="block.text" /></p>
          <ul v-else class="bl">
            <li v-for="(item, k) in block.items" :key="k"><RichText :text="item" /></li>
          </ul>
        </template>
      </div>
    </div>
    <aside class="media" :aria-label="t('radiomedia.tile.group')">
      <TimeTile
        :item="tiles.first"
        :label="t('radiomedia.tile.photo', { n: 1 })"
        :doc="false"
        :pdf="false"
        :n="1"
        @zoom="openZoom"
      />
      <TimeTile
        :item="second"
        :label="secondLabel"
        :doc="true"
        :pdf="episode.lane === 'work' || episode.lane === 'education'"
        :n="2"
        :browse="browsing ? { index: galleryIndex, count: gallery.length } : null"
        @zoom="openZoom"
        @step="stepGallery"
      />
    </aside>
    <MediaZoom
      v-if="zoomStart !== null"
      :images="zoomImages"
      :start="zoomStart"
      @close="closeZoom"
    />
  </div>
</template>
