// AC2 of zorzo-api F05-T04: the edge function's /data/* route (edge/data.js) in Pages' local runtime, with the fixture
// build and a local zorzo-data bucket seeded with demo-data/ as the ingest publishes it (tests/edge/r2.mjs). What it
// answers is the contract in zorzo-api's docs/lld.md, "Published data"; how it is built, this repository's
// docs/lld.md, "Edge function".

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { data } from "../../edge/data.js";
import { cleanUp, ROOT, tempDir } from "../build/helpers.mjs";
import { PROBE_HEADER, startEdge } from "./runtime.mjs";
import { seedDemoData } from "./r2.mjs";

let edge;
let seeded;
let persist;
before(async () => {
  persist = tempDir("r2");
  seeded = seedDemoData(persist);
  edge = await startEdge({ args: ["--persist-to", persist] });
});
after(async () => {
  await edge?.stop();
  if (persist) cleanUp(persist);
});

const IMMUTABLE = "public, max-age=31536000, immutable";
const OTHER_HASH = "f".repeat(64);
const errorBody = (code, message) => ({ error: { code, message, trace_id: null } });

/** The answer is `status` with the "Errors" `body`, as JSON, never cached, from Function code. */
async function assertError(response, status, body, label) {
  assert.equal(response.status, status, label);
  assert.equal(response.headers.get(PROBE_HEADER), "1", `${label} ran Function code`);
  assert.equal(response.headers.get("content-type"), "application/json", label);
  assert.equal(response.headers.get("cache-control"), "no-store", label);
  assert.deepEqual(await response.json(), body, label);
}

const send = (urlPath, init = {}) => fetch(`${edge.url}${urlPath}`, { redirect: "manual", ...init });

test("the manifest is served from the bucket with no-cache and an ETag", async () => {
  const response = await send("/data/manifest.json");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get(PROBE_HEADER), "1", "ran Function code");
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), "no-cache");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("etag") ?? "", /^"[^"]+"$/);
  assert.equal(await response.text(), seeded.manifest);
});

test("a matching If-None-Match gets 304", async () => {
  const etag = (await send("/data/manifest.json")).headers.get("etag");
  const response = await send("/data/manifest.json", { headers: { "If-None-Match": etag } });
  assert.equal(response.status, 304);
  assert.equal(response.headers.get("etag"), etag);
  assert.equal(response.headers.get("cache-control"), "no-cache");
  assert.equal(await response.text(), "");
});

test("a hashed file is immutable for a year", async () => {
  const response = await send(`/data/${seeded.hash}/corpus.json`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), IMMUTABLE);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("etag") ?? "", /^"[^"]+"$/);
  const corpus = readFileSync(path.join(ROOT, "demo-data", seeded.hash, "corpus.json"));
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(corpus), "the seeded corpus.json's bytes");
});

test("HEAD answers the headers without a body", async () => {
  for (const [urlPath, cache] of [["/data/manifest.json", "no-cache"], [`/data/${seeded.hash}/corpus.json`, IMMUTABLE]]) {
    const got = await send(urlPath);
    const response = await send(urlPath, { method: "HEAD" });
    assert.equal(response.status, 200, urlPath);
    for (const name of ["content-type", "etag", "x-content-type-options"]) {
      assert.equal(response.headers.get(name), got.headers.get(name), `${urlPath} ${name}`);
    }
    assert.equal(response.headers.get("cache-control"), cache, urlPath);
    assert.equal(await response.text(), "", urlPath);
  }
});

test("anything that isn't a published key answers 404", async () => {
  const notFound = errorBody("not_found", "No such file.");
  const paths = [
    // keys the bucket lacks
    `/data/${OTHER_HASH}/corpus.json`,
    `/data/${seeded.hash}/missing.json`,
    // paths that aren't keys
    "/data/x",
    `/data/${seeded.hash}/corpus.js`,
    `/data/${seeded.hash.toUpperCase()}/corpus.json`,
    `/data/${seeded.hash.slice(1)}/corpus.json`,
    `/data/${seeded.hash}/sub/corpus.json`,
    `/data/${seeded.hash}`,
    "/data/manifest.json/",
    "/data",
    "/data/",
  ];
  for (const urlPath of paths) await assertError(await send(urlPath), 404, notFound, urlPath);
});

test("another method answers 405", async () => {
  const notAllowed = errorBody("method_not_allowed", "Only GET and HEAD are allowed.");
  for (const method of ["POST", "PUT", "DELETE"]) {
    for (const urlPath of ["/data/manifest.json", "/data/x"]) {
      const response = await send(urlPath, { method, body: method === "DELETE" ? undefined : "{}" });
      assert.equal(response.headers.get("allow"), "GET, HEAD", `${method} ${urlPath}`);
      await assertError(response, 405, notAllowed, `${method} ${urlPath}`);
    }
  }
});

// edge/data.js called directly, with a stub in place of the DATA binding: an R2 failure can't be made in the runtime
const HASHED = `${"a".repeat(64)}/corpus.json`;
const call = (urlPath, DATA, method = "GET") => data({ request: new Request(`https://zorzo.dev.br${urlPath}`, { method }), env: { DATA } });
const throwing = { get: async () => { throw new Error("R2 down"); }, head: async () => { throw new Error("R2 down"); } };

test("a bucket error answers 503", async () => {
  const unavailable = errorBody("unavailable", "The data can't be read right now.");
  const cases = [["throwing", throwing], ["missing", undefined]];
  for (const [label, binding] of cases) {
    for (const method of ["GET", "HEAD"]) {
      for (const urlPath of ["/data/manifest.json", `/data/${HASHED}`]) {
        const response = await call(urlPath, binding, method);
        const name = `${label} binding, ${method} ${urlPath}`;
        assert.equal(response.status, 503, name);
        assert.equal(response.headers.get("content-type"), "application/json", name);
        assert.equal(response.headers.get("cache-control"), "no-store", name);
        assert.deepEqual(await response.json(), unavailable, name);
      }
    }
  }
});

test("a path that isn't a key never reads the bucket", async () => {
  const reads = [];
  const recording = { get: async (key) => { reads.push(key); return null; }, head: async (key) => { reads.push(key); return null; } };
  for (const urlPath of ["/data", "/data/", "/data/x", "/data/../manifest.json", `/data/${HASHED.toUpperCase()}`, `/data/${HASHED.replace(".json", ".js")}`]) {
    for (const method of ["GET", "HEAD"]) assert.equal((await call(urlPath, recording, method)).status, 404, `${method} ${urlPath}`);
  }
  assert.deepEqual(reads, []);
});
