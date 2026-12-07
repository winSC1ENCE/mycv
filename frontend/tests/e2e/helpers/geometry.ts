import type { Page } from "@playwright/test";

/** Unrounded bounding box of the first match, or `null` when absent. */
export type Box = [x: number, y: number, width: number, height: number] | null;

/** Measure the given selectors with unrounded `getBoundingClientRect`. */
export async function measure(page: Page, selectors: string[]): Promise<Record<string, Box>> {
  return page.evaluate((sels) => {
    const out: Record<string, [number, number, number, number] | null> = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) {
        out[s] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      out[s] = [r.x, r.y, r.width, r.height];
    }
    return out;
  }, selectors);
}

/** Page-level scroll state: document overflow and scrollbar width. */
export async function pageScrollState(
  page: Page,
): Promise<{ docOverflow: number; scrollbarWidth: number }> {
  return page.evaluate(() => {
    const el = document.documentElement;
    return {
      docOverflow: el.scrollHeight - el.clientHeight,
      scrollbarWidth: window.innerWidth - el.clientWidth,
    };
  });
}

/**
 * Seeded Math.random (mulberry32) and a fixed year for deterministic runs.
 * Call before `page.goto`. The fixed time only fixes `Date`; timers keep running.
 */
export async function makeDeterministic(
  page: Page,
  isoTime = "2026-06-15T10:00:00Z",
): Promise<void> {
  await page.addInitScript(() => {
    let a = 0x2f6e2b1;
    Math.random = (): number => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await page.clock.setFixedTime(new Date(isoTime));
}
