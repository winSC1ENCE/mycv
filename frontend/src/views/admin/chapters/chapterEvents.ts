import { ref } from "vue";

/**
 * Bumped whenever a chapter is created or restored outside the list page (undo of a delete).
 * The list watches it and reloads.
 */
export const chaptersVersion = ref(0);

export function notifyChaptersChanged(): void {
  chaptersVersion.value += 1;
}
