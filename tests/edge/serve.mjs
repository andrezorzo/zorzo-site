// Serves the fixture build behind Pages' local runtime on a fixed port, for Playwright's `edge` project
// (playwright.config.ts): node tests/edge/serve.mjs PORT. Stops the runtime on SIGINT or SIGTERM. The data bucket is
// a local copy of demo-data/ in a temporary folder (tests/edge/r2.mjs), so /data/* answers as in production.

import { cleanUp, tempDir } from "../build/helpers.mjs";
import { seedDemoData } from "./r2.mjs";
import { startEdge } from "./runtime.mjs";

const port = Number(process.argv[2]);
if (!Number.isInteger(port)) throw new Error("usage: node tests/edge/serve.mjs PORT");
// registered before the runtime starts: a signal while it starts exits, and runtime.mjs's exit backstop ends it.
// A second signal (a repeated Ctrl-C) exits at once, and the backstop kills the runtime.
let edge;
let signalled = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    if (signalled) process.exit(1);
    signalled = true;
    await edge?.stop();
    process.exit(0);
  });
}
const persist = tempDir("r2");
// on any exit, a signal's or a failed start's included; only this folder, since the runtime's backstop owns its own
process.on("exit", () => cleanUp(persist));
await seedDemoData(persist);
edge = await startEdge({ port, args: ["--persist-to", persist] });
console.log(`edge runtime on ${edge.url}`);
