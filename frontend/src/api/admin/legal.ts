import { http } from "@/api/http";
import type { components } from "@/api/generated";
import type { Cv } from "@/api/types";

export type PrivacySection = components["schemas"]["PrivacySection"];
export type PrivacySectionCreate = components["schemas"]["PrivacySectionRequest"];
/** PATCH body: changed fields plus the `updated_at` the form loaded (409 if the record is newer). */
export type PrivacySectionPatch = components["schemas"]["PatchedPrivacySectionRequest"] & {
  expected_updated_at?: string;
};

/** Character limits of the backend (`PRIVACY_BODY_MAX_CHARS`, `IMPRINT_MAX_CHARS`). */
export const PRIVACY_BODY_LIMIT = 4000;
export const IMPRINT_LIMIT = 1000;

/** Person fields of the imprint plus what is needed to save them. */
export interface ImprintRecord {
  slug: string;
  imprint: string;
  imprint_de: string;
  updated_at: string;
}

function toImprint(cv: Cv): ImprintRecord {
  return {
    slug: cv.slug,
    imprint: cv.imprint ?? "",
    imprint_de: cv.imprint_de ?? "",
    updated_at: cv.updated_at ?? "",
  };
}

export const legalApi = {
  /** Imprint texts of the person (unredacted admin payload). */
  async loadImprint(): Promise<ImprintRecord> {
    const { data } = await http.get<Cv>("/admin/cv/");
    return toImprint(data);
  },
  /** Save both imprint texts; resolves with the new version token. */
  async saveImprint(
    slug: string,
    value: { imprint: string; imprint_de: string },
    expectedUpdatedAt: string,
  ): Promise<ImprintRecord> {
    const { data } = await http.patch<Cv>(`/cv/${slug}/`, {
      ...value,
      expected_updated_at: expectedUpdatedAt,
    });
    return toImprint(data);
  },
  /** All sections in order (also hidden ones). */
  async listSections(): Promise<PrivacySection[]> {
    const { data } = await http.get<{ results: PrivacySection[] } | PrivacySection[]>(
      "/admin/privacy-sections/",
    );
    const rows = Array.isArray(data) ? data : data.results;
    return [...rows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id);
  },
  async createSection(payload: PrivacySectionCreate): Promise<PrivacySection> {
    const { data } = await http.post<PrivacySection>("/admin/privacy-sections/", payload);
    return data;
  },
  async updateSection(id: number, payload: PrivacySectionPatch): Promise<PrivacySection> {
    const { data } = await http.patch<PrivacySection>(`/admin/privacy-sections/${id}/`, payload);
    return data;
  },
  async deleteSection(id: number): Promise<void> {
    await http.delete(`/admin/privacy-sections/${id}/`);
  },
};
