// AC2 of zorzo-api F05-T04: the edge function's /data/* route (edge/data.js) in Pages' local runtime, with the fixture
// build and a local zorzo-data bucket seeded with demo-data/ as the ingest publishes it (tests/edge/r2.mjs). What it
// answers is the contract in zorzo-api's docs/lld.md, "Published data"; how it is built, this repository's
// docs/lld.md, "Edge function".

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { data } from "../../edge/data.js";
import { cleanUp, tempDir } from "../build/helpers.mjs";
import { assertError, errorBody, PROBE_HEADER, startEdge } from "./runtime.mjs";
import { demoData, seedDemoData } from "./r2.mjs";

const IMMUTABLE = "public, max-age=31536000, immutable";
const OTHER_HASH = "f".repeat(64);
const MANIFEST_URL = "/data/manifest.json";
const CORPUS_URL = `/data/${demoData().hash}/corpus.json`;

let edge;
let seeded;
let persist;
// one GET of each served file, made once the runtime is up: `{ response, bytes }` by URL
const got = new Map();
before(async () => {
  persist = tempDir("r2");
  seeded = await seedDemoData(persist);
  edge = await startEdge({ args: ["--persist-to", persist] });
  for (const urlPath of [MANIFEST_URL, CORPUS_URL]) {
    const response = await send(urlPath);
    got.set(urlPath, { response, bytes: Buffer.from(await response.arrayBuffer()) });
  }
});
after(async () => {
  await edge?.stop();
  if (persist) cleanUp(persist);
});

const send = (urlPath, init = {}) => fetch(`${edge.url}${urlPath}`, { redirect: "manual", ...init });

/** A served file's answer: 200 from Function code, stored as JSON, with an ETag, nosniff and `cache`. */
function assertPublished(response, cache, label) {
  assert.equal(response.status, 200, label);
  assert.equal(response.headers.get(PROBE_HEADER), "1", `${label} ran Function code`);
  assert.equal(response.headers.get("content-type"), "application/json", label);
  assert.equal(response.headers.get("cache-control"), cache, label);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff", label);
  assert.match(response.headers.get("etag") ?? "", /^"[^"]+"$/, label);
}

test("the manifest is served from the bucket with no-cache and an ETag", () => {
  const { response, bytes } = got.get(MANIFEST_URL);
  assertPublished(response, "no-cache", MANIFEST_URL);
  assert.equal(bytes.toString("utf8"), seeded.manifest);
});

test("a matching If-None-Match gets 304", async () => {
  const etag = got.get(MANIFEST_URL).response.headers.get("etag");
  const response = await send(MANIFEST_URL, { headers: { "If-None-Match": etag } });
  assert.equal(response.status, 304);
  assert.equal(response.headers.get("etag"), etag);
  assert.equal(response.headers.get("cache-control"), "no-cache");
  assert.equal(await response.text(), "");
});

test("only If-None-Match makes a GET conditional", async () => {
  const etag = got.get(MANIFEST_URL).response.headers.get("etag");
  const ignored = [
    { "If-None-Match": '"another-etag"' },
    { "If-Modified-Since": "garbage" },
    { "If-Modified-Since": new Date(Date.now() + 86_400_000).toUTCString() },
    { "If-Match": '"x"' },
    { "If-Unmodified-Since": "Thu, 01 Jan 1970 00:00:00 GMT" },
    { "If-None-Match": '"another-etag"', "If-Match": etag },
    // a malformed If-None-Match is ignored, as if absent, and never reaches R2, which throws on it
    { "If-None-Match": "garbage" },
    { "If-None-Match": '"unterminated' },
    // separators: a tab is whitespace R2 skips, a no-break space is not
    { "If-None-Match": `"x",\t"y"` },
    { "If-None-Match": `"x",\u00a0${etag}` },
  ];
  for (const headers of ignored) {
    const label = JSON.stringify(headers);
    const response = await send(MANIFEST_URL, { headers });
    assertPublished(response, "no-cache", label);
    assert.equal(await response.text(), seeded.manifest, label);
  }
  const notModified = await send(MANIFEST_URL, { headers: { "If-None-Match": etag, "If-Match": '"x"', "If-Modified-Since": "garbage" } });
  assert.equal(notModified.status, 304, "the current ETag still answers 304 beside other conditionals");
  for (const value of [`"another-etag", ${etag}`, `"another-etag",\t${etag}`, `W/${etag}`, "*"]) {
    assert.equal((await send(MANIFEST_URL, { headers: { "If-None-Match": value } })).status, 304, value);
  }
});

