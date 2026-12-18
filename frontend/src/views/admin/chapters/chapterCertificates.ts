import type { AdminCertificate, AdminCertificateWrite, ChapterKind } from "@/api/admin/chapters";

/** Editable copy of a certificate. `id` is a stable local key, `sid` the server id (null = not saved yet). */
export interface CertDraft {
  id: number;
  sid: number | null;
  name: string;
  name_de: string;
  issuer: string;
  issue_date: string;
  description: string;
  description_de: string;
  technology_ids: number[];
  media: { id: number; url: string } | null;
  is_published: boolean;
  order: number;
}

let keySeq = 0;
/** Next stable local key (the sortable list needs a numeric `id`). */
export const nextCertKey = (): number => ++keySeq;

export function emptyCert(order: number): CertDraft {
  return {
    id: nextCertKey(),
    sid: null,
    name: "",
    name_de: "",
    issuer: "",
    issue_date: "",
    description: "",
    description_de: "",
    technology_ids: [],
    media: null,
    is_published: true,
    order,
  };
}

export function certFromApi(c: AdminCertificate): CertDraft {
  return {
    id: nextCertKey(),
    sid: c.id,
    name: c.name,
    name_de: c.name_de,
    issuer: c.issuer,
    issue_date: c.issue_date,
    description: c.description,
    description_de: c.description_de,
    technology_ids: c.technologies.map((t) => t.id),
    media: c.media ? { id: c.media.id, url: c.media.url } : null,
    is_published: c.is_published,
    order: c.order,
  };
}

/** Order inside a chapter: `order`, then newest date first, then id (the radio takes the first with a file). */
export function sortCertificates(list: AdminCertificate[]): AdminCertificate[] {
  return [...list].sort(
    (a, b) => a.order - b.order || b.issue_date.localeCompare(a.issue_date) || a.id - b.id,
  );
}

/** The API needs name, issuer and date; at least one of the two names is enough. */
export function certComplete(c: CertDraft): boolean {
  return (
    (c.name.trim() !== "" || c.name_de.trim() !== "") &&
    c.issuer.trim() !== "" &&
    /^\d{4}-\d{2}-\d{2}$/.test(c.issue_date)
  );
}

export function certPayload(c: CertDraft, chapterId: number): AdminCertificateWrite {
  return {
    chapter: chapterId,
    // The model requires the English name; a German-only certificate reuses it until English exists.
    name: c.name.trim() ? c.name : c.name_de,
    name_de: c.name_de,
    issuer: c.issuer,
    issue_date: c.issue_date,
    description: c.description,
    description_de: c.description_de,
    technologies: [...c.technology_ids],
    media: c.media ? c.media.id : null,
    order: c.order,
    is_published: c.is_published,
  };
}

/** The first certificate with a file is the one the radio shows (tile 2). */
export function radioCertificate(list: CertDraft[]): CertDraft | null {
  return list.find((c) => c.media !== null) ?? null;
}

/** Tile 2 label of the radio by lane, as in `radio/time/tiles.ts` (pilot wording). */
export function radioTileKey(kind: ChapterKind): "work" | "education" | "other" {
  return kind === "work" ? "work" : kind === "education" ? "education" : "other";
}
