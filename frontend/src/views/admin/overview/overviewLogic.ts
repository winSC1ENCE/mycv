import type { OverviewCertificate, OverviewChapter } from "@/api/admin/overview";
import type { AccessKey, Readme } from "@/api/types";

/** A chapter has German text but lacks English text (title or summary). */
export function missingEn(c: OverviewChapter): boolean {
  return Boolean((c.title_de && !c.title) || (c.summary_de && !c.summary));
}

/** A chapter has English text but lacks German text (title or summary). */
export function missingDe(c: OverviewChapter): boolean {
  return Boolean((c.title && !c.title_de) || (c.summary && !c.summary_de));
}

/** Open application (not closed) without a motivation letter in either language. */
export function withoutLetter(a: Readme): boolean {
  return a.status !== "closed" && !a.letter_content && !a.letter_content_de;
}

/** Certificate that belongs to a chapter but has no file attached. */
export function withoutFile(c: OverviewCertificate): boolean {
  return c.chapter != null && !c.media;
}

/** Access link that is blocked or past its expiry date. */
export function isDeadKey(k: AccessKey, now: number = Date.now()): boolean {
  return !k.is_active || Date.parse(k.expires_at) < now;
}

/** Access link that is active and not expired. */
export function isLiveKey(k: AccessKey, now: number = Date.now()): boolean {
  return !isDeadKey(k, now);
}
