import { http } from "@/api/http";

/**
 * Admin API of the radio audio track (U5 wave 1). Types are hand-written after
 * `docs/concept/audio-contract.md` (section 5); the integrator may switch them to
 * `components["schemas"][...]` once the generated schema contains them.
 */

export type AudioLang = "de" | "en";
export type SpeechKind = "chapter" | "station" | "intro" | "outro";
export type SpeechStatus = "draft" | "approved";
export type SpeechState = "draft" | "approved" | "generated" | "stale";

export interface AudioClipBrief {
  id: number;
  url: string;
  created_at: string;
  duration_ms: number | null;
}

export interface SpeechText {
  id: number;
  kind: SpeechKind;
  chapter: number | null;
  /** Chapter title in this language (fallback EN); "" for non-chapter texts. */
  chapter_title: string;
  key: string;
  lang: AudioLang;
  text: string;
  status: SpeechStatus;
  state: SpeechState;
  approved_at: string | null;
  approved_source_hash: string;
  /** Current chapter source hash; "" for non-chapter texts. */
  source_hash: string;
  characters: number;
  /** characters / 15, one decimal [s]. */
  estimated_seconds: number;
  /** Clip of the current hash, or null. */
  clip: AudioClipBrief | null;
  updated_at: string;
}

export interface SpeechTextCreate {
  kind: SpeechKind;
  chapter?: number | null;
  key?: string;
  lang: AudioLang;
  text: string;
}

export interface SpeechTextPatch {
  text: string;
  expected_updated_at?: string;
}

export interface SpeechTextFilter {
  kind?: SpeechKind;
  chapter?: number;
  key?: string;
  lang?: AudioLang;
  status?: SpeechStatus;
}

export interface RepetitionWarning {
  type: "opening" | "sequence";
  /** Normalised phrase (lower case, words joined by one space). */
  phrase: string;
  /** Other speech texts with the same phrase, ascending. */
  other_ids: number[];
}
export interface RepetitionResult {
  id: number;
  warnings: RepetitionWarning[];
}
export interface RepetitionReport {
  lang: AudioLang | null;
  results: RepetitionResult[];
}

export interface AudioSettings {
  radio_audio_enabled: boolean;
  radio_voice_id: string;
  radio_audio_model: string;
  radio_audio_langs: AudioLang[];
  updated_at: string;
}
export type AudioSettingsPatch = Partial<Omit<AudioSettings, "updated_at">> & {
  expected_updated_at?: string;
};

export interface AudioSummary {
  enabled: boolean;
  langs: AudioLang[];
  counts: Record<SpeechState, number>;
  /** Non-private chapter x enabled language without a non-empty speech text. */
  missing: number;
  clips: number;
  orphan_clips: number;
}

export interface AudioPlanItem {
  speech_text_id: number;
  kind: SpeechKind;
  chapter: number | null;
  key: string;
  lang: AudioLang;
  label: string;
  characters: number;
  text_hash: string;
}

export type AudioPlanProblem = "no_voice_id" | "no_api_key";

export interface AudioPlan {
  voice_id: string;
  model: string;
  settings: Record<string, number | boolean>;
  /** count > 0 and voice id set; a missing API key does not block (generate answers 409). */
  ready: boolean;
  problems: AudioPlanProblem[];
  api_key_present: boolean;
  items: AudioPlanItem[];
  count: number;
  characters: number;
  estimated_seconds: number;
  /** Already cached: approved texts in scope whose clip exists. */
  cached: number;
  price_per_1k_chars: number | null;
  currency: string;
  /** characters / 1000 * price, 2 decimals; null without price setting. */
  estimated_cost: number | null;
  token: string;
}

export type ChapterKindFilter = "work" | "education" | "hobby" | "project" | "milestone";

export interface AudioPlanScope {
  kind?: SpeechKind;
  chapter_kind?: ChapterKindFilter;
  lang?: AudioLang;
}

export interface AudioGeneratedItem {
  speech_text_id: number;
  clip_id: number;
  text_hash: string;
  characters: number;
}
export interface AudioGenerateResult {
  generated: AudioGeneratedItem[];
  count: number;
  characters: number;
}

export interface AudioClip {
  id: number;
  speech_text: number | null;
  /** Language-neutral label (`chapter:<id>`, `station:<key>`, `intro:<key>`, `outro`, ""). */
  label: string;
  text: string;
  lang: AudioLang;
  voice_id: string;
  model: string;
  settings: Record<string, number | boolean>;
  text_hash: string;
  characters: number;
  duration_ms: number | null;
  created_at: string;
  url: string;
  orphan: boolean;
}
export interface AudioCleanupPreview {
  count: number;
  ids: number[];
}
export interface AudioCleanupResult {
  deleted: number;
}

/** Error codes the audio endpoints answer with (`{"code": ...}`). */
export type AudioErrorCode =
  | "duplicate"
  | "empty_text"
  | "stale_update"
  | "invalid_token"
  | "no_api_key"
  | "no_voice_id"
  | "plan_changed"
  | "provider_error";

