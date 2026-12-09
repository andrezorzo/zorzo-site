// AC3 of zorzo-api F05-T02: the fixture build (dist-test/) behind Pages' local runtime with this repository's
// functions/, edge/ and wrangler.toml (tests/edge/runtime.mjs). Which paths run the edge function and which are
// static files is the contract in docs/lld.md, "Edge function".

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { PROBE_HEADER, startEdge } from "./runtime.mjs";

const UNAVAILABLE = { error: { code: "unavailable", message: "The backend is not connected yet.", trace_id: null } };
const TRACE = "5d1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f";
const HASH = "0123456789abcdef";

let edge;
before(async () => { edge = await startEdge(); });
after(async () => { await edge?.stop(); });

const get = (path, init = {}) => fetch(`${edge.url}${path}`, { redirect: "manual", ...init });

test("the backend and data prefixes run the edge function and answer 503", async () => {
  const requests = [
    ["/api/healthz"],
    ["/api/v1/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "hi" }) }],
    ["/api"],
    ["/dash/"],
    [`/dash/t/${TRACE}?lang=pt`],
    ["/data/manifest.json"],
    [`/data/${HASH}/corpus.json`],
  ];
  for (const [path, init] of requests) {
    const response = await get(path, init);
    const label = `${init?.method ?? "GET"} ${path}`;
    assert.equal(response.status, 503, label);
    assert.equal(response.headers.get("content-type"), "application/json", label);
    assert.equal(response.headers.get("cache-control"), "no-store", label);
    assert.equal(response.headers.get(PROBE_HEADER), "1", `${label} ran Function code`);
    assert.deepEqual(await response.json(), UNAVAILABLE, label);
  }
});
