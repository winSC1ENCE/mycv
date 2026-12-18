import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";
import type { AdminCertificate } from "@/api/admin/chapters";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  destroy: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@/api/admin/chapters", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  adminCertificateApi: {
    listForChapter: api.list,
    create: api.create,
    update: api.update,
    destroy: api.destroy,
    upload: api.upload,
  },
}));

import ChapterCertificates from "@/views/admin/chapters/ChapterCertificates.vue";
import {
  certComplete,
  certFromApi,
  certPayload,
  emptyCert,
  radioCertificate,
  radioTileKey,
  sortCertificates,
} from "@/views/admin/chapters/chapterCertificates";
import { registerChapterLocales } from "@/views/admin/chapters/registerLocales";

function cert(id: number, over: Partial<AdminCertificate> = {}): AdminCertificate {
  return {
    id,
    chapter: 1,
    name: `Cert ${id}`,
    name_de: `Zeugnis ${id}`,
    issuer: "Org",
    issue_date: "2020-01-01",
    description: "",
    description_de: "",
    technologies: [],
    media: null,
    order: id,
    is_published: true,
    ...over,
  };
}

const withFile = { id: 70, url: "/f.pdf" };

function mountCerts(kind = "work") {
  return mount(
    {
      components: { ChapterCertificates },
      props: ["kind"],
      template:
        "<ChapterCertificates :chapter-id='1' :kind='kind' :technologies=\"[{ id: 3, name: 'Python' }]\" />",
      setup() {
        registerChapterLocales();
      },
    },
    { props: { kind }, global: { plugins: [adminI18n("en")] }, attachTo: document.body },
  );
}

describe("certificate helpers", () => {
  it("sorts by order, date and id; the first with a file is the radio's", () => {
    const sorted = sortCertificates([
      cert(3, { order: 1 }),
      cert(1, { order: 0, issue_date: "2019-01-01" }),
      cert(2, { order: 0, issue_date: "2021-01-01" }),
    ]);
    expect(sorted.map((c) => c.id)).toEqual([2, 1, 3]);
    const drafts = [cert(1), cert(2, { media: withFile as never })].map(certFromApi);
    expect(radioCertificate(drafts)?.sid).toBe(2);
    expect(radioCertificate([drafts[0]])).toBeNull();
  });

  it("builds the payload with the chapter and the German fallback", () => {
    const d = { ...emptyCert(0), name_de: "Nur DE", issuer: "X", issue_date: "2020-02-02" };
    expect(certComplete(d)).toBe(true);
    expect(certPayload(d, 4)).toMatchObject({ chapter: 4, name: "Nur DE", media: null, order: 0 });
    expect(certComplete({ ...d, issue_date: "" })).toBe(false);
    expect(radioTileKey("work")).toBe("work");
    expect(radioTileKey("education")).toBe("education");
    expect(radioTileKey("hobby")).toBe("other");
  });
});

