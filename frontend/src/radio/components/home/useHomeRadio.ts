import { computed, ref, type ComputedRef, type Ref } from "vue";
import type { Clock } from "../../core/clock";
import { dec } from "../../core/format";
import type { StationEntry } from "../../core/types";
import type { Lang } from "../../core/text";
import { useSignal } from "../../fx/signal";
import { createTuneSweep } from "../../home/useTuneSweep";
import { SCALE_MAX, SCALE_MIN, type StationId } from "../../stations";

/** Scroll duration of the RDS text [s]: `max(9, length * 0.17)` (POC `setRds`). */
export function rdsDurationOf(text: string): number {
  return Math.max(9, text.length * 0.17);
}

export interface HomeRadioDeps {
  lang: Ref<Lang>;
  stations: ComputedRef<readonly StationEntry[]>;
  /** RDS text without a station: `RADIO BYNICO.CH * ...`. */
  idleText: ComputedRef<string>;
  isReduced: () => boolean;
  clock?: Clock;
}

/**
 * State of the home display: needle, frequency, station name, RDS, signal.
 * The frequency is derived from the needle (`f = 87.5 + p * 20.5`), so a language
 * change only re-formats it. The last tuned station stays until the next tune;
 * a language change resets only the RDS to the idle text (plan section 4, point g).
 */
export function useHomeRadio(deps: HomeRadioDeps) {
  const needle = ref(0);
  const stationId = ref<StationId | null>(null);
  const sweeping = ref(false);
  const rdsText = ref("");
  const rdsSeq = ref(0);
  const live = ref("");
  const onAir = ref(false);
  const signal = useSignal({ isActive: () => false, isReduced: deps.isReduced });
  const sweep = createTuneSweep({
    clock: deps.clock,
    isReduced: deps.isReduced,
    onFrame: ({ progress, position }) => {
      needle.value = position;
      signal.tune(progress);
    },
  });

  const frequency = computed(() =>
    dec(SCALE_MIN + needle.value * (SCALE_MAX - SCALE_MIN), deps.lang.value),
  );
  const stationName = computed(() => {
    if (sweeping.value || stationId.value === null) return "";
    return deps.stations.value.find((s) => s.id === stationId.value)?.name ?? "";
  });
  const rdsDuration = computed(() => rdsDurationOf(rdsText.value));

  function setRds(text: string): void {
    rdsText.value = text;
    rdsSeq.value += 1;
  }

  /** RDS back to the idle text (start, language change). */
  function resetRds(): void {
    setRds(deps.idleText.value);
    live.value = "";
  }

  function station(id: StationId): StationEntry | undefined {
    return deps.stations.value.find((s) => s.id === id);
  }

  /**
   * Needle sweep to a station, then `done`. A second call supersedes the first (token).
   * The station name is empty during the sweep and appears at the end together with the RDS line.
   */
  function tuneTo(id: StationId, done: () => void): void {
    const target = station(id);
    if (target === undefined) return;
    sweeping.value = true;
    sweep.start(needle.value, target.pos, () => {
      sweeping.value = false;
      stationId.value = id;
      setRds(target.line);
      live.value = target.line;
      done();
    });
  }

  /** The player shows a station: needle, name and RDS follow without a sweep. */
  function showStation(id: StationId): void {
    const target = station(id);
    if (target === undefined) return;
    sweep.cancel();
    sweeping.value = false;
    needle.value = target.pos;
    stationId.value = id;
    setRds(target.line);
    live.value = target.line;
  }

  /** Player closed: signal off, ON AIR off. */
  function leave(): void {
    signal.stop();
    signal.set(0);
    onAir.value = false;
  }

  function dispose(): void {
    sweep.cancel();
    signal.stop();
  }

  resetRds();
  signal.set(0);

  return {
    needle,
    stationId,
    sweeping,
    frequency,
    stationName,
    rdsText,
    rdsSeq,
    rdsDuration,
    live,
    onAir,
    signal,
    setRds,
    resetRds,
    tuneTo,
    showStation,
    leave,
    dispose,
    cancelTune: sweep.cancel,
  };
}
