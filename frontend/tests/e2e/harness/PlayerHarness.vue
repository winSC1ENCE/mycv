<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import PlayerOverlay from "@/radio/player/PlayerOverlay.vue";
import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioPlayerStore } from "@/radio/stores/player";
import { useRadioThemeStore } from "@/radio/stores/theme";
import { useRadioSoundStore } from "@/radio/stores/sound";
import { useLocaleStore } from "@/stores/locale";
import { TID, presetId } from "@/radio/testids";

// Stub home: only what the player needs to be started and observed.
const chapters = useRadioChaptersStore();
const player = useRadioPlayerStore();
const theme = useRadioThemeStore();
const locale = useLocaleStore();
const sound = useRadioSoundStore();
const { locale: i18nLocale } = useI18n();

function toggleLang(): void {
  locale.toggle();
  i18nLocale.value = locale.locale;
}

onMounted(() => {
  i18nLocale.value = locale.locale;
  void chapters.load();
});
</script>

<template>
  <div class="radio-root" :data-radio-theme="theme.theme" :data-testid="TID.root">
    <main class="home-stub">
      <button type="button" :data-testid="TID.start" @click="player.tuneAndBegin(0, true)">
        start
      </button>
      <button
        v-for="(s, i) in player.model.stations"
        :key="s.id"
        type="button"
        :data-testid="presetId(s.id)"
        @click="player.tuneAndBegin(i, false)"
      >
        {{ s.name }}
      </button>
      <button type="button" :data-testid="TID.heroTimeline" @click="player.begin('time', 0, true)">
        time
      </button>
      <button type="button" :data-testid="TID.lang" @click="toggleLang()">lang</button>
      <button type="button" :data-testid="TID.theme" @click="theme.toggle()">theme</button>
      <button type="button" :data-testid="TID.sound" @click="sound.toggle()">sound</button>
      <output data-testid="harness-state"
        >{{ player.lastStation }}|{{ player.needle.toFixed(3) }}</output
      >
    </main>
    <PlayerOverlay />
  </div>
</template>
