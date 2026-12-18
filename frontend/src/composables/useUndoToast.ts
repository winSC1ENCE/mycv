import { computed, ref } from "vue";

const UNDO_MS = 6000;
const NOTICE_MS = 3000;

const label = ref("");
const visible = ref(false);
const undoFn = ref<(() => void | Promise<void>) | null>(null);
let timer: ReturnType<typeof setTimeout> | null = null;

function arm(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(dismiss, ms);
}

function dismiss(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  visible.value = false;
  undoFn.value = null;
}

/**
 * Toast for deletes and bulk actions: no confirmation dialog, instead "Rueckgaengig".
 * Shared state; the UndoToast component in the shell renders it. A new toast replaces the old.
 */
export function useUndoToast() {
  /** Show `text` with an undo button for 6 s; `undo` restores the record via the API. */
  function show(text: string, undo: () => void | Promise<void>): void {
    label.value = text;
    undoFn.value = undo;
    visible.value = true;
    arm(UNDO_MS);
  }
  /** Show `text` without undo for 3 s. */
  function notify(text: string): void {
    label.value = text;
    undoFn.value = null;
    visible.value = true;
    arm(NOTICE_MS);
  }
  /** Run the undo function and hide the toast; resolves false if it threw. */
  async function undo(): Promise<boolean> {
    const fn = undoFn.value;
    dismiss();
    if (!fn) return true;
    try {
      await fn();
      return true;
    } catch {
      return false;
    }
  }
  return {
    label,
    visible,
    canUndo: computed(() => undoFn.value !== null),
    show,
    notify,
    undo,
    dismiss,
  };
}
