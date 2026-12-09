import { describe, expect, it } from "vitest";
import { linkSegments } from "@/radio/time/links";

describe("linkSegments", () => {
  it("turns Markdown links and bare URLs into links", () => {
    expect(linkSegments("Distanz [Results](https://example.org/r) ok")).toEqual([
      { text: "Distanz ", href: null },
      { text: "Results", href: "https://example.org/r" },
      { text: " ok", href: null },
    ]);
    expect(linkSegments("see https://example.org/a.")).toEqual([
      { text: "see ", href: null },
      { text: "https://example.org/a", href: "https://example.org/a" },
      { text: ".", href: null },
    ]);
    expect(linkSegments("[Mail](mailto:info@example.org)")).toEqual([
      { text: "Mail", href: "mailto:info@example.org" },
    ]);
  });

  it("keeps unsafe targets and plain text as text", () => {
    expect(linkSegments("[x](javascript:alert(1))")).toEqual([
      { text: "[x](javascript:alert(1)", href: null },
      { text: ")", href: null },
    ]);
    expect(linkSegments("no links here")).toEqual([{ text: "no links here", href: null }]);
    expect(linkSegments("")).toEqual([]);
  });
});
