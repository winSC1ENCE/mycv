import { h, render, type AppContext } from "vue";
import TimeChrome from "./TimeChrome.vue";

/** Ids of the hosts in the player overlay (`PlayerHead`, `PlayerOverlay`). */
export const FLIP_HOST_ID = "radio-pl-flip";
export const LANES_HOST_ID = "radio-pl-tlbox";

interface Mounted {
  flip: HTMLElement;
  lanes: HTMLElement;
  container: HTMLElement;
}

let mounted: Mounted | null = null;

/** Remove the flip clock and the lanes from their hosts. */
export function teardownTimeChrome(): void {
  if (mounted === null) return;
  render(null, mounted.container);
  mounted = null;
}

/**
 * Render the flip clock and the lanes into the hosts of the player (idempotent).
 * They are rendered outside of the keyed mode component, so that they survive
 * the change of chapter: no rebuilt DOM, pointer capture of a scrub stays.
 *
 * @param context App context of the caller (pinia and i18n are taken from it).
 * @returns False when a host is missing.
 */
export function ensureTimeChrome(context: AppContext): boolean {
  const flip = document.getElementById(FLIP_HOST_ID);
  const lanes = document.getElementById(LANES_HOST_ID);
  if (flip === null || lanes === null) return false;
  if (mounted?.flip === flip && mounted.lanes === lanes) return true;
  teardownTimeChrome();
  const container = document.createElement("div");
  const vnode = h(TimeChrome, { flipHost: flip, lanesHost: lanes, onGone: teardownTimeChrome });
  vnode.appContext = context;
  render(vnode, container);
  mounted = { flip, lanes, container };
  return true;
}

/** True while the chrome is rendered (tests). */
export const isTimeChromeMounted = (): boolean => mounted !== null;

/** Remove the chrome when its hosts are gone (the overlay was unmounted). */
export function releaseOrphanedTimeChrome(): void {
  if (mounted !== null && !mounted.lanes.isConnected) teardownTimeChrome();
}
