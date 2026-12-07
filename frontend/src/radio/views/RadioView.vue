<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import { useHead } from "@unhead/vue";
import { useI18n } from "vue-i18n";
import { getStoredAccessKey, storeAccessKey } from "@/api/client";
import { usePageMeta } from "@/composables/usePageMeta";
import { useLocaleStore } from "@/stores/locale";
import { useRadioChaptersStore } from "../stores/chapters";
import { useRadioPlayerStore } from "../stores/player";
import { useRadioThemeStore } from "../stores/theme";
import { useRadioTimelineStore } from "../stores/timeline";
import { registerMediaMessages, registerShellMessages, registerTimelineMessages } from "../i18n";
import RadioDisplay from "../components/RadioDisplay.vue";
import RadioFooter from "../components/RadioFooter.vue";
import RadioKeyDialog from "../components/RadioKeyDialog.vue";
import RadioNotice from "../components/RadioNotice.vue";
import RadioStationPanel from "../components/RadioStationPanel.vue";
import RadioStations from "../components/RadioStations.vue";
import RadioTimeline from "../components/RadioTimeline.vue";
import RadioTools from "../components/RadioTools.vue";
import "../styles/radio.css";

const i18n = useI18n();
const { t } = i18n;
// Time travel texts live in radio/locales (namespace radiotimeline), not in src/locales.
registerTimelineMessages(i18n);
registerShellMessages(i18n);
registerMediaMessages(i18n);
const timeline = useRadioTimelineStore();
const timelineRef = ref<InstanceType<typeof RadioTimeline> | null>(null);
const chapterStore = useRadioChaptersStore();
const player = useRadioPlayerStore();
const { theme } = storeToRefs(useRadioThemeStore());
const { locale } = storeToRefs(useLocaleStore());
const { person, byLane, lanes, loading, error, locked, source, accessGranted } =
  storeToRefs(chapterStore);
const { current, index } = storeToRefs(player);

const keyOpen = ref(false);
const keyBusy = ref(false);
const keyError = ref<"" | "wrong" | "error">("");

const title = computed(() =>
  locale.value === "de" && person.value.title_de ? person.value.title_de : person.value.title,
);
const tagline = computed(() =>
  locale.value === "de" && person.value.tagline_de ? person.value.tagline_de : person.value.tagline,
);

const counts = computed(() => ({
  work: byLane.value.work.length,
  education: byLane.value.education.length,
  hobby: byLane.value.hobby.length,
  project: byLane.value.project.length,
  milestone: byLane.value.milestone.length,
}));

// Text shown instead of a voice (aria-live region in the display).
const stationText = computed(() => {
  if (current.value === null) return "";
  return t("radio.display.station", {
    n: index.value + 1,
    total: lanes.value.length,
    name: t(`radio.lanes.${current.value}`),
  });
});
const stationNote = computed(() => {
  if (current.value === null) return "";
  const count = counts.value[current.value];
  return count === 1 ? t("radio.display.chaptersOne") : t("radio.display.chapters", { count });
});

usePageMeta({
  title: () => t("radio.title"),
  description: () =>
    [person.value.full_name, title.value, tagline.value].filter(Boolean).join(" - "),
});

// Document language follows the radio language (the locale store also sets it).
useHead({ htmlAttrs: { lang: () => locale.value } });

async function submitKey(key: string): Promise<void> {
  keyBusy.value = true;
  keyError.value = "";
  const previous = getStoredAccessKey() ?? "";
  storeAccessKey(key);
  await chapterStore.load();
  keyBusy.value = false;
  if (chapterStore.error) {
    storeAccessKey(previous);
    keyError.value = "error";
  } else if (!chapterStore.accessGranted) {
    storeAccessKey(previous);
    keyError.value = "wrong";
  } else {
    keyOpen.value = false;
  }
}

// "Zeitreise Podcast": open the time travel view, move focus and scroll to it.
async function openTimeline(): Promise<void> {
  timeline.openView();
  await nextTick();
  timelineRef.value?.focusHeading();
  document.getElementById("radio-timeline")?.scrollIntoView?.({ block: "start" });
}

function openKey(): void {
  keyError.value = "";
  keyOpen.value = true;
}

// The ?key= query is stored by App (useAccessKey) before this view loads.
onMounted(() => {
  void chapterStore.load();
});
</script>

<template>
  <div class="radio-root" :data-radio-theme="theme" data-testid="radio-root">
    <div class="radio-shell">
      <header class="radio-bar">
        <span class="radio-bar__brand">{{ $t("radio.title") }}</span>
        <RadioTools :key-active="accessGranted" @key="openKey" />
      </header>

      <RadioNotice />

      <p v-if="loading && lanes.length === 0" class="radio-note" role="status">
        {{ $t("radio.status.loading") }}
      </p>
      <p v-else-if="error" class="radio-note" role="alert">{{ $t("radio.status.error") }}</p>

      <template v-else>
        <RadioDisplay
          :name="person.full_name"
          :title="title"
          :tagline="tagline"
          :station-text="stationText"
          :station-note="stationNote"
          :idle-text="$t('radio.display.idle')"
        />

        <div class="radio-hero">
          <button
            type="button"
            class="radio-btn radio-btn--primary"
            data-testid="radio-start"
            :disabled="lanes.length === 0"
            @click="player.start()"
          >
            {{ $t("radio.hero.start") }}
          </button>
          <button
            type="button"
            class="radio-btn"
            data-testid="radio-hero-timeline"
            aria-controls="radio-timeline"
            :aria-expanded="timeline.open"
            :disabled="lanes.length === 0"
            @click="openTimeline()"
          >
            {{ $t("radiotimeline.hero") }}
          </button>
          <button
            v-if="locked"
            type="button"
            class="radio-btn"
            data-testid="radio-hero-key"
            @click="openKey"
          >
            {{ $t("radio.hero.key") }}
          </button>
        </div>

        <p v-if="lanes.length === 0" class="radio-note">{{ $t("radio.status.empty") }}</p>
        <RadioStations
          v-else
          :stations="lanes"
          :current="current"
          :counts="counts"
          @select="player.select($event)"
          @next="player.next()"
          @prev="player.prev()"
        />

        <RadioTimeline v-if="timeline.open && lanes.length > 0" ref="timelineRef" />

        <RadioStationPanel
          v-if="current"
          :lane="current"
          :chapters="byLane[current]"
          @prev="player.prev()"
          @next="player.next()"
          @stop="player.stop()"
        />

        <p v-if="locked && lanes.length > 0" class="radio-note">{{ $t("radio.status.locked") }}</p>
        <p v-if="source === 'fixture'" class="radio-note" data-testid="radio-fixture">
          {{ $t("radio.status.fixture") }}
        </p>
        <p class="radio-note radio-note--small">{{ $t("radio.player.manual") }}</p>
      </template>

      <RadioFooter :email="person.email" :links="person.links" />
    </div>

    <RadioKeyDialog
      :open="keyOpen"
      :busy="keyBusy"
      :error="keyError"
      @submit="submitKey"
      @close="keyOpen = false"
    />
  </div>
</template>
