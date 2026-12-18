import { PDF_TIMEOUT_MS, cvApi } from "@/api/admin";
import { http } from "@/api/http";
import type { AdminPalette } from "@/composables/useAdminPalette";

export type PdfDesign = "a" | "b";
export type PdfVariant = "onepager" | "full";

/** The design settings of the person (admin CV payload, only the fields this page uses). */
export interface DesignState {
  slug: string;
  first_name: string;
  last_name: string;
  title: string;
  title_de: string;
  radio_palette: string;
  /** Tokens of `radio_palette` as delivered by the backend (may be missing in old payloads). */
  palette?: AdminPalette;
  pdf_design: PdfDesign;
  pdf_variant: PdfVariant;
  /** Empty means "same as radio_palette". */
  pdf_palette: string;
  updated_at?: string;
}

export interface DesignWrite {
  radio_palette?: string;
  pdf_design?: PdfDesign;
  pdf_variant?: PdfVariant;
  pdf_palette?: string;
  /** Version token: the server answers 409 if the person was changed in the meantime. */
  expected_updated_at?: string;
}

export const designApi = {
  /** Person with palette and PDF defaults (staff-only admin endpoint). */
  async load(): Promise<DesignState> {
    const { data } = await http.get<DesignState>("/admin/cv/");
    return data;
  },
  /** Save a part of the design settings. */
  async save(slug: string, payload: DesignWrite): Promise<DesignState> {
    const { data } = await http.patch<DesignState>(`/cv/${slug}/`, payload);
    return data;
  },
  /** All palettes (name to tokens, backend order) and the default name (`/cv/pdf/options/`). */
  async palettes(): Promise<{ palettes: Record<string, AdminPalette>; default_palette: string }> {
    const { palettes, default_palette } = await cvApi.pdfOptions();
    return { palettes, default_palette };
  },
  /** Render the CV with the given defaults inline (preview in a new tab). */
  async previewPdf(
    lang: "de" | "en",
    design: PdfDesign,
    variant: PdfVariant,
    palette: string,
  ): Promise<Blob> {
    return cvApi.pdf(
      lang,
      `${window.location.origin}/`,
      { design, variant, palette },
      undefined,
      true,
    );
  },
};

export { PDF_TIMEOUT_MS };
