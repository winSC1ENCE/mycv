import { describe, expect, it } from "vitest";
import type { AccessKey, Readme } from "@/api/types";
import type { OverviewCertificate, OverviewChapter } from "@/api/admin/overview";
import {
  isDeadKey,
  isLiveKey,
  missingDe,
  missingEn,
  withoutFile,
  withoutLetter,
} from "@/views/admin/overview/overviewLogic";

const ch = (o: Partial<OverviewChapter>): OverviewChapter => ({
  id: 1,
  title: "",
  title_de: "",
  summary: "",
  summary_de: "",
  ...o,
});

describe("overview logic", () => {
  it("detects a missing translation per field", () => {
    expect(missingEn(ch({ title_de: "a" }))).toBe(true);
    expect(missingEn(ch({ summary_de: "a" }))).toBe(true);
    expect(missingEn(ch({ title_de: "a", title: "b" }))).toBe(false);
    expect(missingDe(ch({ title: "a" }))).toBe(true);
    expect(missingDe(ch({ summary: "a" }))).toBe(true);
    expect(missingDe(ch({}))).toBe(false);
  });

  it("detects applications without a letter", () => {
    expect(withoutLetter({ letter_content: "", letter_content_de: "" } as Readme)).toBe(true);
    expect(withoutLetter({ letter_content: "", letter_content_de: "x" } as Readme)).toBe(false);
    expect(
      withoutLetter({ status: "sent", letter_content: "", letter_content_de: "" } as Readme),
    ).toBe(true);
  });

  it("ignores closed applications without a letter", () => {
    expect(
      withoutLetter({ status: "closed", letter_content: "", letter_content_de: "" } as Readme),
    ).toBe(false);
  });

  it("detects certificates without a file only when they have a chapter", () => {
    expect(withoutFile({ chapter: 1, media: null } as OverviewCertificate)).toBe(true);
    expect(withoutFile({ chapter: null, media: null } as OverviewCertificate)).toBe(false);
    expect(withoutFile({ chapter: 1, media: { id: 1 } } as OverviewCertificate)).toBe(false);
  });

  it("classifies access links", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    const k = (active: boolean, at: string) => ({ is_active: active, expires_at: at }) as AccessKey;
    expect(isDeadKey(k(false, "2027-01-01T00:00:00Z"), now)).toBe(true);
    expect(isDeadKey(k(true, "2025-01-01T00:00:00Z"), now)).toBe(true);
    expect(isLiveKey(k(true, "2027-01-01T00:00:00Z"), now)).toBe(true);
  });
});
