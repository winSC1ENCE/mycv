<script setup lang="ts">
import { computed } from "vue";
import SignalBars from "../../fx/SignalBars.vue";
import { TID } from "../../testids";

const props = defineProps<{
  /** Frequency text, e.g. `87,5`. */
  frequency: string;
  /** Name of the tuned station; empty while the needle moves. */
  stationName: string;
  /** Lit signal bars 0..5. */
  signal: number;
  onAir: boolean;
  /** Needle position on the dial scale [0..1]. */
  needle: number;
  /** Dial positions of the six stations [0..1]. */
  marks: readonly number[];
  /** RDS text and its scroll duration [s]. */
  rds: string;
  rdsDuration: number;
  /** Increments whenever the RDS text is set, which restarts the scroll. */
  rdsSeq: number;
  /** Text for the screen reader (tuned station line). */
  live: string;
}>();

/** Keeps the line height while the name is empty (needle sweeping). */
const NBSP = "\u00a0";
const needleStyle = computed(() => ({ transform: `translateX(${props.needle * 100}%)` }));
</script>

<template>
  <section class="radio" :aria-label="$t('radiohome.radio.label')">
    <div class="tags">
      <span class="rtag on">{{ $t("radiohome.radio.fm") }}</span>
      <span class="rtag">{{ $t("radiohome.radio.rds") }}</span>
      <span class="onair" :class="{ on: onAir }" :data-testid="TID.onAir">
        <i aria-hidden="true" />{{ $t("radiohome.radio.onAir") }}
      </span>
      <SignalBars class="sig" :level="signal" />
    </div>
    <div class="rrow">
      <div class="freq">
        <span class="fv">{{ frequency }}</span>
        <small>{{ $t("radiohome.radio.mhz") }}</small>
      </div>
      <div class="sname">{{ stationName || NBSP }}</div>
    </div>
    <div class="dial8" aria-hidden="true">
      <i v-for="(m, k) in marks" :key="k" :style="{ left: `${m * 100}%` }" />
      <span class="nd" :style="needleStyle"><b /></span>
    </div>
    <div class="rds" aria-hidden="true">
      <span :key="rdsSeq" :data-text="rds" :style="{ '--dur': `${rdsDuration}s` }" />
    </div>
    <div class="sr" aria-live="polite">{{ live }}</div>
  </section>
</template>
