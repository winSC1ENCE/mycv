<template>
  <span
    class="lane-dot"
    :class="`lane-dot--${lane}`"
    :style="{ background: `var(--c-${lane})` }"
    aria-hidden="true"
  ></span>
</template>

<script lang="ts">
export type Lane = "work" | "school" | "life" | "mile" | "proj";

/** Map a chapter kind (backend) to its lane colour token. */
export function kindToLane(kind: string): Lane {
  switch (kind) {
    case "work":
    case "experience":
      return "work";
    case "education":
      return "school";
    case "hobby":
      return "life";
    case "milestone":
      return "mile";
    case "project":
      return "proj";
    default:
      return "work";
  }
}
</script>

<script setup lang="ts">
defineProps<{ lane: Lane }>();
</script>

<style scoped>
.lane-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
</style>
