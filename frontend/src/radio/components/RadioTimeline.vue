<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import { storeToRefs } from "pinia";
import { useLocaleStore } from "@/stores/locale";
import { chapterShortTitle, chapterTitle, formatChapterRange } from "../chapters";
import { rovingIndex, type TimelineItem } from "../timeline";
import { useRadioChaptersStore } from "../stores/chapters";
import { useWarp } from "../warp";
import { useRadioTimelineStore } from "../stores/timeline";
import type { Lane } from "../types";
import RadioEnd from "./RadioEnd.vue";
import RadioFlipClock from "./RadioFlipClock.vue";
import RadioStationPanel from "./RadioStationPanel.vue";

const { t } = useI18n();
const store = useRadioTimelineStore();
const { locale } = storeToRefs(useLocaleStore());
const { lanes, active, groups, total, shown, selected, year } = storeToRefs(store);

const root = ref<HTMLElement | null>(null);
const labels = computed(() => ({
  present: t("radio.chapter.present"),
  until: t("radio.chapter.until"),
}));

interface Row {
  item: TimelineItem;
  title: string;
  range: string;
}
function toRow(item: TimelineItem): Row {
  return {
    item,
    title: chapterShortTitle(item.chapter, locale.value),
    range: formatChapterRange(item.chapter, labels.value),
  };
}
const datedRows = computed(() => groups.value.dated.map(toRow));
const undatedRows = computed(() => groups.value.undated.map(toRow));
const allRows = computed(() => [...datedRows.value, ...undatedRows.value]);

// Roving tabindex over all stations: the selected one, else the first, is the tab stop.
const tabId = computed(() => selected.value?.chapter.id ?? allRows.value[0]?.item.chapter.id ?? -1);

// Flip clock: keys and buttons step the station, holding a button warps. While
// warping the live region stays quiet; the final station is announced at the end.
const { warping, start: startWarp, stop: stopWarp } = useWarp(store.step);
function onHold(delta: number | null): void {
  if (delta === null) stopWarp();
  else startWarp(delta);
}

const announce = computed(() =>
  selected.value === null || warping.value
    ? ""
    : t("radiotimeline.announce", {
        title: chapterTitle(selected.value.chapter, locale.value),
        range: formatChapterRange(selected.value.chapter, labels.value),
      }),
);
const filterStatus = computed(() =>
  shown.value === 0
    ? t("radiotimeline.filter.none")
    : t("radiotimeline.filter.shown", { shown: shown.value, total: total.value }),
);
const detailChapters = computed(() => (selected.value ? [selected.value.chapter] : []));

function onKeydown(event: KeyboardEvent): void {
  const current = allRows.value.findIndex((r) => r.item.chapter.id === tabId.value);
  const target = rovingIndex(event.key, current, allRows.value.length);
  if (target === null) return;
  event.preventDefault();
  const id = allRows.value[target]?.item.chapter.id;
  if (id === undefined) return;
  void nextTick(() => root.value?.querySelector<HTMLElement>(`[data-station-id="${id}"]`)?.focus());
}

const person = computed(() => useRadioChaptersStore().person);

// "Neustart": back to the first station, focus and scroll to it.
function onRestart(): void {
  const id = store.restart();
  if (id === null) return;
  void nextTick(() => {
    const el = root.value?.querySelector<HTMLElement>(`[data-station-id="${id}"]`);
    el?.focus();
    el?.scrollIntoView?.({ block: "center" });
  });
}

function laneLabel(lane: Lane): string {
  return t(`radio.lanes.${lane}`);
}

function focusHeading(): void {
  root.value?.querySelector<HTMLElement>("#radio-timeline-h")?.focus();
}
defineExpose({ focusHeading });
</script>

