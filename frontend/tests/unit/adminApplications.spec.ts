import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import de from "@/views/admin/applications/locales/de.json";
import en from "@/views/admin/applications/locales/en.json";

const api = vi.hoisted(() => ({
  listApplications: vi.fn(),
  getApplication: vi.fn(),
  createApplication: vi.fn(),
  patchApplication: vi.fn(),
  deleteApplication: vi.fn(),
  listKeys: vi.fn(),
  getKey: vi.fn(),
  createKey: vi.fn(),
  setKeyActive: vi.fn(),
  getPersonId: vi.fn(),
  exportDocPdf: vi.fn(),
  exportCvPdf: vi.fn(),
  getPdfOptions: vi.fn(),
}));
vi.mock("@/api/admin/applications", () => api);
vi.mock("@/utils/readme", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/utils/readme")),
  renderMermaidImages: vi.fn(async () => []),
  renderMermaidSvgs: vi.fn(async () => []),
}));
vi.mock("@/utils/downloadBlob", () => ({ downloadBlob: vi.fn() }));

import AdminApplicationsView from "@/views/admin/applications/AdminApplicationsView.vue";
import AdminApplicationDetailView from "@/views/admin/applications/AdminApplicationDetailView.vue";
import { useUndoToast } from "@/composables/useUndoToast";
import { downloadBlob } from "@/utils/downloadBlob";

function app(id: number, over: Record<string, unknown> = {}) {
  return {
    id,
    name: `Firma ${id}`,
    status: "draft",
    content: "",
    content_de: "",
    version: "v1.0.0",
    letter_content: "",
    letter_content_de: "",
    letter_reference: "",
    access_key: null,
    access_url: "",
    expires_display: "",
    updated_display: "",
    order: 0,
    is_published: true,
    created_at: `2026-01-0${id}T00:00:00Z`,
    updated_at: `2026-01-0${id}T00:00:00Z`,
    ...over,
  };
}
const KEY = {
  id: 9,
  person: 1,
  token: "tok123",
  label: "Firma 1",
  expires_at: "2099-01-01T00:00:00Z",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  is_valid: true,
};

async function mountWith(component: object, path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/admin/bewerbungen", name: "admin-applications", component: { template: "<div/>" } },
      { path: "/admin/bewerbungen/:id", name: "admin-application", component },
    ],
  });
  await router.push(path);
  const i18n = adminI18n();
  i18n.global.mergeLocaleMessage("de", de);
  i18n.global.mergeLocaleMessage("en", en);
  const w = mount(component, { global: { plugins: [i18n, router] } });
  await flushPromises();
  return { w, router };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  api.getPdfOptions.mockResolvedValue({
    palettes: {},
    default_palette: "",
    person_default: { design: "a", variant: "onepager", palette: "" },
    projects: [{ slug: "p1", name: "Projekt 1", show_in_pdf: true }],
  });
  api.patchApplication.mockImplementation(async (id: number, p: object) => ({ id, ...p }));
});

describe("AdminApplicationsView", () => {
  it("lists applications with link and open-point badges", async () => {
    api.listApplications.mockResolvedValue([
      app(1, { access_key: 9, letter_content_de: "Hallo", letter_reference: "JOB-1" }),
      app(2),
    ]);
    api.listKeys.mockResolvedValue([KEY]);
    const { w } = await mountWith(AdminApplicationsView, "/admin/bewerbungen/0");
    const rows = w.findAll("[data-testid=app-row]");
    expect(rows).toHaveLength(2);
    expect(rows[0].text()).toContain("Firma 2");
    expect(rows[0].text()).toContain("kein Link");
    expect(rows[0].text()).toContain("Schreiben fehlt");
    expect(rows[1].text()).toContain("JOB-1");
    expect(rows[1].text()).toContain("Link aktiv");
    expect(rows[1].text()).toContain("EN fehlt");
    expect(rows[1].text()).not.toContain("Schreiben fehlt");
  });

  it("shows the status badge and filters the list by status", async () => {
    api.listApplications.mockResolvedValue([
      app(1, { status: "sent" }),
      app(2),
      app(3, { status: "closed" }),
    ]);
    api.listKeys.mockResolvedValue([]);
    const { w } = await mountWith(AdminApplicationsView, "/admin/bewerbungen/0");
    expect(w.findAll("[data-testid=app-status]").map((b) => b.text())).toEqual([
      "Erledigt",
      "Entwurf",
      "Gesendet",
    ]);
    const buttons = w.get("[data-testid=app-filter]").findAll("button");
    expect(buttons.map((b) => b.text())).toEqual([
      "Alle",
      "Entwurf",
      "Gesendet",
      "Gespraech",
      "Erledigt",
    ]);
    await buttons[2].trigger("click");
    expect(w.findAll("[data-testid=app-row]")).toHaveLength(1);
    expect(w.get("[data-testid=app-row]").text()).toContain("Firma 1");
    await buttons[3].trigger("click");
    expect(w.find("[data-testid=app-row]").exists()).toBe(false);
    expect(w.find(".empty").exists()).toBe(true);
  });

  it("shows the empty state and the load error", async () => {
    api.listApplications.mockResolvedValue([]);
    api.listKeys.mockResolvedValue([]);
    let r = await mountWith(AdminApplicationsView, "/admin/bewerbungen/0");
    expect(r.w.find(".empty").exists()).toBe(true);
    api.listApplications.mockRejectedValue(new Error("x"));
    r = await mountWith(AdminApplicationsView, "/admin/bewerbungen/0");
    expect(r.w.find("[role=alert]").exists()).toBe(true);
  });
});

