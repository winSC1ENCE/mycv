<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { mmss, restMs } from "../core/duration";
import { useRadioPlayerStore } from "../stores/player";

/** Elapsed time, bar, total and remaining time; the rest line is reserved from the start. */
const player = useRadioPlayerStore();
const { t } = useI18n();
const fill = computed(() =>
  player.ended ? 1 : player.dur === 0 ? 0 : Math.min(1, Math.max(0, player.elapsed / player.dur)),
);
const rest = computed(() =>
  restMs(
    player.state.seq.map((item) => item.dur),
    player.seqIndex,
    player.elapsed,
  ),
);
</script>

<template>
  <div class="prog">
    <span class="tm">{{ mmss(player.elapsed) }}</span>
    <div class="pbar"><u :style="{ width: `${fill * 100}%` }" /></div>
    <span class="tm">{{ mmss(player.dur) }}</span>
    <span class="rest">{{ t("radioplayer.rest", { time: mmss(rest) }) }}</span>
  </div>
</template>
