import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = (url: string, ...rest: unknown[]) => Promise<{ data: Blob }>;
const { get, post } = vi.hoisted(() => ({ get: vi.fn<Call>(), post: vi.fn<Call>() }));

vi.mock("@/api/client", () => ({ http: { get, post } }));

import { PDF_TIMEOUT_MS, cvApi, readmeApi } from "@/api/admin";

beforeEach(() => {
  vi.clearAllMocks();
  get.mockResolvedValue({ data: new Blob(["%PDF"]) });
  post.mockResolvedValue({ data: new Blob(["%PDF"]) });
});

describe("PDF requests", () => {
  it("allow far more than the 10 s default", () => {
    expect(PDF_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });

  it("use the long timeout for the CV, certificates and readme/letter exports", async () => {
    await cvApi.pdf("en", "https://x/", { design: "a", variant: "onepager", palette: "" });
    await cvApi.certificatesPdf("de", "https://x/");
    await readmeApi.pdf(1, "en", [], "https://x/", "letter", false, []);
    const configs = [get.mock.calls[0][1], get.mock.calls[1][1], post.mock.calls[0][2]] as {
      timeout: number;
      responseType: string;
    }[];
    for (const config of configs) {
      expect(config.timeout).toBe(PDF_TIMEOUT_MS);
      expect(config.responseType).toBe("blob");
    }
  });
});
