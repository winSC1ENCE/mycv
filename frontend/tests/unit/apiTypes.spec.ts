import { describe, expect, it } from "vitest";
import fixture from "@/radio/fixtures/chapters.json";
import type { components } from "@/api/generated";
import type { Chapter, ChapterMedia, ChapterTechnology } from "@/radio/types";

/**
 * Compile-time compatibility of the hand-written radio types with the types
 * generated from the OpenAPI schema (`npm run gen:api`). Enforced by `vue-tsc`
 * (`npm run typecheck`); the runtime part below only keeps vitest happy.
 */
type Schemas = components["schemas"];

// Same field names on both sides (generated fields are optional, hence Required).
type SameKeys<A, B> = [keyof A] extends [keyof B]
  ? [keyof B] extends [keyof A]
    ? true
    : false
  : false;
type Assert<T extends true> = T;

// Field values: every generated value must fit the hand-written one.
type ValuesFit<Gen, Hand> = {
  [K in keyof Hand]: K extends keyof Gen ? ([Required<Gen>[K]] extends [Hand[K]] ? true : K) : K;
}[keyof Hand];

export type KeysChapter = Assert<SameKeys<Schemas["Chapter"], Chapter>>;
export type KeysMedia = Assert<SameKeys<Schemas["ChapterMedia"], ChapterMedia>>;
export type KeysTech = Assert<SameKeys<Schemas["ChapterTechnology"], ChapterTechnology>>;

// Hand-written types must be assignable to the generated ones (they are narrower).
export const handToGenChapter = (c: Chapter): Schemas["Chapter"] => c;
export const handToGenMedia = (m: ChapterMedia): Schemas["ChapterMedia"] => m;
export const handToGenTech = (t: ChapterTechnology): Schemas["ChapterTechnology"] => t;

// Generated to hand-written: only the known, documented widenings may remain.
// - Chapter.visibility: the schema also lists "private" (never sent by the API).
// - ChapterMedia.kind: the schema types it as plain string (media itself is checked via MediaDiff).
export type ChapterDiff = ValuesFit<
  Omit<Schemas["Chapter"], "visibility" | "media">,
  Omit<Chapter, "visibility" | "media">
>;
export type MediaDiff = ValuesFit<
  Omit<Schemas["ChapterMedia"], "kind">,
  Omit<ChapterMedia, "kind">
>;
export type TechDiff = ValuesFit<Schemas["ChapterTechnology"], ChapterTechnology>;
export type NoDiff = Assert<[ChapterDiff | MediaDiff | TechDiff] extends [true] ? true : false>;
export type VisibilityNarrower = Assert<
  Exclude<Schemas["Chapter"]["visibility"], undefined> extends infer V
    ? Chapter["visibility"] extends V
      ? true
      : false
    : false
>;

describe("generated API types", () => {
  it("fixture chapters satisfy the generated Chapter type", () => {
    const chapters = fixture.chapters as unknown as Schemas["Chapter"][];
    expect(chapters.length).toBeGreaterThan(0);
  });
});