describe("ChapterCertificates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSaveStatus();
    Object.values(api).forEach((f) => f.mockReset());
    api.list.mockResolvedValue([
      cert(1),
      cert(2, { media: withFile as never }),
      cert(3, { media: withFile as never }),
    ]);
  });
  afterEach(() => {
    vi.useRealTimers();
    useUndoToast().dismiss();
  });

  it("lists certificates with the radio badge on the first with a file", async () => {
    const w = mountCerts();
    await flushPromises();
    const rows = w.findAll("[data-testid=cert-row]");
    expect(rows).toHaveLength(3);
    expect(rows[0].text()).toContain("File missing");
    expect(rows[0].find("[data-testid=badge-radio]").exists()).toBe(false);
    expect(rows[1].find("[data-testid=badge-radio]").exists()).toBe(true);
    expect(rows[2].find("[data-testid=badge-radio]").exists()).toBe(false);
    w.unmount();
  });

  it("shows the radio hint by lane when a row is opened", async () => {
    const w = mountCerts("education");
    await flushPromises();
    await w.findAll("[data-testid=cert-toggle]")[1].trigger("click");
    expect(w.get("[data-testid=cert-hint]").text()).toContain('tile 2 "Report / diploma"');
    await w.findAll("[data-testid=cert-toggle]")[1].trigger("click");
    await w.findAll("[data-testid=cert-toggle]")[2].trigger("click");
    expect(w.get("[data-testid=cert-hint]").text()).toContain("Not in the tile");
    expect(w.get("[data-testid=cert-hint]").text()).toContain("Zeugnis 2");
    await w.findAll("[data-testid=cert-toggle]")[2].trigger("click");
    await w.findAll("[data-testid=cert-toggle]")[0].trigger("click");
    expect(w.get("[data-testid=cert-hint]").classes()).toContain("warn");
    w.unmount();
  });

  it("uses Photo 2 for other lanes", async () => {
    const w = mountCerts("project");
    await flushPromises();
    await w.findAll("[data-testid=cert-toggle]")[1].trigger("click");
    expect(w.get("[data-testid=cert-hint]").text()).toContain('"Photo 2"');
    w.unmount();
  });

  it("autosaves an edit with the chapter", async () => {
    api.update.mockResolvedValue({});
    const w = mountCerts();
    await flushPromises();
    await w.findAll("[data-testid=cert-toggle]")[0].trigger("click");
    const issuer = w.findAll("input").find((i) => i.attributes("id")?.endsWith("-issuer"));
    await issuer!.setValue("New Org");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ chapter: 1, issuer: "New Org" }),
    );
    w.unmount();
  });

  it("adds a certificate and creates it once complete", async () => {
    api.create.mockResolvedValue(cert(9));
    const w = mountCerts();
    await flushPromises();
    await w.get("[data-testid=cert-add]").trigger("click");
    expect(w.findAll("[data-testid=cert-row]")).toHaveLength(4);
    expect(w.find("[data-testid=cert-incomplete]").exists()).toBe(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(api.create).not.toHaveBeenCalled();
    const inputs = w.findAll(".cert-edit input");
    const byId = (suffix: string) => inputs.find((i) => i.attributes("id")?.endsWith(suffix))!;
    await w.get(".cert-edit input[lang='en']").setValue("Brand new");
    await byId("-issuer").setValue("Issuer");
    await byId("-date").setValue("2022-03-04");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create.mock.calls[0][0]).toMatchObject({
      chapter: 1,
      name: "Brand new",
      issue_date: "2022-03-04",
    });
    w.unmount();
  });

  it("uploads a file", async () => {
    api.upload.mockResolvedValue({ id: 88, url: "/n.pdf" });
    api.update.mockResolvedValue({});
    const w = mountCerts();
    await flushPromises();
    await w.findAll("[data-testid=cert-toggle]")[0].trigger("click");
    const input = w.get("[data-testid=cert-file-input]");
    const file = new File(["x"], "z.pdf", { type: "application/pdf" });
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    await input.trigger("change");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(800);
    expect(api.upload).toHaveBeenCalledWith(file);
    expect(api.update).toHaveBeenCalledWith(1, expect.objectContaining({ media: 88 }));
    w.unmount();
  });

  it("shows an upload error", async () => {
    api.upload.mockRejectedValue(new Error("x"));
    const w = mountCerts();
    await flushPromises();
    await w.findAll("[data-testid=cert-toggle]")[0].trigger("click");
    const input = w.get("[data-testid=cert-file-input]");
    Object.defineProperty(input.element, "files", {
      value: [new File(["x"], "z.pdf")],
      configurable: true,
    });
    await input.trigger("change");
    await flushPromises();
    expect(w.find("[role=alert]").text()).toContain("Could not upload");
    w.unmount();
  });

  it("removes a file with undo", async () => {
    api.update.mockResolvedValue({});
    const w = mountCerts();
    await flushPromises();
    await w.findAll("[data-testid=cert-toggle]")[1].trigger("click");
    await w.get("[data-testid=cert-file-remove]").trigger("click");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update).toHaveBeenLastCalledWith(2, expect.objectContaining({ media: null }));
    await useUndoToast().undo();
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update).toHaveBeenLastCalledWith(2, expect.objectContaining({ media: 70 }));
    w.unmount();
  });

  it("deletes a certificate with undo (re-creates it in the same chapter)", async () => {
    api.destroy.mockResolvedValue(undefined);
    api.create.mockResolvedValue(cert(20));
    const w = mountCerts();
    await flushPromises();
    await w.findAll("[data-testid=cert-delete]")[0].trigger("click");
    await flushPromises();
    expect(api.destroy).toHaveBeenCalledWith(1);
    expect(w.findAll("[data-testid=cert-row]")).toHaveLength(2);
    await useUndoToast().undo();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ chapter: 1, name: "Cert 1" }),
    );
    const rows = w.findAll("[data-testid=cert-row]");
    expect(rows).toHaveLength(3);
    expect(rows[0].text()).toContain("Zeugnis 1");
    w.unmount();
  });

  it("reorders by keyboard and saves the new orders", async () => {
    api.update.mockResolvedValue({});
    const w = mountCerts();
    await flushPromises();
    await w
      .findAll("[data-testid=cert-row] .drag-handle")[0]
      .trigger("keydown", { key: "ArrowDown", altKey: true });
    await vi.advanceTimersByTimeAsync(800);
    const calls = api.update.mock.calls.map((c) => [c[0], c[1].order]);
    expect(calls).toContainEqual([3, 2]);
    expect(calls).toContainEqual([2, 0]);
    w.unmount();
  });

  it("shows the empty state and a load error", async () => {
    api.list.mockResolvedValueOnce([]);
    const w = mountCerts();
    await flushPromises();
    expect(w.text()).toContain("No certificates");
    w.unmount();
    api.list.mockRejectedValueOnce(new Error("x"));
    const w2 = mountCerts();
    await flushPromises();
    expect(w2.find("[role=alert]").exists()).toBe(true);
    w2.unmount();
  });
});
