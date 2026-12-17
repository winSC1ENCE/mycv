import { onBeforeUnmount, watch, type Ref } from "vue";

/** Class on `html` while an overlay or modal is open: the native pull-to-refresh is off then. */
export const NO_REFRESH_CLASS = "radio-no-refresh";

/** Sets or clears the class on `html`; blocked means player, time travel or a dialog is open. */
export function setRefreshBlocked(blocked: boolean, doc: Document = document): void {
  doc.documentElement.classList.toggle(NO_REFRESH_CLASS, blocked);
}

/**
 * Keeps the browser's pull-to-refresh available on the radio home (vertical overscroll is
 * `auto` in the stylesheet) and switches it off, via `NO_REFRESH_CLASS`, while `blocked` is
 * true, so swipes and scrolling inside the player, the time travel and dialogs never reload.
 * The class is always removed again on unmount.
 */
export function useRefreshGuard(blocked: Ref<boolean>): void {
  watch(blocked, (value) => setRefreshBlocked(value), { immediate: true });
  onBeforeUnmount(() => setRefreshBlocked(false));
}
