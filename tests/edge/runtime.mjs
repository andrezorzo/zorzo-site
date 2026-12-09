// The edge tests' seam (zorzo-api F05-T02 plan, "The test seam"; docs/lld.md, "Edge function"): Pages' local
// runtime, `wrangler pages dev`, serving a built site with this repository's functions/, edge/ and wrangler.toml.
//
// The runtime runs in a temporary copy of the project, so a probe can be added without a test hook in production
// code: functions/_middleware.js sets `X-Test-Function: 1` on every answer that passed through Function code, then
// chains the real middleware, if the repository has one (it exports `onRequest`). A path that _routes.json leaves
// to the static files never runs it, so the header tells "no Function code ran" from "a Function passed through".

import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PROBE_HEADER = "X-Test-Function";
const PROJECT_PARTS = ["functions", "edge", "wrangler.toml"];
const REAL_FUNCTIONS = "real-functions";   // the probe's copy of functions/, beside it so relative imports resolve
const START_TIMEOUT_MS = 60_000;
const POLL_MS = 200;

const probeSource = (chained) => `// added by tests/edge/runtime.mjs: marks every answer that ran Function code
${chained ? `import { onRequest as real } from "../${REAL_FUNCTIONS}/_middleware.js";\n` : ""}
async function probe(context) {
  const answer = await context.next();
  const headers = new Headers(answer.headers);
  headers.set("${PROBE_HEADER}", "1");
  return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers });
}
export const onRequest = [probe${chained ? ", ...[].concat(real)" : ""}];
`;

/** A port nobody listens on at 127.0.0.1 right now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** The temporary project: the repository's edge files, the probe, and `dist` linked to the built site. */
function makeProject(site) {
  // inside the repository (git-ignored), so an import of an npm package from edge/ resolves to its node_modules
  const parent = path.join(ROOT, ".test-tmp");
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, "edge-"));
  for (const part of PROJECT_PARTS) {
    if (existsSync(path.join(ROOT, part))) cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  }
  const functions = path.join(dir, "functions");
  mkdirSync(functions, { recursive: true });
  const middleware = path.join(functions, "_middleware.js");
  const chained = existsSync(middleware);
  if (chained) {
    cpSync(functions, path.join(dir, REAL_FUNCTIONS), { recursive: true });
    rmSync(middleware);
  }
  writeFileSync(middleware, probeSource(chained));
  symlinkSync(path.resolve(ROOT, site), path.join(dir, "dist"), "dir");
  return dir;
}

/**
 * Starts `wrangler pages dev` on the built site at `site` (relative to the repository), with `args` passed on to
 * it, on `port` (a free one by default). Resolves to `{ url, stop }` once the runtime answers.
 */
export async function startEdge({ site = "dist-test", args = [], port } = {}) {
  if (!existsSync(path.resolve(ROOT, site))) throw new Error(`${site}/ is missing: run npm run build:test first`);
  const dir = makeProject(site);
  const listen = port ?? (await freePort());
  const inspector = await freePort();
  const url = `http://127.0.0.1:${listen}`;
  const child = spawn(
    path.join(ROOT, "node_modules", ".bin", "wrangler"),
    // no directory: the runtime reads pages_build_output_dir from wrangler.toml, as production does
    ["pages", "dev", "--ip", "127.0.0.1", "--port", String(listen), "--inspector-port", String(inspector),
      "--show-interactive-dev-session=false", ...args],
    {
      cwd: dir,
      detached: true,   // its own process group, so stop() also ends workerd
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const exited = new Promise((resolve) => child.once("exit", resolve));

  let stopped = false;
  const stop = async () => {
    if (!stopped) {
      stopped = true;
      if (child.exitCode === null && child.signalCode === null) {
        try { process.kill(-child.pid, "SIGTERM"); } catch { /* already gone */ }
        await exited;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  };

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (true) {
    if (child.exitCode !== null || child.signalCode !== null) {
      await stop();
      throw new Error(`wrangler pages dev exited before answering:\n${output}`);
    }
    try {
      await fetch(`${url}/`, { redirect: "manual" });
      return { url, stop };
    } catch { /* not listening yet */ }
    if (Date.now() > deadline) {
      await stop();
      throw new Error(`wrangler pages dev did not answer within ${START_TIMEOUT_MS} ms:\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
