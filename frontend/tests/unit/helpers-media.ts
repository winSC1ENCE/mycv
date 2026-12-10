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
  | "credit"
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
  credit: null,
};

/** Admin media asset extras. */
export const ADMIN_EXTRA = {
  preview_url: null,
  fit: "auto",
  effective_fit: "cover",
  focal_x: 0.5,
  focal_y: 0.5,
  license: "own",
  credit_author: "",
  credit_source_url: "",
  license_name: "",
  license_url: "",
  credit_modified: false,
} as const;
