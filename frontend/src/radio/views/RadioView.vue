<script setup lang="ts">
import {
  computed,
  markRaw,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
  type Component,
} from "vue";
import { storeToRefs } from "pinia";
import { useHead } from "@unhead/vue";
import { useI18n } from "vue-i18n";
import { getStoredAccessKey, storeAccessKey } from "@/api/client";
import { usePageMeta } from "@/composables/usePageMeta";
import { useLocaleStore } from "@/stores/locale";
import { useRefreshGuard } from "../composables/useRefreshGuard";
import { useScrollLock } from "../composables/useScrollLock";
import { approxMinutes } from "../core/format";
import { paletteBackground, paletteVars } from "../core/palette";
import { msg } from "../core/text";
import { createFxPort } from "../fx/fxPort";
import { registerHomeMessages } from "../i18n";
import { useReducedMotion } from "../motion";
import { createClipSpeech, introKeyOf, showDurationMs } from "../audio/clipSpeech";
import { FX_KEY, SPEECH_KEY } from "../player/ports";
import { KEY_REQUEST_KEY } from "../time/keyRequest";
import { formatFrequency, type StationId } from "../stations";
import { useRadioChaptersStore } from "../stores/chapters";
import { useRadioPlayerStore } from "../stores/player";
import { useRadioSoundStore } from "../stores/sound";
import { useRadioThemeStore } from "../stores/theme";
import { TID } from "../testids";
import HomeFooter from "../components/home/HomeFooter.vue";
import HomeHeroes from "../components/home/HomeHeroes.vue";
import HomeKeyDialog from "../components/home/HomeKeyDialog.vue";
import HomeNotice from "../components/home/HomeNotice.vue";
import HomePresets from "../components/home/HomePresets.vue";
import HomeRadio from "../components/home/HomeRadio.vue";
import HomeStatus from "../components/home/HomeStatus.vue";
import HomeTop from "../components/home/HomeTop.vue";
import { loadPlayer, type PlayerMode } from "../components/home/playerLoader";
import { useHomeRadio } from "../components/home/useHomeRadio";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/home.css";

const i18n = useI18n();
const { t } = i18n;
registerHomeMessages(i18n);
useScrollLock();

const chapterStore = useRadioChaptersStore();
const { person, model, loading, error, source, accessGranted } = storeToRefs(chapterStore);
const { locale } = storeToRefs(useLocaleStore());
const { theme } = storeToRefs(useRadioThemeStore());
const sound = useRadioSoundStore();
const reduced = useReducedMotion();

const lang = computed(() => locale.value);
const stations = computed(() => model.value.stations);
const idleText = computed(() => t("radiohome.radio.idle"));
const home = useHomeRadio({ lang, stations, idleText, isReduced: () => reduced.value });

// Sound for the home: tune burst; the player overlay may provide its own port (grain, signal).
const fx = createFxPort({
  sound,
  grain: () => undefined,
  dip: () => home.signal.dip(),
  signalOff: () => home.leave(),
});
provide(FX_KEY, fx);

/** Data ready (or fixture): before that every box is drawn as a skeleton. */
const ready = computed(() => source.value !== null);
const showSub = computed(() => {
  const count = stations.value.length;
  const ms = showDurationMs(stations.value, chapterStore.audio, lang.value, sound.on);
  return `${approxMinutes(ms, lang.value)} · ${msg(lang.value, "stationCount", {}, count)}`;
});
// Before the data arrives the skeleton uses a typical count, so the text breaks like the real one.
const SKELETON_EPISODES = 22;
const episodeText = computed(() =>
  msg(lang.value, "episodes", {}, ready.value ? model.value.episodes.length : SKELETON_EPISODES),
);
const axisFrom = computed(() => model.value.axis.y0);
const axisTo = computed(() => model.value.axis.y1 - 1);
const frequencies = computed(() =>
  stations.value.map((s) => formatFrequency(s.frequency, lang.value)),
);

// Language change: RDS back to idle (POC); the needle and the station stay.
watch(locale, () => home.resetRds());

// ---------- player (separate chunk, state in the store `radioPlayer`) ----------
// The overlay is mounted (hidden) as soon as its chunk is loaded, on the first pointer contact
// at the latest 520 ms (needle sweep) before it is opened; `begin` waits for it.
const player = useRadioPlayerStore();
const PlayerOverlay = shallowRef<Component | null>(null);
let chunk: Promise<void> | null = null;

/** Loads the player chunk once and mounts the overlay. */
async function ensurePlayer(): Promise<void> {
  if (loadPlayer === null) return;
  chunk ??= loadPlayer().then((mod) => {
    PlayerOverlay.value = markRaw(mod.default);
    return nextTick();
  });
  await chunk;
}

/** Starts loading the player chunk; called on the first pointer contact. */
function preloadPlayer(): void {
  void ensurePlayer();
}

function openPlayer(mode: PlayerMode, index: number, autoplay: boolean): void {
  home.onAir.value = autoplay;
  home.signal.set(5);
  void ensurePlayer().then(() => player.begin(mode, index, autoplay));
}

