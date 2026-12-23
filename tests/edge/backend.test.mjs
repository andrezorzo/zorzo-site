// AC3 of zorzo-api F05-T03: the edge function's backend routes (edge/backend.js) in Pages' local runtime, with the
// fixture build, bound to a fake upstream on 127.0.0.1 (tests/edge/upstream.mjs) in place of the Tunnel's hostname.
// What the function forwards and answers is zorzo-api's docs/lld.md, section 3 "Security" ("Edge access"); how it is
// built, this repository's docs/lld.md, "Edge function".

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { freePort } from "../build/helpers.mjs";
import { startEdge } from "./runtime.mjs";
import { OK, startUpstream } from "./upstream.mjs";

const ACCESS_ID = "test-access-id.access";
const ACCESS_SECRET = "test-access-secret";
const TRACE = "5d1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f";
// a stream the edge held back whole would never show its first event: the test fails instead of hanging
const STREAM_TIMEOUT_MS = 30_000;
const MAX_BODY_BYTES = 8192;   // edge/backend.js's cap (zorzo-api LLD "Values and configuration")
const UNWIRED = { error: { code: "unavailable", message: "The backend is not connected yet.", trace_id: null } };

/** `--binding` args for startEdge: each wins over the same name in wrangler.toml's [vars]. */
const bindings = (vars) => Object.entries(vars).flatMap(([name, value]) => ["--binding", `${name}=${value}`]);
const SECRETS = { ACCESS_CLIENT_ID: ACCESS_ID, ACCESS_CLIENT_SECRET: ACCESS_SECRET };

let upstream;
let edge;
before(async () => {
  upstream = await startUpstream();
  edge = await startEdge({ args: bindings({ SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: upstream.url, ...SECRETS }) });
});
after(async () => {
  await edge?.stop();
  await upstream?.stop();
});

/** Forgets what the upstream received and puts back its default answer. */
function reset(answer = OK) {
  upstream.requests.length = 0;
  upstream.answer = answer;
}

const send = (urlPath, init = {}) => fetch(`${edge.url}${urlPath}`, { redirect: "manual", ...init });

test("forwards the backend routes with the Access token and the visitor's address only", async () => {
  const visitor = {
    Accept: "text/event-stream",
    "Accept-Language": "pt-BR,pt;q=0.9",
    "CF-Connecting-IP": "203.0.113.7",
    "Visitor-IP": "198.51.100.1",
    Cookie: "session=abc",
    Authorization: "Bearer stolen",
    "X-Other": "dropped",
  };
  const question = JSON.stringify({ question: "Which cloud services does he use?", turnstile_token: "t" });
  const cases = [
    ["POST", "/api/v1/ask?x=1&y=2", { ...visitor, "Content-Type": "application/json" }, question],
    ["GET", "/api/healthz", visitor, undefined],
    ["GET", `/dash/t/${TRACE}?lang=pt`, visitor, undefined],
  ];
  for (const [method, urlPath, headers, body] of cases) {
    const label = `${method} ${urlPath}`;
    reset((request, response) => {
      response.writeHead(201, { "Content-Type": "text/plain; charset=utf-8", "X-Upstream": "1" });
      response.end(`answer to ${request.url}`);
    });
    const response = await send(urlPath, { method, headers, body });

    assert.equal(upstream.requests.length, 1, label);
    const [received] = upstream.requests;
    assert.equal(received.method, method, label);
    assert.equal(received.url, urlPath, label);
    assert.equal(received.body.toString(), body ?? "", label);
    assert.equal(received.headers["cf-access-client-id"], ACCESS_ID, label);
    assert.equal(received.headers["cf-access-client-secret"], ACCESS_SECRET, label);
    assert.equal(received.headers["visitor-ip"], "203.0.113.7", label);
    assert.equal(received.headers.accept, "text/event-stream", label);
    assert.equal(received.headers["accept-language"], "pt-BR,pt;q=0.9", label);
    assert.equal(received.headers["content-type"], headers["Content-Type"], label);
    for (const name of ["cookie", "authorization", "cf-connecting-ip", "x-other"]) {
      assert.equal(received.headers[name], undefined, `${label} forwarded ${name}`);
    }

    assert.equal(response.status, 201, label);
    assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8", label);
    assert.equal(response.headers.get("x-upstream"), "1", label);
    assert.equal(await response.text(), `answer to ${urlPath}`, label);
  }
});

