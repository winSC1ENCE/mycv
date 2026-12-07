<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useRadioPlayerStore } from "../stores/player";

/** End screen after the last chapter: again or back to the radio. */
const player = useRadioPlayerStore();
const { t } = useI18n();
</script>

<template>
  <div class="cx end" data-testid="radio-player-end">
    <h1>{{ t(`radioplayer.end.title.${player.mode}`) }}</h1>
    <p class="lead">{{ t("radioplayer.end.thanks") }}</p>
    <div class="row">
      <button class="pri" type="button" data-testid="radio-player-again" @click="player.restart()">
        {{ t("radioplayer.end.again") }}
      </button>
      <button class="sec" type="button" data-testid="radio-player-back" @click="player.leave()">
        {{ t("radioplayer.back") }}
      </button>
    </div>
  </div>
</template>
