// A fake backend for the edge tests (zorzo-api F05-T03, AC3): an HTTP server on 127.0.0.1 that stands where the
// Tunnel's hostname is in production (`BACKEND_ORIGIN`). It records each request it receives, whole, and answers
// with whatever the test scripts in `answer`, a streamed answer included.

import { createServer } from "node:http";

/** The default answer: 200 with a small JSON body. */
export const OK = (request, response) => {
  response.writeHead(200, { "Content-Type": "application/json", "X-Upstream": "1" });
  response.end(JSON.stringify({ ok: true }));
};

/**
 * Starts the fake on a free port. Resolves to `{ url, requests, answer, stop }`:
 * - `requests`: every request received, in order, as `{ method, url, headers, body }` (`url` is the path and query
 *   as sent, `headers` Node's lower-cased object, `body` a Buffer);
 * - `answer(request, response)`: the handler for the next requests, given the recorded request and Node's
 *   `ServerResponse`; assign another to script the answer, `OK` by default;
 * - `stop()`: closes the server and every open connection.
 */
export async function startUpstream() {
  const upstream = { requests: [], answer: OK };
  const server = createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", async () => {
      const recorded = { method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks) };
      upstream.requests.push(recorded);
      try {
        await upstream.answer(recorded, response);
      } catch {
        response.destroy();   // a script that fails, or a client that left mid-stream
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  upstream.url = `http://127.0.0.1:${server.address().port}`;
  upstream.stop = () => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
  return upstream;
}
