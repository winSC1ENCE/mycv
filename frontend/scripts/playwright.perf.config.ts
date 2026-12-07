import { defineConfig, devices } from "@playwright/test";

// Perf and a11y gate for the Radio against the production build (npm run test:perf).
// Expects a fresh dist/ (test:perf builds first). No backend: the Radio falls back to its fixture, so the run is deterministic.
const PORT = 4173;

export default defineConfig({
  testDir: "../tests/e2e",
  testMatch: "radio-a11y-perf.spec.ts",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run preview",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
