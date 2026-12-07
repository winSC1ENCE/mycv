<script setup lang="ts">
import { computed } from "vue";
import { useRadioPlayerStore } from "../stores/player";

/** Progress segments of the show: one per station, filled up to the current one. */
const player = useRadioPlayerStore();
const fill = computed(() =>
  player.dur === 0 ? 0 : Math.min(1, Math.max(0, player.elapsed / player.dur)),
);
</script>

<template>
  <div class="segs" aria-hidden="true">
    <i v-for="n in player.count" :key="n">
      <u
        :style="{
          width:
            n - 1 < player.seqIndex || player.seqIndex >= player.count
              ? '100%'
              : n - 1 === player.seqIndex
                ? `${fill * 100}%`
                : '0%',
        }"
      />
    </i>
  </div>
</template>
