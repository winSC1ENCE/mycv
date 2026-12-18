import { http } from "@/api/http";
import type { components } from "@/api/generated";
import type { MediaAsset } from "@/api/types";

/** Admin read model of the person (`GET /api/admin/cv/`, unmasked). */
export type PersonDetail = components["schemas"]["PersonDetail"];
/** Partial write (`PATCH /api/cv/<slug>/`). */
export type PersonPatch = components["schemas"]["PatchedPersonWriteRequest"] & {
  /** Version token: the `updated_at` the form loaded (optimistic lock, 409 when stale). */
  expected_updated_at?: string;
};
export type PersonLink = components["schemas"]["SocialLinkWrite"];
export type LinkPlatform = components["schemas"]["PlatformEnum"];
export type LinkWrite = components["schemas"]["SocialLinkWriteRequest"];
export type LinkPatch = components["schemas"]["PatchedSocialLinkWriteRequest"];

/** Limits as in the backend model (`Person`). */
export const TAGLINE_MAX = 70;
export const RADIO_SUMMARY_MAX = 400;

export const PLATFORMS: LinkPlatform[] = [
  "github",
  "linkedin",
  "xing",
  "email",
  "website",
  "other",
];

export const personAdminApi = {
  async load(): Promise<PersonDetail> {
    const { data } = await http.get<PersonDetail>("/admin/cv/");
    return data;
  },
  async patch(slug: string, payload: PersonPatch): Promise<components["schemas"]["PersonWrite"]> {
    const { data } = await http.patch<components["schemas"]["PersonWrite"]>(
      `/cv/${slug}/`,
      payload,
    );
    return data;
  },
  /** Uploads one image as media asset (the person then links it via `photo` / `photo_funny`). */
  async uploadImage(file: File): Promise<MediaAsset> {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", "image");
    const { data } = await http.post<MediaAsset>("/media-assets/", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
};

export const linkAdminApi = {
  async list(): Promise<PersonLink[]> {
    const { data } = await http.get<{ results: PersonLink[] }>("/social-links/");
    return data.results;
  },
  async create(payload: LinkWrite): Promise<PersonLink> {
    const { data } = await http.post<PersonLink>("/social-links/", payload);
    return data;
  },
  async patch(id: number, payload: LinkPatch): Promise<PersonLink> {
    const { data } = await http.patch<PersonLink>(`/social-links/${id}/`, payload);
    return data;
  },
  async remove(id: number): Promise<void> {
    await http.delete(`/social-links/${id}/`);
  },
  async reorder(ids: number[]): Promise<void> {
    await Promise.all(ids.map((id, order) => http.patch(`/social-links/${id}/`, { order })));
  },
};
