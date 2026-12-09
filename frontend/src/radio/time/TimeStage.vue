<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { Episode } from "../core/types";
import { useRadioChaptersStore } from "../stores/chapters";
import { LANE_TOKEN, detailBlocks } from "./lanes";
import { pickTiles } from "./tiles";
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
      />
      <TimeTile
        :item="tiles.second"
        :label="secondLabel"
        :doc="true"
        :pdf="episode.lane !== 'hobby'"
        :n="2"
      />
    </aside>
  </div>
</template>
