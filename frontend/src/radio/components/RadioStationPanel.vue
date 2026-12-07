<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { storeToRefs } from "pinia";
import { useLocaleStore } from "@/stores/locale";
import { chapterSummary, chapterTitle, formatChapterRange } from "../chapters";
import type { Chapter, Lane } from "../types";
import RadioChapterMedia from "./RadioChapterMedia.vue";

const props = withDefaults(
  defineProps<{
    lane: Lane;
    chapters: Chapter[];
    /** Show previous/next/stop buttons (off for the time travel detail). */
    nav?: boolean;
    /** Id of the heading (must be unique when two panels are on screen). */
    headingId?: string;
    /** Heading text; defaults to the lane name. */
    heading?: string;
  }>(),
  { nav: true, headingId: "radio-panel-h", heading: "" },
);
const emit = defineEmits<{ (e: "prev"): void; (e: "next"): void; (e: "stop"): void }>();

const { t } = useI18n();
const { locale } = storeToRefs(useLocaleStore());
const labels = computed(() => ({
  present: t("radio.chapter.present"),
  until: t("radio.chapter.until"),
}));

const rows = computed(() =>
  props.chapters.map((c) => ({
    chapter: c,
    title: chapterTitle(c, locale.value),
    summary: chapterSummary(c, locale.value),
    range: formatChapterRange(c, labels.value),
  })),
);
</script>

<template>
  <section class="radio-panel" :class="`radio-panel--${lane}`" :aria-labelledby="headingId">
    <header class="radio-panel__head">
      <h2 :id="headingId">{{ heading || $t(`radio.lanes.${lane}`) }}</h2>
      <div v-if="nav" class="radio-panel__nav">
        <button
          type="button"
          class="radio-btn radio-btn--tool"
          :aria-label="$t('radio.player.prev')"
          data-testid="radio-prev"
          @click="emit('prev')"
        >
          &#9664;
        </button>
        <button
          type="button"
          class="radio-btn radio-btn--tool"
          :aria-label="$t('radio.player.next')"
          data-testid="radio-next"
          @click="emit('next')"
        >
          &#9654;
        </button>
        <button
          type="button"
          class="radio-btn radio-btn--tool"
          :aria-label="$t('radio.player.stop')"
          data-testid="radio-stop"
          @click="emit('stop')"
        >
          &#10005;
        </button>
      </div>
    </header>
    <ol class="radio-panel__list">
      <li v-for="row in rows" :key="row.chapter.id" class="radio-chapter">
        <h3 class="radio-chapter__title">{{ row.title }}</h3>
        <p class="radio-chapter__meta">
          <span v-if="row.range" class="radio-chapter__range">{{ row.range }}</span>
          <span v-if="row.chapter.organisation">
            {{ $t("radio.chapter.at") }} {{ row.chapter.organisation }}</span
          >
          <span v-if="row.chapter.location">, {{ row.chapter.location }}</span>
        </p>
        <p v-if="row.summary" class="radio-chapter__summary">{{ row.summary }}</p>
        <RadioChapterMedia :media="row.chapter.media" />
        <ul v-if="row.chapter.technologies.length" class="radio-chapter__tech">
          <li v-for="tech in row.chapter.technologies" :key="tech.slug">{{ tech.name }}</li>
        </ul>
      </li>
    </ol>
  </section>
</template>
