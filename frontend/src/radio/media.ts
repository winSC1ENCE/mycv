import type { ChapterMedia } from "./types";

/** Media of one chapter, split by role for rendering. */
export interface MediaGroups {
  /** First cover with a usable URL. */
  cover: ChapterMedia | null;
  /** Gallery items (and further covers) with a usable URL. */
  gallery: ChapterMedia[];
  attachments: ChapterMedia[];
  /** Number of media without a usable URL (key only or unsafe); never rendered. */
  hidden: number;
}

/** Only absolute http(s) and root-relative URLs are rendered (no `javascript:` etc.). */
export function isSafeMediaUrl(url: string | null): url is string {
  return url !== null && /^(https?:\/\/|\/(?!\/))/i.test(url);
}

/** Split the media of a chapter by role and drop everything without a usable URL. */
export function groupMedia(media: readonly ChapterMedia[]): MediaGroups {
  const groups: MediaGroups = { cover: null, gallery: [], attachments: [], hidden: 0 };
  for (const item of media) {
    if (!isSafeMediaUrl(item.url)) {
      groups.hidden += 1;
    } else if (item.role === "attachment") {
      groups.attachments.push(item);
    } else if (item.role === "cover" && groups.cover === null) {
      groups.cover = item;
    } else {
      groups.gallery.push(item);
    }
  }
  return groups;
}

const BLUR_PATTERN = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Whether `value` is a blurred placeholder of a key-only photo (#147): only a
 * base64 WebP data URI is accepted, nothing else is ever put into `src`.
 *
 * @param value Candidate from the API.
 */
export function isSafeBlur(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length < 8000 && BLUR_PATTERN.test(value);
}
