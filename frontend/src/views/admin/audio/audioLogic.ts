import {
  AUDIO_LANGS,
  CHARS_PER_SECOND,
  type AudioLang,
  type RepetitionReport,
  type RepetitionWarning,
  type SpeechKind,
  type SpeechState,
  type SpeechText,
} from "@/api/admin/audio";
import type { AdminChapter } from "@/api/adminChapters";

/** Estimated speaking time [s] for `characters`, one decimal (same rule as the backend). */
export function estimateSeconds(characters: number): number {
  return Math.round((characters / CHARS_PER_SECOND) * 10) / 10;
}

/** Short hash for lists; the full value goes into the tooltip. */
export function shortHash(hash: string, length = 10): string {
  return hash.length > length ? `${hash.slice(0, length)}...` : hash;
}

/** Voice settings as `k=v` pairs, sorted by key. */
export function formatSettings(settings: Record<string, number | boolean>): string {
  return Object.keys(settings)
    .sort()
    .map((k) => `${k}=${String(settings[k])}`)
    .join(", ");
}

/** Texts of one slot (kind + key or chapter) by language. */
export type SpeechPair = Partial<Record<AudioLang, SpeechText>>;

/** Slot id: `chapter:<id>`, `station:<key>`, `intro:<key>`, `outro:all`. */
export function slotOf(kind: SpeechKind, key: string, chapter: number | null): string {
  return kind === "chapter" ? `chapter:${chapter ?? ""}` : `${kind}:${key}`;
}

/** Group texts by slot and language. */
export function pairsBySlot(texts: SpeechText[]): Map<string, SpeechPair> {
  const out = new Map<string, SpeechPair>();
  for (const st of texts) {
    const slot = slotOf(st.kind, st.key, st.chapter);
    const pair = out.get(slot) ?? {};
    pair[st.lang] = st;
    out.set(slot, pair);
  }
  return out;
}

/** Warnings per speech text id from one or more repetition reports. */
export function warningsById(reports: RepetitionReport[]): Map<number, RepetitionWarning[]> {
  const out = new Map<number, RepetitionWarning[]>();
  for (const report of reports) {
    for (const r of report.results) out.set(r.id, [...(out.get(r.id) ?? []), ...r.warnings]);
  }
  return out;
}

export type ChapterIssue = "stale" | "missing";

export interface ChapterAudioRow {
  id: number;
  title: string;
  /** Languages per issue, in AUDIO_LANGS order. */
  stale: AudioLang[];
  missing: AudioLang[];
}

function chapterTitle(chapter: AdminChapter, locale: string): string {
  const title = locale === "de" ? chapter.title_de || chapter.title : chapter.title;
  return title || chapter.title_de || `#${chapter.id}`;
}

/**
 * Chapters that need attention: a stale text in any language, or a missing (absent or empty)
 * text in an enabled language for a non-private chapter (the summary's `missing` rule).
 */
export function chapterRows(
  chapters: AdminChapter[],
  texts: SpeechText[],
  langs: AudioLang[],
  locale: string,
): ChapterAudioRow[] {
  const pairs = pairsBySlot(texts.filter((st) => st.kind === "chapter"));
  const rows: ChapterAudioRow[] = [];
  for (const chapter of chapters) {
    const pair = pairs.get(slotOf("chapter", "", chapter.id)) ?? {};
    const stale = AUDIO_LANGS.filter((l) => pair[l]?.state === "stale");
    const missing =
      chapter.visibility === "private"
        ? []
        : AUDIO_LANGS.filter((l) => langs.includes(l) && !(pair[l]?.text.trim() ?? ""));
    if (stale.length || missing.length) {
      rows.push({ id: chapter.id, title: chapterTitle(chapter, locale), stale, missing });
    }
  }
  return rows;
}

/** Parsed backend label (`chapter:<id>`, `station:<key>`, `intro:<key>`, `outro`, ""). */
export type ParsedLabel =
  | { kind: "chapter"; id: number }
  | { kind: "station" | "intro"; key: string }
  | { kind: "outro" }
  | { kind: "none" }
  | { kind: "raw"; text: string };

export function parseLabel(label: string): ParsedLabel {
  if (label === "") return { kind: "none" };
  if (label === "outro" || label === "outro:all") return { kind: "outro" };
  const colon = label.indexOf(":");
  if (colon < 0) return { kind: "raw", text: label };
  const head = label.slice(0, colon);
  const rest = label.slice(colon + 1);
  if (head === "chapter" && /^\d+$/.test(rest)) return { kind: "chapter", id: Number(rest) };
  if ((head === "station" || head === "intro") && rest) return { kind: head, key: rest };
  return { kind: "raw", text: label };
}

/** Display state of one language of a slot: the text state, or `missing` without a record. */
export function pairState(pair: SpeechPair, lang: AudioLang): SpeechState | "missing" {
  return pair[lang]?.state ?? "missing";
}

export type SpeechFilter = "all" | "open" | "noAudio";

/**
 * Whether a slot passes the list filter. `open`: an enabled language still needs approval
 * (draft, stale or missing). `noAudio`: an enabled language has no current clip.
 */
export function matchesFilter(pair: SpeechPair, filter: SpeechFilter, langs: AudioLang[]): boolean {
  if (filter === "all") return true;
  return langs.some((l) => {
    const state = pairState(pair, l);
    return filter === "open"
      ? state === "draft" || state === "stale" || state === "missing"
      : state !== "generated";
  });
}
