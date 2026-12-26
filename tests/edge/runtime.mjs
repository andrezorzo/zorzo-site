// The edge tests' seam (zorzo-api F05-T02 plan, "The test seam"; docs/lld.md, "Edge function"): Pages' local
// runtime, `wrangler pages dev`, serving a built site with this repository's functions/, edge/ and wrangler.toml.
//
// The runtime runs in a temporary copy of the project, so a probe can be added without a test hook in production
// code: functions/_middleware.js sets `X-Test-Function: 1` on every answer that passed through Function code, then
// chains the real middleware, if the repository has one (it exports `onRequest`). A path that _routes.json leaves
// to the static files never runs it, so the header tells "no Function code ran" from "a Function passed through".

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, existsSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { cleanUp, freePort, REMOVE_RETRIES, REMOVE_RETRY_MS, ROOT, tempDir } from "../build/helpers.mjs";

export const PROBE_HEADER = "X-Test-Function";
/** The repository's wrangler, and the environment every edge test runs it with: no metrics, plain output. */
export const WRANGLER = path.join(ROOT, "node_modules", ".bin", "wrangler");
// plain output, so the ready line can be read (Playwright starts its web servers with FORCE_COLOR=1)
export const WRANGLER_ENV = { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1", FORCE_COLOR: "0" };
const PROJECT_PARTS = ["functions", "edge", "wrangler.toml"];
const REAL_FUNCTIONS = "real-functions";   // the probe's copy of functions/, beside it so relative imports resolve
const START_TIMEOUT_MS = 60_000;
const POLL_MS = 200;
// after SIGTERM, how long the runtime has before SIGKILL: well inside Playwright's gracefulShutdown timeout (10 s),
// so serve.mjs is never killed before it kills the runtime
const STOP_TIMEOUT_MS = 5_000;
// one readiness request may wait this long: a port that accepts and never answers must not hold the loop past
// START_TIMEOUT_MS
const READY_FETCH_TIMEOUT_MS = 2_000;
// run by the watchdog (see startEdge): when its stdin closes, which is when this process dies, it ends the runtime's
// group (unless told it is retired) and removes the project folder
const WATCHDOG_SOURCE = `
const { rmSync } = require("node:fs");
const [group, dir] = [Number(process.argv[1]), process.argv[2]];
let retired = false;   // the runtime says its group ended: the id may be someone else's, only the folder is left
process.stdin.on("data", (chunk) => { if (String(chunk).includes("retired")) retired = true; });
process.stdin.on("close", () => {
  if (!retired) try { process.kill(-group, "SIGKILL"); } catch { /* already gone */ }
  rmSync(dir, { recursive: true, force: true, maxRetries: ${REMOVE_RETRIES}, retryDelay: ${REMOVE_RETRY_MS} });
  process.exit(0);
});
process.stdin.resume();
`;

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
  const dir = tempDir("edge", { inRepo: true });
  try {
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
  } catch (error) {
    cleanUp(dir);   // a missing part makes cpSync throw after the folder exists
    throw error;
  }
}

/**
 * Starts `wrangler pages dev` on the built site at `site` (relative to the repository), with `args` passed on to
 * it, on `port` (a free one by default). Resolves to `{ url, stop }` once the runtime answers.
 */
