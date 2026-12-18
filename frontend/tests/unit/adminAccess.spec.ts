import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import { useUndoToast } from "@/composables/useUndoToast";

const api = vi.hoisted(() => ({
  personId: vi.fn(),
  list: vi.fn(),
  linkedApplications: vi.fn(),
  create: vi.fn(),
  setActive: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/admin/access", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  accessApi: api,
}));

import AdminAccessLinksView from "@/views/admin/access/AdminAccessLinksView.vue";
import { accessLinkUrl } from "@/api/admin/access";

const DAY = 86_400_000;
const key = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  person: 1,
  token: `tok${id}`,
  label: `Firma ${id}`,
  expires_at: new Date(Date.now() + 10 * DAY).toISOString(),
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
  is_valid: true,
  ...over,
});

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:p(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(AdminAccessLinksView, { global: { plugins: [adminI18n("de"), router] } });
  await flushPromises();
  return w;
}

describe("AdminAccessLinksView", () => {
  const writeText = vi.fn();
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    api.personId.mockResolvedValue(1);
    api.list.mockResolvedValue([
      key(1),
      key(2, { is_active: false, is_valid: false }),
      key(3, { expires_at: new Date(Date.now() - DAY).toISOString(), is_valid: false }),
    ]);
    api.linkedApplications.mockResolvedValue({ 1: { id: 7, name: "Firma AG" } });
    useUndoToast().dismiss();
  });
  afterEach(() => vi.restoreAllMocks());

  it("builds the public link", () => {
    expect(accessLinkUrl("a b", "https://x.ch")).toBe("https://x.ch/?key=a%20b");
  });

  it("lists links with status, expiry and the linked application", async () => {
    const w = await mountView();
    const rows = w.findAll("[data-testid=access-row]");
    expect(rows).toHaveLength(3);
    expect(rows[0]!.text()).toContain("aktiv");
    expect(rows[0]!.text()).toContain("bis");
    expect(rows[1]!.text()).toContain("gesperrt");
    expect(rows[2]!.text()).toContain("abgelaufen");
    expect(rows[0]!.get("[data-testid=access-application]").attributes("href")).toBe(
      "/admin/bewerbungen/7",
    );
  });

  it("offers delete only for blocked or expired links", async () => {
    const w = await mountView();
    const rows = w.findAll("[data-testid=access-row]");
    expect(rows[0]!.find("[data-testid=access-delete]").exists()).toBe(false);
    expect(rows[1]!.find("[data-testid=access-delete]").exists()).toBe(true);
    expect(rows[2]!.find("[data-testid=access-delete]").exists()).toBe(true);
  });

  it("disables create until 'Fuer wen?' is filled and shows the error on blur", async () => {
    const w = await mountView();
    const btn = w.get("[data-testid=access-create]");
    expect(btn.attributes("disabled")).toBeDefined();
    await w.get("[data-testid=access-label]").trigger("blur");
    expect(w.text()).toContain("Bitte angeben, für wen der Link ist.");
    await w.get("[data-testid=access-label]").setValue("   ");
    expect(w.get("[data-testid=access-create]").attributes("disabled")).toBeDefined();
    await w.get("[data-testid=access-label]").setValue("Bewerbung X");
    expect(w.get("[data-testid=access-create]").attributes("disabled")).toBeUndefined();
    expect(w.text()).not.toContain("Bitte angeben, für wen der Link ist.");
  });

  it("creates a link with the chosen duration and copies it", async () => {
    api.create.mockImplementation(async (p: Record<string, unknown>) => ({
      ...key(10),
      ...p,
      token: "newtok",
    }));
    const w = await mountView();
    await w.get("[data-testid=access-label]").setValue(" Bewerbung X ");
    const ninety = w.findAll("button").find((b) => b.text() === "90 Tage")!;
    await ninety.trigger("click");
    const before = Date.now();
    await w.get("form").trigger("submit");
    await flushPromises();
    const payload = api.create.mock.calls[0]![0];
    expect(payload).toMatchObject({ person: 1, label: "Bewerbung X", is_active: true });
    const delta = new Date(payload.expires_at).getTime() - before;
    expect(Math.abs(delta - 90 * DAY)).toBeLessThan(5000);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/?key=newtok"));
    expect(w.findAll("[data-testid=access-row]")).toHaveLength(4);
    expect((w.get("#acc-last").element as HTMLInputElement).value).toContain("key=newtok");
    expect(useUndoToast().label.value).toBe("Link erstellt und kopiert");
  });

  it("does not create without a label", async () => {
    const w = await mountView();
    await w.get("form").trigger("submit");
    expect(api.create).not.toHaveBeenCalled();
  });

  it("reports a failed creation and a failed clipboard", async () => {
    api.create.mockRejectedValueOnce(new Error("x"));
    const w = await mountView();
    await w.get("[data-testid=access-label]").setValue("A");
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(w.text()).toContain("Link konnte nicht erstellt werden.");
    api.create.mockResolvedValueOnce(key(11));
    writeText.mockRejectedValue(new Error("denied"));
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(useUndoToast().label.value).toContain("manuell kopieren");
  });

  it("copies the link of a row", async () => {
    const w = await mountView();
    await w.findAll("[data-testid=access-copy]")[0]!.trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/?key=tok1"));
    expect(useUndoToast().label.value).toBe("Link kopiert");
  });

  it("blocks and re-activates a link, and rolls back on error", async () => {
    api.setActive.mockResolvedValue(undefined);
    const w = await mountView();
    await w.findAll("[role=switch]")[0]!.setValue(false);
    await flushPromises();
    expect(api.setActive).toHaveBeenCalledWith(1, false);
    expect(useUndoToast().label.value).toBe("Link gesperrt");
    expect(w.findAll("[data-testid=access-delete]")).toHaveLength(3);
    api.setActive.mockRejectedValueOnce(new Error("x"));
    await w.findAll("[role=switch]")[0]!.setValue(true);
    await flushPromises();
    expect(w.text()).toContain("Änderung konnte nicht gespeichert werden.");
    expect((w.findAll("[role=switch]")[0]!.element as HTMLInputElement).checked).toBe(false);
  });

  it("deletes with undo that re-creates the link", async () => {
    api.remove.mockResolvedValue(undefined);
    api.create.mockImplementation(async (p: Record<string, unknown>) => ({ ...key(20), ...p }));
    const w = await mountView();
    await w.findAll("[data-testid=access-delete]")[0]!.trigger("click");
    await flushPromises();
    expect(api.remove).toHaveBeenCalledWith(2);
    expect(w.findAll("[data-testid=access-row]")).toHaveLength(2);
    expect(useUndoToast().canUndo.value).toBe(true);
    await useUndoToast().undo();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ person: 1, label: "Firma 2", is_active: false }),
    );
    expect(w.findAll("[data-testid=access-row]")).toHaveLength(3);
    expect(w.findAll("[data-testid=access-row]")[1]!.text()).toContain("Firma 2");
  });

  it("keeps the row and explains when the server answers 409", async () => {
    api.remove.mockRejectedValue({ response: { status: 409 } });
    const w = await mountView();
    await w.findAll("[data-testid=access-delete]")[0]!.trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid=access-row]")).toHaveLength(3);
    expect(w.text()).toContain("konnte nicht gelöscht werden");
  });

  it("shows empty and error states", async () => {
    api.list.mockResolvedValueOnce([]);
    const empty = await mountView();
    expect(empty.text()).toContain("Noch keine Zugangslinks.");
    api.list.mockRejectedValueOnce(new Error("x"));
    const failed = await mountView();
    expect(failed.text()).toContain("konnten nicht geladen werden");
    api.list.mockResolvedValue([key(1)]);
    await failed
      .findAll("button")
      .find((b) => b.text() === "Erneut versuchen")!
      .trigger("click");
    await flushPromises();
    expect(failed.findAll("[data-testid=access-row]")).toHaveLength(1);
  });
});
