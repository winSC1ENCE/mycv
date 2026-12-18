import { http } from "../http";
import type { AdminChapter } from "../adminChapters";
import type { AccessKey, Certificate, Page, Readme, Technology } from "../types";

/** Read every page of a DRF list (page size 50) or a plain array. */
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

/** Chapter fields the overview needs. */
export type OverviewChapter = Pick<
  AdminChapter,
  "id" | "title" | "title_de" | "summary" | "summary_de"
>;

/** Certificate as the overview reads it; `media` is null when no file is attached. */
export type OverviewCertificate = Certificate;

export const overviewApi = {
  chapters: (): Promise<OverviewChapter[]> => fetchAll<OverviewChapter>("/admin/chapters/"),
  technologies: (): Promise<Technology[]> => fetchAll<Technology>("/technologies/"),
  applications: (): Promise<Readme[]> => fetchAll<Readme>("/admin/readmes/"),
  certificates: (): Promise<OverviewCertificate[]> =>
    fetchAll<OverviewCertificate>("/certificates/"),
  orphanCertificates: (): Promise<OverviewCertificate[]> =>
    fetchAll<OverviewCertificate>("/certificates/", { orphans: "1" }),
  accessKeys: (): Promise<AccessKey[]> => fetchAll<AccessKey>("/access-keys/"),
  /** Assign a certificate to a chapter (the API requires a chapter on update). */
  async assignCertificate(id: number, chapter: number): Promise<void> {
    await http.patch(`/certificates/${id}/`, { chapter });
  },
};
