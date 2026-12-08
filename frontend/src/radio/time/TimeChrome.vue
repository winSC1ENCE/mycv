<script setup lang="ts">
import { watch } from "vue";
import { useI18n } from "vue-i18n";
import { registerDomainMessages, registerTimeMessages } from "../i18n";
import { useRadioPlayerStore } from "../stores/player";
import TimeFlip from "./TimeFlip.vue";
import TimeLanes from "./TimeLanes.vue";

/**
 * Parts of the time travel that live in the fixed zones of the player: the flip
 * clock in the head and the lanes below it. Rendered once per show (see
 * `chrome.ts`), so that a change of chapter never rebuilds them.
 */
const props = defineProps<{ flipHost: HTMLElement; lanesHost: HTMLElement }>();
const emit = defineEmits<{ gone: [] }>();
const i18n = useI18n();
registerTimeMessages(i18n);
registerDomainMessages(i18n);
const player = useRadioPlayerStore();

// The host left the document (route change) or the show is no time travel any more.
watch(
  [() => player.mode, () => player.open],
  () => {
    if (player.mode !== "time" || !props.lanesHost.isConnected) emit("gone");
  },
  { flush: "post" },
);
</script>

<template>
  <Teleport :to="flipHost"><TimeFlip /></Teleport>
  <Teleport :to="lanesHost"><TimeLanes /></Teleport>
</template>
