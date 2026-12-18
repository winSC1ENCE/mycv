import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import type * as PersonApi from "@/api/admin/person";
import { adminI18n } from "./helpers-adminui";

const detail = {
  id: 1,
  slug: "nm",
  first_name: "Nico",
  last_name: "Muster",
  title: "Data Engineer",
  title_de: "Dateningenieur",
  email: "a@b.ch",
  public_email: "",
  phone: "",
  location: "Bern",
  address: "",
  zivilstand: "",
  zivilstand_de: "",
  date_of_birth: null,
  summary: "",
  summary_de: "",
  tagline: "",
  tagline_de: "",
  radio_summary: "",
  radio_summary_de: "",
  photo: { id: 5, url: "/media/p.jpg" },
  photo_funny: null,
  updated_at: "2026-12-10T10:00:00+01:00",
};

vi.mock("@/api/admin/person", async (orig) => {
  const actual = await orig<typeof PersonApi>();
  return {
    ...actual,
    personAdminApi: {
      load: vi.fn(async () => structuredClone(detail)),
      patch: vi.fn(async () => ({ updated_at: "2026-12-10T10:05:00+01:00" })),
      uploadImage: vi.fn(async () => ({ id: 9, url: "/media/new.jpg" })),
    },
    linkAdminApi: {
      list: vi.fn(async () => []),
      create: vi.fn(),
      patch: vi.fn(),
      remove: vi.fn(),
      reorder: vi.fn(),
    },
  };
});

import AdminPersonView from "@/views/admin/person/AdminPersonView.vue";
import { personAdminApi } from "@/api/admin/person";
import { useUndoToast } from "@/composables/useUndoToast";

async function mountView() {
  const wrapper = mount(AdminPersonView, { global: { plugins: [adminI18n()] } });
  await flushPromises();
  return wrapper;
}

describe("AdminPersonView", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads the person without saving on load", async () => {
    const w = await mountView();
    expect((w.get("#p-first_name").element as HTMLInputElement).value).toBe("Nico");
    expect((w.get("#p-email").element as HTMLInputElement).value).toBe("a@b.ch");
    await vi.advanceTimersByTimeAsync(2000);
    expect(personAdminApi.patch).not.toHaveBeenCalled();
  });

  it("autosaves changed fields with the version token", async () => {
    const w = await mountView();
    await w.get("#p-phone").setValue("+41 79 000 00 00");
    await vi.advanceTimersByTimeAsync(800);
    expect(personAdminApi.patch).toHaveBeenCalledTimes(1);
    const [slug, body] = vi.mocked(personAdminApi.patch).mock.calls[0];
    expect(slug).toBe("nm");
    expect(body).toMatchObject({
      phone: "+41 79 000 00 00",
      expected_updated_at: detail.updated_at,
      date_of_birth: null,
    });
    // The next save sends the token the server returned.
    await w.get("#p-address").setValue("Weg 1");
    await vi.advanceTimersByTimeAsync(800);
    expect(vi.mocked(personAdminApi.patch).mock.calls[1][1].expected_updated_at).toBe(
      "2026-12-10T10:05:00+01:00",
    );
  });

  it("does not save while a required field or an email is invalid", async () => {
    const w = await mountView();
    await w.get("#p-first_name").setValue("");
    await w.get("#p-public_email").setValue("nope");
    await vi.advanceTimersByTimeAsync(2000);
    expect(personAdminApi.patch).not.toHaveBeenCalled();
    expect(w.find("#p-first_name").attributes("aria-invalid")).toBe("true");
    expect(w.find("#p-public_email").attributes("aria-invalid")).toBe("true");
    await w.get("#p-first_name").setValue("Nico");
    await w.get("#p-public_email").setValue("me@example.ch");
    await vi.advanceTimersByTimeAsync(800);
    expect(personAdminApi.patch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(personAdminApi.patch).mock.calls[0][1]).toMatchObject({
      public_email: "me@example.ch",
    });
  });

  it("limits tagline and radio text as in the model", async () => {
    const w = await mountView();
    const max = w.findAll("textarea, input").map((e) => e.attributes("maxlength"));
    expect(max).toContain("70");
    expect(max).toContain("400");
  });

  it("sends birth date and civil status", async () => {
    const w = await mountView();
    await w.get("#p-birth").setValue("1990-05-17");
    await w.get("#p-civil-de").setValue("ledig");
    await w.get("#p-civil-en").setValue("single");
    await vi.advanceTimersByTimeAsync(800);
    expect(vi.mocked(personAdminApi.patch).mock.calls[0][1]).toMatchObject({
      date_of_birth: "1990-05-17",
      zivilstand_de: "ledig",
      zivilstand: "single",
    });
  });

  it("removes a photo with undo and uploads a new one", async () => {
    const w = await mountView();
    const portrait = w.get('[data-testid="photo-portrait"]');
    expect(portrait.find("img").exists()).toBe(true);
    await portrait.get("button.del").trigger("click");
    await vi.advanceTimersByTimeAsync(800);
    expect(vi.mocked(personAdminApi.patch).mock.calls[0][1]).toMatchObject({ photo: null });
    expect(portrait.find("img").exists()).toBe(false);

    const toast = useUndoToast();
    expect(toast.visible.value).toBe(true);
    await toast.undo();
    await vi.advanceTimersByTimeAsync(800);
    expect(vi.mocked(personAdminApi.patch).mock.calls[1][1]).toMatchObject({ photo: 5 });

    const avatar = w.get('[data-testid="photo-avatar"]');
    const input = avatar.get("input[type=file]");
    const file = new File(["x"], "a.png", { type: "image/png" });
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    await input.trigger("change");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(800);
    expect(personAdminApi.uploadImage).toHaveBeenCalledWith(file);
    expect(vi.mocked(personAdminApi.patch).mock.calls[2][1]).toMatchObject({ photo_funny: 9 });
  });

  it("rejects non-image uploads", async () => {
    const w = await mountView();
    const input = w.get('[data-testid="photo-avatar"] input[type=file]');
    const file = new File(["x"], "a.pdf", { type: "application/pdf" });
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    await input.trigger("change");
    await flushPromises();
    expect(personAdminApi.uploadImage).not.toHaveBeenCalled();
    expect(w.find('[role="alert"]').exists()).toBe(true);
  });

  it("no longer edits imprint, PDF defaults or slug", async () => {
    const w = await mountView();
    const html = w.html();
    expect(html).not.toContain("imprint");
    expect(html).not.toContain("pdf_");
    expect(w.find("#p-slug").exists()).toBe(false);
  });
});
