<script setup lang="ts">
import { computed, getCurrentInstance, onBeforeUnmount, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { registerDomainMessages, registerMediaMessages, registerTimeMessages } from "../../i18n";
import "../../styles/time.css";
import { ensureTimeChrome, releaseOrphanedTimeChrome } from "../../time/chrome";
import { useRadioTimeStore } from "../../time/store";
import TimeStage from "../../time/TimeStage.vue";

/**
 * Time travel mode: the stage of the episode on screen (text and two media
 * tiles). The flip clock and the lanes live in the fixed zones of the player and
 * are rendered once (`time/chrome.ts`), because this component is rebuilt at
 * every change of chapter.
 */
const props = defineProps<{ index: number }>();
const i18n = useI18n();
registerTimeMessages(i18n);
registerMediaMessages(i18n);
registerDomainMessages(i18n);

const time = useRadioTimeStore();
const context = getCurrentInstance()?.appContext;
const episode = computed(() => time.shown ?? time.visible[props.index] ?? null);

onMounted(() => {
  if (context !== undefined) ensureTimeChrome(context);
});
onBeforeUnmount(() => queueMicrotask(releaseOrphanedTimeChrome));
</script>

<template>
  <TimeStage v-if="episode !== null" :episode="episode" :late="time.late" />
  <div v-else class="stage" data-mode-view="time" />
</template>
