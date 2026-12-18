import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import type * as PersonApi from "@/api/admin/person";
import { adminI18n } from "./helpers-adminui";

const links = [
  {
    id: 1,
    platform: "github",
    label: "",
    url: "https://github.com/x",
    order: 0,
    is_published: true,
  },
  {
    id: 2,
    platform: "linkedin",
    label: "In",
    url: "https://linkedin.com/in/x",
    order: 1,
    is_published: false,
  },
];

vi.mock("@/api/admin/person", async (orig) => {
  const actual = await orig<typeof PersonApi>();
  return {
    ...actual,
    personAdminApi: {
      load: vi.fn(async () => ({
        id: 1,
        slug: "nm",
        first_name: "N",
        last_name: "M",
        title: "T",
        email: "a@b.ch",
        photo: null,
        photo_funny: null,
        updated_at: "t0",
      })),
      patch: vi.fn(async () => ({ updated_at: "t1" })),
      uploadImage: vi.fn(),
    },
    linkAdminApi: {
      list: vi.fn(async () => structuredClone(links)),
      create: vi.fn(async (b: Record<string, unknown>) => ({ id: 77, ...b })),
      patch: vi.fn(async () => ({})),
      remove: vi.fn(async () => undefined),
      reorder: vi.fn(async () => undefined),
    },
  };
});

import AdminPersonView from "@/views/admin/person/AdminPersonView.vue";
import { linkAdminApi } from "@/api/admin/person";
import { useUndoToast } from "@/composables/useUndoToast";

async function mountView() {
  const w = mount(AdminPersonView, { global: { plugins: [adminI18n()] } });
  await flushPromises();
  return w;
}

describe("Person links", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists links with visibility", async () => {
    const w = await mountView();
    const rows = w.findAll(".link-row");
    expect(rows).toHaveLength(2);
    const switches = w.findAll(".link-row input[role=switch]");
    expect((switches[0].element as HTMLInputElement).checked).toBe(true);
    expect((switches[1].element as HTMLInputElement).checked).toBe(false);
  });

  it("autosaves an edited link and the visibility switch", async () => {
    const w = await mountView();
    await w.findAll(".link-row input[type=url]")[0].setValue("https://github.com/y");
    await vi.advanceTimersByTimeAsync(800);
    expect(linkAdminApi.patch).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ url: "https://github.com/y", platform: "github" }),
    );
    await w.findAll(".link-row input[role=switch]")[1].setValue(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(linkAdminApi.patch).toHaveBeenLastCalledWith(
      2,
      expect.objectContaining({ is_published: true }),
    );
  });

  it("creates a new link only once the address is valid", async () => {
    const w = await mountView();
    await w.get('[data-testid="link-add"]').trigger("click");
    const rows = w.findAll(".link-row");
    expect(rows).toHaveLength(3);
    const url = rows[2].get("input[type=url]");
    await url.setValue("not a url");
    await vi.advanceTimersByTimeAsync(1000);
    expect(linkAdminApi.create).not.toHaveBeenCalled();
    expect(rows[2].find(".field.url.invalid").exists()).toBe(true);
    await url.setValue("https://example.ch");
    await vi.advanceTimersByTimeAsync(800);
    expect(linkAdminApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://example.ch", platform: "github", order: 2 }),
    );
    // Further edits patch the created link.
    await url.setValue("https://example.ch/a");
    await vi.advanceTimersByTimeAsync(800);
    expect(linkAdminApi.patch).toHaveBeenCalledWith(77, expect.anything());
  });

  it("drops an unsaved new link without a request or toast", async () => {
    const w = await mountView();
    await w.get('[data-testid="link-add"]').trigger("click");
    await w.findAll(".link-row")[2].get("button.del").trigger("click");
    await flushPromises();
    expect(w.findAll(".link-row")).toHaveLength(2);
    expect(linkAdminApi.remove).not.toHaveBeenCalled();
    expect(useUndoToast().visible.value).toBe(false);
  });

  it("deletes with undo and re-creates the link", async () => {
    const w = await mountView();
    await w.findAll(".link-row")[0].get("button.del").trigger("click");
    await flushPromises();
    expect(linkAdminApi.remove).toHaveBeenCalledWith(1);
    expect(w.findAll(".link-row")).toHaveLength(1);
    const toast = useUndoToast();
    expect(toast.visible.value).toBe(true);
    await toast.undo();
    await flushPromises();
    expect(linkAdminApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://github.com/x", order: 0 }),
    );
    expect(w.findAll(".link-row")).toHaveLength(2);
    expect(linkAdminApi.reorder).toHaveBeenCalledWith([77, 2]);
  });
});
