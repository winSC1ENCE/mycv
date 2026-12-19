import { defineStore } from "pinia";
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import {
  allLanes,
  episodeSeq,
  filterEpisodes,
  pickEpisode,
  reselect,
  toggleLane,
  type PickInput,
} from "../core";
import type { SeqItem } from "../core/machine";
import { TIME_LANES, type Episode, type TimeLane } from "../core/types";
import { useRadioPlayerStore } from "../stores/player";

/**
 * State of the time travel on top of the player store: the lane filter, the
 * visible episodes (derived from the playing sequence) and the episode whose
 * content is on screen. Holds no media URLs.
 */
export const useRadioTimeStore = defineStore("radioTime", () => {
  const player = useRadioPlayerStore();

  /** Selected lanes; all three at the start of every show. */
  const active = shallowRef<ReadonlySet<TimeLane>>(allLanes());
  /** Sequence set by the filter itself (not by open, restart or data change). */
  let ownSeq: SeqItem[] | null = null;

  const byId = computed(() => new Map(player.model.episodes.map((e) => [e.id, e])));
  /** Episodes of the playing sequence (filtered), in order. */
  const visible = computed<Episode[]>(() =>
    player.state.seq.flatMap((item) => {
      const e = byId.value.get(Number(item.id));
      return e === undefined ? [] : [e];
    }),
  );
  /** Episode at the playing position (follows `next` at once); null after the end. */
  const current = computed<Episode | null>(() => visible.value[player.seqIndex] ?? null);
  /** 1-based position and length for captions, never past the end. */
  const position = computed(() => ({
    n: Math.min(player.seqIndex, Math.max(0, visible.value.length - 1)) + 1,
    total: visible.value.length,
  }));

  // ------------------------------------------------ content on screen
  /** Episode whose content is rendered; changes at the swap of the hand-over, not before. */
  const shown = shallowRef<Episode | null>(null);
  /** True when the content changed after the hand-over without a new index (filter). */
  const late = ref(false);
  let seenIndex = -1;

  function syncShown(): void {
    const index = player.shownIndex;
    const rendered = index !== seenIndex;
    seenIndex = index;
    if (player.out && !rendered) return;
    const item = player.state.seq[index];
    const e = item === undefined ? undefined : byId.value.get(Number(item.id));
    if (e === undefined) return;
    late.value =
      !rendered && !player.state.reduce && shown.value !== null && shown.value.id !== e.id;
    shown.value = e;
  }
  watch([() => player.shownIndex, () => player.out, () => player.state.seq, byId], syncShown, {
    flush: "sync",
    immediate: true,
  });

  // ------------------------------------------------ filter
  const isAll = (set: ReadonlySet<TimeLane>): boolean => set.size === TIME_LANES.length;
  /** True when both sequences list the same chapters in the same order. */
  const sameIds = (a: readonly SeqItem[], b: readonly SeqItem[]): boolean =>
    a.length === b.length && a.every((item, i) => item.id === b[i]?.id);

  /** Select a lane (single selection, again: all); same chapter stays, else the nearest in time. */
  function toggle(lane: TimeLane): void {
    const next = toggleLane(active.value, lane);
    const list = filterEpisodes(player.model.episodes, next);
    if (list.length === 0) return;
    const cur = current.value;
    const index = reselect(list, cur?.id ?? null, cur?.ord ?? null, player.model.axis.y0);
    active.value = next;
    const seq = episodeSeq(list);
    ownSeq = seq;
    player.dispatch({ type: "FILTER_CHANGED", seq, index });
  }

  // A sequence that did not come from the filter: open or restart resets the filter,
  // a data change (key, language) is re-filtered without hand-over. The controller
  // copies a sequence to set clip durations, so the own one is recognised by its ids.
  watch(
    () => player.state,
    (s, prev) => {
      if (s.seq === prev.seq || (ownSeq !== null && sameIds(s.seq, ownSeq))) return;
      if (!prev.open || prev.ended) {
        active.value = allLanes();
        ownSeq = null;
        return;
      }
      void nextTick(() => {
        if (isAll(active.value) || !player.open) return;
        const list = filterEpisodes(player.model.episodes, active.value);
        if (list.length === 0) return;
        ownSeq = episodeSeq(list);
        player.dispatch({ type: "DATA_CHANGED", seq: ownSeq });
      });
    },
    { flush: "sync" },
  );

  // ------------------------------------------------ scrub and keys
  /** Episode under the pointer on the lane box, within the visible sequence. */
  function pick(input: PickInput): Episode | null {
    return pickEpisode(visible.value, input);
  }

  /** Jump to an episode of the visible sequence without hand-over or noise (scrub, keys). */
  function jump(index: number): void {
    const last = visible.value.length - 1;
    if (last < 0) return;
    const i = Math.max(0, Math.min(last, index));
    if (i === player.seqIndex && !player.ended) return;
    player.dispatch({ type: "SHOW", index: i, instant: true, quiet: true });
  }

  /** Scrub to the episode under the pointer; no-op for the current one. */
  function scrubTo(e: Episode | null): void {
    if (e === null || e.id === current.value?.id) return;
    jump(visible.value.findIndex((v) => v.id === e.id));
  }

  /** Finish of a scrub: speaks the chapter again in auto mode. */
  function scrubEnd(): void {
    player.dispatch({ type: "PICK_END" });
  }

  return { active, visible, current, position, shown, late, toggle, pick, jump, scrubTo, scrubEnd };
});
