import { http } from "@/api/http";
import { adminChapterApi } from "@/api/adminChapters";
import type { Page } from "@/api/types";

/** CEFR levels in ascending order. */
export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];

/** Technology row of the Stack page (level 1-5, `show_in_radio` = listed in the radio). */
export interface StackTech {
  id: number;
  name: string;
  slug: string;
  category: string;
  level: number;
  order: number;
  show_in_radio: boolean;
}

/** Writable fields of a technology. */
export type StackTechWrite = Pick<
  StackTech,
  "name" | "category" | "level" | "order" | "show_in_radio"
>;

/** Language with CEFR level (`name` is English, `name_de` German). */
export interface StackLanguage {
  id: number;
  name: string;
  name_de: string;
  code: string;
  cefr: Cefr;
  order: number;
  /** Version token for the optimistic lock (`expected_updated_at`). */
  updated_at: string;
}

export type StackLanguageWrite = Pick<
  StackLanguage,
  "name" | "name_de" | "code" | "cefr" | "order"
>;

/** Language patch: changed fields plus the lock token. */
export type StackLanguagePatch = Partial<StackLanguageWrite> & { expected_updated_at?: string };

async function listAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page += 1) {
    const { data } = await http.get<Page<T> | T[]>(`${path}/`, { params: { page } });
    if (Array.isArray(data)) return data;
    out.push(...data.results);
    if (!data.next) return out;
  }
}

/** Technologies (`/api/technologies/`, staff sees all). */
export const stackTechApi = {
  list: (): Promise<StackTech[]> => listAll<StackTech>("/technologies"),
  async create(payload: Partial<StackTechWrite>): Promise<StackTech> {
    const { data } = await http.post<StackTech>("/technologies/", payload);
    return data;
  },
  async update(id: number, payload: Partial<StackTechWrite>): Promise<StackTech> {
    const { data } = await http.patch<StackTech>(`/technologies/${id}/`, payload);
    return data;
  },
  async destroy(id: number): Promise<void> {
    await http.delete(`/technologies/${id}/`);
  },
  /** Write the new order (index = `order`) for the given ids. */
  async reorder(ids: number[]): Promise<void> {
    await Promise.all(ids.map((id, order) => http.patch(`/technologies/${id}/`, { order })));
  },
};

/** Languages (`/api/languages/`, optimistic lock). */
export const stackLanguageApi = {
  list: (): Promise<StackLanguage[]> => listAll<StackLanguage>("/languages"),
  async create(payload: Partial<StackLanguageWrite>): Promise<StackLanguage> {
    const { data } = await http.post<StackLanguage>("/languages/", payload);
    return data;
  },
  async update(id: number, payload: StackLanguagePatch): Promise<StackLanguage> {
    const { data } = await http.patch<StackLanguage>(`/languages/${id}/`, payload);
    return data;
  },
  async destroy(id: number): Promise<void> {
    await http.delete(`/languages/${id}/`);
  },
  /** Write the new order; resolves with the saved records (fresh `updated_at`). */
  async reorder(ids: number[]): Promise<StackLanguage[]> {
    return Promise.all(
      ids.map(async (id, order) => {
        const { data } = await http.patch<StackLanguage>(`/languages/${id}/`, { order });
        return data;
      }),
    );
  },
};

/** Chapter ids each technology is assigned to (technology id -> chapter ids). */
export async function techUsage(): Promise<Map<number, number[]>> {
  const usage = new Map<number, number[]>();
  for (const chapter of await adminChapterApi.list()) {
    for (const id of chapter.technology_ids ?? []) {
      usage.set(id, [...(usage.get(id) ?? []), chapter.id]);
    }
  }
  return usage;
}

/** Assign a re-created technology to the given chapters again (undo of a delete). */
export async function reassignTech(chapterIds: number[], techId: number): Promise<void> {
  for (const chapterId of chapterIds) {
    const chapter = await adminChapterApi.retrieve(chapterId);
    const ids = chapter.technology_ids ?? [];
    if (!ids.includes(techId)) {
      await adminChapterApi.update(chapterId, { technology_ids: [...ids, techId] });
    }
  }
}
