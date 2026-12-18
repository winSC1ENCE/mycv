import { http } from "./http";
import type { Page } from "./types";

export type ChapterKind = "work" | "education" | "hobby" | "milestone" | "project";
export type ChapterVisibility = "public" | "key" | "private";
export type DatePrecision = "year" | "month" | "day";

export interface AdminChapter {
  id: number;
  kind: ChapterKind;
  subtype: string;
  title: string;
  title_de: string;
  short_title: string;
  short_title_de: string;
  organisation: string;
  location: string;
  start: string | null;
  start_precision: DatePrecision;
  end: string | null;
  end_precision: DatePrecision;
  summary: string;
  summary_de: string;
  details: string;
  details_de: string;
  visibility: ChapterVisibility;
  technology_ids: number[];
  technologies: Array<{ slug: string; name: string }>;
  url: string;
  repo_url: string;
  show_in_pdf: boolean;
  order: number;
  /** Certificates of the chapter (published ones, short form). */
  certificates?: Array<{ id: number; name: string; name_de: string; has_file: boolean }>;
  /** Version token: send it back as `expected_updated_at` when saving (#162). */
  updated_at: string;
}

/** Writable subset (read-only fields excluded). */
export type AdminChapterWrite = Omit<
  AdminChapter,
  "id" | "technologies" | "updated_at" | "certificates"
>;

/** PATCH body: changed fields plus the `updated_at` the form loaded (409 if the record is newer). */
export type AdminChapterPatch = Partial<AdminChapterWrite> & { expected_updated_at?: string };

export interface ChapterFilter {
  kind?: ChapterKind | "";
  visibility?: ChapterVisibility | "";
}

/** 400 field errors: {field: [message]}. */
export type FieldErrors = Record<string, string[]>;

export type ChapterMediaRole = "cover" | "attachment" | "gallery";
export type ChapterMediaFit = "auto" | "cover" | "contain";

/** One media link of a chapter (admin: ``media.url`` is signed). */
export interface ChapterMediaLink {
  id: number;
  role: ChapterMediaRole;
  /** Needs an access key even as cover or gallery of a public chapter (#147). */
  requires_key: boolean;
  order: number;
  media: {
    id: number;
    kind: "image" | "document" | "video";
    url: string | null;
    /** First-page preview of a PDF (signed), null when there is none. */
    preview_url: string | null;
    alt_text: string;
    /** Chosen fit; `effective_fit` is what `auto` resolves to. */
    fit: ChapterMediaFit;
    effective_fit: "cover" | "contain";
    /** Focal point 0..1 (object-position). */
    focal_x: number;
    focal_y: number;
  } & MediaCreditFields;
}

/** Licence of a media asset (#153); "own" needs no credit. */
export type MediaLicense =
  | "own"
  | "cc0"
  | "cc-by-3.0"
  | "cc-by-4.0"
  | "cc-by-sa-3.0"
  | "cc-by-sa-4.0"
  | "pd"
  | "other";

export const MEDIA_LICENSES: readonly MediaLicense[] = [
  "own",
  "cc0",
  "cc-by-3.0",
  "cc-by-4.0",
  "cc-by-sa-3.0",
  "cc-by-sa-4.0",
  "pd",
  "other",
];

/** Credit fields of a media asset; the server requires author and source unless "own". */
export interface MediaCreditFields {
  license: MediaLicense;
  credit_author: string;
  credit_source_url: string;
  license_name: string;
  license_url: string;
  credit_modified: boolean;
}

const BASE = "/admin/chapters";

export const adminChapterApi = {
  async list(filter: ChapterFilter = {}): Promise<AdminChapter[]> {
    const params: Record<string, string> = {};
    if (filter.kind) params.kind = filter.kind;
    if (filter.visibility) params.visibility = filter.visibility;
    const { data } = await http.get<Page<AdminChapter> | AdminChapter[]>(`${BASE}/`, { params });
    return Array.isArray(data) ? data : data.results;
  },
  async retrieve(id: number): Promise<AdminChapter> {
    const { data } = await http.get<AdminChapter>(`${BASE}/${id}/`);
    return data;
  },
  async create(payload: Partial<AdminChapterWrite>): Promise<AdminChapter> {
    const { data } = await http.post<AdminChapter>(`${BASE}/`, payload);
    return data;
  },
  async update(id: number, payload: AdminChapterPatch): Promise<AdminChapter> {
    const { data } = await http.patch<AdminChapter>(`${BASE}/${id}/`, payload);
    return data;
  },
  async destroy(id: number): Promise<void> {
    await http.delete(`${BASE}/${id}/`);
  },
};

export const chapterMediaApi = {
  async list(chapterId: number): Promise<ChapterMediaLink[]> {
    const { data } = await http.get<ChapterMediaLink[]>(`${BASE}/${chapterId}/media/`);
    return data;
  },
  /** Upload a new file and link it; ``http`` sets the multipart boundary itself. */
  async upload(
    chapterId: number,
    file: File,
    opts: { role?: ChapterMediaRole; altText?: string } = {},
  ): Promise<ChapterMediaLink> {
    const form = new FormData();
    form.append("file", file);
    if (opts.role) form.append("role", opts.role);
    if (opts.altText) form.append("alt_text", opts.altText);
    const { data } = await http.post<ChapterMediaLink>(`${BASE}/${chapterId}/media/`, form, {
      timeout: 60_000,
    });
    return data;
  },
  async update(
    chapterId: number,
    id: number,
    patch: {
      role?: ChapterMediaRole;
      requires_key?: boolean;
      order?: number;
      alt_text?: string;
      fit?: ChapterMediaFit;
      focal_x?: number;
      focal_y?: number;
    } & Partial<MediaCreditFields>,
  ): Promise<ChapterMediaLink> {
    const { data } = await http.patch<ChapterMediaLink>(`${BASE}/${chapterId}/media/${id}/`, patch);
    return data;
  },
  /** Removes only the link; the asset stays. */
  async remove(chapterId: number, id: number): Promise<void> {
    await http.delete(`${BASE}/${chapterId}/media/${id}/`);
  },
};

/** Extract {field: [message]} from an axios 400 error, or null. */
export function fieldErrorsOf(err: unknown): FieldErrors | null {
  const resp = (err as { response?: { status?: number; data?: unknown } })?.response;
  if (resp?.status !== 400 || !resp.data || typeof resp.data !== "object") return null;
  const out: FieldErrors = {};
  for (const [k, v] of Object.entries(resp.data as Record<string, unknown>)) {
    out[k] = Array.isArray(v) ? v.map(String) : [String(v)];
  }
  return out;
}
