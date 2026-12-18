import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, patch, del, post } = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  post: vi.fn(),
}));
vi.mock("@/api/http", () => ({ http: { get, patch, delete: del, post } }));

import { deleteMedia, getMedia, listMedia, patchMedia, restoreMedia } from "@/api/admin/media";

const item = (id: number, created: string) => ({ id, created_at: created });

describe("admin media api", () => {
  beforeEach(() => vi.clearAllMocks());

  it("listMedia walks all pages and sorts newest first", async () => {
    get
      .mockResolvedValueOnce({ data: { results: [item(1, "2026-01-01")], next: "x" } })
      .mockResolvedValueOnce({ data: { results: [item(2, "2026-02-01")], next: null } });
    const all = await listMedia();
    expect(all.map((m) => m.id)).toEqual([2, 1]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[1][1]).toEqual({ params: { page: 2 } });
  });

  it("getMedia, patchMedia and deleteMedia use the detail URL", async () => {
    get.mockResolvedValue({ data: { id: 5 } });
    patch.mockResolvedValue({ data: { alt_text: "a" } });
    del.mockResolvedValue({});
    expect((await getMedia(5)).id).toBe(5);
    expect(await patchMedia(5, { alt_text: "a" })).toEqual({ alt_text: "a" });
    expect(patch).toHaveBeenCalledWith("/media-assets/5/", { alt_text: "a" });
    await deleteMedia(5);
    expect(del).toHaveBeenCalledWith("/media-assets/5/");
  });

  it("restoreMedia re-uploads the file with the stored details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(["x"])) }),
    );
    post.mockResolvedValue({ data: { id: 9 } });
    const created = await restoreMedia({
      id: 5,
      url: "/m/5.png",
      kind: "image",
      alt_text: "alt",
      license: "cc0",
      focal_x: 0.2,
    } as never);
    expect(created.id).toBe(9);
    const form = post.mock.calls[0][1] as FormData;
    expect(form.get("alt_text")).toBe("alt");
    expect(form.get("license")).toBe("cc0");
    expect(form.get("focal_x")).toBe("0.2");
    expect(form.get("focal_y")).toBe("0.5");
    expect(form.get("fit")).toBe("auto");
  });

  it("restoreMedia fails when the file cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await expect(restoreMedia({ id: 1, url: "/x" } as never)).rejects.toThrow("404");
  });
});
