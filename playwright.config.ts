import { defineConfig, devices } from "@playwright/test";
import { selectsProject } from "./tests/edge/projects.mjs";

// its own port, so a running `npm run serve` (the real build, on 4173) is never taken for the test build
const PORT = 4174;
// the same build behind Pages' local runtime, for the `edge` project
const EDGE_PORT = 4175;
// matched against the absolute path, so anchored to the file name
const EDGE_SPECS = /(^|[\\/])edge-[^\\/]*\.spec\.ts$/;

// The tests run against the built site: `npm run build:test` builds it with the fixture rounds into dist-test/
// (the corpus sections from the zorzo-api checkout at ZORZO_API_DIR), and tools/serve.py serves it. The tests answer
// /data/ requests with the fixture published by the real ingest (tests/fixtures/data) and /api/ requests with
// recorded streams, so no backend runs. The `edge` project's tests (edge-*.spec.ts) run against the same build in
// `wrangler pages dev` with this repository's functions/ (tests/edge/serve.mjs), with nothing intercepted.
// The servers start in order, so the edge runtime serves the build the first one made; the edge runtime starts only
// when the run can reach the `edge` project (not for `--project=chromium`).
const chromium = { ...devices["Desktop Chrome"], launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } };
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { trace: "retain-on-failure" },
  webServer: [
    {
      command: `npm run build:test && python3 tools/serve.py ${PORT} --root dist-test`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    ...(selectsProject(process.argv, "edge") ? [{
      command: `node tests/edge/serve.mjs ${EDGE_PORT}`,
      url: `http://127.0.0.1:${EDGE_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
      // the runtime runs in its own process group, so serve.mjs stops it on SIGTERM; a kill would leave it running
      gracefulShutdown: { signal: "SIGTERM" as const, timeout: 10_000 },
    }] : []),
  ],
  // software WebGL (SwiftShader), so the brain runs in headless CI too and the tests cover it
  projects: [
    { name: "chromium", testIgnore: EDGE_SPECS, use: { ...chromium, baseURL: `http://127.0.0.1:${PORT}` } },
    { name: "edge", testMatch: EDGE_SPECS, use: { ...chromium, baseURL: `http://127.0.0.1:${EDGE_PORT}` } },
  ],
});