test("passes a streamed answer through event by event", { timeout: STREAM_TIMEOUT_MS }, async () => {
  const QUIET_MS = 3_000;   // a gap with nothing written, not even a ping
  let readFirst;
  const firstRead = new Promise((resolve) => { readFirst = resolve; });
  reset(async (request, response) => {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    response.write('event: step\ndata: {"n": 1}\n\n');
    await firstRead;   // the next event exists only once the client has read the first
    response.write('event: step\ndata: {"n": 2}\n\n');
    await new Promise((resolve) => setTimeout(resolve, QUIET_MS));
    response.end('event: done\ndata: {"n": 3}\n\n');
  });
  const response = await send("/api/v1/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/event-stream");

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  /** Reads until `text` has arrived whole, and returns what was read. */
  let buffer = "";
  async function readUntil(text) {
    while (!buffer.includes(text)) {
      const { value, done } = await reader.read();
      assert.ok(!done, `the stream ended before ${JSON.stringify(text)}`);
      buffer += value;
    }
  }
  await readUntil('data: {"n": 1}\n\n');   // would hang if the edge waited for the whole body
  readFirst();
  await readUntil('data: {"n": 2}\n\n');
  const quietStart = Date.now();
  await readUntil('data: {"n": 3}\n\n');
  assert.ok(Date.now() - quietStart >= QUIET_MS - 500, "the last event came after the quiet gap");
  assert.deepEqual(await reader.read(), { value: undefined, done: true });
});

test("refuses a body over MAX_BODY_BYTES without forwarding it", async () => {
  const over = "x".repeat(MAX_BODY_BYTES + 1);
  /** The body as a stream, so fetch sends it chunked, without Content-Length. */
  const chunked = (text) => ({
    body: new ReadableStream({
      start(controller) {
        const bytes = new TextEncoder().encode(text);
        for (let at = 0; at < bytes.length; at += 1000) controller.enqueue(bytes.slice(at, at + 1000));
        controller.close();
      },
    }),
    duplex: "half",
  });
  const tooLarge = [
    ["with Content-Length", { body: over }],
    ["chunked without it", chunked(over)],
  ];
  for (const [label, init] of tooLarge) {
    reset();
    const response = await send("/api/v1/ask", { method: "POST", headers: { "Content-Type": "application/json" }, ...init });
    assert.equal(response.status, 422, label);
    assert.equal(response.headers.get("content-type"), "application/json", label);
    assert.equal(response.headers.get("cache-control"), "no-store", label);
    assert.deepEqual(await response.json(), {
      error: { code: "invalid_input", message: "The request body is too large.", trace_id: null },
    }, label);
    assert.equal(upstream.requests.length, 0, `${label}: the upstream received it`);
  }

  const atCap = "y".repeat(MAX_BODY_BYTES);
  for (const [label, init] of [["with Content-Length", { body: atCap }], ["chunked without it", chunked(atCap)]]) {
    reset();
    const response = await send("/api/v1/ask", { method: "POST", headers: { "Content-Type": "application/json" }, ...init });
    assert.equal(response.status, 200, `${label}, at the cap`);
    assert.equal(upstream.requests.length, 1, `${label}, at the cap`);
    assert.equal(upstream.requests[0].body.toString(), atCap, `${label}, at the cap`);
  }
});

