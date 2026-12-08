import { onMounted, onUnmounted } from "vue";

/** Class on `html` and `body` that freezes the page while the radio is mounted. */
export const SCROLL_LOCK_CLASS = "radio-lock";

let holders = 0;

/** Locks the page (no scroll, no scrollbar). Counted, so overlapping mounts stay correct. */
export function lockScroll(doc: Document = document): void {
  holders += 1;
  doc.documentElement.classList.add(SCROLL_LOCK_CLASS);
  doc.body.classList.add(SCROLL_LOCK_CLASS);
}

/** Releases one lock; the class is removed with the last holder. */
export function unlockScroll(doc: Document = document): void {
  holders = Math.max(0, holders - 1);
  if (holders > 0) return;
  doc.documentElement.classList.remove(SCROLL_LOCK_CLASS);
  doc.body.classList.remove(SCROLL_LOCK_CLASS);
}

/**
 * Scroll lock only while the calling component is mounted (the radio). /classic and
 * the admin never get the class: it is removed in `onUnmounted`.
 */
export function useScrollLock(): void {
  onMounted(() => lockScroll());
  onUnmounted(() => unlockScroll());
}
