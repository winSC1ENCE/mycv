import { isSafeMediaUrl } from "../media";
import type { ChapterMedia } from "../types";

/** The two fixed media tiles of an episode; `null` means the placeholder is shown. */
export interface Tiles {
  first: ChapterMedia | null;
  second: ChapterMedia | null;
}

/**
 * Choose the content of the two tiles (plan section 4): tile 1 is the cover,
 * tile 2 the first document, else the first gallery item. Without access key
 * only the cover counts. Items without a usable URL are never shown.
 *
 * @param media Media of the chapter.
 * @param accessGranted True when the visitor has an access key.
 */
export function pickTiles(media: readonly ChapterMedia[], accessGranted: boolean): Tiles {
  const usable = media.filter((m) => isSafeMediaUrl(m.url));
  const first = usable.find((m) => m.role === "cover") ?? null;
  if (!accessGranted) return { first, second: null };
  const rest = usable.filter((m) => m !== first);
  const second =
    rest.find((m) => m.kind === "document") ?? rest.find((m) => m.role === "gallery") ?? null;
  return { first, second };
}