/** Backend constants (`apps/cv/audio/constants.py`). */
export const AUDIO_LANGS: readonly AudioLang[] = ["de", "en"];
export const STATION_KEYS = ["role", "stack", "exp", "edu", "lang", "contact"] as const;
export type StationKey = (typeof STATION_KEYS)[number];
export const INTRO_KEYS = ["all", "work", "education", "hobby", "project", "milestone"] as const;
export type IntroKey = (typeof INTRO_KEYS)[number];
export const SPEECH_TEXT_MAX_CHARS = 2000;
export const CHARS_PER_SECOND = 15;
export const DEFAULT_AUDIO_MODEL = "eleven_multilingual_v2";

/** `code` of an axios error body, or null. */
export function audioErrorCode(err: unknown): string | null {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (data && typeof data === "object" && "code" in data) {
    const code = (data as { code: unknown }).code;
    if (typeof code === "string") return code;
  }
  return null;
}

/** HTTP status of an axios error, or null. */
export function audioErrorStatus(err: unknown): number | null {
  const status = (err as { response?: { status?: unknown } })?.response?.status;
  return typeof status === "number" ? status : null;
}

/** Drop empty values so they are not sent as query parameters. */
function params<T extends object>(filter: T): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(filter)) {
    if (v !== undefined && v !== null && v !== "") out[k] = String(v);
  }
  return out;
}

const TEXTS = "/admin/speech-texts";
const AUDIO = "/admin/audio";

export const audioApi = {
  async listSpeechTexts(filter: SpeechTextFilter = {}): Promise<SpeechText[]> {
    const { data } = await http.get<SpeechText[]>(`${TEXTS}/`, { params: params(filter) });
    return data;
  },
  async getSpeechText(id: number): Promise<SpeechText> {
    const { data } = await http.get<SpeechText>(`${TEXTS}/${id}/`);
    return data;
  },
  /** Create a text (always `draft`); a second text for the same slot answers 400 `duplicate`. */
  async createSpeechText(payload: SpeechTextCreate): Promise<SpeechText> {
    const { data } = await http.post<SpeechText>(`${TEXTS}/`, payload);
    return data;
  },
  /** Change the text; a changed approved text goes back to `draft`. 409 if newer. */
  async updateSpeechText(id: number, payload: SpeechTextPatch): Promise<SpeechText> {
    const { data } = await http.patch<SpeechText>(`${TEXTS}/${id}/`, payload);
    return data;
  },
  async deleteSpeechText(id: number): Promise<void> {
    await http.delete(`${TEXTS}/${id}/`);
  },
  /** Approve; an empty text answers 400 `empty_text`. */
  async approve(id: number, expectedUpdatedAt?: string): Promise<SpeechText> {
    const body = expectedUpdatedAt ? { expected_updated_at: expectedUpdatedAt } : {};
    const { data } = await http.post<SpeechText>(`${TEXTS}/${id}/approve/`, body);
    return data;
  },
  async unapprove(id: number): Promise<SpeechText> {
    const { data } = await http.post<SpeechText>(`${TEXTS}/${id}/unapprove/`, {});
    return data;
  },
  /** Repeated phrases between texts; without `lang` both languages. */
  async repetitions(lang?: AudioLang): Promise<RepetitionReport> {
    const { data } = await http.get<RepetitionReport>(`${TEXTS}/repetitions/`, {
      params: params({ lang }),
    });
    return data;
  },
  async getSettings(): Promise<AudioSettings> {
    const { data } = await http.get<AudioSettings>(`${AUDIO}/settings/`);
    return data;
  },
  async updateSettings(payload: AudioSettingsPatch): Promise<AudioSettings> {
    const { data } = await http.patch<AudioSettings>(`${AUDIO}/settings/`, payload);
    return data;
  },
  async summary(): Promise<AudioSummary> {
    const { data } = await http.get<AudioSummary>(`${AUDIO}/summary/`);
    return data;
  },
  /** Plan with costs and the confirmation token for `generate`. */
  async plan(scope: AudioPlanScope = {}): Promise<AudioPlan> {
    const { data } = await http.get<AudioPlan>(`${AUDIO}/plan/`, { params: params(scope) });
    return data;
  },
  /** Generate the planned clips (409 `no_api_key` without a key on the server: dry run). */
  async generate(token: string): Promise<AudioGenerateResult> {
    const { data } = await http.post<AudioGenerateResult>(
      `${AUDIO}/generate/`,
      { token },
      // Synthesis of many texts takes longer than the default 10 s.
      { timeout: 600_000 },
    );
    return data;
  },
  async clips(): Promise<AudioClip[]> {
    const { data } = await http.get<AudioClip[]>(`${AUDIO}/clips/`);
    return data;
  },
  async cleanupPreview(): Promise<AudioCleanupPreview> {
    const { data } = await http.get<AudioCleanupPreview>(`${AUDIO}/cleanup/`);
    return data;
  },
  async cleanup(): Promise<AudioCleanupResult> {
    const { data } = await http.post<AudioCleanupResult>(`${AUDIO}/cleanup/`, {});
    return data;
  },
};
