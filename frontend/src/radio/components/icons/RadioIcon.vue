<script setup lang="ts">
import { computed } from "vue";
import { ICONS, type IconDef, type IconName } from "./iconData";

const props = defineProps<{ name: IconName }>();
const icon = computed<IconDef>(() => ICONS[props.name]);
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    :fill="icon.filled ? 'currentColor' : 'none'"
    :stroke="icon.filled ? undefined : 'currentColor'"
    :stroke-width="icon.filled ? undefined : icon.sw"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <component
      :is="el.tag"
      v-for="(el, k) in icon.els"
      :key="k"
      v-bind="{ ...el, tag: undefined }"
    />
  </svg>
</template>
