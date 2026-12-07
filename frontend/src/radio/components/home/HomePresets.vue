<script setup lang="ts">
import type { StationEntry } from "../../core/types";
import { TID, presetId } from "../../testids";
import RadioIcon from "../icons/RadioIcon.vue";

defineProps<{
  stations: readonly StationEntry[];
  /** Frequency texts in the current language, same order as `stations`. */
  frequencies: readonly string[];
  /** Data not loaded yet: teasers show a skeleton of the same box. */
  loading: boolean;
  disabled: boolean;
  /** True when an access key is active. */
  keyActive: boolean;
}>();
/** Transparent text of the skeleton bar (about the width of a teaser). */
const PLACEHOLDER = "xxxxxxxxxxxxxxxxxx";
const emit = defineEmits<{ (e: "select", id: StationEntry["id"]): void; (e: "key"): void }>();
</script>

<template>
  <div class="lbl">
    {{ $t("radiohome.presets.label") }}
    <button
      type="button"
      class="keyb"
      :aria-label="$t('radiohome.key.open')"
      :aria-pressed="keyActive"
      :data-testid="TID.keyOpen"
      @click="emit('key')"
    >
      <RadioIcon name="key" />
    </button>
  </div>
  <div class="presets" role="group" :aria-label="$t('radiohome.presets.group')">
    <button
      v-for="(s, k) in stations"
      :key="s.id"
      type="button"
      class="pc"
      :data-testid="presetId(s.id)"
      :aria-disabled="disabled || undefined"
      @click="!disabled && emit('select', s.id)"
    >
      <span class="n">P{{ s.num }}</span>
      <span class="l">
        <b>{{ s.name }}</b>
        <small>
          <span :class="{ skel: loading }" :aria-hidden="loading || undefined">{{
            loading ? PLACEHOLDER : s.teaser
          }}</span>
        </small>
      </span>
      <span class="f">{{ frequencies[k] }}</span>
    </button>
  </div>
</template>
