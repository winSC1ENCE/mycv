<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useReducedMotion } from "../motion";
import { useRadioPlayerStore } from "../stores/player";
import { TID } from "../testids";
import { useRadioTimeStore } from "./store";

/**
 * Flip clock of the time travel (POC `flipSet`): four digits that flip when they
 * change, plus the caption "Zeitreise Podcast - Folge i/n". Rendered into the
 * `.fl` box of the player head, whose size is fixed.
 */
const { t } = useI18n();
const player = useRadioPlayerStore();
const time = useRadioTimeStore();
const reduced = useReducedMotion();

const digits = computed(() =>
  (player.flipYear > 0 ? String(player.flipYear) : "").padStart(4, " ").split(""),
);
const caption = computed(() => t("radiotime.caption", time.position));

const dgs = ref<HTMLElement | null>(null);

/** Restart the flip animation of a digit (the class is removed, reflowed and added again). */
function flip(el: Element | undefined): void {
  if (el === undefined) return;
  el.classList.remove("flip");
  void (el as HTMLElement).offsetWidth;
  el.classList.add("flip");
}

watch(
  digits,
  (now, before) => {
    if (reduced.value) return;
    now.forEach((c, k) => {
      if (c !== before[k]) flip(dgs.value?.children[k]);
    });
  },
  { flush: "post" },
);
</script>

<template>
  <div :data-testid="TID.flip" ref="dgs" class="dgs" aria-hidden="true">
    <span v-for="(c, k) in digits" :key="k" class="dg">{{ c }}</span>
  </div>
  <span class="cap">{{ caption }}</span>
</template>
