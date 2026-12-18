import { getCurrentInstance, inject, onBeforeUnmount, ref } from "vue";
import { matchedRouteKey, onBeforeRouteLeave } from "vue-router";
import { registerSaveSource, type SaveStatus } from "@/composables/useSaveStatus";

export interface AutosaveOptions {
  /** Debounce in ms (contract: 700). */
  delay?: number;
  /** Called on "Neu laden" after a conflict/error; typically re-fetches the record. */
  onReload?: () => void;
  /** Asked when the route is left while the last save failed; false stays on the page. */
  confirmLeave?: () => boolean;
}

/** Default leave prompt (language of the document). */
function defaultConfirmLeave(): boolean {
  const en = document.documentElement.lang.startsWith("en");
  return window.confirm(
    en
      ? "The last change was not saved. Leave the page anyway?"
      : "Die letzte Aenderung wurde nicht gespeichert. Seite trotzdem verlassen?",
  );
}

/** True for the optimistic-lock answers 409 (stale_update) and 412 (precondition failed). */
export function isConflictError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return status === 409 || status === 412;
}

/**
 * Debounced autosave: `schedule(value)` saves the latest value after 700 ms of quiet.
 * Status goes idle -> saving -> saved (with time) or error; 409/412 set `conflict` and stop
 * further saves until `reset()` (the pill then offers "Neu laden"). Pending changes are flushed
 * when the route is left or the component unmounts. The state also feeds the shell's pill.
 *
 * @param save  persists one value; must reject with the axios error to be classified
 */
export function useAutosave<T>(
  save: (value: T) => Promise<unknown>,
  options: AutosaveOptions = {},
) {
  const delay = options.delay ?? 700;
  const status = ref<SaveStatus>("idle");
  const savedAt = ref<Date | null>(null);
  const error = ref<unknown>(null);
  const conflict = ref(false);

  const source = registerSaveSource(() => {
    reset();
    options.onReload?.();
  });

  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { value: T } | null = null;
  let running: Promise<void> | null = null;

  function publish(): void {
    source.update({
      status: status.value,
      savedAt: savedAt.value,
      conflict: conflict.value,
    });
  }

  async function drain(): Promise<void> {
    let failed = false;
    while (pending && !conflict.value && !failed) {
      const { value } = pending;
      pending = null;
      status.value = "saving";
      publish();
      try {
        await save(value);
        error.value = null;
        savedAt.value = new Date();
        status.value = "saved";
      } catch (err) {
        error.value = err;
        conflict.value = isConflictError(err);
        status.value = "error";
        // Keep the value for a retry on flush (a newer edit replaces it); no endless loop.
        pending ??= { value };
        failed = true;
      }
      publish();
    }
  }

  function run(): Promise<void> {
    if (!running) {
      running = drain().finally(() => {
        running = null;
      });
    }
    return running;
  }

  function schedule(value: T): void {
    if (conflict.value) return;
    pending = { value };
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, delay);
  }

  /** Save any pending value now and wait for the running save. */
  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending || running) await run();
  }

  /** Drop pending changes without saving. */
  function cancel(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
  }

  /** Clear error and conflict (after reloading the record). */
  function reset(): void {
    cancel();
    conflict.value = false;
    error.value = null;
    status.value = "idle";
    publish();
  }

  if (getCurrentInstance()) {
    if (inject(matchedRouteKey, null)) {
      onBeforeRouteLeave(async () => {
        await flush();
        if (status.value === "error") return (options.confirmLeave ?? defaultConfirmLeave)();
        return true;
      });
    }
    onBeforeUnmount(() => {
      void flush().finally(() => source.dispose());
    });
  }

  return { status, savedAt, error, conflict, schedule, flush, cancel, reset };
}
