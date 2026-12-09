import { isSafeMediaUrl } from "../media";
import type { ChapterMedia } from "../types";

/** `sizes` of the media tiles: about a quarter of the viewport on wide, half on narrow screens. */
export const TILE_SIZES = "(min-width: 820px) 24vw, 46vw";

/**
 * Build the `srcset` of an image tile from its WebP variants plus the original.
 * Only usable URLs are listed; empty when there is nothing to choose from.
 *
 * @param item Image media of a chapter.
 */
export function tileSrcset(item: ChapterMedia): string {
  // Older API responses and fixtures have no variants.
  const known: ChapterMedia["variants"] | undefined = item.variants;
  const variants = (known ?? []).filter((v) => isSafeMediaUrl(v.url));
  if (variants.length === 0) return "";
  const parts = variants.map((v) => `${v.url} ${v.width}w`);
  const largest = Math.max(...variants.map((v) => v.width));
  if (isSafeMediaUrl(item.url) && (item.width ?? 0) > largest) {
    parts.push(`${item.url} ${item.width}w`);
  }
  return parts.join(", ");
}

/**
 * CSS `object-position` from the focal point (0..1, default centre).
 *
 * @param item Image media of a chapter.
 */
export function tilePosition(item: ChapterMedia): string {
  const clamp = (v: number | undefined): number => Math.min(1, Math.max(0, v ?? 0.5));
  return `${clamp(item.focal_x) * 100}% ${clamp(item.focal_y) * 100}%`;
}

/**
 * Deterministic widths (percent) of the generated text lines of the stylized
 * page behind a locked tile. Never derived from real content: only from the id.
 *
 * @param seed Numeric id of the tile content.
 * @param count Number of lines.
 */
export function pageLines(seed: number, count = 11): number[] {
  let state = (Math.abs(seed) * 2654435761 + 12345) >>> 0;
  return Array.from({ length: count }, (_, i) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    // Every fourth line is a short paragraph end.
    return i % 4 === 3 ? 30 + (state % 25) : 72 + (state % 28);
  });
}
