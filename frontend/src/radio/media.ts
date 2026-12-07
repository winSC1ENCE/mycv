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
