// F05-T11 (owner, 2026-12-14): the build the browser tests serve (`npm run build:test`, tools/build-test.mjs) adds the
// fixture corpus post notes-on-the-site and its figure to the zorzo-api checkout's corpus, in a copy, and still
// records the checkout's own commit (docs/lld.md, "Development data and tests").
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { astro, cleanUp, DOMAIN, fixtureApi, fixtureFigures, fixtureRounds, page, ROOT, tempDir } from "./helpers.mjs";

const BUILD_TIMEOUT_MS = 180_000;
const NOTES = "/blog/notes-on-the-site/";
const FAKE_COMMIT = "f".repeat(40);

after(() => cleanUp());

/** Runs tools/build-test.mjs on this zorzo-api checkout into a new output folder: { status, output, out }. */
function buildTest(api, env = {}) {
  const out = tempDir("dist", { inRepo: true });
  const result = spawnSync(process.execPath, [path.join(ROOT, "tools", "build-test.mjs"), "--outDir", out], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: BUILD_TIMEOUT_MS,
    // no real figures: they name the real corpus's posts, which the fixture checkout lacks
    env: { ...process.env, ZORZO_API_DIR: api, SITE_ROUNDS: fixtureRounds(), SITE_FIGURES: fixtureFigures({ empty: true }), ASTRO_CACHE_DIR: tempDir("cache", { inRepo: true }), NO_COLOR: "1", ...env },
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}`, out };
}

test("the test build adds the fixture post and its figure, recording the checkout's commit", () => {
  const api = fixtureApi({ posts: [] });
  const overlays = () => readdirSync(path.join(ROOT, ".test-tmp")).filter((name) => name.startsWith("test-build-"));
  const before = overlays();
  const { status, output, out } = buildTest(api.dir);
  assert.equal(status, 0, output);
  for (const urlPath of [NOTES, `/pt${NOTES}`]) {
    const html = page(out, urlPath);
    assert.match(html, /<figure>/, `${urlPath} has its figure`);
    assert.match(html, new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}">`));
  }
  assert.match(page(out, "/"), new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}">`));
  // the checkout itself is untouched, and the copy is gone
  assert.equal(execFileSync("git", ["-C", api.dir, "status", "--porcelain"], { encoding: "utf8" }), "");
  assert.ok(!existsSync(path.join(api.dir, DOMAIN, "corpus", "notes-on-the-site-en.md")));
  assert.deepEqual(overlays(), before);
});

// F05-T16: a real post may name the real round as related, and the fixture rounds lack it; the test build drops it
test("the test build drops a related post it lacks from every figures file", () => {
  const api = fixtureApi({ posts: [] });
  const figures = fixtureFigures({ empty: true });
  mkdirSync(path.join(figures, "built-one"));
  writeFileSync(path.join(figures, "built-one", "figures.yaml"), "subtitle: {en: A hub post, pt: Um post do hub}\nrelated: [2026-12-07-a-round-this-build-lacks]\n");
  // a file left with nothing once pruned is dropped, as a post without a figures file
  mkdirSync(path.join(figures, "evaluated-one"));
  writeFileSync(path.join(figures, "evaluated-one", "figures.yaml"), "related: [2026-12-07-a-round-this-build-lacks]\n");
  const { status, output, out } = buildTest(api.dir, { SITE_FIGURES: figures });
  assert.equal(status, 0, output);
  assert.match(page(out, NOTES), /<figure>/);
});

test("the test build refuses a checkout that already has a post of the fixture's name", () => {
  const api = fixtureApi({ posts: ["notes-on-the-site"] });
  const { status, output } = buildTest(api.dir);
  assert.notEqual(status, 0);
  assert.match(output, /notes-on-the-site-en\.md/);
});

// ZORZO_API_COMMIT is the test build's own channel: a value set outside it never stands for the checkout's commit
test("a commit set in the environment never replaces the checkout's", () => {
  const api = fixtureApi({ posts: [] });
  const tested = buildTest(api.dir, { ZORZO_API_COMMIT: FAKE_COMMIT });
  assert.equal(tested.status, 0, tested.output);
  assert.match(page(tested.out, NOTES), new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}">`));
  const previous = process.env.ZORZO_API_COMMIT;
  process.env.ZORZO_API_COMMIT = FAKE_COMMIT;
  try {
    const built = astro("build", { rounds: fixtureRounds(), api: api.dir });
    assert.equal(built.status, 0, built.output);
    assert.match(page(built.out, "/"), new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}">`));
  } finally {
    if (previous === undefined) delete process.env.ZORZO_API_COMMIT;
    else process.env.ZORZO_API_COMMIT = previous;
  }
});
