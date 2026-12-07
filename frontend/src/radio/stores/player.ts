import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { Lane } from "../types";
import { useRadioChaptersStore } from "./chapters";

/**
 * Player in mode "Manuell": no audio, the visitor picks a station (lane) or
 * steps with previous/next. The station text is shown instead of a voice.
 */
export const useRadioPlayerStore = defineStore("radioPlayer", () => {
  const chapters = useRadioChaptersStore();
  const selected = ref<Lane | null>(null);

  const stations = computed<Lane[]>(() => chapters.lanes);
  /** Current station; null when idle or when the station vanished (e.g. key removed). */
  const current = computed<Lane | null>(() =>
    selected.value !== null && stations.value.includes(selected.value) ? selected.value : null,
  );
  /** Zero-based index of the current station, -1 when idle. */
  const index = computed(() =>
    current.value === null ? -1 : stations.value.indexOf(current.value),
  );

  function select(lane: Lane): void {
    if (stations.value.includes(lane)) selected.value = lane;
  }

  /** "Sendung starten": tune to the first station. */
  function start(): void {
    const first = stations.value[0];
    if (first !== undefined) selected.value = first;
  }

  function step(delta: number): void {
    const n = stations.value.length;
    if (n === 0) return;
    const from = index.value === -1 ? (delta > 0 ? -1 : 0) : index.value;
    const target = stations.value[(((from + delta) % n) + n) % n];
    if (target !== undefined) selected.value = target;
  }

  const next = (): void => step(1);
  const prev = (): void => step(-1);

  function stop(): void {
    selected.value = null;
  }

  return { stations, current, index, select, start, next, prev, stop };
});
