<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import GrainOverlay from "../fx/GrainOverlay.vue";
import { registerDomainMessages, registerPlayerMessages } from "../i18n";
import { useRadioPlayerStore } from "../stores/player";
import { useRadioSoundStore } from "../stores/sound";
import { TID } from "../testids";
import { LANE_TOKEN } from "../time/lanes";
import { useRadioTimeStore } from "../time/store";
import CvMode from "./modes/CvMode.vue";
import TimeMode from "./modes/TimeMode.vue";
import PlayerControls from "./PlayerControls.vue";
import PlayerEnd from "./PlayerEnd.vue";
import PlayerHead from "./PlayerHead.vue";
import PlayerProgress from "./PlayerProgress.vue";
import PlayerSegments from "./PlayerSegments.vue";
import { FX_KEY, SPEECH_KEY } from "./ports";
import "../styles/player.css";
import { usePlayerInput } from "./usePlayerInput";
import { useScrollsFlag } from "./useScrollsFlag";

/**
 * Overlay of the player (show of the six stations and time travel): fixed zones
 * (segments, head, body, caption, progress, controls), hand-over with blur and
 * grain, input and the dialog behaviour (name, inert home, focus in and back).
 * Hosts for the time travel: `#radio-pl-flip` (flip clock) and `#radio-pl-tlbox`.
 */
const i18n = useI18n();
const { t } = i18n;
registerPlayerMessages(i18n);
registerDomainMessages(i18n);

const player = useRadioPlayerStore();
const sound = useRadioSoundStore();

// Ports from provide/inject; without them the store builds the noise port from the sound store.
const fx = inject(FX_KEY, null);
const speech = inject(SPEECH_KEY, null);
if (fx !== null || speech !== null) {
  player.configure({ fx: fx ?? undefined, speech: speech ?? undefined });
}

const root = ref<HTMLElement | null>(null);
const body = ref<HTMLElement | null>(null);
const head = ref<InstanceType<typeof PlayerHead> | null>(null);
const grain = ref<InstanceType<typeof GrainOverlay> | null>(null);
const { scrolls, measure } = useScrollsFlag(body);
const swipe = usePlayerInput({ root, body, scrolls: () => scrolls.value });

/** Current chapter header values (station or episode at the playing position). */
const time = useRadioTimeStore();
// Time travel: the episode on the stage (lane filters change the order), not the
// unfiltered list, so caption, live region and tint match the stage.
const current = computed(() => {
  const i = Math.min(player.seqIndex, player.count - 1);
  if (player.mode === "cv") return player.model.stations[i];
  return time.shown ?? time.visible[player.shownIndex] ?? player.model.episodes[i];
});
/** Lane colour of the skill chips (free-standing, tinted like the lane). */
const tagTint = computed(() => {
  const c = current.value;
  return player.mode !== "cv" && c !== undefined && "lane" in c
    ? { "--tagc": `var(--c-${LANE_TOKEN[c.lane]})` }
    : undefined;
});
/** Skills of the episode on the stage, shown instead of the caption (#136). */
const tags = computed(() =>
  player.mode === "cv" || player.ended || !current.value || !("chapter" in current.value)
    ? []
    : current.value.chapter.technologies.map((tech) => tech.name),
);
const line = computed(() => (player.ended || !current.value ? "" : current.value.line));

/** Tint of the background: station hue, or the colour of the lane of the episode. */
const tint = computed(() => {
  const c = current.value;
  if (c === undefined) return undefined;
  if ("lane" in c) return `var(--c-${LANE_TOKEN[c.lane]})`;
  return `hsl(${c.hue} 45% 55%)`;
});

// Dialog behaviour: siblings (home) are inert while open; focus returns to the trigger.
// Toasts marked data-overlay-keep stay usable, so their close button still works.
let trigger: HTMLElement | null = null;
const inerted: HTMLElement[] = [];

function setSiblingsInert(on: boolean): void {
  const parent = root.value?.parentElement;
  if (!parent) return;
  if (on) {
    for (const child of Array.from(parent.children)) {
      if (
        child === root.value ||
        !(child instanceof HTMLElement) ||
        child.hasAttribute("inert") ||
        child.hasAttribute("data-overlay-keep")
      )
        continue;
      child.setAttribute("inert", "");
      inerted.push(child);
    }
  } else {
    for (const el of inerted.splice(0)) el.removeAttribute("inert");
  }
}

watch(
  () => player.open,
  (isOpen, wasOpen) => {
    if (isOpen && !wasOpen) {
      const active = document.activeElement;
      trigger = active instanceof HTMLElement && active !== document.body ? active : null;
      setSiblingsInert(true);
      sound.arm();
      void measure();
    } else if (!isOpen && wasOpen) {
      setSiblingsInert(false);
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      trigger = null;
    }
  },
);

// Content swap (230 ms after the change), language or data change: measure the overflow again.
watch(
  () => [player.shownIndex, player.ended, player.model] as const,
  () => void measure(),
  { flush: "post" },
);
watch(scrolls, () => void nextTick(() => swipe.refresh()));
watch(
  () => player.grain,
  (n, old) => {
    if (n !== old) grain.value?.play();
  },
);

onMounted(() => {
  player.onFocusClose(() => head.value?.focusClose());
});
onBeforeUnmount(() => {
  setSiblingsInert(false);
  player.onFocusClose(null);
});
</script>

<template>
  <section
    ref="root"
    class="pl"
    :class="{ open: player.open }"
    role="dialog"
    aria-modal="true"
    :aria-label="t(`radioplayer.dialog.${player.mode}`)"
    :aria-hidden="player.open ? undefined : 'true'"
    :inert="player.open ? undefined : true"
    :data-mode="player.mode === 'cv' ? 'cv' : 'time'"
    :data-testid="TID.player"
    :style="tint ? { '--hc': tint } : undefined"
  >
    <div class="plw">
      <PlayerSegments />
      <PlayerHead ref="head" />
      <div id="radio-pl-tlbox" class="tlbox" />
      <div
        ref="body"
        class="pbody"
        :class="{ out: player.out, scrolls }"
        :tabindex="scrolls ? 0 : undefined"
        :role="scrolls ? 'region' : undefined"
        :aria-label="scrolls ? t(`radioplayer.region.${player.mode}`) : undefined"
        data-testid="radio-player-body"
      >
        <template v-if="player.count > 0">
          <PlayerEnd v-if="player.ended" />
          <CvMode
            v-else-if="player.mode === 'cv'"
            :key="player.shownIndex"
            :index="player.shownIndex"
          />
          <TimeMode v-else :key="player.shownIndex" :index="player.shownIndex" />
        </template>
      </div>
      <div
        class="pcap"
        :class="{ blank: player.mode === 'cv' || tags.length === 0, tags: player.mode !== 'cv' }"
        :style="tagTint"
        aria-hidden="true"
      >
        <span v-if="player.mode === 'cv'">{{ line }}</span>
        <ul v-else class="ptags" data-testid="radio-player-tags">
          <li v-for="tag in tags" :key="tag">{{ tag }}</li>
        </ul>
      </div>
      <PlayerProgress />
      <PlayerControls />
      <GrainOverlay ref="grain" />
    </div>
    <div class="sr" aria-live="polite" data-testid="radio-player-live">{{ line }}</div>
  </section>
</template>
