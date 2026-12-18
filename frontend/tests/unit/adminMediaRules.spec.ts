import { describe, expect, it } from "vitest";
import {
  clampFocal,
  creditErrors,
  effectiveFit,
  focalPosition,
  isHttpUrl,
  type CreditValues,
} from "@/views/admin/media/mediaRules";

const base: CreditValues = {
  license: "own",
  credit_author: "",
  credit_source_url: "",
  license_name: "",
  license_url: "",
};

describe("creditErrors (same rules as the backend)", () => {
  it("own images need nothing", () => {
    expect(creditErrors(base)).toEqual({});
  });
  it("third-party images need author and source", () => {
    expect(creditErrors({ ...base, license: "cc-by-4.0" })).toEqual({
      credit_author: "required",
      credit_source_url: "required",
    });
  });
  it("other needs licence name and URL too", () => {
    expect(
      creditErrors({
        ...base,
        license: "other",
        credit_author: "A",
        credit_source_url: "https://x.org",
      }),
    ).toEqual({ license_name: "required", license_url: "required" });
  });
  it("complete third-party credit is valid; blanks count as empty", () => {
    expect(
      creditErrors({
        ...base,
        license: "cc0",
        credit_author: "A",
        credit_source_url: "https://x.org",
      }),
    ).toEqual({});
    expect(
      creditErrors({ ...base, license: "pd", credit_author: "  ", credit_source_url: "https://x" }),
    ).toEqual({ credit_author: "required" });
  });
  it("rejects non-http URLs", () => {
    expect(
      creditErrors({
        ...base,
        license: "cc0",
        credit_author: "A",
        credit_source_url: "ftp://x.org",
      }),
    ).toEqual({ credit_source_url: "url" });
    expect(creditErrors({ ...base, credit_source_url: "nonsense" })).toEqual({
      credit_source_url: "url",
    });
    expect(creditErrors({ ...base, license_url: "nonsense" })).toEqual({ license_url: "url" });
    expect(
      creditErrors({
        ...base,
        license: "cc0",
        credit_author: "A",
        credit_source_url: "https://x.org",
        license_url: "bad",
      }),
    ).toEqual({ license_url: "url" });
  });
  it("isHttpUrl", () => {
    expect(isHttpUrl("https://a.b")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("fit and focal helpers", () => {
  it("effectiveFit follows the choice, auto uses the aspect ratio", () => {
    expect(effectiveFit({ fit: "contain", width: 100, height: 100 })).toBe("contain");
    expect(effectiveFit({ fit: "cover", width: 1000, height: 100 })).toBe("cover");
    expect(effectiveFit({ fit: "auto", width: 1000, height: 100 })).toBe("contain");
    expect(effectiveFit({ fit: "auto", width: 100, height: 1000 })).toBe("contain");
    expect(effectiveFit({ fit: "auto", width: 400, height: 300 })).toBe("cover");
    expect(effectiveFit({ fit: "auto", width: null, height: null })).toBe("cover");
  });
  it("focalPosition clamps and defaults to the centre", () => {
    expect(focalPosition(undefined, undefined)).toBe("50% 50%");
    expect(focalPosition(2, -1)).toBe("100% 0%");
    expect(focalPosition(0.25, 0.75)).toBe("25% 75%");
  });
  it("clampFocal rounds to 3 decimals within 0..1", () => {
    expect(clampFocal(0.12345)).toBe(0.123);
    expect(clampFocal(-3)).toBe(0);
    expect(clampFocal(4)).toBe(1);
  });
});
