// AC3 of zorzo-api F05-T03: the edge function's backend routes (edge/backend.js) in Pages' local runtime, with the
// fixture build, bound to a fake upstream on 127.0.0.1 (tests/edge/upstream.mjs) in place of the Tunnel's hostname.
// What the function forwards and answers is zorzo-api's docs/lld.md, section 3 "Security" ("Edge access"); how it is
// built, this repository's docs/lld.md, "Edge function".

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startEdge } from "./runtime.mjs";
import { OK, startUpstream } from "./upstream.mjs";

const ACCESS_ID = "test-access-id.access";
const ACCESS_SECRET = "test-access-secret";
const TRACE = "5d1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f";
// a stream the edge held back whole would never show its first event: the test fails instead of hanging
const STREAM_TIMEOUT_MS = 30_000;
const MAX_BODY_BYTES = 8192;   // edge/backend.js's cap (zorzo-api LLD "Values and configuration")
const CHUNK_BYTES = 1000;
// the function stores a page after answering (waitUntil): how long a test waits for it, and how often it looks
const CACHED_WITHIN_MS = 5_000;
const POLL_MS = 50;
const JSON_TYPE = { "Content-Type": "application/json" };
const errorBody = (code, message) => ({ error: { code, message, trace_id: null } });
const UNWIRED = errorBody("unavailable", "The backend is not connected yet.");

/** `--binding` args for startEdge: each wins over the same name in wrangler.toml's [vars]. */
const bindings = (vars) => Object.entries(vars).flatMap(([name, value]) => ["--binding", `${name}=${value}`]);
const SECRETS = { ACCESS_CLIENT_ID: ACCESS_ID, ACCESS_CLIENT_SECRET: ACCESS_SECRET };

/** A send for the runtime `runtime`: a request to its URL, redirects not followed. */
const sender = (runtime) => (urlPath, init = {}) => fetch(`${runtime.url}${urlPath}`, { redirect: "manual", ...init });

let upstream;
let edge;
let send;
before(async () => {
  upstream = await startUpstream();
  edge = await startEdge({ args: bindings({ SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: upstream.url, ...SECRETS }) });
  send = sender(edge);
});
after(async () => {
  await edge?.stop();
  await upstream?.stop();
});

/** Forgets what the upstream received and scripts its answer for the next requests. */
function reset(answer = OK) {
  upstream.requests.length = 0;
  upstream.answer = answer;
}

/** An upstream answer: `status` with `headers`, and `body` as text, or made from the request when a function. */
const reply = (status, headers, body) => (request, response) => {
  response.writeHead(status, headers);
  response.end(typeof body === "function" ? body(request) : body);
};

/** The answer is `status` with the "Errors" `body`, as JSON, never cached. */
async function assertError(response, status, body, label) {
  assert.equal(response.status, status, label);
  assert.equal(response.headers.get("content-type"), "application/json", label);
  assert.equal(response.headers.get("cache-control"), "no-store", label);
  assert.deepEqual(await response.json(), body, label);
}

/** The body as a stream, so fetch sends it chunked, without Content-Length. */
const chunked = (text) => ({
  body: new ReadableStream({
    start(controller) {
      const bytes = new TextEncoder().encode(text);
      for (let at = 0; at < bytes.length; at += CHUNK_BYTES) controller.enqueue(bytes.slice(at, at + CHUNK_BYTES));
      controller.close();
    },
  }),
  duplex: "half",
});

