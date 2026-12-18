import { http } from "./http";
import type { AdminPalette } from "@/composables/useAdminPalette";
import type { MediaAsset } from "./types";

/**
 * Rendering a PDF takes many seconds on the server (fonts, photo, several pages), more than the
 * 10 s default of `http`. Matches the 120 s gunicorn worker timeout.
 */
export const PDF_TIMEOUT_MS = 120_000;

export interface PdfChoice {
  design: "a" | "b";
  variant: "onepager" | "full";
  /** Palette name from `PdfOptions.palettes`; empty uses the server default. */
  palette: string;
}

export interface PdfOptions {
  /** Palette name to its eight colour tokens, in the order of the backend. */
  palettes: Record<string, AdminPalette>;
  default_palette: string;
  /** The defaults stored on the person; used when the form is not changed on purpose. */
  person_default: PdfChoice;
  projects: { slug: string; name: string; show_in_pdf: boolean }[];
}

export const cvApi = {
  /**
   * Export the CV as a PDF (staff-only). `variant` is the one-pager or the full
   * multi-page version (design `a` only), `design` the look. `baseUrl` is the
   * visitor-facing origin — the backend's request Host is the internal proxy,
   * so the client supplies the real one (mirrors `exportDocPdf`).
   */
  async pdf(
    lang: "en" | "de",
    baseUrl: string,
    choice: PdfChoice,
    projects?: string[],
    inline = false,
  ): Promise<Blob> {
    const { data } = await http.get<Blob>(`/cv/pdf/`, {
      params: {
        lang,
        // `inline` makes the server answer with `Content-Disposition: inline` (preview)
        ...(inline ? { inline: 1 } : {}),
        base_url: baseUrl,
        design: choice.design,
        variant: choice.variant,
        ...(choice.palette ? { palette: choice.palette } : {}),
        // `projects` replaces the "show in PDF" flags for this export (full version only)
        ...(projects ? { projects: projects.join(",") } : {}),
      },
      responseType: "blob",
      timeout: PDF_TIMEOUT_MS,
    });
    return data;
  },
  /** Palettes and projects offered by the export form (staff-only). */
  async pdfOptions(): Promise<PdfOptions> {
    const { data } = await http.get<PdfOptions>(`/cv/pdf/options/`);
    return data;
  },
  /**
   * Bundle the certificate scans attached to Experience/Education entries into one
   * PDF (staff-only). Image attachments are embedded inline; PDF attachments are
   * merged in after their header.
   */
  async certificatesPdf(lang: "en" | "de", baseUrl: string): Promise<Blob> {
    const { data } = await http.get<Blob>(`/cv/certificates/pdf/`, {
      params: { lang, base_url: baseUrl },
      responseType: "blob",
      timeout: PDF_TIMEOUT_MS,
    });
    return data;
  },
};

export async function uploadMedia(file: File): Promise<MediaAsset> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", file.type.startsWith("image/") ? "image" : "document");
  const { data } = await http.post<MediaAsset>("/media-assets/", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}
