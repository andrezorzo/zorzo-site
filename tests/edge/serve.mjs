// Serves the fixture build behind Pages' local runtime on a fixed port, for Playwright's `edge` project
// (playwright.config.ts): node tests/edge/serve.mjs PORT. Stops the runtime on SIGINT or SIGTERM.

import { startEdge } from "./runtime.mjs";

const port = Number(process.argv[2]);
if (!Number.isInteger(port)) throw new Error("usage: node tests/edge/serve.mjs PORT");
const edge = await startEdge({ port });
console.log(`edge runtime on ${edge.url}`);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await edge.stop();
    process.exit(0);
  });
}
