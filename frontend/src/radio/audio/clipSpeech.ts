/**
 * Clip-playing `SpeechPort`: plays the pre-generated mp3 clips of the `audio`
 * block of `GET /api/cv/` (docs/concept/audio-contract.md, section 7) through
 * one lazily created audio element. Without audio, while it is off, with the
 * sound switched off, before the first user gesture or without a clip it
 * behaves exactly like `noopSpeech` (resolves at once, no element). Station
 * cues speak only while `audio.show` is on, episodes, intro and outro only
 * while `audio.timetravel` is on (two admin switches).
 *
 * The clip lengths of `audio.durations` give the player the real chapter
 * duration before a clip loads; while a clip plays, the element's own duration
 * wins. `position` and `seek` work over all clips of one say (intro + episode).
 */
import type { SeqItem } from "../core/machine";
import type { Episode, TimeLane } from "../core/types";
import type { SpeechCue, SpeechPort, SpeechPosition } from "../player/ports";
import type { AudioIntroKey, AudioLang, AudioUrls, RadioAudio } from "../types";
import type { StationId } from "../stations";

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

/** Clip-playing speech port with the optional members always present. */
export type ClipSpeech = SpeechPort &
  Required<Pick<SpeechPort, "active" | "clipMs" | "position" | "seek">>;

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
 * Expected length of the show [ms]: per station the clip length when the show would speak it
 * (switch `show` on, sound on, clip with known length in `lang`), else the text duration `dur`.
 * Mirrors `clipMs` of the player, so the home estimate follows the admin switch.
 */
export function showDurationMs(
  stations: readonly { id: StationId; dur: number }[],
  audio: RadioAudio | null,
  lang: AudioLang,
  soundOn: boolean,
): number {
  const speaks = audio !== null && audio.show && soundOn;
  return stations.reduce((sum, station) => {
    if (!speaks) return sum + station.dur;
    const url = clipUrl(audio, { kind: "station", id: station.id }, lang, "all");
    const len = url === null ? undefined : audio.durations?.[url];
    return sum + (len !== undefined && len > 0 ? len : station.dur);
  }, 0);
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

/** Clips that `say` plays for a cue (intro first), or an empty list when it stays silent. */
function clipsOf(
  audio: RadioAudio,
  cue: SpeechCue,
  lang: AudioLang,
  introKey: AudioIntroKey,
): string[] {
  const urls: string[] = [];
  if (cue.kind === "episode" && cue.intro) {
    const intro = introUrl(audio, lang, introKey);
    if (intro !== null) urls.push(intro);
  }
  const main = clipUrl(audio, cue, lang, introKey);
  if (main !== null) urls.push(main);
  return urls;
}

/** One running `say`: its clips, the playing one and the resolver of its promise. */
interface Pending {
  urls: string[];
  /** Index of the clip in the element. */
  i: number;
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

  /** True when `say` may make sound now (data, switch of the cue, sound, gesture). */
  function audible(cue: SpeechCue | undefined): RadioAudio | null {
    const audio = deps.audio();
    if (cue === undefined || audio === null || !cueOn(audio, cue)) return null;
    if (!deps.soundOn() || !deps.gesture()) return null;
    return audio;
  }

  /** Length of clip `k` of the running say [ms]; the loaded element knows best. */
  function lengthAt(p: Pending, k: number): number {
    const url = p.urls[k] ?? "";
    if (k === p.i && element !== null) {
      const own = element.duration;
      if (Number.isFinite(own) && own > 0) return own * 1000;
    }
    return deps.audio()?.durations?.[url] ?? 0;
  }

  function finish(): void {
    const p = pending;
    pending = null;
    paused = false;
    p?.resolve();
  }

  function onDone(): void {
    const p = pending;
    if (p === null) return;
    load(p, p.i + 1, 0);
  }

  /** Put clip `k` of `p` into the element at `offset` [ms] and play it unless paused. */
  function load(p: Pending, k: number, offset: number): void {
    const url = p.urls[k];
    if (url === undefined) {
      finish();
      return;
    }
    p.i = k;
    const a = el();
    a.src = url;
    // Before the metadata loads this sets the default start position (HTML media spec).
    a.currentTime = offset / 1000;
    if (paused) return;
    start(a, p);
  }

  /** Clip index and offset inside it [ms] for position `ms` of the say. */
  function locate(p: Pending, ms: number): { k: number; offset: number } {
    let rest = Math.max(0, ms);
    for (let k = 0; k < p.urls.length; k++) {
      const len = lengthAt(p, k);
      if (rest < len || k === p.urls.length - 1) return { k, offset: Math.min(rest, len) };
      rest -= len;
    }
    return { k: 0, offset: 0 };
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

  function seek(ms: number): boolean {
    const p = pending;
    if (p === null) return false;
    const { k, offset } = locate(p, ms);
    if (k === p.i && element !== null) {
      element.currentTime = offset / 1000;
      return true;
    }
    attempt += 1;
    load(p, k, offset);
    return true;
  }

  function say(_line: string, lang: AudioLang, cue?: SpeechCue, at = 0): Promise<void> {
    if (pending !== null) stop();
    const audio = audible(cue);
    if (audio === null || cue === undefined) return Promise.resolve();
    const urls = clipsOf(audio, cue, lang, deps.introKey());
    if (urls.length === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const p: Pending = { urls, i: 0, resolve };
      pending = p;
      paused = false;
      const { k, offset } = at > 0 ? locate(p, at) : { k: 0, offset: 0 };
      load(p, k, offset);
    });
  }

  return {
    say,
    stop,
    seek,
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
    clipMs(cue: SpeechCue, lang: AudioLang): number | null {
      const audio = audible(cue);
      if (audio === null) return null;
      const urls = clipsOf(audio, cue, lang, deps.introKey());
      if (urls.length === 0) return null;
      let total = 0;
      for (const url of urls) {
        const len = audio.durations?.[url];
        if (len === undefined || len <= 0) return null;
        total += len;
      }
      return total;
    },
    position(): SpeechPosition | null {
      const p = pending;
      if (p === null || element === null) return null;
      let ms = 0;
      let total = 0;
      for (let k = 0; k < p.urls.length; k++) {
        const len = lengthAt(p, k);
        total += len;
        if (k < p.i) ms += len;
      }
      ms += element.currentTime * 1000;
      return total > 0 ? { ms: Math.min(ms, total), total } : null;
    },
  };
}
