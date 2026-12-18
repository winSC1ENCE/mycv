import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";

const api = vi.hoisted(() => ({
  chapters: vi.fn(),
  technologies: vi.fn(),
  applications: vi.fn(),
  certificates: vi.fn(),
  orphanCertificates: vi.fn(),
  accessKeys: vi.fn(),
  assignCertificate: vi.fn(),
}));
const cv = vi.hoisted(() => ({
  pdf: vi.fn(),
  certificatesPdf: vi.fn(),
  pdfOptions: vi.fn(),
}));
const toast = vi.hoisted(() => ({ notify: vi.fn(), show: vi.fn() }));

vi.mock("@/api/admin/overview", () => ({ overviewApi: api }));
vi.mock("@/api/admin", () => ({ cvApi: cv }));
vi.mock("@/composables/useUndoToast", () => ({ useUndoToast: () => toast }));
vi.mock("@/utils/downloadBlob", () => ({ downloadBlob: vi.fn() }));

import AdminOverviewView from "@/views/admin/overview/AdminOverviewView.vue";
import { downloadBlob } from "@/utils/downloadBlob";

const names = [
  "admin-overview",
  "admin-chapters",
  "admin-chapter",
  "admin-stack",
  "admin-person",
  "admin-design",
  "admin-applications",
  "admin-application",
  "admin-media",
  "admin-legal",
  "admin-access",
];

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: names.map((name) => ({
      name,
      path: `/${name}${name.endsWith("chapter") || name.endsWith("application") ? "/:id" : ""}`,
      component: { template: "<div />" },
    })),
  });
}

const future = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

function complete() {
  api.chapters.mockResolvedValue([
    { id: 1, title: "A", title_de: "A de", summary: "s", summary_de: "s" },
  ]);
  api.technologies.mockResolvedValue([{ id: 1, show_in_radio: true }]);
  api.applications.mockResolvedValue([{ id: 5, letter_content: "x", letter_content_de: "" }]);
  api.certificates.mockResolvedValue([{ id: 9, chapter: 1, media: { id: 1 }, name: "C" }]);
  api.orphanCertificates.mockResolvedValue([]);
  api.accessKeys.mockResolvedValue([{ id: 1, is_active: true, expires_at: future }]);
}

async function mountView(locale: "de" | "en" = "en") {
  const router = makeRouter();
  await router.push("/admin-overview");
  const wrapper = mount(AdminOverviewView, { global: { plugins: [adminI18n(locale), router] } });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  complete();
  cv.pdfOptions.mockResolvedValue({
    palettes: {},
    default_palette: "Aqua Rosa",
    person_default: { design: "b", variant: "full", palette: "" },
    projects: [],
  });
  cv.pdf.mockResolvedValue(new Blob(["%PDF"]));
  cv.certificatesPdf.mockResolvedValue(new Blob(["%PDF"]));
  global.URL.createObjectURL = vi.fn(() => "blob:x");
  global.URL.revokeObjectURL = vi.fn();
});

describe("AdminOverviewView open points", () => {
  it("shows the all-clear when nothing is open", async () => {
    const w = await mountView();
    expect(w.find('[data-testid="notice-ok"]').exists()).toBe(true);
    expect(w.find('[data-testid="counts"]').text()).toContain("Chapters");
  });

  it("lists every kind of open point with its link", async () => {
    api.chapters.mockResolvedValue([
      { id: 3, title: "", title_de: "Nur de", summary: "", summary_de: "" },
      { id: 4, title: "Only en", title_de: "", summary: "", summary_de: "" },
    ]);
    api.technologies.mockResolvedValue([{ id: 1, show_in_radio: false }]);
    api.applications.mockResolvedValue([{ id: 7, letter_content: "", letter_content_de: "" }]);
    api.certificates.mockResolvedValue([{ id: 9, chapter: 2, media: null, name: "C" }]);
    api.accessKeys.mockResolvedValue([
      { id: 1, is_active: false, expires_at: future },
      { id: 2, is_active: true, expires_at: past },
    ]);
    const w = await mountView();
    const keys = ["missing-en", "missing-de", "radio-empty", "no-letter", "no-file", "dead-links"];
    for (const k of keys) expect(w.find(`[data-testid="notice-${k}"]`).exists(), k).toBe(true);
    expect(w.find('[data-testid="notice-ok"]').exists()).toBe(false);
    expect(w.find('[data-testid="notice-missing-en"]').attributes("href")).toBe("/admin-chapter/3");
    expect(w.find('[data-testid="notice-radio-empty"]').text()).toContain("Nothing in the radio");
    expect(w.find('[data-testid="notice-no-letter"]').attributes("href")).toBe(
      "/admin-application/7",
    );
    expect(w.find('[data-testid="notice-no-file"]').attributes("href")).toBe("/admin-chapter/2");
    expect(w.find('[data-testid="notice-dead-links"]').text()).toContain("2 links");
    expect(w.find('[data-testid="count-links"]').text()).toContain("0");
  });

  it("shows an error with retry when loading fails", async () => {
    api.chapters.mockRejectedValueOnce(new Error("down"));
    const w = await mountView();
    expect(w.find('[data-testid="load-error"]').exists()).toBe(true);
    await w.find('[data-testid="load-error"] button').trigger("click");
    await flushPromises();
    expect(w.find('[data-testid="load-error"]').exists()).toBe(false);
  });

  it("links to every admin page", async () => {
    const w = await mountView("de");
    const links = w.findAll('[data-testid^="link-"]').map((l) => l.attributes("href"));
    expect(links).toContain("/admin-design");
    expect(links).toContain("/admin-access");
    expect(links).toHaveLength(8);
  });
});

