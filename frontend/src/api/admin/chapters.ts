import { http } from "../http";
import { uploadMedia } from "../admin";
import {
  adminChapterApi,
  type AdminChapter,
  type ChapterMediaLink,
  type ChapterMediaRole,
} from "../adminChapters";
import type { MediaAsset, Page, Technology } from "../types";

export { adminChapterApi, chapterMediaApi, fieldErrorsOf } from "../adminChapters";
export type {
  AdminChapter,
  AdminChapterPatch,
  AdminChapterWrite,
  ChapterKind,
  ChapterMediaLink,
  ChapterMediaRole,
  ChapterVisibility,
  DatePrecision,
  FieldErrors,
} from "../adminChapters";

/** Read every page of a DRF list (or a plain array). */
async function fetchAll<T>(path: string, params: Record<string, string> = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const { data } = await http.get<Page<T> | T[]>(path, { params: { ...params, page } });
    if (Array.isArray(data)) return data;
    out.push(...data.results);
    if (!data.next) break;
  }
  return out;
}

/** Certificate as the admin API reads it. */
export interface AdminCertificate {
  id: number;
  chapter: number | null;
  name: string;
  name_de: string;
  issuer: string;
  issue_date: string;
  description: string;
  description_de: string;
  technologies: Array<{ id: number; name: string }>;
  media: { id: number; url: string; kind?: string; alt_text?: string } | null;
  order: number;
  is_published: boolean;
}

/** Writable certificate fields (the chapter is mandatory, E6). */
export interface AdminCertificateWrite {
  chapter: number;
  name: string;
  name_de: string;
  issuer: string;
  issue_date: string;
  description: string;
  description_de: string;
  technologies: number[];
  media: number | null;
  order: number;
  is_published: boolean;
}

export const adminCertificateApi = {
  /** Every certificate of one chapter (all pages). */
  listForChapter: (chapterId: number): Promise<AdminCertificate[]> =>
    fetchAll<AdminCertificate>("/certificates/", { chapter: String(chapterId) }),
  /** Every certificate (the list page counts them per chapter). */
  listAll: (): Promise<AdminCertificate[]> => fetchAll<AdminCertificate>("/certificates/"),
  async create(payload: AdminCertificateWrite): Promise<AdminCertificate> {
    const { data } = await http.post<AdminCertificate>("/certificates/", payload);
    return data;
  },
  async update(id: number, payload: Partial<AdminCertificateWrite>): Promise<AdminCertificate> {
    const { data } = await http.patch<AdminCertificate>(`/certificates/${id}/`, payload);
    return data;
  },
  async destroy(id: number): Promise<void> {
    await http.delete(`/certificates/${id}/`);
  },
  /** Upload the certificate file as a media asset (id goes into `media`). */
  upload: (file: File): Promise<MediaAsset> => uploadMedia(file),
};

/** Technologies for the chip lists (all pages). */
export const listTechnologies = (): Promise<Technology[]> => fetchAll<Technology>("/technologies/");

/** Media assets of the library (all pages), for "attach existing". */
export interface LibraryAsset {
  id: number;
  url: string;
  kind?: "image" | "document" | "video";
  alt_text?: string;
}
export const listLibrary = (): Promise<LibraryAsset[]> => fetchAll<LibraryAsset>("/media-assets/");

/** Link an existing media asset to a chapter (attach, undo of a removal). */
export async function linkMedia(
  chapterId: number,
  payload: { media_id: number; role?: ChapterMediaRole; requires_key?: boolean; order?: number },
): Promise<ChapterMediaLink> {
  const { data } = await http.post<ChapterMediaLink>(
    `/admin/chapters/${chapterId}/media/`,
    payload,
  );
  return data;
}

/** Persist the order of chapters: every id gets its index (ties are common). */
export async function saveChapterOrder(
  items: Array<Pick<AdminChapter, "id" | "order">>,
  ids: number[],
): Promise<void> {
  const current = new Map(items.map((c) => [c.id, c.order]));
  for (const [order, id] of ids.entries()) {
    if (current.get(id) !== order) await adminChapterApi.update(id, { order });
  }
}

/** Every chapter in admin order (all pages). */
export const listChapters = (): Promise<AdminChapter[]> =>
  fetchAll<AdminChapter>("/admin/chapters/");
