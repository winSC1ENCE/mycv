import { http } from "@/api/http";
import type { components } from "@/api/generated";

export type MediaItem = components["schemas"]["MediaAssetAdmin"];
export type MediaKind = components["schemas"]["MediaKindEnum"];
export type MediaFit = components["schemas"]["FitEnum"];
export type MediaLicense = components["schemas"]["LicenseEnum"];
export type MediaUsage = components["schemas"]["MediaUsage"];
type Page = components["schemas"]["PaginatedMediaAssetAdminList"];

/** Fields the detail panel may write (PATCH of `/media-assets/{id}/`). */
export interface MediaPatch {
  alt_text?: string;
  fit?: MediaFit;
  focal_x?: number;
  focal_y?: number;
  is_published?: boolean;
  license?: MediaLicense;
  credit_author?: string;
  credit_source_url?: string;
  license_name?: string;
  license_url?: string;
  credit_modified?: boolean;
}

/** Load the whole library (all pages), newest first. */
export async function listMedia(): Promise<MediaItem[]> {
  const items: MediaItem[] = [];
  for (let page = 1; ; page++) {
    const { data } = await http.get<Page>("/media-assets/", { params: { page } });
    items.push(...data.results);
    if (!data.next) break;
  }
  return items.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
}

/** Load one asset including its usage (deep link `?id=`). */
export async function getMedia(id: number): Promise<MediaItem> {
  const { data } = await http.get<MediaItem>(`/media-assets/${id}/`);
  return data;
}

/** Save changed fields; the answer has no `usage`, so callers merge it into the asset. */
export async function patchMedia(id: number, patch: MediaPatch): Promise<MediaPatch> {
  const { data } = await http.patch<MediaPatch>(`/media-assets/${id}/`, patch);
  return data;
}

/** Delete an asset; the backend protects files that are still in use. */
export async function deleteMedia(id: number): Promise<void> {
  await http.delete(`/media-assets/${id}/`);
}

/** Download the file of an asset (before a delete: the server removes it with the row). */
export async function fetchMediaFile(item: MediaItem): Promise<Blob> {
  const r = await fetch(item.url, { credentials: "include" });
  if (!r.ok) throw new Error(`File not available (${r.status})`);
  return r.blob();
}

/**
 * Undo of a delete: create a new asset with the same details from the file kept before the
 * delete (fetched now when none was kept; the id changes). Returns the created asset (without
 * `usage`).
 */
export async function restoreMedia(item: MediaItem, kept?: Blob): Promise<MediaItem> {
  const blob = kept ?? (await fetchMediaFile(item));
  const form = new FormData();
  form.append("file", blob, `media-${item.id}`);
  form.append("kind", item.kind ?? "image");
  form.append("alt_text", item.alt_text ?? "");
  form.append("fit", item.fit ?? "auto");
  form.append("focal_x", String(item.focal_x ?? 0.5));
  form.append("focal_y", String(item.focal_y ?? 0.5));
  form.append("is_published", String(item.is_published ?? true));
  form.append("license", item.license ?? "own");
  form.append("credit_author", item.credit_author ?? "");
  form.append("credit_source_url", item.credit_source_url ?? "");
  form.append("license_name", item.license_name ?? "");
  form.append("license_url", item.license_url ?? "");
  form.append("credit_modified", String(item.credit_modified ?? false));
  const { data } = await http.post<MediaItem>("/media-assets/", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}
