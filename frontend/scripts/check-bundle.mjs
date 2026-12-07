// Bundle budget for the Radio entry route "/".
// Run after `npm run build`: node scripts/check-bundle.mjs
// Sums the gzip size of all JS and CSS that the route loads initially
// (entry + static imports + the route chunk with its own static imports and CSS,
// resolved via dist/.vite/manifest.json) and fails above BUDGET_BYTES.
// Also fails if legacy-page code (HomeView, Admin, mermaid, markdown, ...) is part of it.
import { readFileSync } from "node:fs";
import process from "node:process";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(fileURLToPath(new URL("..", import.meta.url)), "dist");
const ROUTE_NAME = "RadioView";

// Measured 2026-12-07: 117.9 kB gzip (see docs/architecture.md, Quality gates).
// Budget = measured value + 15 %. Raise only with a documented reason.
const MEASURED_BYTES = 117_900;
export const BUDGET_BYTES = Math.round(MEASURED_BYTES * 1.15);

const FORBIDDEN = [/HomeView/, /Admin/, /mermaid/i, /cytoscape/i, /katex/i, /RichText/, /marked/i];

const manifest = JSON.parse(readFileSync(join(dist, ".vite", "manifest.json"), "utf8"));

/** Collect a manifest entry with its static imports (transitively). */
function collect(key, seen) {
  if (seen.has(key)) return;
  const entry = manifest[key];
  if (!entry) throw new Error(`manifest entry missing: ${key}`);
  seen.set(key, entry);
  for (const dep of entry.imports ?? []) collect(dep, seen);
}

// The route chunk is a shared chunk (key `_RadioView-<hash>.js`) as soon as the lazy player
// imports code from it, so it is found by its name, not by the source path.
const routeKey = Object.keys(manifest).find(
  (key) => manifest[key].name === ROUTE_NAME && manifest[key].file.endsWith(".js"),
);
if (routeKey === undefined) throw new Error(`manifest entry missing: ${ROUTE_NAME}`);

const entries = new Map();
collect("index.html", entries);
collect(routeKey, entries);
// Lazy chunks that the radio requests while the page loads still count against the budget:
// the audio engine is imported on mount (the AudioContext itself waits for the first gesture).
const STARTUP_LAZY = [/^src\/radio\/audio\//];
for (const dep of manifest[routeKey].dynamicImports ?? []) {
  if (STARTUP_LAZY.some((re) => re.test(dep))) collect(dep, entries);
}

const files = new Set();
for (const entry of entries.values()) {
  files.add(entry.file);
  for (const css of entry.css ?? []) files.add(css);
}

let total = 0;
const rows = [];
for (const file of files) {
  const size = gzipSync(readFileSync(join(dist, file))).length;
  total += size;
  rows.push([file, size]);
}
rows.sort((a, b) => b[1] - a[1]);
for (const [file, size] of rows) console.log(`${(size / 1000).toFixed(1).padStart(8)} kB  ${file}`);
console.log(
  `total initial gzip: ${(total / 1000).toFixed(1)} kB (budget ${(BUDGET_BYTES / 1000).toFixed(1)} kB)`,
);

// Lazy chunks of the radio (player, time travel, audio engine): loaded on the first pointer
// contact or key press, not at start. Listed for information; the Playwright perf spec checks
// that no request for them is made while the page loads.
const lazy = new Map();
const seenLazy = new Set();
function collectLazy(key) {
  for (const dep of manifest[key]?.dynamicImports ?? []) {
    if (seenLazy.has(dep) || entries.has(dep)) continue;
    seenLazy.add(dep);
    const sub = new Map();
    collect(dep, sub);
    for (const [k, e] of sub) if (!entries.has(k)) lazy.set(k, e);
    collectLazy(dep);
  }
}
collectLazy(routeKey);
let lazyTotal = 0;
for (const entry of lazy.values()) {
  const bytes = gzipSync(readFileSync(join(dist, entry.file))).length;
  lazyTotal += bytes;
  for (const css of entry.css ?? []) lazyTotal += gzipSync(readFileSync(join(dist, css))).length;
}
console.log(`lazy radio chunks (not loaded at start): ${(lazyTotal / 1000).toFixed(1)} kB gzip`);

const leaked = [...files].filter((f) => FORBIDDEN.some((re) => re.test(f)));
if (leaked.length > 0) {
  console.error(`legacy code in the Radio entry: ${leaked.join(", ")}`);
  process.exit(1);
}
if (total > BUDGET_BYTES) {
  console.error("bundle budget exceeded");
  process.exit(1);
}
