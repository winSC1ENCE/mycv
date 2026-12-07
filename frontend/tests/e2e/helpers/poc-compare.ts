import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));

/** Result of a comparison against a POC baseline. */
export interface PocDiff {
  /** Share of differing pixels outside the masks [dimensionless, 0..1]. */
  ratio: number;
  /** Number of differing pixels outside the masks. */
  pixels: number;
  /** True when the images have different sizes (then `ratio` is 1). */
  sizeMismatch: boolean;
}

/**
 * Compare the current page with a POC baseline PNG, ignoring masked regions in BOTH images.
 * Playwright's `mask` option paints only the actual image, so it cannot be used against a
 * baseline that was not masked; this helper excludes the rectangles from the count instead.
 * A pixel differs when its YIQ colour distance exceeds the threshold (pixelmatch/Playwright
 * default 0.2).
 *
 * @param page Page to capture (viewport screenshot, device pixel ratio 1).
 * @param name Baseline file name in `tests/e2e/__poc__`.
 * @param masks Regions that differ on purpose (deliberate deviations from the POC).
 * @param threshold YIQ distance limit [dimensionless, 0..1].
 */
export async function comparePoc(
  page: Page,
  name: string,
  masks: Locator[],
  threshold = 0.2,
): Promise<PocDiff> {
  const baseline = readFileSync(resolve(here, "..", "__poc__", name));
  const actual = await page.screenshot({ animations: "disabled" });
  const rects: [number, number, number, number][] = [];
  for (const m of masks) {
    for (let i = 0; i < (await m.count()); i += 1) {
      const box = await m.nth(i).boundingBox();
      if (box !== null) rects.push([box.x, box.y, box.width, box.height]);
    }
  }
  const view = await page.context().newPage();
  try {
    return await view.evaluate(
      async ([a, b, regions, limit]) => {
        const load = async (b64: string): Promise<ImageData> => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          if (ctx === null) throw new Error("no 2d context");
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, c.width, c.height);
        };
        const [x, y] = await Promise.all([load(a as string), load(b as string)]);
        if (x.width !== y.width || x.height !== y.height) {
          return { ratio: 1, pixels: x.width * x.height, sizeMismatch: true };
        }
        const masked = (px: number, py: number): boolean =>
          (regions as number[][]).some(
            ([rx, ry, rw, rh]) =>
              px >= Math.floor(rx!) &&
              px < Math.ceil(rx! + rw!) &&
              py >= Math.floor(ry!) &&
              py < Math.ceil(ry! + rh!),
          );
        const yiq = (d: Uint8ClampedArray, i: number): [number, number, number] => {
          const r = d[i]!;
          const g = d[i + 1]!;
          const bl = d[i + 2]!;
          return [
            r * 0.29889531 + g * 0.58662247 + bl * 0.11448223,
            r * 0.59597799 - g * 0.2741761 - bl * 0.32180189,
            r * 0.21147017 - g * 0.52261711 + bl * 0.31114694,
          ];
        };
        const max = 35215 * (limit as number) * (limit as number);
        let pixels = 0;
        for (let py = 0; py < x.height; py += 1) {
          for (let px = 0; px < x.width; px += 1) {
            if (masked(px, py)) continue;
            const i = (py * x.width + px) * 4;
            const [y1, i1, q1] = yiq(x.data, i);
            const [y2, i2, q2] = yiq(y.data, i);
            const delta =
              0.5053 * (y1 - y2) ** 2 + 0.299 * (i1 - i2) ** 2 + 0.1957 * (q1 - q2) ** 2;
            if (delta > max) pixels += 1;
          }
        }
        return { ratio: pixels / (x.width * x.height), pixels, sizeMismatch: false };
      },
      [actual.toString("base64"), baseline.toString("base64"), rects, threshold] as const,
    );
  } finally {
    await view.close();
  }
}
