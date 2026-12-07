<script setup lang="ts">
defineProps<{
  name: string;
  title: string;
  tagline: string;
  /** Text of the current station (visible instead of a voice); empty when idle. */
  stationText: string;
  /** Secondary line, e.g. chapter count. */
  stationNote: string;
  idleText: string;
}>();
</script>

<template>
  <section class="radio-display" aria-labelledby="radio-name">
    <p class="radio-display__freq">{{ $t("radio.freq") }}</p>
    <h1 id="radio-name" class="radio-display__name">{{ name }}</h1>
    <p class="radio-display__title">{{ title }}</p>
    <p v-if="tagline" class="radio-display__tagline">{{ tagline }}</p>
    <div class="radio-display__screen" role="status" aria-live="polite" aria-atomic="true">
      <template v-if="stationText">
        <span class="radio-display__station">{{ stationText }}</span>
        <span class="radio-display__note">{{ stationNote }}</span>
      </template>
      <span v-else class="radio-display__idle">{{ idleText }}</span>
    </div>
  </section>
</template>
