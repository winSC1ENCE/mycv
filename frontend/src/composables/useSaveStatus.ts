import { computed, reactive } from "vue";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface SaveSource {
  status: SaveStatus;
  savedAt: Date | null;
  conflict: boolean;
  reload: (() => void) | null;
}

const sources = reactive(new Map<symbol, SaveSource>());

/** Register a save source (one per useAutosave); returns its handle and an updater. */
export function registerSaveSource(reload?: () => void): {
  update: (patch: Partial<SaveSource>) => void;
  dispose: () => void;
} {
  const id = Symbol("save-source");
  sources.set(id, { status: "idle", savedAt: null, conflict: false, reload: reload ?? null });
  return {
    update(patch) {
      const current = sources.get(id);
      if (current) Object.assign(current, patch);
    },
    dispose() {
      sources.delete(id);
    },
  };
}

/**
 * Aggregated save state of all active autosaves on the page, shown by the pill in the shell:
 * any saving -> saving; else any error -> error (conflict wins); else saved with the latest time.
 */
export function useSaveStatus() {
  const all = computed(() => [...sources.values()]);
  const status = computed<SaveStatus>(() => {
    const list = all.value;
    if (list.some((s) => s.status === "saving")) return "saving";
    if (list.some((s) => s.status === "error")) return "error";
    if (list.some((s) => s.status === "saved")) return "saved";
    return "idle";
  });
  const conflict = computed(() => all.value.some((s) => s.conflict));
  const savedAt = computed<Date | null>(() => {
    const times = all.value.map((s) => s.savedAt).filter((d): d is Date => d !== null);
    return times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
  });
  /** Run the reload handlers of all sources in a conflict or error state. */
  function reload(): void {
    for (const s of all.value) {
      if ((s.conflict || s.status === "error") && s.reload) s.reload();
    }
  }
  return { status, conflict, savedAt, reload };
}

/** Clear all sources (tests). */
export function resetSaveStatus(): void {
  sources.clear();
}
