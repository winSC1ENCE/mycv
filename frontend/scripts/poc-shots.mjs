// Erzeugt die POC-Baselines (design/poc/index.html, file://) deterministisch:
// fixes Datum 2026, geseedetes Math.random, Chromium mit sichtbaren Scrollbars.
// Aufruf (aus frontend/): node scripts/poc-shots.mjs [POC-index.html] [Ausgabeordner]
// Ergebnis: PNG-Baselines und geometry.json in tests/e2e/__poc__/.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Buffer } from "node:buffer";
import process from "node:process";
import zlib from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
// pngjs ist in playwright-core gebuendelt (kein eigenes Paket noetig).
const { PNG } = require("playwright-core/lib/utilsBundle");
const here = dirname(fileURLToPath(import.meta.url));
const pocIndex = resolve(process.argv[2] ?? resolve(here, "../../design/poc/index.html"));
const out = resolve(process.argv[3] ?? resolve(here, "../tests/e2e/__poc__"));
const URL = pathToFileURL(pocIndex).href;
mkdirSync(out, { recursive: true });

const seed = () => {
  let a = 0x2f6e2b1;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    localStorage.setItem("poc-palette", "0");
  } catch {
    /* ignore */
  }
};

/**
 * Reduziert ein PNG per Median-Cut auf 256 Farben (Palette-PNG), damit alle
 * Baselines zusammen unter 2 MB bleiben. Die Baselines sind Referenzbilder,
 * keine pixelgenauen Vergleichsbilder; Geometrie wird in geometry.json gefuehrt.
 */
function quantizePng(buffer) {
  const { width, height, data } = PNG.sync.read(buffer);
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const k = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const colors = [...counts].map(([k, n]) => ({ k, n, c: [k >> 16, (k >> 8) & 255, k & 255] }));
  let boxes = [colors];
  while (boxes.length < 256) {
    let bi = -1;
    let best = 0;
    let axis = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let a = 0; a < 3; a++) {
        let lo = 255;
        let hi = 0;
        for (const e of b) {
          lo = Math.min(lo, e.c[a]);
          hi = Math.max(hi, e.c[a]);
        }
        const score = (hi - lo) * Math.log2(1 + b.reduce((s, e) => s + e.n, 0));
        if (score > best) {
          best = score;
          bi = i;
          axis = a;
        }
      }
    });
    if (bi < 0) break;
    const b = boxes[bi].sort((x, y) => x.c[axis] - y.c[axis]);
    const half = b.reduce((s, e) => s + e.n, 0) / 2;
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < b.length - 1; i++) {
      acc += b[i].n;
      cut = i + 1;
      if (acc >= half) break;
    }
    boxes.splice(bi, 1, b.slice(0, cut), b.slice(cut));
  }
  const index = new Map();
  const palette = Buffer.alloc(boxes.length * 3);
  boxes.forEach((b, i) => {
    const total = b.reduce((s, e) => s + e.n, 0);
    for (let a = 0; a < 3; a++) {
      palette[i * 3 + a] = Math.round(b.reduce((s, e) => s + e.c[a] * e.n, 0) / total);
    }
    for (const e of b) index.set(e.k, i);
  });
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      raw[y * (width + 1) + 1 + x] = index.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    }
  }
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 3, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("PLTE", palette),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const box = (p, sel) =>
  p.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height];
  }, sel);

async function open(browser, w, h, scheme, locale) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    colorScheme: scheme,
    deviceScaleFactor: 1,
    locale,
  });
  const p = await ctx.newPage();
  await p.addInitScript(seed);
  await p.clock.setFixedTime(new Date("2026-06-15T10:00:00Z"));
  await p.goto(URL);
  await p.waitForTimeout(600);
  return { ctx, p };
}

const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
const geometry = {};
const shot = async (p, name) =>
  writeFileSync(resolve(out, `${name}.png`), quantizePng(await p.screenshot()));

for (const [w, h, n] of [
  [1280, 800, "desk"],
  [390, 844, "mob"],
]) {
  for (const scheme of ["light", "dark"]) {
    const key = `${n}-${scheme}`;
    const { ctx, p } = await open(browser, w, h, scheme, "de-CH");
    await shot(p, `${key}-01-home`);
    const g = (geometry[key] = {});
    for (const [name, sel] of [
      ["app", ".app"],
      ["radio", "#radio"],
      ["hero", ".hero"],
      ["pc", ".pc"],
    ]) {
      g[name] = await box(p, sel);
    }
    // Preset 3 (Erfahrung), dann Weiter
    await p.click("#presets .pc:nth-child(3)");
    await p.waitForTimeout(1500);
    await shot(p, `${key}-02-player-station3-exp`);
    const zones = ["#segs", ".phead", "#pbody", "#pcap", "#prog", ".pctl"];
    g.player = Object.fromEntries(await Promise.all(zones.map(async (s) => [s, await box(p, s)])));
    await p.click("#pNext");
    await p.waitForTimeout(700);
    await shot(p, `${key}-03-player-after-next`);
    await p.click("#close");
    await p.waitForTimeout(600);
    await p.click("#goTime");
    await p.waitForTimeout(900);
    await shot(p, `${key}-04-zeitreise`);
    const tz = [
      "#segs",
      ".phead",
      "#tlbox",
      "#pbody",
      ".stage",
      ".media",
      "#pcap",
      "#prog",
      ".pctl",
    ];
    g.zeit = Object.fromEntries(await Promise.all(tz.map(async (s) => [s, await box(p, s)])));
    await p.click(".ln[data-k=life]");
    await p.waitForTimeout(700);
    await shot(p, `${key}-05-zeitreise-filter-life`);
    await p.click(".ln[data-k=life]");
    await p.waitForTimeout(300);
    await p.click("#pNext");
    await p.waitForTimeout(700);
    await shot(p, `${key}-06-zeitreise-next`);
    await ctx.close();
  }
}

// Rausch-Frame: Auto-Wechsel abwarten, Animation per WAAPI bei 35 % (192.5 ms) anhalten.
{
  const { ctx, p } = await open(browser, 390, 844, "light", "de-CH");
  await p.click("#goShow");
  await p.waitForFunction(() => document.querySelector("#grain")?.classList.contains("on"), null, {
    timeout: 20000,
  });
  await p.evaluate(() => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = 0.35 * 550;
    }
  });
  await shot(p, "mob-light-07-noise-frame-35pct");
  await ctx.close();
}

// Home Englisch, Breakpoint 899/900
{
  const { ctx, p } = await open(browser, 1280, 800, "light", "en-US");
  await shot(p, "desk-light-08-home-en");
  await ctx.close();
}
for (const w of [899, 900]) {
  const { ctx, p } = await open(browser, w, 800, "light", "de-CH");
  await shot(p, `bp-${w}-home`);
  await ctx.close();
}

writeFileSync(resolve(out, "geometry.json"), JSON.stringify(geometry, null, 2) + "\n");
await browser.close();
