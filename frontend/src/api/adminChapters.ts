import { http } from "./client";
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
  is_published: boolean;
  legacy_model: string | null;
  legacy_id: number | null;
}

/** Writable subset (read-only fields excluded). */
export type AdminChapterWrite = Omit<
  AdminChapter,
  "id" | "technologies" | "legacy_model" | "legacy_id"
>;

export interface ChapterFilter {
  kind?: ChapterKind | "";
  visibility?: ChapterVisibility | "";
}

/** 400 field errors: {field: [message]}. */
export type FieldErrors = Record<string, string[]>;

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
  async update(id: number, payload: Partial<AdminChapterWrite>): Promise<AdminChapter> {
    const { data } = await http.patch<AdminChapter>(`${BASE}/${id}/`, payload);
    return data;
  },
  async destroy(id: number): Promise<void> {
    await http.delete(`${BASE}/${id}/`);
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