function startShow(): void {
  fx.onTune();
  home.tuneTo("role", () => openPlayer("cv", 0, true));
}

function selectStation(id: StationId): void {
  const index = stations.value.findIndex((s) => s.id === id);
  home.tuneTo(id, () => openPlayer("cv", Math.max(0, index), false));
}

function startTimeTravel(): void {
  openPlayer("time", 0, true);
}

// The home display follows the station shown by the player and the ON AIR state.
watch(
  () => player.lastStation,
  (index) => {
    const station = index === null ? undefined : stations.value[index];
    if (station !== undefined) home.showStation(station.id);
  },
);
watch(
  () => [player.open, player.auto] as const,
  ([open, auto]) => {
    if (open) home.onAir.value = auto;
  },
);

// ---------- spoken track ----------
// One stable clip port for the page; without audio (null, off, no clips) it acts like noopSpeech.
// The intro variant comes from the playing sequence, not from the time travel store (own chunk).
const clipSpeech = createClipSpeech({
  audio: () => chapterStore.audio,
  soundOn: () => sound.on,
  gesture: () => sound.gesture,
  introKey: () => introKeyOf(player.state.seq, model.value.episodes, model.value.lanes),
  lang: () => locale.value,
});
provide(SPEECH_KEY, clipSpeech);
// The sound switch also silences the voice; the show goes on without waiting for it.
watch(
  () => sound.on,
  (on) => {
    if (!on) clipSpeech.stop();
  },
);

// ---------- access key ----------
const keyOpen = ref(false);
const keyDialog = ref<InstanceType<typeof HomeKeyDialog> | null>(null);
const keyBusy = ref(false);
// Native pull-to-refresh only on the plain home: off while the player/time overlay or the key dialog is open.
useRefreshGuard(computed(() => player.open || keyOpen.value));
const keyError = ref<"" | "wrong" | "error">("");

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

function openKey(): void {
  keyError.value = "";
  // The open player makes its siblings inert, the key dialog included: lift it for the dialog.
  keyDialog.value?.$el.removeAttribute("inert");
  keyOpen.value = true;
}
// Locked document tiles of the time travel open the same dialog as the key button.
provide(KEY_REQUEST_KEY, openKey);

// ---------- head ----------
const title = computed(() =>
  locale.value === "de" && person.value.title_de ? person.value.title_de : person.value.title,
);
const tagline = computed(() =>
  locale.value === "de" && person.value.tagline_de ? person.value.tagline_de : person.value.tagline,
);
usePageMeta({
  title: () => t("radio.title"),
  description: () =>
    [person.value.full_name, title.value, tagline.value].filter(Boolean).join(" - "),
});
// Document language follows the radio language; theme-color equals the page background
// (decision: POC code and POC index.html disagree, the actual Salbei background wins).
useHead({
  htmlAttrs: { lang: () => locale.value },
  meta: [
    {
      name: "theme-color",
      content: () => paletteBackground(chapterStore.palette, theme.value),
    },
  ],
});
// Palette of the CV payload as CSS variables on .radio-root; empty keeps the static tokens.
const rootStyle = computed(() => paletteVars(chapterStore.palette, theme.value));

let disarmSound: (() => void) | null = null;
onMounted(() => {
  disarmSound = sound.arm();
  void chapterStore.load();
});
onBeforeUnmount(() => {
  disarmSound?.();
  clipSpeech.stop();
  home.dispose();
});
</script>

<template>
  <div class="radio-root" :data-radio-theme="theme" :style="rootStyle" :data-testid="TID.root">
    <div
      class="app"
      :inert="player.open || undefined"
      :aria-busy="!ready"
      @pointerdown.capture="preloadPlayer"
    >
      <div class="page">
        <HomeTop :key-active="accessGranted" @key="openKey" />
        <HomeRadio
          :frequency="home.frequency.value"
          :station-name="home.stationName.value"
          :signal="home.signal.level.value"
          :on-air="home.onAir.value"
          :needle="home.needle.value"
          :marks="stations.map((s) => s.pos)"
          :rds="home.rdsText.value"
          :rds-duration="home.rdsDuration.value"
          :rds-seq="home.rdsSeq.value"
          :live="home.live.value"
        />
        <HomeHeroes
          :show-sub="showSub"
          :episodes="episodeText"
          :from="axisFrom"
          :to="axisTo"
          :loading="!ready"
          :disabled="!ready"
          @start="startShow"
          @time="startTimeTravel"
        />
        <HomePresets
          :stations="stations"
          :frequencies="frequencies"
          :loading="!ready"
          :disabled="!ready"
          @select="selectStation"
        />
      </div>
      <HomeFooter :email="person.email" />
    </div>
    <HomeNotice />
    <HomeStatus :loading="loading && !ready" :error="!!error && !ready" />
    <component :is="PlayerOverlay" v-if="PlayerOverlay !== null" />
    <HomeKeyDialog
      ref="keyDialog"
      :open="keyOpen"
      :busy="keyBusy"
      :error="keyError"
      @submit="submitKey"
      @close="keyOpen = false"
    />
  </div>
</template>