describe("AdminOverviewView export", () => {
  it("exports the CV with the person defaults", async () => {
    const w = await mountView();
    expect(w.find('[data-testid="export-defaults"]').text()).toContain("full version");
    await w.find('[data-testid="cv-de"]').trigger("click");
    await flushPromises();
    expect(cv.pdf).toHaveBeenCalledWith("de", expect.any(String), {
      design: "b",
      variant: "full",
      palette: "Aqua Rosa",
    });
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "CV_DE_full_B.pdf");
    await w.find('[data-testid="cv-en"]').trigger("click");
    await flushPromises();
    expect(cv.pdf).toHaveBeenLastCalledWith("en", expect.any(String), expect.any(Object));
  });

  it("exports the certificates PDF", async () => {
    const w = await mountView();
    await w.find('[data-testid="certs-en"]').trigger("click");
    await w.find('[data-testid="certs-de"]').trigger("click");
    await flushPromises();
    expect(cv.certificatesPdf).toHaveBeenCalledWith("en", expect.any(String));
    expect(cv.certificatesPdf).toHaveBeenCalledWith("de", expect.any(String));
  });

  it("reports a generic failure and an empty result", async () => {
    cv.certificatesPdf.mockRejectedValueOnce(new Error("boom"));
    const w = await mountView();
    await w.find('[data-testid="certs-de"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-testid="export-error"]').text()).toContain("Export failed.");
    cv.certificatesPdf.mockRejectedValueOnce({ response: { status: 404 } });
    await w.find('[data-testid="certs-de"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-testid="export-error"]').text()).toContain("No documents attached");
  });

  it("works with server defaults when the options fail", async () => {
    cv.pdfOptions.mockRejectedValueOnce(new Error("down"));
    const w = await mountView();
    await w.find('[data-testid="cv-en"]').trigger("click");
    await flushPromises();
    expect(cv.pdf).toHaveBeenCalledWith("en", expect.any(String), {
      design: "a",
      variant: "onepager",
      palette: "",
    });
  });

  it("opens the preview in a new tab", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const w = await mountView();
    await w.find('[data-testid="preview-en"]').trigger("click");
    await flushPromises();
    expect(cv.pdf).toHaveBeenCalledWith(
      "en",
      expect.any(String),
      expect.any(Object),
      undefined,
      true,
    );
    expect(tab.location.href).toBe("blob:x");
  });

  it("closes the tab when the preview fails and reports a blocked popup", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    cv.pdf.mockRejectedValueOnce({ response: { status: 404 } });
    const w = await mountView();
    await w.find('[data-testid="preview-de"]').trigger("click");
    await flushPromises();
    expect(tab.close).toHaveBeenCalled();
    expect(w.find('[data-testid="export-error"]').text()).toContain("nothing to export");
    open.mockReturnValue(null);
    await w.find('[data-testid="preview-de"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-testid="export-error"]').text()).toContain("blocked");
  });
});

describe("AdminOverviewView orphan certificates", () => {
  beforeEach(() => {
    api.orphanCertificates.mockResolvedValue([
      { id: 11, chapter: null, media: null, name: "Orphan", name_de: "Waise" },
    ]);
    api.assignCertificate.mockResolvedValue(undefined);
  });

  it("is hidden without orphans", async () => {
    api.orphanCertificates.mockResolvedValue([]);
    const w = await mountView();
    expect(w.find('[data-testid="orphans"]').exists()).toBe(false);
  });

  it("assigns a certificate to a chapter and removes the card", async () => {
    const w = await mountView("de");
    expect(w.find('[data-testid="orphans"]').text()).toContain("Waise");
    await w.find('[data-testid="orphan-11"]').setValue("1");
    await flushPromises();
    expect(api.assignCertificate).toHaveBeenCalledWith(11, 1);
    expect(w.find('[data-testid="orphans"]').exists()).toBe(false);
    expect(toast.notify).toHaveBeenCalled();
  });

  it("ignores the empty choice and shows a failed assignment", async () => {
    const w = await mountView();
    await w.find('[data-testid="orphan-11"]').setValue("");
    expect(api.assignCertificate).not.toHaveBeenCalled();
    api.assignCertificate.mockRejectedValueOnce(new Error("x"));
    await w.find('[data-testid="orphan-11"]').setValue("1");
    await flushPromises();
    expect(w.find('[data-testid="orphans"]').text()).toContain("Assignment failed.");
  });
});
