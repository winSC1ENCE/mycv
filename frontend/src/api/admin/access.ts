import { http } from "@/api/http";
import type { AccessKey, Cv, Page, Readme } from "@/api/types";

/** Public link that opens the CV with the key (`/?key=<token>`). */
export function accessLinkUrl(token: string, origin: string = window.location.origin): string {
  return `${origin}/?key=${encodeURIComponent(token)}`;
}

/** Name of the application (readme) per access key id. */
export type LinkedApplications = Record<number, { id: number; name: string }>;

async function listAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = path;
  while (next) {
    const res: { data: Page<T> | T[] } = await http.get<Page<T> | T[]>(next);
    const body = res.data;
    if (Array.isArray(body)) return body;
    out.push(...body.results);
    next = body.next ? body.next.replace(/^https?:\/\/[^/]+(\/api)?/, "") : null;
  }
  return out;
}

export const accessApi = {
  /** Id of the person the keys belong to. */
  async personId(): Promise<number> {
    const { data } = await http.get<Cv>("/admin/cv/");
    return data.id;
  },
  async list(): Promise<AccessKey[]> {
    return listAll<AccessKey>("/access-keys/");
  },
  /** Applications that use a key (readme.access_key). */
  async linkedApplications(): Promise<LinkedApplications> {
    const readmes = await listAll<Readme>("/readmes/");
    const map: LinkedApplications = {};
    for (const r of readmes)
      if (r.access_key !== null) map[r.access_key] = { id: r.id, name: r.name };
    return map;
  },
  async create(payload: {
    person: number;
    label: string;
    expires_at: string;
    is_active: boolean;
  }): Promise<AccessKey> {
    const { data } = await http.post<AccessKey>("/access-keys/", payload);
    return data;
  },
  async setActive(id: number, isActive: boolean): Promise<void> {
    await http.patch(`/access-keys/${id}/`, { is_active: isActive });
  },
  /** 409 while the key is active and not expired. */
  async remove(id: number): Promise<void> {
    await http.delete(`/access-keys/${id}/`);
  },
};
