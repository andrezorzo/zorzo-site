// The build the browser tests serve (npm run build:test; docs/lld.md, "Development data and tests"): the site with
// the fixture rounds (SITE_ROUNDS) and the zorzo-api checkout at ZORZO_API_DIR, plus the fixture corpus post
// notes-on-the-site and its figure (F05-T11, owner 2026-12-14), so the post page's tests have a post with every
// body construct (its related posts kept only where this build has them, F05-T16: the fixture names a fixture
// corpus post the real corpus lacks). The checkout is never written: its domain folder is copied with the post into a temporary folder
// in .test-tmp/, the figures likewise, and the build records the checkout's own commit (ZORZO_API_COMMIT).
// Arguments go to `astro build` (--outDir dist-test).

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { apiCommit, domainDir } from "../src/lib/zorzo-api.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOMAIN = "domains/zorzo/src/domain_zorzo";
const FIXTURE_POST = "notes-on-the-site";
const FIXTURE_POSTS = path.join(ROOT, "tests", "fixtures", "corpus-posts");
const FIXTURE_FIGURES = path.join(ROOT, "tests", "fixtures", "figures");
// the real figures, as the build reads them (src/content.config.ts), so they keep matching the checkout's posts
const FIGURES = path.resolve(ROOT, process.env.SITE_FIGURES || path.join("src", "content", "figures"));
const TEMP_PARENT = path.join(ROOT, ".test-tmp");
const ROUNDS = path.resolve(ROOT, process.env.SITE_ROUNDS || path.join("src", "content", "rounds"));

/**
 * Keeps, in the figures file `file`, only the related posts this build has (a corpus post's base in `corpus`, or a
 * round folder), dropping the `related:` line when none is left. The fixture writes it as one flow list line.
 */
function keepPresentRelated(file, corpus) {
  const present = new Set([
    ...readdirSync(corpus).map((name) => /^(.+)-en\.md$/.exec(name)?.[1]).filter(Boolean),
    ...(existsSync(ROUNDS) ? readdirSync(ROUNDS) : []),
  ]);
  const lines = readFileSync(file, "utf8").split("\n").flatMap((line) => {
    if (!line.startsWith("related:")) return [line];
    const kept = parse(line.slice("related:".length)).filter((slug) => present.has(slug));
    return kept.length ? [`related: [${kept.join(", ")}]`] : [];
  });
  writeFileSync(file, lines.join("\n"));
}

delete process.env.ZORZO_API_COMMIT;   // a value from outside never stands for the checkout's commit
const commit = apiCommit();   // read from the checkout itself, before anything is copied
const source = domainDir();
mkdirSync(TEMP_PARENT, { recursive: true });
const temp = mkdtempSync(path.join(TEMP_PARENT, "test-build-"));
let status = 1;
try {
  const api = path.join(temp, "api"), corpus = path.join(api, DOMAIN, "corpus"), figures = path.join(temp, "figures");
  cpSync(source, path.join(api, DOMAIN), { recursive: true });
  for (const name of readdirSync(FIXTURE_POSTS).filter((n) => n.startsWith(`${FIXTURE_POST}-`))) {
    // a real post of the fixture's name would be replaced silently: stop instead
    if (existsSync(path.join(corpus, name))) throw new Error(`${name}: the zorzo-api checkout already has a post named as the test fixture`);
    cpSync(path.join(FIXTURE_POSTS, name), path.join(corpus, name));
  }
  cpSync(FIGURES, figures, { recursive: true });
  if (existsSync(path.join(figures, FIXTURE_POST))) throw new Error(`${path.join(FIGURES, FIXTURE_POST)}: a real figures folder has the test fixture's name`);
  cpSync(path.join(FIXTURE_FIGURES, FIXTURE_POST), path.join(figures, FIXTURE_POST), { recursive: true });
  keepPresentRelated(path.join(figures, FIXTURE_POST, "figures.yaml"), corpus);
  const result = spawnSync(path.join(ROOT, "node_modules", ".bin", "astro"), ["build", ...process.argv.slice(2)], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ZORZO_API_DIR: api, ZORZO_API_COMMIT: commit, SITE_FIGURES: figures, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  status = result.status ?? 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
process.exitCode = status;
