/**
 * Clip-playing `SpeechPort`: plays the pre-generated mp3 clips of the `audio`
 * block of `GET /api/cv/` (docs/concept/audio-contract.md, section 7) through
 * one lazily created audio element. Without audio, while it is off, with the
 * sound switched off, before the first user gesture or without a clip it
 * behaves exactly like `noopSpeech` (resolves at once, no element). Station
 * cues speak only while `audio.show` is on, episodes, intro and outro only
 * while `audio.timetravel` is on (two admin switches).
 */
import type { SeqItem } from "../core/machine";
import type { Episode, TimeLane } from "../core/types";
import type { SpeechCue, SpeechPort } from "../player/ports";
import type { AudioIntroKey, AudioLang, AudioUrls, RadioAudio } from "../types";

export interface ClipSpeechDeps {
  /** Audio block of the CV payload (`useRadioChaptersStore().audio`). */
  audio: () => RadioAudio | null;
  /** Sound switch of the visitor (`useRadioSoundStore().on`). */
  soundOn: () => boolean;
  /** First user gesture seen (`useRadioSoundStore().gesture`); no autoplay before it. */
  gesture: () => boolean;
  /** Intro variant of the active time travel filter. */
  introKey: () => AudioIntroKey;
  /** Current radio language for `active()`; without it any language counts. */
  lang?: () => AudioLang;
  /** Test seam; defaults to `() => new Audio()`. */
  createAudio?: () => HTMLAudioElement;
}

/** Clip-playing speech port with `active()` always present. */
export type ClipSpeech = SpeechPort & { active(): boolean };

const urlOf = (urls: AudioUrls | undefined, lang: AudioLang): string | null => {
  const url = urls?.[lang];
  return url === undefined || url === "" ? null : url;
};

/**
 * URL of the clip for a cue: station -> `stations[id][lang]`, episode ->
 * `chapters[String(id)][lang]`, outro -> `outro[lang]`. The intro of an episode
 * cue is resolved separately by {@link introUrl}.
 *
 * @param audio Audio block of the payload.
 * @param cue What is spoken.
 * @param lang Language of the clip.
 * @param introKey Intro variant (unused for the cue itself, see {@link introUrl}).
 * @returns The URL, or null when there is no clip.
 */
export function clipUrl(
  audio: RadioAudio,
  cue: SpeechCue,
  lang: AudioLang,
  introKey: AudioIntroKey,
): string | null {
  void introKey;
  switch (cue.kind) {
    case "station":
      return urlOf(audio.stations[cue.id], lang);
    case "episode":
      return urlOf(audio.chapters[String(cue.id)], lang);
    case "outro":
      return urlOf(audio.outro, lang);
  }
}

/**
 * URL of the intro: `intro[introKey][lang]`, else `intro.all[lang]`.
 *
 * @param audio Audio block of the payload.
 * @param lang Language of the clip.
 * @param introKey Intro variant of the active filter.
 * @returns The URL, or null when there is neither the variant nor `all`.
 */
export function introUrl(
  audio: RadioAudio,
  lang: AudioLang,
  introKey: AudioIntroKey,
): string | null {
  return urlOf(audio.intro[introKey], lang) ?? urlOf(audio.intro.all, lang);
}

/**
 * True when the switch of the cue's part is on: `show` for stations,
 * `timetravel` for episodes (with their intro) and the outro.
 *
 * @param audio Audio block of the payload.
 * @param cue What is spoken.
 */
export function cueOn(audio: RadioAudio, cue: SpeechCue): boolean {
  return cue.kind === "station" ? audio.show : audio.timetravel;
}

/**
 * True when a switched-on part of the block has at least one clip in `lang`
 * (any language without `lang`).
 */
function hasClip(audio: RadioAudio, lang: AudioLang | undefined): boolean {
  const groups: (AudioUrls | undefined)[] = [
    ...(audio.show ? Object.values(audio.stations) : []),
    ...(audio.timetravel
      ? [...Object.values(audio.chapters), ...Object.values(audio.intro), audio.outro]
      : []),
  ];
  return groups.some((urls) =>
    lang === undefined
      ? urls !== undefined && Object.values(urls).some((u) => u !== undefined && u !== "")
      : urlOf(urls, lang) !== null,
  );
}

