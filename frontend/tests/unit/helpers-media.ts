import type { ChapterMedia } from "@/radio/types";

/** Fields every chapter media carries since #120 and #147 (API always sends them). */
export const MEDIA_EXTRA: Pick<
  ChapterMedia,
  | "preview_url"
  | "variants"
  | "width"
  | "height"
  | "fit"
  | "focal_x"
  | "focal_y"
  | "blur"
  | "requires_key"
> = {
  preview_url: null,
  variants: [],
  width: null,
  height: null,
  fit: "cover",
  focal_x: 0.5,
  focal_y: 0.5,
  blur: null,
  requires_key: false,
};

/** Admin media asset extras. */
export const ADMIN_EXTRA = {
  preview_url: null,
  fit: "auto",
  effective_fit: "cover",
  focal_x: 0.5,
  focal_y: 0.5,
} as const;
