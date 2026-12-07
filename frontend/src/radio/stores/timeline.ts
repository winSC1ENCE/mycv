import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { LANES } from "../chapters";
import { buildTimeline, clockYear, filterByLanes, stepIndex } from "../timeline";
import type { Lane } from "../types";
import { useRadioChaptersStore } from "./chapters";

/** State of the time travel view: open flag, kind filter and selected station. */
export const useRadioTimelineStore = defineStore("radioTimeline", () => {
  const chapters = useRadioChaptersStore();
  const open = ref(false);
  const hidden = ref<Lane[]>([]);
  const selectedId = ref<number | null>(null);

  /** Kinds offered as filter chips (those that have chapters). */
  const lanes = computed<Lane[]>(() => chapters.lanes);
  const active = computed<Set<Lane>>(
    () => new Set(LANES.filter((l) => lanes.value.includes(l) && !hidden.value.includes(l))),
  );
  const groups = computed(() => buildTimeline(filterByLanes(chapters.chapters, active.value)));
  const total = computed(() => chapters.chapters.length);
  const shown = computed(() => groups.value.dated.length + groups.value.undated.length);
  /** Selected station; `null` when none or when the filter or key hides it. */
  const selected = computed(
    () =>
      [...groups.value.dated, ...groups.value.undated].find(
        (i) => i.chapter.id === selectedId.value,
      ) ?? null,
  );
  /** All shown stations in axis order (dated, newest first, then undated). */
  const ordered = computed(() => [...groups.value.dated, ...groups.value.undated]);
  const orderedIndex = computed(() =>
    ordered.value.findIndex((i) => i.chapter.id === selectedId.value),
  );
  /** True when the selection is the last (oldest) station. */
  const atEnd = computed(
    () => ordered.value.length > 0 && orderedIndex.value === ordered.value.length - 1,
  );
  const year = computed(() => clockYear(selected.value, groups.value.dated));

  function toggle(lane: Lane): void {
    hidden.value = hidden.value.includes(lane)
      ? hidden.value.filter((l) => l !== lane)
      : [...hidden.value, lane];
  }
  function showAll(): void {
    hidden.value = [];
  }
  function select(id: number | null): void {
    selectedId.value = id;
  }
  /**
   * Move the selection by `delta` stations (clamped, no wrap-around).
   * Returns false when nothing changed, so a warp can stop at the ends.
   */
  function step(delta: number): boolean {
    const target = stepIndex(orderedIndex.value, delta, ordered.value.length);
    const id = target === null ? undefined : ordered.value[target]?.chapter.id;
    if (id === undefined || id === selectedId.value) return false;
    selectedId.value = id;
    return true;
  }
  /** "Neustart": back to the first (newest) station. Returns its id. */
  function restart(): number | null {
    const id = ordered.value[0]?.chapter.id ?? null;
    selectedId.value = id;
    return id;
  }
  function openView(): void {
    open.value = true;
  }
  function close(): void {
    open.value = false;
  }

  return {
    open,
    lanes,
    active,
    groups,
    total,
    shown,
    selected,
    ordered,
    atEnd,
    year,
    step,
    restart,
    toggle,
    showAll,
    select,
    openView,
    close,
  };
});