/**
 * Intro variant of a playing sequence: its single lane when the sequence holds
 * episodes of exactly one lane and the model has more than one, else `all`
 * (matches the single-lane filter of the time travel chips).
 *
 * @param seq Playing sequence of the player (`player.state.seq`).
 * @param episodes Episodes of the model (ids resolve the lanes).
 * @param modelLanes Lanes of the model that hold at least one episode.
 */
export function introKeyOf(
  seq: readonly SeqItem[],
  episodes: readonly Pick<Episode, "id" | "lane">[],
  modelLanes: readonly TimeLane[],
): AudioIntroKey {
  const laneById = new Map(episodes.map((e) => [e.id, e.lane]));
  const lanes = new Set<TimeLane>();
  for (const item of seq) {
    const lane = laneById.get(Number(item.id));
    if (lane !== undefined) lanes.add(lane);
  }
  const [only] = lanes;
  return lanes.size === 1 && modelLanes.length > 1 && only !== undefined ? only : "all";
}

/** One running `say`: remaining clips and the resolver of its promise. */
interface Pending {
  queue: string[];
  resolve: () => void;
}

/**
 * Create the clip-playing speech port. One element for the whole page, created
 * on the first `say` that has a clip (`preload = "none"`).
 *
 * @param deps Data, sound switch, gesture, intro variant and the element factory.
 */
export function createClipSpeech(deps: ClipSpeechDeps): ClipSpeech {
  let element: HTMLAudioElement | null = null;
  let pending: Pending | null = null;
  let paused = false;
  /** Incremented per started clip; a stale `play()` rejection is ignored. */
  let attempt = 0;

  function el(): HTMLAudioElement {
    if (element === null) {
      const created = (deps.createAudio ?? (() => new Audio()))();
      created.preload = "none";
      created.addEventListener("ended", onDone);
      created.addEventListener("error", onDone);
      element = created;
    }
    return element;
  }

  function finish(): void {
    const p = pending;
    pending = null;
    paused = false;
    p?.resolve();
  }

  function onDone(): void {
    if (pending !== null) playNext();
  }

  function playNext(): void {
    const p = pending;
    if (p === null) return;
    const url = p.queue.shift();
    if (url === undefined) {
      finish();
      return;
    }
    const a = el();
    a.src = url;
    if (paused) return;
    start(a, p);
  }

  function start(a: HTMLAudioElement, p: Pending): void {
    attempt += 1;
    const mine = attempt;
    const rejected = (): void => {
      // Blocked autoplay or a broken clip ends the say; a rejection caused by our own
      // pause, by a newer clip or by stop() is not one.
      if (pending === p && attempt === mine && !paused) finish();
    };
    try {
      const played = a.play() as Promise<void> | undefined;
      if (played !== undefined) played.catch(rejected);
    } catch {
      rejected();
    }
  }

  function halt(): void {
    attempt += 1;
    if (element !== null) {
      element.pause();
      element.removeAttribute("src");
      element.load();
    }
  }

  function stop(): void {
    if (pending !== null || element !== null) halt();
    finish();
  }

  function say(_line: string, lang: AudioLang, cue?: SpeechCue): Promise<void> {
    if (pending !== null) stop();
    const audio = deps.audio();
    if (cue === undefined || audio === null || !cueOn(audio, cue)) return Promise.resolve();
    if (!deps.soundOn() || !deps.gesture()) return Promise.resolve();
    const introKey = deps.introKey();
    const queue: string[] = [];
    if (cue.kind === "episode" && cue.intro) {
      const intro = introUrl(audio, lang, introKey);
      if (intro !== null) queue.push(intro);
    }
    const main = clipUrl(audio, cue, lang, introKey);
    if (main !== null) queue.push(main);
    if (queue.length === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      pending = { queue, resolve };
      paused = false;
      playNext();
    });
  }

  return {
    say,
    stop,
    pause(): void {
      if (pending === null || element === null) return;
      paused = true;
      element.pause();
    },
    resume(): void {
      if (pending === null || element === null || !paused) return;
      paused = false;
      start(element, pending);
    },
    active(): boolean {
      const audio = deps.audio();
      if (audio === null || !deps.soundOn()) return false;
      return hasClip(audio, deps.lang?.());
    },
  };
}