/** `text` as a body sent both ways, as `[label, init]`: with Content-Length, and chunked without it. */
const bothWays = (text) => [["with Content-Length", { body: text }], ["chunked without it", chunked(text)]];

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
    ["POST", "/api/v1/ask?x=1&y=2", { ...visitor, ...JSON_TYPE }, question],
    ["GET", "/api/healthz", visitor, undefined],
    ["GET", `/dash/t/${TRACE}?lang=pt`, visitor, undefined],
  ];
  for (const [method, urlPath, headers, body] of cases) {
    const label = `${method} ${urlPath}`;
    reset(reply(201, { "Content-Type": "text/plain; charset=utf-8", "X-Upstream": "1" }, (request) => `answer to ${request.url}`));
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
  const response = await send("/api/v1/ask", { method: "POST", headers: JSON_TYPE, body: "{}" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/event-stream");

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  /** Reads until `text` has arrived whole. */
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
  const tooLarge = errorBody("invalid_input", "The request body is too large.");
  for (const [label, init] of bothWays("x".repeat(MAX_BODY_BYTES + 1))) {
    reset();
    await assertError(await send("/api/v1/ask", { method: "POST", headers: JSON_TYPE, ...init }), 422, tooLarge, label);
    assert.equal(upstream.requests.length, 0, `${label}: the upstream received it`);
  }

  const atCap = "y".repeat(MAX_BODY_BYTES);
  for (const [label, init] of bothWays(atCap)) {
    reset();
    const response = await send("/api/v1/ask", { method: "POST", headers: JSON_TYPE, ...init });
    assert.equal(response.status, 200, `${label}, at the cap`);
    assert.equal(upstream.requests.length, 1, `${label}, at the cap`);
    assert.equal(upstream.requests[0].body.toString(), atCap, `${label}, at the cap`);
  }
});

/** An upstream answer: a dashboard page cached for `maxAge` seconds, naming its URL. */
const dashPage = (maxAge) => reply(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}` }, (request) => `<p>${request.url}</p>`);

/**
 * Sends `urlPath` until an answer comes from the edge cache (the upstream receives nothing), since the function
 * stores the page after it answers (`waitUntil`). Fails after CACHED_WITHIN_MS.
 */
async function untilCached(urlPath) {
  const deadline = Date.now() + CACHED_WITHIN_MS;
  while (true) {
    const before = upstream.requests.length;
    await (await send(urlPath)).text();
    if (upstream.requests.length === before) return;
    assert.ok(Date.now() < deadline, `${urlPath} was not cached within ${CACHED_WITHIN_MS} ms`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

test("caches a dashboard page by path, lang and window for its max-age", async () => {
  const MAX_AGE_S = 30;   // longer than the test: every hit below is within it
  reset(dashPage(MAX_AGE_S));
  const reached = () => upstream.requests.map((request) => request.url);

  const first = await send("/dash/?lang=pt&window=7");
  assert.equal(first.status, 200);
  assert.equal(await first.text(), "<p>/dash/?lang=pt&window=7</p>");
  assert.deepEqual(reached(), ["/dash/?lang=pt&window=7"]);
  await untilCached("/dash/?lang=pt&window=7");
  upstream.requests.length = 0;

  const again = await send("/dash/?lang=pt&window=7");
  assert.equal(await again.text(), "<p>/dash/?lang=pt&window=7</p>");
  assert.deepEqual(reached(), [], "a request within max-age reached the upstream");

  // only lang, then window, are kept: a reordered query with another parameter shares the entry
  const reordered = await send("/dash/?window=7&lang=pt&x=1");
  assert.equal(await reordered.text(), "<p>/dash/?lang=pt&window=7</p>");
  assert.deepEqual(reached(), [], "the reordered query missed the entry");

  // a different path, lang or window is another entry, and what reaches the upstream is reduced the same way
  for (const urlPath of [`/dash/t/${TRACE}?lang=pt&window=7`, "/dash/?lang=en&window=7", "/dash/?window=30&lang=pt&x=1"]) {
    await (await send(urlPath)).text();
  }
  assert.deepEqual(reached(), [`/dash/t/${TRACE}?lang=pt&window=7`, "/dash/?lang=en&window=7", "/dash/?lang=pt&window=30"]);

  // Vary: Accept-Encoding alone doesn't make an answer per-visitor
  const encoded = "/dash/?lang=en&window=14";
  reset(reply(200, { "Content-Type": "text/html", "Cache-Control": "public, max-age=30", "Vary": "accept-encoding" }, "<p>encoded</p>"));
  await (await send(encoded)).text();
  await untilCached(encoded);

  // after max-age the entry is stale, and the upstream is asked again: a page of its own, with a short max-age
  const SHORT_MAX_AGE_S = 1;
  const STALE_AFTER_MS = 500;   // past max-age, so the entry is stale for sure
  const short = "/dash/?lang=en&window=1";
  reset(dashPage(SHORT_MAX_AGE_S));
  await (await send(short)).text();
  await untilCached(short);
  await new Promise((resolve) => setTimeout(resolve, SHORT_MAX_AGE_S * 1000 + STALE_AFTER_MS));
  const count = upstream.requests.length;
  await (await send(short)).text();
  assert.equal(upstream.requests.length, count + 1, "the stale entry was served");
  assert.equal(reached().at(-1), short);
});

/**
 * Sends `urlPath` again and again for CACHED_WITHIN_MS, the time a put takes to land, and asserts that every
 * request reached the upstream: a stored answer would show as a request it never received.
 */
async function assertNeverCached(urlPath, init, label) {
  const reached = () => upstream.requests.filter((request) => request.url === urlPath).length;
  const deadline = Date.now() + CACHED_WITHIN_MS;
  let sent = 0;
  do {
    await (await send(urlPath, init)).text();
    sent += 1;
    assert.equal(reached(), sent, `${label}: request ${sent} was answered from the cache`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  } while (Date.now() < deadline);
}

test("never caches an answer without a public max-age, a POST or an API answer", async () => {
  const html = { "Content-Type": "text/html" };
  const page = dashPage(300);
  // [label, URL of its own, request init, the upstream's answer]; each URL is already what the edge forwards
  const cases = [
    ["the plain-text 404", reply(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not found")],
    ["max-age without public", reply(200, { ...html, "Cache-Control": "max-age=300" }, "<p>private</p>")],
    ["public with max-age=0", reply(200, { ...html, "Cache-Control": "public, max-age=0" }, "<p>stale</p>")],
    // a shared cache would keep these for s-maxage or stale-while-revalidate; the edge's rule is max-age alone
    ["public with max-age=0 and an s-maxage", reply(200, { ...html, "Cache-Control": "public, max-age=0, s-maxage=30" }, "<p>s</p>")],
    ["public with an s-maxage and no max-age", reply(200, { ...html, "Cache-Control": "public, s-maxage=30" }, "<p>s</p>")],
    ["public with max-age=0 and stale-while-revalidate",
      reply(200, { ...html, "Cache-Control": "public, max-age=0, stale-while-revalidate=30" }, "<p>swr</p>")],
    // a per-visitor answer, even with a public max-age
    ["a public max-age with private", reply(200, { ...html, "Cache-Control": "public, max-age=30, private" }, "<p>mine</p>")],
    ["a public max-age with no-store", reply(200, { ...html, "Cache-Control": "public, max-age=30, no-store" }, "<p>mine</p>")],
    ["a public max-age with no-cache", reply(200, { ...html, "Cache-Control": "Public, Max-Age=30, No-Cache" }, "<p>mine</p>")],
    ['a public max-age with private="Set-Cookie"',
      reply(200, { ...html, "Cache-Control": 'public, max-age=30, private="Set-Cookie"' }, "<p>mine</p>")],
    ["a public max-age with private=Set-Cookie, unquoted",
      reply(200, { ...html, "Cache-Control": "public, max-age=30, private=Set-Cookie" }, "<p>mine</p>")],
    ["a public max-age with Vary: Cookie",
      reply(200, { ...html, "Cache-Control": "public, max-age=30", "Vary": "Accept-Encoding, Cookie" }, "<p>mine</p>")],
  ].map(([label, answer], i) => [label, `/dash/t/${TRACE}?lang=en&window=${100 + i}`, {}, answer]);
  cases.push(
    ["a POST", "/dash/?lang=en&window=90", { method: "POST", body: "" }, page],
    ["an API answer", "/api/healthz", {}, page],
    ["an API POST", "/api/v1/ask", { method: "POST", body: "{}" }, page],
  );
  const answers = new Map(cases.map(([, urlPath, , answer]) => [urlPath, answer]));
  reset((request, response) => answers.get(request.url)(request, response));
  // side by side, so the window is waited once
  await Promise.all(cases.map(([label, urlPath, init]) => assertNeverCached(urlPath, init, label)));
});

test("drops the upstream's Set-Cookie and still caches the dashboard page", async () => {
  // Access may answer the service token with its own cookie: a bearer token for the Tunnel's hostname
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=30",
    "X-Upstream": "1",
    "Set-Cookie": ["CF_Authorization=x; Path=/; Secure; HttpOnly", "csrftoken=y; Path=/"],
  };
  for (const urlPath of ["/api/healthz", `/dash/t/${TRACE}?lang=en&window=7`]) {
    reset(reply(203, headers, (request) => `<p>${request.url}</p>`));
    const response = await send(urlPath);
    assert.equal(response.status, 203, urlPath);
    assert.deepEqual(response.headers.getSetCookie(), [], `${urlPath} passed a cookie on`);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8", urlPath);
    assert.equal(response.headers.get("cache-control"), "public, max-age=30", urlPath);
    assert.equal(response.headers.get("x-upstream"), "1", urlPath);
    assert.equal(await response.text(), `<p>${urlPath}</p>`, urlPath);
  }

  // the dashboard page is stored without the cookie, and served from the cache
  const page = `/dash/t/${TRACE}?lang=en&window=7`;
  await untilCached(page);
  upstream.requests.length = 0;
  const cached = await send(page);
  assert.deepEqual(cached.headers.getSetCookie(), [], "the cached page carries a cookie");
  assert.equal(await cached.text(), `<p>${page}</p>`);
  assert.equal(upstream.requests.length, 0, "a stored page reached the upstream");
});

test("answers 503 on another host or without the Access secrets", async () => {
  const requests = [
    ["/api/healthz"],
    ["/api/v1/ask", { method: "POST", headers: JSON_TYPE, body: "{}" }],
    ["/dash/?lang=pt&window=7"],
    [`/dash/t/${TRACE}?lang=pt`],
  ];
  const setups = {
    // SITE_HOST stays the file's zorzo.dev.br, and the tests' host is 127.0.0.1
    "another host": { BACKEND_ORIGIN: upstream.url, ...SECRETS },
    "no Access secrets": { SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: upstream.url },
    "an empty Access secret": { SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: upstream.url, ACCESS_CLIENT_ID: ACCESS_ID, ACCESS_CLIENT_SECRET: "" },
    // the file's BACKEND_ORIGIN, emptied: no backend to forward to
    "an empty BACKEND_ORIGIN": { SITE_HOST: "127.0.0.1", BACKEND_ORIGIN: "", ...SECRETS },
  };
  for (const [setup, vars] of Object.entries(setups)) {
    reset();
    const other = await startEdge({ args: bindings(vars) });
    try {
      const sendOther = sender(other);
      for (const [urlPath, init] of requests) {
        await assertError(await sendOther(urlPath, init), 503, UNWIRED, `${setup}: ${init?.method ?? "GET"} ${urlPath}`);
      }
    } finally {
      await other.stop();
    }
    assert.equal(upstream.requests.length, 0, `${setup}: the upstream received a request`);
  }
});

// The last test: it stops the upstream.
test("answers 502 when the Tunnel can't be reached and passes Cloudflare's errors through", async () => {
  // Cloudflare's own errors on the Tunnel's hostname: 530 (the Tunnel has no connector), 524 (the origin timed out)
  for (const status of [530, 524]) {
    reset(reply(status, { "Content-Type": "text/html", "Cache-Control": "no-store" }, `<p>error ${status}</p>`));
    const response = await send("/api/v1/ask", { method: "POST", headers: JSON_TYPE, body: "{}" });
    assert.equal(response.status, status);
    assert.equal(await response.text(), `<p>error ${status}</p>`);
  }

  await upstream.stop();   // BACKEND_ORIGIN is now a closed port
  const unreachable = errorBody("unavailable", "The backend can't be reached.");
  for (const [urlPath, init] of [["/api/healthz"], ["/api/v1/ask", { method: "POST", body: "{}" }], ["/dash/?lang=en"]]) {
    await assertError(await send(urlPath, init), 502, unreachable, `${init?.method ?? "GET"} ${urlPath}`);
  }
});
