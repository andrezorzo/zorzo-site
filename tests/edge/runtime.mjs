// The edge tests' seam (zorzo-api F05-T02 plan, "The test seam"; docs/lld.md, "Edge function"): Pages' local
// runtime, `wrangler pages dev`, serving a built site with this repository's functions/, edge/ and wrangler.toml.
//
// The runtime runs in a temporary copy of the project, so a probe can be added without a test hook in production
// code: functions/_middleware.js sets `X-Test-Function: 1` on every answer that passed through Function code, then
// chains the real middleware, if the repository has one (it exports `onRequest`). A path that _routes.json leaves
// to the static files never runs it, so the header tells "no Function code ran" from "a Function passed through".

import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { freePort, ROOT } from "../build/helpers.mjs";

export const PROBE_HEADER = "X-Test-Function";
const PROJECT_PARTS = ["functions", "edge", "wrangler.toml"];
const REAL_FUNCTIONS = "real-functions";   // the probe's copy of functions/, beside it so relative imports resolve
const START_TIMEOUT_MS = 60_000;
const POLL_MS = 200;
// after SIGTERM, how long the runtime has before SIGKILL: well inside Playwright's gracefulShutdown timeout (10 s),
// so serve.mjs is never killed before it kills the runtime
const STOP_TIMEOUT_MS = 5_000;
const ANSI = /\x1b\[[0-9;]*m/g;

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

/** The temporary project: the repository's edge files, the probe, and `dist` linked to the built site. */
function makeProject(site) {
  // inside the repository (git-ignored), so an import of an npm package from edge/ resolves to its node_modules
  const parent = path.join(ROOT, ".test-tmp");
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, "edge-"));
  for (const part of PROJECT_PARTS) cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  // wrangler keeps its .wrangler/ folder (bundles, tmp) at the nearest package.json up from where it runs: this one
  // keeps it in the temporary project instead of the repository's root
  writeFileSync(path.join(dir, "package.json"), '{ "private": true }\n');
  const functions = path.join(dir, "functions");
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
      // plain output, so the ready line can be read (Playwright starts its web servers with FORCE_COLOR=1)
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1", FORCE_COLOR: "0" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const running = () => child.exitCode === null && child.signalCode === null;

  // the signal goes to the whole group (wrangler and its workerd), which may outlive wrangler itself
  const signalGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
      return true;
    } catch (error) {
      if (error.code === "ESRCH") return false;   // the group is gone
      throw error;
    }
  };
  // if this process exits without stop() (a crash, process.exit), the runtime still goes with it
  let gone = false;   // stop() saw the group end: its id may belong to someone else by now
  const backstop = () => {
    if (!gone) try { signalGroup("SIGKILL"); } catch { /* exiting anyway */ }
    rmSync(dir, { recursive: true, force: true });
  };
  process.on("exit", backstop);

  let stopping;
  const stop = () => {
    stopping ??= (async () => {
      signalGroup("SIGTERM");
      const deadline = Date.now() + STOP_TIMEOUT_MS;
      while (signalGroup(0) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (signalGroup(0)) signalGroup("SIGKILL");
      gone = true;
      process.off("exit", backstop);
      rmSync(dir, { recursive: true, force: true });
    })();
    return stopping;
  };

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (true) {
    if (!running()) {
      await stop();
      throw new Error(`wrangler pages dev exited before answering:\n${output}`);
    }
    // ready once wrangler says it listens on this port and the port answers while it still runs: a stale server
    // on the port makes wrangler fail, never pass for this one
    if (output.replace(ANSI, "").includes(`Ready on ${url}`)) {
      try {
        await fetch(`${url}/`, { redirect: "manual" });
        if (running()) return { url, stop };
      } catch { /* not listening yet */ }
    }
    if (Date.now() > deadline) {
      await stop();
      throw new Error(`wrangler pages dev did not answer within ${START_TIMEOUT_MS} ms:\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