<template>
  <section
    id="radio-timeline"
    ref="root"
    class="radio-timeline"
    aria-labelledby="radio-timeline-h"
    data-testid="radio-timeline"
  >
    <header class="radio-timeline__head">
      <h2 id="radio-timeline-h" tabindex="-1">{{ $t("radiotimeline.title") }}</h2>
      <button
        type="button"
        class="radio-btn radio-btn--tool"
        :aria-label="$t('radiotimeline.close')"
        data-testid="radio-timeline-close"
        @click="store.close()"
      >
        &#10005;
      </button>
    </header>
    <p class="radio-timeline__intro">{{ $t("radiotimeline.intro") }}</p>

    <RadioFlipClock
      :year="year"
      :label="$t('radiotimeline.clock.label')"
      @step="store.step"
      @hold="onHold"
    />

    <div class="radio-timeline__filter" role="group" :aria-label="$t('radiotimeline.filter.label')">
      <button
        v-for="lane in lanes"
        :key="lane"
        type="button"
        class="radio-chip"
        :class="`radio-chip--${lane}`"
        :aria-pressed="active.has(lane)"
        :data-filter="lane"
        @click="store.toggle(lane)"
      >
        {{ laneLabel(lane) }}
      </button>
      <button
        type="button"
        class="radio-chip"
        data-testid="radio-filter-all"
        @click="store.showAll()"
      >
        {{ $t("radiotimeline.filter.all") }}
      </button>
    </div>

    <div class="radio-sr-only" role="status" aria-live="polite" data-testid="radio-timeline-live">
      {{ announce }}
    </div>
    <p class="radio-timeline__count" data-testid="radio-timeline-count">{{ filterStatus }}</p>

    <template v-if="allRows.length > 0">
      <p class="radio-stations__hint">{{ $t("radiotimeline.list.hint") }}</p>
      <ol
        class="radio-axis"
        :aria-label="$t('radiotimeline.list.label')"
        data-testid="radio-axis"
        @keydown="onKeydown"
      >
        <li v-for="row in datedRows" :key="row.item.chapter.id" class="radio-axis__item">
          <span class="radio-axis__year" aria-hidden="true">{{ row.item.year }}</span>
          <span
            class="radio-axis__dot"
            :class="`radio-axis__dot--${row.item.lane}`"
            aria-hidden="true"
          />
          <button
            type="button"
            class="radio-axis__station"
            :class="{ 'is-selected': selected?.chapter.id === row.item.chapter.id }"
            :aria-current="selected?.chapter.id === row.item.chapter.id ? 'true' : undefined"
            :tabindex="tabId === row.item.chapter.id ? 0 : -1"
            :data-station-id="row.item.chapter.id"
            :data-lane="row.item.lane"
            @click="store.select(row.item.chapter.id)"
          >
            <span class="radio-axis__title">{{ row.title }}</span>
            <span class="radio-axis__meta">{{ laneLabel(row.item.lane) }}, {{ row.range }}</span>
          </button>
        </li>
      </ol>

      <div v-if="undatedRows.length > 0" class="radio-undated" data-testid="radio-undated">
        <h3 class="radio-undated__title">{{ $t("radiotimeline.undated.title") }}</h3>
        <ul
          class="radio-axis radio-axis--undated"
          :aria-label="$t('radiotimeline.undated.label')"
          @keydown="onKeydown"
        >
          <li v-for="row in undatedRows" :key="row.item.chapter.id" class="radio-axis__item">
            <span
              class="radio-axis__dot"
              :class="`radio-axis__dot--${row.item.lane}`"
              aria-hidden="true"
            />
            <button
              type="button"
              class="radio-axis__station"
              :class="{ 'is-selected': selected?.chapter.id === row.item.chapter.id }"
              :aria-current="selected?.chapter.id === row.item.chapter.id ? 'true' : undefined"
              :tabindex="tabId === row.item.chapter.id ? 0 : -1"
              :data-station-id="row.item.chapter.id"
              :data-lane="row.item.lane"
              @click="store.select(row.item.chapter.id)"
            >
              <span class="radio-axis__title">{{ row.title }}</span>
              <span class="radio-axis__meta">{{ laneLabel(row.item.lane) }}, {{ row.range }}</span>
            </button>
          </li>
        </ul>
      </div>
    </template>

    <RadioEnd v-if="allRows.length > 0" :email="person.email" @restart="onRestart" />

    <RadioStationPanel
      v-if="selected"
      :lane="selected.lane"
      :chapters="detailChapters"
      :nav="false"
      heading-id="radio-timeline-detail-h"
      :heading="$t('radiotimeline.detail.heading')"
    />
    <p v-else class="radio-note">{{ $t("radiotimeline.detail.none") }}</p>
  </section>
</template>
