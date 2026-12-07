import type { Component } from "vue";

/** Mode of the player: the six stations ("cv") or the time travel ("time"). */
export type PlayerMode = "cv" | "time";

/**
 * Contract of `player/PlayerOverlay.vue` (player strand), mounted by `RadioView`:
 *
 * - props: `open: boolean`, `mode: PlayerMode`, `index: number` (start position in the
 *   sequence), `autoplay: boolean`
 * - emits: `close` (player left), `station(id)` (cv mode: station shown, mirrors the home
 *   display), `onair(on: boolean)` (auto mode changed)
 *
 * The overlay stays mounted after the first open (slide out animation); it is a
 * separate chunk, loaded on first use.
 */
export const PLAYER_MODULE = "../../player/PlayerOverlay.vue";

// `import.meta.glob` resolves to an empty record while the file does not exist, so the home
// builds and works without the player (and the chunk is split off as soon as it exists).
const modules = import.meta.glob<{ default: Component }>("../../player/PlayerOverlay.vue");

/** Loader of the player chunk, or `null` when there is no player yet. */
export const loadPlayer: (() => Promise<{ default: Component }>) | null =
  Object.values(modules)[0] ?? null;
