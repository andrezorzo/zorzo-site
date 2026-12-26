// A local R2 bucket for the edge tests (zorzo-api F05-T04 plan, "Local bucket for Seam 2"): objects are written by
// `wrangler r2 object put --local --persist-to DIR`, and `wrangler pages dev --persist-to DIR` serves them through the
// binding wrangler.toml declares. Miniflare's storage format is never written by hand.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../build/helpers.mjs";

/** The bucket wrangler.toml binds as DATA. */
export const DATA_BUCKET = "zorzo-data";
// what the ingest's publisher stores on every object (zorzo-api F05-T04, "The R2 adapter of the DataPublisher")
const CONTENT_TYPE = "application/json";
const DEMO_DATA = path.join(ROOT, "demo-data");
const MANIFEST = "manifest.json";

/**
 * Writes `files`, `[key, contents]` pairs (a string or bytes each), into the local `bucket` kept under
 * `persistDir`, in order, each as `application/json`.
 */
export function seedBucket(persistDir, bucket, files) {
  for (const [key, contents] of files) {
    execFileSync(
      path.join(ROOT, "node_modules", ".bin", "wrangler"),
      ["r2", "object", "put", `${bucket}/${key}`, "--pipe", "--content-type", CONTENT_TYPE, "--local", "--persist-to", persistDir],
      // run in persistDir, so wrangler's own .wrangler/ folder lands there and not in the repository
      { cwd: persistDir, input: contents, env: { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" }, stdio: ["pipe", "ignore", "pipe"] },
    );
  }
}

/**
 * The repository's demo-data/ as the ingest publishes it to the data bucket: the folder's files under
 * `<hash>/<name>`, then the manifest, whose `path` names the folder under `data/` as a published manifest does
 * (demo-data/'s own copy names `demo-data/`, the static fallback's). Returns `{ hash, manifest }`.
 * The rewrite departs from the wording of AC2's scenario ("seeded with demo-data/ files"), with the owner's approval
 * (2026-12-26): with demo-data/'s own manifest the brain would read /demo-data/, never the bucket.
 */
export function seedDemoData(persistDir) {
  const manifest = JSON.parse(readFileSync(path.join(DEMO_DATA, MANIFEST), "utf8"));
  const hash = path.basename(manifest.path);
  const files = readdirSync(path.join(DEMO_DATA, hash)).map((name) => [`${hash}/${name}`, readFileSync(path.join(DEMO_DATA, hash, name))]);
  const published = JSON.stringify({ ...manifest, path: `data/${hash}/` });
  seedBucket(persistDir, DATA_BUCKET, [...files, [MANIFEST, published]]);
  return { hash, manifest: published };
}
