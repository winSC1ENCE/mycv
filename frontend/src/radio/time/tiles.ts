import { isSafeMediaUrl } from "../media";
import type { ChapterCertificate, ChapterMedia } from "../types";

/** The two fixed media tiles of an episode; `null` means the tile stays empty. */
export interface Tiles {
  first: ChapterMedia | null;
  second: ChapterMedia | null;
}

/**
 * A certificate as a document tile: same shape as a chapter document, negative id
 * so it never clashes with a media id, localized name as link text.
 *
 * @param cert Certificate with a usable URL.
 * @param lang Display language.
 */
export function certificateTile(cert: ChapterCertificate, lang: "de" | "en"): ChapterMedia {
  const name = lang === "de" && cert.name_de ? cert.name_de : cert.name;
  return { id: -cert.id, role: "attachment", kind: "document", url: cert.url, alt_text: name };
}

/**
 * Choose the content of the two tiles (plan section 4): tile 1 is the cover,
 * tile 2 the first document, else the first certificate (#117), else the first
 * gallery item. Without access key only the cover counts. Items without a usable
 * URL are never shown.
 *
 * @param media Media of the chapter.
 * @param accessGranted True when the visitor has an access key.
 * @param certificates Certificates of the chapter.
 * @param lang Display language for certificate names.
 */
export function pickTiles(
  media: readonly ChapterMedia[],
  accessGranted: boolean,
  certificates: readonly ChapterCertificate[] = [],
  lang: "de" | "en" = "de",
): Tiles {
  const usable = media.filter((m) => isSafeMediaUrl(m.url));
  const first = usable.find((m) => m.role === "cover") ?? null;
  if (!accessGranted) return { first, second: null };
  const rest = usable.filter((m) => m !== first);
  const cert = certificates.find((c) => isSafeMediaUrl(c.url));
  const second =
    rest.find((m) => m.kind === "document") ??
    (cert === undefined ? undefined : certificateTile(cert, lang)) ??
    rest.find((m) => m.role === "gallery") ??
    null;
  return { first, second };
}
