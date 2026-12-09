// Serves the fixture build behind Pages' local runtime on a fixed port, for Playwright's `edge` project
// (playwright.config.ts): node tests/edge/serve.mjs PORT. Stops the runtime on SIGINT or SIGTERM.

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
edge = await startEdge({ port });
console.log(`edge runtime on ${edge.url}`);