export async function startEdge({ site = "dist-test", args = [], port } = {}) {
  if (!existsSync(path.resolve(ROOT, site))) throw new Error(`${site}/ is missing: run npm run build:test first`);
  const dir = makeProject(site);
  // the exit backstop exists from here on, so a signal or an error before the runtime spawns still removes the
  // folder, and a process that exits without stop() (a crash, process.exit) takes the runtime with it
  let child;
  let watchdog;
  let poll;   // watches the group after wrangler exits with workerd still in it
  let gone = false;   // the runtime's group ended: its id may belong to someone else by now
  // the signal goes to the whole group (wrangler and its workerd), which may outlive wrangler itself
  // never once `gone`: the id may be someone else's. A group that no longer exists (ESRCH) or is not ours to
  // signal (EPERM) counts as gone, and nothing is thrown, since this also runs in event listeners.
  const signalGroup = (signal) => {
    if (!child || gone) return false;
    try {
      process.kill(-child.pid, signal);
      return true;
    } catch (error) {
      if (error.code === "ESRCH" || error.code === "EPERM") return false;
      throw error;
    }
  };
  const backstop = () => {
    if (!gone) try { signalGroup("SIGKILL"); } catch { /* exiting anyway */ }
    watchdog?.kill();
    cleanUp(dir);
  };
  process.on("exit", backstop);

  const listen = port ?? (await freePort());
  const inspector = await freePort();
  const url = `http://127.0.0.1:${listen}`;
  child = spawn(
    WRANGLER,
    // no directory: the runtime reads pages_build_output_dir from wrangler.toml, as production does
    ["pages", "dev", "--ip", "127.0.0.1", "--port", String(listen), "--inspector-port", String(inspector),
      "--show-interactive-dev-session=false", ...args],
    {
      cwd: dir,
      detached: true,   // its own process group, so stop() also ends workerd
      env: WRANGLER_ENV,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  // The runtime's group is not this process's: if this one is SIGKILLed (Playwright's forced exit), the backstop
  // never runs and wrangler would keep its port. The watchdog is in a group of its own too; its stdin is a pipe from
  // here, which closes when this process dies, and then it ends the runtime's group.
  watchdog = spawn(process.execPath, ["-e", WATCHDOG_SOURCE, String(child.pid), dir], { detached: true, stdio: ["pipe", "ignore", "ignore"] });
  watchdog.unref();
  watchdog.stdin.unref();
  watchdog.stdin.on("error", () => { /* the watchdog is gone */ });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const isRunning = () => child.exitCode === null && child.signalCode === null;
  // wrangler ending with nothing of its group left: the group's id is free for others, so the backstop leaves it be
  const retire = () => {
    clearInterval(poll);
    gone = true;
    // it would kill a group id that may be someone else's by now; it still removes the folder if this process dies
    watchdog.stdin.write("retired\n");
  };
  child.on("exit", () => {
    if (!signalGroup(0)) return retire();
    // workerd outlives wrangler: the group is retired when the last of it ends
    poll = setInterval(() => { if (!signalGroup(0)) retire(); }, POLL_MS);
    poll.unref();
  });

  let stopping;
  const stop = () => {
    stopping ??= (async () => {
      try {
        signalGroup("SIGTERM");
        const deadline = Date.now() + STOP_TIMEOUT_MS;
        while (signalGroup(0) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (signalGroup(0)) signalGroup("SIGKILL");
        gone = true;
      } finally {   // whatever went wrong, the watchdog and the folder go, and the backstop is detached
        clearInterval(poll);
        watchdog.kill();
        process.off("exit", backstop);
        cleanUp(dir);
      }
    })();
    return stopping;
  };

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (true) {
    if (!isRunning()) {
      await stop();
      throw new Error(`wrangler pages dev exited before answering:\n${output}`);
    }
    // ready once wrangler says it listens on this port and the port answers while it still runs: a stale server
    // on the port makes wrangler fail, never pass for this one
    if (stripVTControlCharacters(output).includes(`Ready on ${url}`)) {
      try {
        await fetch(`${url}/`, { redirect: "manual", signal: AbortSignal.timeout(READY_FETCH_TIMEOUT_MS) });
        if (isRunning()) return { url, stop };
      } catch { /* not listening yet */ }
    }
    if (Date.now() > deadline) {
      await stop();
      throw new Error(`wrangler pages dev did not answer within ${START_TIMEOUT_MS} ms:\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** The body of zorzo-api LLD section 3 "Errors", as the edge function writes it: `trace_id` is always null. */
export const errorBody = (code, message) => ({ error: { code, message, trace_id: null } });

/**
 * The answer is `status` with the "Errors" `body`, as JSON, never cached; with `probe`, it also ran Function code
 * (the probe header, which only an answer through the runtime has).
 */
export async function assertError(response, status, body, label, { probe = false } = {}) {
  assert.equal(response.status, status, label);
  if (probe) assert.equal(response.headers.get(PROBE_HEADER), "1", `${label} ran Function code`);
  assert.equal(response.headers.get("content-type"), "application/json", label);
  assert.equal(response.headers.get("cache-control"), "no-store", label);
  assert.deepEqual(await response.json(), body, label);
}
