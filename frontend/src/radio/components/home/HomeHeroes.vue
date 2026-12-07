<script setup lang="ts">
import RadioIcon from "../icons/RadioIcon.vue";
import { TID } from "../../testids";

defineProps<{
  /** Subtitle of "Sendung starten", e.g. `ca. 1 Min. · 6 Stationen`. */
  showSub: string;
  /** Episode count text of the time travel, e.g. `22 Folgen`. */
  episodes: string;
  /** First and last year of the axis. */
  from: number;
  to: number;
  /** Data not loaded yet: subtitles show a skeleton of the same box. */
  loading: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ (e: "start"): void; (e: "time"): void }>();
</script>

<template>
  <div class="heroes">
    <button
      type="button"
      class="hero a"
      :data-testid="TID.start"
      :aria-disabled="disabled || undefined"
      @click="!disabled && emit('start')"
    >
      <span><RadioIcon name="play" /></span>
      <span>
        <b>{{ $t("radiohome.hero.start") }}</b>
        <small>{{ showSub }}</small>
      </span>
    </button>
    <button
      type="button"
      class="hero b"
      :data-testid="TID.heroTimeline"
      :aria-disabled="disabled || undefined"
      @click="!disabled && emit('time')"
    >
      <span><RadioIcon name="clock" /></span>
      <span>
        <b>{{ $t("radiohome.hero.time") }}</b>
        <small>
          <span :class="{ skel: loading }" :aria-hidden="loading || undefined">
            {{ episodes }} &middot; {{ from }}&nbsp;<RadioIcon class="arr" name="arrow" /> {{ to }}
          </span>
        </small>
      </span>
    </button>
  </div>
</template>
