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
  /**
   * Names of all palettes the backend knows (`/cv/pdf/options/`). The endpoint lists names only,
   * the colour tokens are in `views/admin/design/palettes.ts`.
   */
  async paletteNames(): Promise<string[]> {
    const options = await cvApi.pdfOptions();
    return Array.isArray(options.palettes) ? options.palettes.map(String) : [];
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
