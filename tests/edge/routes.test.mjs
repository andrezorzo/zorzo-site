// AC3 of zorzo-api F05-T02: the fixture build (dist-test/) behind Pages' local runtime with this repository's
// functions/, edge/ and wrangler.toml (tests/edge/runtime.mjs). Which paths run the edge function and which are
// static files is the contract in docs/lld.md, "Edge function". zorzo-api F05-T16, AC2: the crawl files are static
// files too, the text ones served as text and the XML ones as XML.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { ROOT } from "../build/helpers.mjs";
import { PROBE_HEADER, startEdge } from "./runtime.mjs";

const SITE = path.join(ROOT, "dist-test");
const ROUND = "2026-12-04-first-round";
let SCRIPT;   // a built script of the fixture build, found in before()

const UNAVAILABLE = { error: { code: "unavailable", message: "The backend is not connected yet.", trace_id: null } };
const TRACE = "5d1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f";
const HASH = "0123456789abcdef";

let edge;
before(async () => {
  assert.ok(existsSync(path.join(SITE, "_astro")), `${SITE}/_astro/ is missing: run npm run build:test first`);
  const script = readdirSync(path.join(SITE, "_astro")).find((name) => name.endsWith(".js"));
  assert.ok(script, `${SITE}/_astro/ has no .js file`);
  SCRIPT = `/_astro/${script}`;
  edge = await startEdge();
});
after(async () => { await edge?.stop(); });

const get = (urlPath, init = {}) => fetch(`${edge.url}${urlPath}`, { redirect: "manual", ...init });
const file = (relative) => readFileSync(path.join(SITE, relative));

/** The answer is `status` with exactly the built file's bytes, and no Function code ran. */
async function assertStatic(urlPath, status, relative) {
  const response = await get(urlPath);
  assert.equal(response.status, status, urlPath);
  assert.equal(response.headers.get(PROBE_HEADER), null, `${urlPath} ran Function code`);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(file(relative)), `${urlPath} is ${relative}`);
}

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
  for (const [urlPath, init] of requests) {
    const response = await get(urlPath, init);
    const label = `${init?.method ?? "GET"} ${urlPath}`;
    assert.equal(response.status, 503, label);
    assert.equal(response.headers.get("content-type"), "application/json", label);
    assert.equal(response.headers.get("cache-control"), "no-store", label);
    assert.equal(response.headers.get(PROBE_HEADER), "1", `${label} ran Function code`);
    assert.deepEqual(await response.json(), UNAVAILABLE, label);
  }
});

test("every other path is a static file and runs no function code", async () => {
  const files = [
    ["/", "index.html"],
    ["/pt/", "pt/index.html"],
    ["/blog/", "blog/index.html"],
    [`/pt/blog/${ROUND}/`, `pt/blog/${ROUND}/index.html`],
    [SCRIPT, SCRIPT.slice(1)],
    ["/assets/data/brain.json", "assets/data/brain.json"],
  ];
  for (const [urlPath, relative] of files) await assertStatic(urlPath, 200, relative);
  // the crawl files (F05-T16)
  const crawl = [
    ["/robots.txt", "robots.txt", /^text\/plain\b/],
    ["/llms.txt", "llms.txt", /^text\/plain\b/],
    ["/sitemap-index.xml", "sitemap-index.xml", /^(application|text)\/xml\b/],
    ["/rss.xml", "rss.xml", /^(application|text)\/xml\b/],
    ["/pt/rss.xml", "pt/rss.xml", /^(application|text)\/xml\b/],
  ];
  for (const [urlPath, relative, type] of crawl) {
    await assertStatic(urlPath, 200, relative);
    assert.match((await get(urlPath)).headers.get("content-type") ?? "", type, `${urlPath}'s content type`);
  }
  // a path that only starts like a prefix is not under it
  await assertStatic("/apix", 404, "404.html");
});

test("an unknown path answers the 404 page of its language", async () => {
  for (const urlPath of ["/nope/", "/nope", "/blog/nope/"]) await assertStatic(urlPath, 404, "404.html");
  for (const urlPath of ["/pt/nope/", "/pt/nope", "/pt/blog/nope/"]) await assertStatic(urlPath, 404, "pt/404.html");
});

test("a slashless page redirects to its slash URL", async () => {
  for (const urlPath of ["/blog", "/pt", "/pt/blog"]) {
    const response = await get(urlPath);
    assert.ok([301, 308].includes(response.status), `${urlPath} answered ${response.status}`);
    assert.equal(new URL(response.headers.get("location"), edge.url).pathname, `${urlPath}/`, urlPath);
    assert.equal(response.headers.get(PROBE_HEADER), null, `${urlPath} ran Function code`);
  }
});
