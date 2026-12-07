import { defineStore } from "pinia";
import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { useLocaleStore } from "@/stores/locale";
import { createFxPort } from "../fx/fxPort";
import { createController, type PlayerController } from "../core/controller";
import { realClock, type Clock } from "../core/clock";
import { episodeSeq, stationSeq } from "../core/mapping";
import { initialState, type Mode, type PlayerEvent, type PlayerState } from "../core/machine";
import { clamp } from "../core/math";
import { useReducedMotion } from "../motion";
import { noopSpeech, type FxPort, type SpeechPort } from "../player/ports";
import type { Lane } from "../types";
import { useRadioChaptersStore } from "./chapters";
import { useRadioSoundStore } from "./sound";

/** Dependencies of the controller; replaceable per provide/inject or in tests. */
export interface PlayerDeps {
  clock?: Clock;
  fx?: FxPort;
  speech?: SpeechPort;
  /** Random source of the signal jitter [0..1). */
  random?: () => number;
}

const noop = (): void => undefined;

/**
 * Player store: runs the state machine of `core/` (show of the six stations and
 * time travel) and exposes its state as refs. All timers live in the controller
 * and are cancelled on `leave` and on dispose. Noise goes through `FxPort`,
 * speech through `SpeechPort` (no-op today).
 *
 * The members `select`, `start`, `next`, `prev`, `stop`, `current`, `index` and
 * `stations` belong to the old manual player and are removed with the old
 * radio components in the integration step.
 */
