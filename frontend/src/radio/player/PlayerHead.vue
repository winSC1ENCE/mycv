<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { dec } from "../core/format";
import SignalBars from "../fx/SignalBars.vue";
import { useRadioPlayerStore } from "../stores/player";
import { useRadioSoundStore } from "../stores/sound";
import { TID } from "../testids";
import PlayerIcon from "./PlayerIcon.vue";

/**
 * Head of the player: close, station frequency and name (show), signal and sound
 * switch. `#radio-pl-flip` is the host of the flip clock of the time travel.
 */
const player = useRadioPlayerStore();
const sound = useRadioSoundStore();
const { t } = useI18n();
const closeEl = ref<HTMLButtonElement | null>(null);

/** Focus the close button without scrolling. */
function focusClose(): void {
  closeEl.value?.focus({ preventScroll: true });
}
defineExpose({ focusClose });

const station = computed(() => player.model.stations[Math.min(player.seqIndex, player.count - 1)]);
const frequency = computed(() =>
  station.value === undefined ? "" : dec(station.value.frequency, player.model.lang),
);
</script>

<template>
  <div class="phead">
    <button
      ref="closeEl"
      class="iconb"
      type="button"
      :data-testid="TID.playerClose"
      :aria-label="t('radioplayer.back')"
      @click="player.leave()"
    >
      <PlayerIcon name="down" />
    </button>
    <div class="pmini">
      <template v-if="player.mode === 'cv' && station">
        <span class="mfr">{{ frequency }}</span>
        <span class="msn">{{ station.name }}</span>
      </template>
    </div>
    <div id="radio-pl-flip" class="fl" />
    <div class="hright">
      <SignalBars :level="player.signal" decorative />
      <button
        class="iconb"
        type="button"
        data-testid="radio-player-sound"
        :aria-pressed="sound.on"
        :aria-label="t(sound.on ? 'radioplayer.sound.on' : 'radioplayer.sound.off')"
        @click="sound.toggle()"
      >
        <PlayerIcon :name="sound.on ? 'spk' : 'spkoff'" />
      </button>
    </div>
  </div>
</template>
