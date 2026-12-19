import { defineConfig, devices } from "@playwright/test";

const BACKEND_PORT = 8001; // dedicated port for e2e to avoid clashing with `manage.py runserver`
const FRONTEND_PORT = 3001;
const LAYOUT_SPECS = /radio-(layout-stability|poc-visual)\.spec\.ts$/;
// Specs that change the shared e2e DB (login, saves, uploads): one at a time, after the rest.
const ADMIN_SPECS = /(^|\/)admin(-[a-z-]+)?\.spec\.ts$/;

export default defineConfig({
  testDir: "./tests/e2e",
  // Radio and layout specs only read (most mock the API) and run in parallel; the admin specs
  // change the shared DB, so their project is limited to one worker and starts after the others.
  fullyParallel: false,
  workers: process.env.CI ? 3 : 4,
  retries: process.env.CI ? 1 : 0,
  // Echte Tests brauchen unter 2 s; ein Haenger soll schnell scheitern statt 30 s zu warten.
  timeout: 15_000,
  // POC baselines live next to the spec data: toHaveScreenshot("<name>.png") -> tests/e2e/__poc__/<name>.png
  snapshotPathTemplate: "{testDir}/__poc__/{arg}{ext}",
  globalSetup: "./tests/e2e/helpers/global-setup.ts",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "radio",
      testIgnore: [LAYOUT_SPECS, ADMIN_SPECS],
      fullyParallel: true,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Runs after radio and layout (--no-deps in CI, where each project has its own job and DB).
      name: "admin",
      testMatch: ADMIN_SPECS,
      workers: 1,
      dependencies: ["radio", "chromium-scrollbars"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Headless Chromium hides scrollbars by default; the layout specs must see
      // real (classic) scrollbars to detect a width jump. Kept separate so the
      // existing specs (and their CLS budget) behave as before.
      name: "chromium-scrollbars",
      testMatch: LAYOUT_SPECS,
      // The layout specs mock the CV API and do not touch the shared DB, so their tests may
      // spread over several workers (CI runs this project in its own job with --workers).
      fullyParallel: true,
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
      },
    },
  ],
  webServer: [
    {
      // Django backend on a dedicated sqlite + port
      command: "cd ../backend && uv run python manage.py runserver 0.0.0.0:8001 --noreload",
      url: `http://localhost:${BACKEND_PORT}/api/health/`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        DATABASE_URL: "sqlite:///db.e2e.sqlite3",
        DJANGO_SETTINGS_MODULE: "config.settings.dev",
        DEBUG: "True",
        SECRET_KEY: "e2e-not-secret",
        ALLOWED_HOSTS: "localhost,127.0.0.1",
        CORS_ALLOWED_ORIGINS: `http://localhost:${FRONTEND_PORT}`,
        // e2e fires many requests from one IP; raise the throttle (honoured in DEBUG only)
        THROTTLE_ANON_RATE: "100000/hour",
        THROTTLE_USER_RATE: "100000/hour",
        THROTTLE_LOGIN_RATE: "1000/min",
      },
    },
    {
      // Vite dev server proxied to the e2e backend
      command: `npm run dev -- --port ${FRONTEND_PORT}`,
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        VITE_DEV_PROXY_TARGET: `http://localhost:${BACKEND_PORT}`,
      },
    },
  ],
});
