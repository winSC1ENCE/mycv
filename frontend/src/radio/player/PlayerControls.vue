<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { TID } from "../testids";
import { useRadioPlayerStore } from "../stores/player";
import PlayerIcon from "./PlayerIcon.vue";
import { useHoldButton } from "./useHoldButton";

/**
 * Previous, play/pause, next and the AUTO/MANUAL tag. The tag has a fixed width,
 * so the buttons never move when the mode or the language changes.
 */
const player = useRadioPlayerStore();
const { t } = useI18n();

const warpEnabled = (): boolean => player.mode === "time";
const prev = useHoldButton({
  dir: -1,
  warpEnabled,
  onTap: () => player.showPrev(),
  onWarpStart: (dir) => player.dispatch({ type: "WARP_START", dir }),
  onWarpStop: () => player.dispatch({ type: "WARP_STOP" }),
});
const next = useHoldButton({
  dir: 1,
  warpEnabled,
  onTap: () => player.showNext(),
  onWarpStart: (dir) => player.dispatch({ type: "WARP_START", dir }),
  onWarpStop: () => player.dispatch({ type: "WARP_STOP" }),
});

const playLabel = computed(() => t(player.auto ? "radioplayer.pause" : "radioplayer.play"));
const prevLabel = computed(() => t(`radioplayer.prev.${player.mode}`));
const nextLabel = computed(() => t(`radioplayer.next.${player.mode}`));
</script>

<template>
  <div class="pctl">
    <button
      class="iconb"
      type="button"
      :data-testid="TID.playerPrev"
      :aria-label="prevLabel"
      v-on="{
        pointerdown: prev.onPointerdown,
        pointerup: prev.onPointerup,
        pointercancel: prev.onPointercancel,
        pointerleave: prev.onPointerleave,
        click: prev.onClick,
        contextmenu: prev.onContextmenu,
      }"
    >
      <PlayerIcon name="prev" />
    </button>
    <button
      class="iconb big"
      type="button"
      :data-testid="TID.playerPlay"
      :aria-label="playLabel"
      @click="player.togglePlay()"
    >
      <PlayerIcon :name="player.auto ? 'pause' : 'play'" />
    </button>
    <button
      class="iconb"
      type="button"
      :data-testid="TID.playerNext"
      :aria-label="nextLabel"
      v-on="{
        pointerdown: next.onPointerdown,
        pointerup: next.onPointerup,
        pointercancel: next.onPointercancel,
        pointerleave: next.onPointerleave,
        click: next.onClick,
        contextmenu: next.onContextmenu,
      }"
    >
      <PlayerIcon name="next" />
    </button>
    <span class="tag2">{{ t(player.auto ? "radioplayer.auto" : "radioplayer.manual") }}</span>
  </div>
</template>
