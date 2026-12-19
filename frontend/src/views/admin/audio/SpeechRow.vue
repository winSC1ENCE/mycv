<template>
  <div class="srow" :class="{ open }" :data-testid="`${testid}-row`">
    <div class="srow__line">
      <button
        type="button"
        class="srow__head"
        :aria-expanded="open"
        :aria-controls="bodyId"
        :data-testid="`${testid}-toggle`"
        @click="toggle"
      >
        <span class="srow__chev" aria-hidden="true">&#9656;</span>
        <span class="srow__label">{{ label }}</span>
        <span v-if="meta" class="srow__meta">{{ meta }}</span>
      </button>
      <span class="srow__chips">
        <span
          v-for="l in AUDIO_LANGS"
          :key="l"
          class="schip"
          :class="[`schip--${stateOf(l)}`, { inactive: langs && !langs.includes(l) }]"
          :data-testid="`${testid}-chip-${l}`"
          :data-state="stateOf(l)"
        >
          <b>{{ l.toUpperCase() }}</b> {{ t(`adminAudio.states.${stateOf(l)}`) }}
        </span>
        <button
          v-for="l in playable"
          :key="`play-${l}`"
          type="button"
          class="btn ghost mini"
          :aria-pressed="player.playing.value === texts[l]?.clip?.url"
          :data-testid="`${testid}-play-${l}`"
          @click="player.toggle(texts[l]?.clip?.url ?? '')"
        >
          {{
            player.playing.value === texts[l]?.clip?.url
              ? t("adminAudio.speech.stop")
              : t("adminAudio.speech.listen")
          }}
          {{ l.toUpperCase() }}
        </button>
      </span>
    </div>
    <!-- Mounted on first open, then only hidden: unsaved input survives collapsing. -->
    <div v-if="opened" v-show="open" :id="bodyId" class="srow__body">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { AUDIO_LANGS, type AudioLang } from "@/api/admin/audio";
import { useAdminAudioPlayer } from "./audioPlayer";
import { pairState, type SpeechPair } from "./audioLogic";

const props = defineProps<{
  label: string;
  texts: SpeechPair;
  testid: string;
  /** Short extra info after the label (e.g. years). */
  meta?: string;
  /** Enabled languages; the others are shown dimmed. */
  langs?: AudioLang[];
}>();
const { t } = useI18n();
const player = useAdminAudioPlayer();

const open = ref(false);
const opened = ref(false);
const bodyId = computed(() => `${props.testid}-body`);
const playable = computed(() => AUDIO_LANGS.filter((l) => props.texts[l]?.clip?.url));

function stateOf(l: AudioLang): string {
  return pairState(props.texts, l);
}

function toggle(): void {
  open.value = !open.value;
  opened.value = true;
}
</script>

<style scoped>
.srow {
  border-top: 1px solid var(--line);
}
.srow:first-of-type {
  border-top: 0;
}
.srow__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}
.srow__head {
  flex: 1 1 240px;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.srow__head:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.srow__chev {
  display: inline-block;
  color: var(--muted);
  transition: transform 0.15s;
}
.srow.open .srow__chev {
  transform: rotate(90deg);
}
.srow__label {
  font-weight: 700;
}
.srow__meta {
  color: var(--muted);
  font-size: 0.85rem;
}
.srow__chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.schip {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: var(--line);
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
}
.schip--draft {
  background: var(--warn-soft);
  color: var(--warn);
}
.schip--approved {
  background: var(--surface);
  border-color: var(--accent);
  color: var(--accent-text);
}
.schip--generated {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.schip--stale {
  background: var(--warn-soft);
  border-color: var(--err);
  color: var(--warn);
}
.schip.inactive {
  opacity: 0.5;
}
.srow__body {
  padding: 4px 0 14px 22px;
}
@media (prefers-reduced-motion: reduce) {
  .srow__chev {
    transition: none;
  }
}
</style>
