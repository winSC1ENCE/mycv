import { defineAsyncComponent, type Component } from "vue";

/** Loader of the player chunk (overlay, stations, styles); a separate chunk, not part of home. */
export const loadPlayerOverlay = (): Promise<{ default: Component }> =>
  import("./PlayerOverlay.vue");

/** Player overlay as async component: `<LazyPlayerOverlay />` in the radio view. */
export const LazyPlayerOverlay = defineAsyncComponent(loadPlayerOverlay);

/**
 * Start loading the player chunk, e.g. when the home is idle or on the first
 * hover or press of a start button, so that it is ready when the needle arrives.
 */
export function preloadPlayer(): Promise<unknown> {
  return loadPlayerOverlay();
}
