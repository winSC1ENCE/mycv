import { isSafeBlur, isSafeMediaUrl } from "../media";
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
  return {
    id: -cert.id,
    role: "attachment",
    kind: "document",
    url: cert.url,
    preview_url: cert.preview_url,
    variants: [],
    width: null,
    height: null,
    fit: "cover",
    focal_x: 0.5,
    focal_y: 0.5,
    alt_text: name,
    requires_key: false,
    blur: null,
    credit: null,
  };
}

/**
 * Whether a tile stands for a document the visitor may not open yet (no access key):
 * the item exists but carries no usable URL.
 *
 * @param item Tile content.
 */
export function isLocked(item: ChapterMedia | null): boolean {
  // Also true for a blurred key-only photo (#147): its `url` is null.
  return item !== null && !isSafeMediaUrl(item.url);
}

/**
 * Choose the content of the two tiles (plan section 4): tile 1 is the cover,
 * tile 2 the first document, else the first certificate (#117), else the first
 * gallery item. Without access key only the cover counts, plus a locked tile 2
 * (item without URL, #120) when a document or certificate file exists. Items
 * without a usable URL are otherwise never shown; no document content is exposed.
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
  if (!accessGranted) {
    // Without key: a locked document first, else the public gallery (#140), else a
    // blurred key-only gallery photo (#147). A key-only cover is shown blurred too.
    const second =
      lockedSecond(media, certificates, lang) ??
      usable.find((m) => m.role === "gallery") ??
      blurredOf(media, "gallery");
    return { first: first ?? blurredOf(media, "cover"), second };
  }
  const rest = usable.filter((m) => m !== first);
  const cert = certificates.find((c) => isSafeMediaUrl(c.url));
  // Attachments first (certificates of employment and school reports are PDFs or
  // scanned images), then chapter certificates, then the gallery.
  const second =
    rest.find((m) => m.role === "attachment" && m.kind === "document") ??
    rest.find((m) => m.role === "attachment" && m.kind === "image") ??
    rest.find((m) => m.kind === "document") ??
    (cert === undefined ? undefined : certificateTile(cert, lang)) ??
    rest.find((m) => m.role === "gallery") ??
    null;
  return { first, second };
}

/** Locked tile 2: the first hidden document or attachment image (scanned report), else the first certificate with a file. */
function lockedSecond(
  media: readonly ChapterMedia[],
  certificates: readonly ChapterCertificate[],
  lang: "de" | "en",
): ChapterMedia | null {
  const hidden = media.filter((m) => m.role !== "cover" && m.url === null);
  const doc =
    hidden.find((m) => m.kind === "document") ??
    hidden.find((m) => m.role === "attachment" && m.kind === "image");
  if (doc !== undefined) return { ...doc, preview_url: null, variants: [] };
  const cert = certificates.find((c) => c.has_file === true && c.url === null);
  return cert === undefined ? null : certificateTile(cert, lang);
}

/** First key-only image of `role` without URL but with a safe blurred placeholder (#147). */
function blurredOf(
  media: readonly ChapterMedia[],
  role: ChapterMedia["role"],
): ChapterMedia | null {
  return (
    media.find(
      (m) => m.role === role && m.kind === "image" && m.url === null && isSafeBlur(m.blur),
    ) ?? null
  );
}

/** Gallery images of a chapter that can be shown (safe URL), in API order (#140). */
export function galleryOf(media: readonly ChapterMedia[]): ChapterMedia[] {
  return media.filter((m) => m.role === "gallery" && m.kind === "image" && isSafeMediaUrl(m.url));
}

/**
 * Images for the large view (#140): cover, then gallery, then scanned attachments;
 * only safe URLs, no duplicates.
 */
export function zoomImagesOf(media: readonly ChapterMedia[]): ChapterMedia[] {
  const images = media.filter((m) => m.kind === "image" && isSafeMediaUrl(m.url));
  const rank = (m: ChapterMedia): number => (m.role === "cover" ? 0 : m.role === "gallery" ? 1 : 2);
  return [...images].sort((a, b) => rank(a) - rank(b));
}

/** Index after a step of `delta` in a list of `length`, wrapping around. */
export function wrapIndex(index: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((index + delta) % length) + length) % length;
}
