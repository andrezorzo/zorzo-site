import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// AC2 of zorzo-api F05-T04, in the `edge` project: the fixture build behind Pages' local runtime, with a local
// zorzo-data bucket seeded with demo-data/ as the ingest publishes it (tests/edge/serve.mjs, tests/edge/r2.mjs).
// Nothing is intercepted: the page reads its corpus through the edge function's /data/* route, from either language.

const demoManifest = JSON.parse(readFileSync("demo-data/manifest.json", "utf8"));
const HASH = demoManifest.path.split("/").at(-2);
const DEMO_CORPUS = JSON.parse(readFileSync(`demo-data/${HASH}/corpus.json`, "utf8"));
const PUBLISHED = ["/data/manifest.json", `/data/${HASH}/corpus.json`, `/data/${HASH}/examples.json`];

for (const path of ["/", "/pt/"]) {
  test(`the brain loads the published corpus through the edge function (${path})`, async ({ page }) => {
    const answered = new Map<string, number>();
    page.on("response", (r) => answered.set(new URL(r.url()).pathname, r.status()));
    const corpus = page.waitForResponse((r) => new URL(r.url()).pathname === `/data/${HASH}/corpus.json`);
    await page.goto(path);
    expect((await (await corpus).json()).chunks).toHaveLength(DEMO_CORPUS.chunks.length);
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    for (const published of PUBLISHED) expect(answered.get(published), published).toBe(200);
    const paths = [...answered.keys()];
    expect(paths.filter((p) => p.startsWith("/pt/data/"))).toEqual([]);
    expect(paths.filter((p) => p.startsWith("/demo-data/"))).toEqual([]);
  });
}
