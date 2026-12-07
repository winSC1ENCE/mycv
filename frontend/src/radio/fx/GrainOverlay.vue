<script setup lang="ts">
import { ref } from "vue";
import { useReducedMotion } from "../motion";

/** Duration of one grain flash in milliseconds. */
const GRAIN_MS = 550;
const el = ref<HTMLElement | null>(null);
const reduced = useReducedMotion();

/** Restarts the flash; does nothing under reduced motion. */
function play(): void {
  const node = el.value;
  if (node === null || reduced.value) return;
  node.style.setProperty("--gd", `${GRAIN_MS}ms`);
  node.classList.remove("on");
  void node.offsetWidth;
  node.classList.add("on");
}

defineExpose({ play });
</script>

<template>
  <div ref="el" class="rfx-grain" data-testid="radio-grain" aria-hidden="true" />
</template>

<style>
.rfx-grain {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  z-index: 30;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.6 -.3'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
}
[data-radio-theme="dark"] .rfx-grain {
  filter: invert(1);
}
.rfx-grain.on {
  animation: rfx-grain var(--gd, 0.55s) ease-in-out 1;
}
@keyframes rfx-grain {
  0% {
    opacity: 0;
    background-position: 0 0;
  }
  35% {
    opacity: 0.5;
    background-position: 50px 30px;
  }
  100% {
    opacity: 0;
    background-position: -40px 80px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rfx-grain.on {
    animation: none;
  }
}
</style>
