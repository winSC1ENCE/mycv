import { http } from "@/api/http";

import type { components } from "@/api/generated";

/**
 * Admin API of the radio audio track (U5 wave 1, `docs/concept/audio-contract.md` section 5).
 * The shapes come from the generated OpenAPI schema; only the request filters, which are
 * query parameters, are written by hand.
 */

type Schemas = components["schemas"];

export type AudioLang = Schemas["AudioLangEnum"];
export type SpeechKind = Schemas["SpeechKindEnum"];
export type SpeechStatus = Schemas["SpeechStatusEnum"];
export type SpeechState = Schemas["StateEnum"];

export type AudioClipBrief = Schemas["AudioClipBrief"];
export type SpeechText = Schemas["SpeechText"];
export type SpeechTextCreate = Schemas["SpeechTextCreateRequest"];
export type SpeechTextPatch = Schemas["PatchedSpeechTextPatchRequest"];

export interface SpeechTextFilter {
  kind?: SpeechKind;
  chapter?: number;
  key?: string;
  lang?: AudioLang;
  status?: SpeechStatus;
}

export type RepetitionWarning = Schemas["RepetitionWarning"];
export type RepetitionResult = Schemas["RepetitionResult"];
export type RepetitionReport = Schemas["RepetitionReport"];

/** Every field is always present in the answer (the schema marks fields with defaults optional). */
export type AudioSettings = Required<Schemas["AudioSettings"]>;
export type AudioSettingsPatch = Schemas["PatchedAudioSettingsRequest"];

export type AudioSummary = Schemas["AudioSummary"];

export type AudioPlanItem = Schemas["AudioPlanItem"];
export type AudioPlanProblem = Schemas["ProblemsEnum"];
export type AudioPlan = Schemas["AudioPlan"];

export type ChapterKindFilter = Schemas["ChapterKindEnum"];

export interface AudioPlanScope {
  kind?: SpeechKind;
  chapter_kind?: ChapterKindFilter;
  lang?: AudioLang;
  /** Only this speech text (the "generate audio" button of one entry). */
  speech_text?: number;
}

/** Does the radio have a clip for the text as it is now? */
export type AudioMatch = Schemas["AudioMatch"];

export type AudioGeneratedItem = Schemas["GeneratedClip"];
export type AudioGenerateResult = Schemas["AudioGenerateResult"];

export type ApproveDraftsResult = Schemas["ApproveDrafts"];
export type AudioClip = Schemas["AudioClip"];
export type AudioCleanupPreview = Schemas["AudioCleanupPreview"];
export type AudioCleanupResult = Schemas["AudioCleanupResult"];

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
export const DEFAULT_AUDIO_MODEL = "eleven_v3";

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
  /** Approves every draft with a text; ``preview`` only counts them. */
  async approveDrafts(preview: boolean): Promise<ApproveDraftsResult> {
    const { data } = await http.post<ApproveDraftsResult>(`${TEXTS}/approve-drafts/`, { preview });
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
  /**
   * Generate the planned clips (409 `no_api_key` without a key on the server: dry run,
   * 409 `busy` while another run is going on). A long plan is split: `remaining` > 0.
   */
  async generate(token: string): Promise<AudioGenerateResult> {
    const { data } = await http.post<AudioGenerateResult>(
      `${AUDIO}/generate/`,
      { token },
      // The server stops starting clips after 45 s (one more call: at most 60 s) and
      // answers `remaining`; 120 s is the gunicorn worker timeout (backend/Dockerfile).
      { timeout: 120_000 },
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
