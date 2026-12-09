import { defineConfig, devices } from "@playwright/test";

// its own port, so a running `npm run serve` (the real build, on 4173) is never taken for the test build
const PORT = 4174;

// The tests run against the built site: `npm run build:test` builds it with the fixture rounds into dist-test/
// (the corpus sections from the zorzo-api checkout at ZORZO_API_DIR), and tools/serve.py serves it. The tests answer
// /data/ requests with the fixture published by the real ingest (tests/fixtures/data) and /api/ requests with
// recorded streams, so no backend runs.
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: `npm run build:test && python3 tools/serve.py ${PORT} --root dist-test`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  // software WebGL (SwiftShader), so the brain runs in headless CI too and the tests cover it
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } } }],
});