describe("AdminApplicationDetailView", () => {
  it("edits the status with the segmented control and saves it", async () => {
    api.getApplication.mockResolvedValue(app(1, { status: "sent" }));
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    const buttons = w.get("[data-testid=app-status]").findAll("button");
    expect(buttons.map((b) => b.attributes("aria-pressed"))).toEqual([
      "false",
      "true",
      "false",
      "false",
    ]);
    vi.useFakeTimers();
    await buttons[3].trigger("click");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.patchApplication).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ status: "closed" }),
    );
  });

  it("loads an application, autosaves edits and shows the key", async () => {
    api.getApplication.mockResolvedValue(app(1, { access_key: 9 }));
    api.getKey.mockResolvedValue(KEY);
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    expect((w.get("#app-company").element as HTMLInputElement).value).toBe("Firma 1");
    expect(w.get("[data-testid=app-key]").text()).toContain("aktiv");
    vi.useFakeTimers();
    await w.get("#app-ref").setValue("JOB-7");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.patchApplication).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ letter_reference: "JOB-7", name: "Firma 1" }),
    );
  });

  it("requires the company: inline error, no save", async () => {
    api.getApplication.mockResolvedValue(app(1));
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    vi.useFakeTimers();
    await w.get("#app-company").setValue("");
    await w.get("#app-company").trigger("blur");
    await vi.advanceTimersByTimeAsync(800);
    expect(w.get("#app-company-err").text()).toBe("Pflichtfeld");
    expect(api.patchApplication).not.toHaveBeenCalled();
    expect(w.get("[data-testid=app-pdf]").attributes("disabled")).toBeDefined();
  });

  it("creates an access link labelled with the company and toggles it", async () => {
    api.getApplication.mockResolvedValue(app(1));
    api.getPersonId.mockResolvedValue(5);
    api.createKey.mockResolvedValue(KEY);
    api.setKeyActive.mockResolvedValue({ ...KEY, is_active: false });
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    await w.get("[data-testid=app-key-new]").trigger("click");
    await flushPromises();
    expect(api.createKey).toHaveBeenCalledWith(5, "Firma 1", 30);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("?key=tok123"));
    expect(w.find("[data-testid=app-key]").exists()).toBe(true);
    await w.get("[data-testid=app-key] input[role=switch]").setValue(false);
    await flushPromises();
    expect(api.setKeyActive).toHaveBeenCalledWith(9, false);
  });

  it("exports the letter with README as PDF", async () => {
    api.getApplication.mockResolvedValue(app(1, { letter_content_de: "Brief", content_de: "Doc" }));
    api.exportDocPdf.mockResolvedValue(new Blob(["%PDF"]));
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    const btn = (t: string) => w.findAll(".seg button").find((b) => b.text() === t)!;
    await btn("Schreiben mit README").trigger("click");
    await w.get("[data-testid=app-pdf]").trigger("click");
    await flushPromises();
    expect(api.exportDocPdf).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, doc: "letter", lang: "de", includeReadme: true }),
    );
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "firma-1-letter-with-readme.pdf");
  });

  it("exports the CV with the project selection (full version)", async () => {
    api.getApplication.mockResolvedValue(app(1));
    api.exportCvPdf.mockResolvedValue(new Blob(["%PDF"]));
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    const btn = (t: string) => w.findAll(".seg button").find((b) => b.text() === t)!;
    await btn("Lebenslauf").trigger("click");
    await btn("Vollversion").trigger("click");
    await w.get("[data-testid=app-pdf]").trigger("click");
    await flushPromises();
    expect(api.exportCvPdf).toHaveBeenCalledWith(
      "de",
      expect.any(String),
      expect.objectContaining({ variant: "full" }),
      ["p1"],
    );
  });

  it("deletes with undo and hints that the access link stays", async () => {
    api.getApplication.mockResolvedValue(app(1, { access_key: 9 }));
    api.getKey.mockResolvedValue(KEY);
    api.deleteApplication.mockResolvedValue(undefined);
    api.createApplication.mockResolvedValue(app(4));
    const { w, router } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    await w.get("[data-testid=app-delete]").trigger("click");
    await flushPromises();
    expect(api.deleteApplication).toHaveBeenCalledWith(1);
    const toast = useUndoToast();
    expect(toast.label.value).toContain("Zugangslink bleibt");
    expect(router.currentRoute.value.name).toBe("admin-applications");
    await toast.undo();
    expect(api.createApplication).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Firma 1", access_key: 9 }),
    );
  });

  it("creates a new application on the first valid edit", async () => {
    api.createApplication.mockResolvedValue(app(3, { name: "Neu AG" }));
    const { w, router } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/neu");
    vi.useFakeTimers();
    await w.get("#app-company").setValue("Neu AG");
    await vi.advanceTimersByTimeAsync(800);
    vi.useRealTimers();
    await flushPromises();
    expect(api.createApplication).toHaveBeenCalledWith(expect.objectContaining({ name: "Neu AG" }));
    expect(router.currentRoute.value.params.id).toBe("3");
  });

  it("inserts a template and previews the text", async () => {
    api.getApplication.mockResolvedValue(app(1));
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/1");
    const tools = w.findAll("button").filter((b) => b.text() === "Vorlage einfuegen");
    await tools[0].trigger("click");
    const ta = w.findAll("textarea")[0].element as HTMLTextAreaElement;
    expect(ta.value).toContain("Sehr geehrte");
    const show = w.findAll("button").filter((b) => b.text() === "Vorschau zeigen");
    await show[0].trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Vorschau");
  });

  it("shows not found for a missing application", async () => {
    api.getApplication.mockRejectedValue({ response: { status: 404 } });
    const { w } = await mountWith(AdminApplicationDetailView, "/admin/bewerbungen/99");
    expect(w.text()).toContain("nicht gefunden");
  });
});
