// A local R2 bucket for the edge tests (zorzo-api F05-T04 plan, "Local bucket for Seam 2"): objects are written by
// `wrangler r2 object put --local --persist-to DIR`, and `wrangler pages dev --persist-to DIR` serves them through the
// binding wrangler.toml declares. Miniflare's storage format is never written by hand.

import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { ROOT } from "../build/helpers.mjs";
import { WRANGLER, WRANGLER_ENV } from "./runtime.mjs";

/** The bucket wrangler.toml binds as DATA. */
export const DATA_BUCKET = "zorzo-data";
// what the ingest's publisher stores on every object (zorzo-api F05-T04, "The R2 adapter of the DataPublisher")
const CONTENT_TYPE = "application/json";
const DEMO_DATA = path.join(ROOT, "demo-data");
const MANIFEST = "manifest.json";
const run = promisify(execFile);

/** Writes one object; wrangler runs in persistDir, so its own .wrangler/ folder lands there, not in the repository. */
function put(persistDir, bucket, key, contents) {
  const putting = run(
    WRANGLER,
    ["r2", "object", "put", `${bucket}/${key}`, "--pipe", "--content-type", CONTENT_TYPE, "--local", "--persist-to", persistDir],
    { cwd: persistDir, env: WRANGLER_ENV },
  );
  putting.child.stdin.end(contents);
  return putting;
}

/**
 * Writes `files`, `[key, contents]` pairs (a string or bytes each), into the local `bucket` kept under `persistDir`,
 * in order, each as `application/json`. One at a time: each put starts its own workerd on the bucket's SQLite store,
 * and a second one at once fails with SQLITE_BUSY (checked on wrangler 4.171.0).
 */
export async function seedBucket(persistDir, bucket, files) {
  for (const [key, contents] of files) await put(persistDir, bucket, key, contents);
}

/**
 * The repository's demo-data/ as the ingest publishes it: `{ hash, files, manifest, corpus }`, with `files` the
 * folder's `[key, bytes]` pairs under `<hash>/`, `manifest` the published manifest's text and `corpus` the parsed
 * corpus.json. The manifest's `path` names the folder under `data/`, as a published manifest does; demo-data/'s own
 * copy names `demo-data/`, the static fallback's. The rewrite departs from the wording of AC2's scenario ("seeded
 * with demo-data/ files"), with the owner's approval (2026-12-26): with demo-data/'s own manifest the brain would read
 * /demo-data/, never the bucket.
 */
export function demoData() {
  const own = JSON.parse(readFileSync(path.join(DEMO_DATA, MANIFEST), "utf8"));
  const hash = path.basename(own.path);
  const folder = path.join(DEMO_DATA, hash);
  const files = readdirSync(folder).map((name) => [`${hash}/${name}`, readFileSync(path.join(folder, name))]);
  const corpus = JSON.parse(readFileSync(path.join(folder, "corpus.json"), "utf8"));
  return { hash, files, manifest: JSON.stringify({ ...own, path: `data/${hash}/` }), corpus };
}

/** Seeds the local data bucket under `persistDir` with demoData(), the manifest last as the ingest writes it. */
export async function seedDemoData(persistDir) {
  const demo = demoData();
  await seedBucket(persistDir, DATA_BUCKET, [...demo.files, [MANIFEST, demo.manifest]]);
  return demo;
}
