import { http } from "../http";
import { PDF_TIMEOUT_MS, cvApi, type PdfOptions } from "../admin";
import type { components } from "../generated";
import type { Page } from "../types";

/** One application (backend model `Readme`): company, README, letter and access link. */
export type Application = components["schemas"]["Readme"];

/** Writable fields of an application. */
export type ApplicationWrite = Omit<
  components["schemas"]["ReadmeWrite"],
  "id" | "person" | "order" | "is_published"
> & { is_published?: boolean };

export type ApplicationKey = components["schemas"]["AccessKey"];

export type PdfLang = "de" | "en";
export type { PdfOptions };

/** All pages of a paginated list endpoint (page size is fixed by the server). */
async function listAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page += 1) {
    const { data } = await http.get<Page<T>>(path, { params: { page } });
    out.push(...data.results);
    if (!data.next) return out;
  }
}

export function listApplications(): Promise<Application[]> {
  return listAll<Application>("/admin/readmes/");
}

export async function getApplication(id: number): Promise<Application> {
  const { data } = await http.get<Application>(`/admin/readmes/${id}/`);
  return data;
}

export async function createApplication(payload: Partial<ApplicationWrite>): Promise<Application> {
  const { data } = await http.post<Application>("/admin/readmes/", payload);
  return data;
}

export async function patchApplication(
  id: number,
  payload: Partial<ApplicationWrite>,
): Promise<Application> {
  const { data } = await http.patch<Application>(`/admin/readmes/${id}/`, payload);
  return data;
}

export async function deleteApplication(id: number): Promise<void> {
  await http.delete(`/admin/readmes/${id}/`);
}

export function listKeys(): Promise<ApplicationKey[]> {
  return listAll<ApplicationKey>("/access-keys/");
}

export async function getKey(id: number): Promise<ApplicationKey> {
  const { data } = await http.get<ApplicationKey>(`/access-keys/${id}/`);
  return data;
}

/** Create an access link that expires after `days` days; the label is the company. */
export async function createKey(
  personId: number,
  label: string,
  days: number,
): Promise<ApplicationKey> {
  const expires = new Date(Date.now() + days * 86_400_000);
  const { data } = await http.post<ApplicationKey>("/access-keys/", {
    person: personId,
    label,
    expires_at: expires.toISOString(),
    is_active: true,
  });
  return data;
}

export async function setKeyActive(id: number, active: boolean): Promise<ApplicationKey> {
  const { data } = await http.patch<ApplicationKey>(`/access-keys/${id}/`, { is_active: active });
  return data;
}

/** Id of the single person (needed to create an access link). */
export async function getPersonId(): Promise<number> {
  const { data } = await http.get<{ id: number }>("/admin/cv/");
  return data.id;
}

export interface DocPdfRequest {
  id: number;
  lang: PdfLang;
  doc: "readme" | "letter";
  svgs: string[];
  baseUrl: string;
  includeReadme?: boolean;
  readmeSvgs?: string[];
}

/** README or letter PDF of one application (optionally the README merged in front). */
export async function exportDocPdf(req: DocPdfRequest): Promise<Blob> {
  const { data } = await http.post<Blob>(
    `/admin/readmes/${req.id}/pdf/`,
    {
      lang: req.lang,
      svgs: req.svgs,
      base_url: req.baseUrl,
      doc: req.doc,
      include_readme: req.includeReadme ?? false,
      readme_svgs: req.readmeSvgs ?? [],
    },
    { responseType: "blob", timeout: PDF_TIMEOUT_MS },
  );
  return data;
}

/** Palettes, person defaults and projects for the CV PDF. */
export function getPdfOptions(): Promise<PdfOptions> {
  return cvApi.pdfOptions();
}

export const exportCvPdf = cvApi.pdf;