/** An upstream that answers every request with a dashboard page cached for `maxAge` seconds, naming its URL. */
const dashPage = (maxAge) => (request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}` });
  response.end(`<p>${request.url}</p>`);
};

test("caches a dashboard page by path, lang and window for its max-age", async () => {
  const MAX_AGE_S = 2;
  reset(dashPage(MAX_AGE_S));
  const reached = () => upstream.requests.map((request) => request.url);

  const first = await send("/dash/?lang=pt&window=7");
  assert.equal(first.status, 200);
  assert.equal(await first.text(), "<p>/dash/?lang=pt&window=7</p>");
  const again = await send("/dash/?lang=pt&window=7");
  assert.equal(await again.text(), "<p>/dash/?lang=pt&window=7</p>");
  assert.deepEqual(reached(), ["/dash/?lang=pt&window=7"], "a second request within max-age reached the upstream");

  // only lang, then window, are kept: a reordered query with another parameter shares the entry
  const reordered = await send("/dash/?window=7&lang=pt&x=1");
  assert.equal(await reordered.text(), "<p>/dash/?lang=pt&window=7</p>");
  assert.deepEqual(reached(), ["/dash/?lang=pt&window=7"], "the reordered query missed the entry");

  // a different path, lang or window is another entry, and what reaches the upstream is reduced the same way
  for (const urlPath of [`/dash/t/${TRACE}?lang=pt&window=7`, "/dash/?lang=en&window=7", "/dash/?window=30&lang=pt&x=1"]) {
    await (await send(urlPath)).text();
  }
  assert.deepEqual(reached(), [
    "/dash/?lang=pt&window=7",
    `/dash/t/${TRACE}?lang=pt&window=7`,
    "/dash/?lang=en&window=7",
    "/dash/?lang=pt&window=30",
  ]);

  // after max-age the entry is stale, and the upstream is asked again
  await new Promise((resolve) => setTimeout(resolve, MAX_AGE_S * 1000 + 1000));
  await (await send("/dash/?lang=pt&window=7")).text();
  assert.equal(reached().at(-1), "/dash/?lang=pt&window=7");
  assert.equal(reached().length, 5, "the stale entry was served");
});

test("never caches an answer without a public max-age, a POST or an API answer", async () => {
  /** Sends `count` requests and returns how many reached the upstream. */
  async function reaching(urlPath, init = {}, count = 2) {
    upstream.requests.length = 0;
    for (let i = 0; i < count; i++) await (await send(urlPath, init)).text();
    return upstream.requests.length;
  }
  const answers = {
    "the plain-text 404": (request, response) => {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
    },
    "max-age without public": (request, response) => {
      response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "max-age=300" });
      response.end("<p>private</p>");
    },
    "public with max-age=0": (request, response) => {
      response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "public, max-age=0" });
      response.end("<p>stale</p>");
    },
    "a public max-age with Set-Cookie": (request, response) => {
      response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "public, max-age=300", "Set-Cookie": "csrftoken=x" });
      response.end("<p>cookie</p>");
    },
  };
  for (const [label, answer] of Object.entries(answers)) {
    upstream.answer = answer;
    assert.equal(await reaching(`/dash/t/${TRACE}?lang=en&window=1`), 2, label);
  }

  upstream.answer = dashPage(300);
  assert.equal(await reaching("/dash/?lang=en&window=90", { method: "POST", body: "" }), 2, "a POST");
  assert.equal(await reaching("/api/healthz"), 2, "an API answer");
  assert.equal(await reaching("/api/v1/ask", { method: "POST", body: "{}" }), 2, "an API POST");
});

/** Starts another runtime with `vars` bound, runs `check` with its send, and stops it. */
async function withEdge(vars, check) {
  const other = await startEdge({ args: bindings(vars) });
  try {
    await check((urlPath, init = {}) => fetch(`${other.url}${urlPath}`, { redirect: "manual", ...init }));
  } finally {
    await other.stop();
  }
}

test("answers 503 on another host or without the Access secrets", async () => {
  const requests = [
    ["/api/healthz"],
    ["/api/v1/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }],
    ["/dash/?lang=pt&window=7"],
    [`/dash/t/${TRACE}?lang=pt`],
  ];
  const setups = {
    // SITE_HOST stays the file's zorzo.dev.br, and the tests' host is 127.0.0.1
    "another host": { BACKEND_ORIGIN: upstream.url, ...SECRETS },
    "no Access secrets": { SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: upstream.url },
    "an empty Access secret": { SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: upstream.url, ACCESS_CLIENT_ID: ACCESS_ID, ACCESS_CLIENT_SECRET: "" },
  };
  for (const [setup, vars] of Object.entries(setups)) {
    reset();
    await withEdge(vars, async (sendTo) => {
      for (const [urlPath, init] of requests) {
        const label = `${setup}: ${init?.method ?? "GET"} ${urlPath}`;
        const response = await sendTo(urlPath, init);
        assert.equal(response.status, 503, label);
        assert.equal(response.headers.get("content-type"), "application/json", label);
        assert.equal(response.headers.get("cache-control"), "no-store", label);
        assert.deepEqual(await response.json(), UNWIRED, label);
      }
    });
    assert.equal(upstream.requests.length, 0, `${setup}: the upstream received a request`);
  }
});

test("answers 502 when the Tunnel can't be reached and passes Cloudflare's errors through", async () => {
  const closed = await freePort();   // nothing listens there
  await withEdge({ SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: `http://127.0.0.1:${closed}`, ...SECRETS }, async (sendTo) => {
    for (const [urlPath, init] of [["/api/healthz"], ["/api/v1/ask", { method: "POST", body: "{}" }], ["/dash/?lang=en"]]) {
      const label = `${init?.method ?? "GET"} ${urlPath}`;
      const response = await sendTo(urlPath, init);
      assert.equal(response.status, 502, label);
      assert.equal(response.headers.get("content-type"), "application/json", label);
      assert.equal(response.headers.get("cache-control"), "no-store", label);
      assert.deepEqual(await response.json(), {
        error: { code: "unavailable", message: "The backend can't be reached.", trace_id: null },
      }, label);
    }
  });

  // Cloudflare's own errors on the Tunnel's hostname: 530 (the Tunnel has no connector), 524 (the origin timed out)
  for (const status of [530, 524]) {
    reset((request, response) => {
      response.writeHead(status, { "Content-Type": "text/html", "Cache-Control": "no-store" });
      response.end(`<p>error ${status}</p>`);
    });
    const response = await send("/api/v1/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(response.status, status);
    assert.equal(await response.text(), `<p>error ${status}</p>`);
  }
});
