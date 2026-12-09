import { defineConfig, devices } from "@playwright/test";

// The tests run against the built site: `npm run build:test` builds it with the fixture rounds into dist-test/
// (the corpus sections from the zorzo-api checkout at ZORZO_API_DIR), and tools/serve.py serves it. The tests answer
// /data/ requests with the fixture published by the real ingest (tests/fixtures/data) and /api/ requests with
// recorded streams, so no backend runs.
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://127.0.0.1:4173", trace: "retain-on-failure" },
  webServer: {
    command: "npm run build:test && python3 tools/serve.py 4173 --root dist-test",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  // software WebGL (SwiftShader), so the brain runs in headless CI too and the tests cover it
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } } }],
});
