<script setup lang="ts">
/** Inline SVG icons of the player (POC `RM.IC`); decorative, the button carries the name. */
export type PlayerIconName = "down" | "prev" | "next" | "play" | "pause" | "spk" | "spkoff";

defineProps<{ name: PlayerIconName }>();

const STROKE = new Set<PlayerIconName>(["down", "spk", "spkoff"]);
const PATHS: Record<PlayerIconName, string> = {
  down: "m6 9 6 6 6-6",
  prev: "M19 5v14l-9-7zM6 5h3v14H6z",
  next: "M5 5v14l9-7zM15 5h3v14h-3z",
  play: "M7 4v16l13-8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  spk: "M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  spkoff: "M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6",
};
</script>

<template>
  <svg
    v-if="STROKE.has(name)"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="PATHS[name]" />
  </svg>
  <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path :d="PATHS[name]" />
  </svg>
</template>
