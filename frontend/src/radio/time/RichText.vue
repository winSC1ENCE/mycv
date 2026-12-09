<script setup lang="ts">
import { computed } from "vue";
import { linkSegments } from "./links";

/**
 * Plain text with links (#136): Markdown links `[label](url)` and bare URLs become
 * anchors, everything else stays text. No v-html; only http(s) and mailto targets.
 */
const props = defineProps<{ text: string }>();
const segments = computed(() => linkSegments(props.text));
</script>

<template>
  <template v-for="(seg, i) in segments" :key="i">
    <a
      v-if="seg.href !== null"
      :href="seg.href"
      :target="seg.href.startsWith('mailto:') ? undefined : '_blank'"
      rel="noopener noreferrer"
      >{{ seg.text }}</a
    >
    <template v-else>{{ seg.text }}</template>
  </template>
</template>