export const useRadioPlayerStore = defineStore("radioPlayer", () => {
  const chapters = useRadioChaptersStore();
  const locale = useLocaleStore();
  const sound = useRadioSoundStore();
  const reduced = useReducedMotion();

  // ---------------------------------------------------------------- player
  const state = shallowRef<PlayerState>(initialState());
  /** Chapter whose content is on screen (follows `index` after the hand-over swap, 230 ms). */
  const shownIndex = ref(0);
  /** Year on the flip clock [year]; written by warp ticks and roll steps. */
  const flipYear = ref(0);
  /** Station that the home display shows after the player; reset on language change. */
  const lastStation = ref<number | null>(null);
  let deps: PlayerDeps = {};
  let controller: PlayerController | null = null;
  let focusClose: (() => void) | null = null;

  const model = computed(() => chapters.model);
  const open = computed(() => state.value.open);
  const mode = computed<Mode>(() => state.value.mode);
  const auto = computed(() => state.value.auto);
  const held = computed(() => state.value.held);
  const out = computed(() => state.value.out);
  const ended = computed(() => state.value.ended);
  const seqIndex = computed(() => state.value.index);
  const count = computed(() => state.value.seq.length);
  const elapsed = computed(() => state.value.elapsed);
  const dur = computed(() => state.value.dur);
  const signal = computed(() => state.value.signal);
  const grain = computed(() => state.value.grain);
  const needle = computed(() => state.value.needle);
  const warp = computed(() => state.value.warp);

  function lineAt(i: number): string {
    return state.value.mode === "cv"
      ? (model.value.stations[i]?.line ?? "")
      : (model.value.episodes[i]?.line ?? "");
  }

  function ctl(): PlayerController {
    if (controller === null) {
      controller = createController({
        clock: deps.clock ?? realClock,
        fx: deps.fx ?? createFxPort({ sound, grain: noop, dip: noop, signalOff: noop }),
        speech: deps.speech ?? noopSpeech,
        random: deps.random,
        lineAt,
        lang: () => locale.locale,
        onState: (s) => {
          state.value = s;
        },
        onRender: (i) => {
          shownIndex.value = i;
        },
        onFlip: (y) => {
          flipYear.value = y;
        },
        onFocusClose: () => focusClose?.(),
      });
    }
    return controller;
  }

  function dispatch(event: PlayerEvent): void {
    ctl().dispatch(event);
  }

  /** Replace ports and clock (provide/inject in the overlay, tests); keeps other deps. Resets the controller. */
  function configure(next: PlayerDeps): void {
    controller?.dispose();
    controller = null;
    deps = { ...deps, ...next };
    state.value = initialState();
    shownIndex.value = 0;
  }

  /** Register the function that focuses the close button (called 400 ms after opening). */
  function onFocusClose(fn: (() => void) | null): void {
    focusClose = fn;
  }

  /**
   * Open the player.
   *
   * @param to `cv` (six stations) or `time` (time travel).
   * @param index Start position in the sequence.
   * @param autoplay True starts the automatic mode (ON AIR).
   */
  function begin(to: Mode, index: number, autoplay: boolean): void {
    const m = model.value;
    const seq = to === "cv" ? stationSeq(m.stations) : episodeSeq(m.episodes);
    if (seq.length === 0) return;
    dispatch({
      type: "OPEN",
      mode: to,
      seq,
      index: clamp(index, 0, seq.length - 1),
      auto: autoplay,
      reduce: reduced.value,
      y0: m.axis.y0,
      nowYear: m.axis.y1 - 1,
    });
  }

  /**
   * Sweep the needle of the home dial to `pos`, then run `then` (POC `tuneHome`).
   *
   * @param to Target dial position [0..1].
   * @param burst True adds the noise burst (v 0.4) as for "Sendung starten".
   * @param then Event after the sweep, e.g. the OPEN event of the station.
   */
  function tune(to: number, burst: boolean, then?: PlayerEvent): void {
    dispatch({
      type: "TUNE_START",
      from: state.value.needle,
      to,
      now: (deps.clock ?? realClock).now(),
      reduce: reduced.value,
      burst,
      then,
    });
  }

  /** Needle sweep to station `index`, then open the show there (preset and hero button). */
  function tuneAndBegin(index: number, autoplay: boolean): void {
    const m = model.value;
    const station = m.stations[index];
    if (station === undefined || m.stations.length === 0) return;
    tune(station.pos, autoplay, {
      type: "OPEN",
      mode: "cv",
      seq: stationSeq(m.stations),
      index,
      auto: autoplay,
      reduce: reduced.value,
      y0: m.axis.y0,
      nowYear: m.axis.y1 - 1,
    });
  }

  function leave(): void {
    dispatch({ type: "LEAVE" });
  }
  const showNext = (): void => dispatch({ type: "NEXT" });
  const showPrev = (): void => dispatch({ type: "PREV" });
  const togglePlay = (): void => dispatch({ type: "TOGGLE_PLAY" });
  /** Restart the show from the first chapter in automatic mode ("Nochmal"). */
  const restart = (): void => begin(state.value.mode, 0, true);

  // New data (key entered, language): keep the chapter, no hand-over, no noise.
  watch(model, (m) => {
    if (!state.value.open) return;
    dispatch({
      type: "DATA_CHANGED",
      seq: state.value.mode === "cv" ? stationSeq(m.stations) : episodeSeq(m.episodes),
    });
  });
  watch(reduced, (value) => dispatch({ type: "REDUCE_CHANGED", reduce: value }));
  watch(
    [() => state.value.open, () => state.value.mode, () => state.value.index],
    ([isOpen, m, i]) => {
      if (isOpen && m === "cv" && i < state.value.seq.length) lastStation.value = i;
    },
  );
  watch(
    () => locale.locale,
    () => {
      lastStation.value = null;
    },
  );
  onScopeDispose(() => controller?.dispose());

  // ---------------------------------------------- old manual player (legacy)
  const selected = ref<Lane | null>(null);
  const stations = computed<Lane[]>(() => chapters.lanes);
  /** Current lane of the old manual player; null when idle. */
  const current = computed<Lane | null>(() =>
    selected.value !== null && stations.value.includes(selected.value) ? selected.value : null,
  );
  /** Zero-based index of the current lane of the old manual player, -1 when idle. */
  const index = computed(() =>
    current.value === null ? -1 : stations.value.indexOf(current.value),
  );

  function select(lane: Lane): void {
    if (stations.value.includes(lane)) selected.value = lane;
  }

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

  return {
    // new player
    state,
    shownIndex,
    flipYear,
    lastStation,
    model,
    open,
    mode,
    auto,
    held,
    out,
    ended,
    seqIndex,
    count,
    elapsed,
    dur,
    signal,
    grain,
    needle,
    warp,
    configure,
    onFocusClose,
    dispatch,
    begin,
    tune,
    tuneAndBegin,
    leave,
    showNext,
    showPrev,
    togglePlay,
    restart,
    // old manual player
    stations,
    current,
    index,
    select,
    start,
    next,
    prev,
    stop,
  };
});
