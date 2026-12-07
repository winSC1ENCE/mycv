import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { LANES } from "../chapters";
import { buildTimeline, clockYear, filterByLanes } from "../timeline";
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
    year,
    toggle,
    showAll,
    select,
    openView,
    close,
  };
});