test("a hashed file is immutable for a year", () => {
  const { response, bytes } = got.get(CORPUS_URL);
  assertPublished(response, IMMUTABLE, CORPUS_URL);
  assert.ok(bytes.equals(new Map(seeded.files).get(`${seeded.hash}/corpus.json`)), "the seeded corpus.json's bytes");
});

test("HEAD answers the headers without a body", async () => {
  for (const [urlPath, cache] of [[MANIFEST_URL, "no-cache"], [CORPUS_URL, IMMUTABLE]]) {
    const response = await send(urlPath, { method: "HEAD" });
    assertPublished(response, cache, `HEAD ${urlPath}`);
    assert.equal(response.headers.get("etag"), got.get(urlPath).response.headers.get("etag"), `HEAD ${urlPath}: GET's ETag`);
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
  for (const urlPath of paths) await assertError(await send(urlPath), 404, notFound, urlPath, { probe: true });
});

test("another method answers 405", async () => {
  const notAllowed = errorBody("method_not_allowed", "Only GET and HEAD are allowed.");
  for (const method of ["POST", "PUT", "DELETE"]) {
    for (const urlPath of [MANIFEST_URL, "/data/x"]) {
      const response = await send(urlPath, { method, body: method === "DELETE" ? undefined : "{}" });
      assert.equal(response.headers.get("allow"), "GET, HEAD", `${method} ${urlPath}`);
      await assertError(response, 405, notAllowed, `${method} ${urlPath}`, { probe: true });
    }
  }
});

// edge/data.js called directly, with a stub in place of the DATA binding: an R2 failure can't be made in the runtime
const HASHED = `${"a".repeat(64)}/corpus.json`;
const call = (urlPath, DATA, method = "GET") => data({ request: new Request(`https://zorzo.dev.br${urlPath}`, { method }), env: { DATA } });
/** A DATA binding whose `get` and `head` both run `fn` with the key. */
const stub = (fn) => ({ get: async (key) => fn(key), head: async (key) => fn(key) });

test("a bucket error answers 503", async () => {
  const unavailable = errorBody("unavailable", "The data can't be read right now.");
  const throwing = stub(() => { throw new Error("R2 down"); });
  for (const [label, binding] of [["throwing", throwing], ["missing", undefined]]) {
    for (const method of ["GET", "HEAD"]) {
      for (const urlPath of ["/data/manifest.json", `/data/${HASHED}`]) {
        await assertError(await call(urlPath, binding, method), 503, unavailable, `${label} binding, ${method} ${urlPath}`);
      }
    }
  }
});

test("a path that isn't a key never reads the bucket", async () => {
  const reads = [];
  const recording = stub((key) => { reads.push(key); return null; });
  for (const urlPath of ["/data", "/data/", "/data/x", "/data/../manifest.json", `/data/${HASHED.toUpperCase()}`, `/data/${HASHED.replace(".json", ".js")}`]) {
    for (const method of ["GET", "HEAD"]) assert.equal((await call(urlPath, recording, method)).status, 404, `${method} ${urlPath}`);
  }
  assert.deepEqual(reads, []);
});

test("only a well-formed If-None-Match reaches the bucket", async () => {
  const sent = [];
  const object = { body: "{}", httpEtag: '"e"', writeHttpMetadata: () => {} };
  const recording = { get: async (key, options) => { sent.push(options?.onlyIf?.get("If-None-Match") ?? null); return object; } };
  const conditional = (value) => new Request("https://zorzo.dev.br/data/manifest.json", { headers: { "If-None-Match": value } });
  // RFC 9110's OWS is space and tab. Any other whitespace JavaScript's \s matches is malformed; of those, a header
  // value (a byte string) can hold vertical tab, form feed and no-break space.
  const wellFormed = ['"a", "b"', '"a",\t"b"', '"a" ,"b"', 'W/"a"', "*"];
  const malformed = ['"a",\u000b"b"', '"a",\u000c"b"', '"a",\u00a0"b"'];
  for (const value of [...wellFormed, ...malformed]) {
    const response = await data({ request: conditional(value), env: { DATA: recording } });
    assert.equal(response.status, 200, JSON.stringify(value));
  }
  assert.deepEqual(sent, [...wellFormed, ...malformed.map(() => null)]);
});
