// What the build tests share: fixture copies in temporary folders, the fixture zorzo-api made into a git
// repository (so the build can read its commit), and astro sync / build run as the site's scripts run them.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keepRelated } from "../../src/lib/post-slugs.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FIXTURES = path.join(ROOT, "tests", "fixtures");
const CORPUS_POSTS = path.join(FIXTURES, "corpus-posts");
export const DOMAIN = "domains/zorzo/src/domain_zorzo";
export const FIRST = "2026-12-04-first-round";
export const SECOND = "2026-12-18-second-round";
const BUILD_TIMEOUT_MS = 180_000;
/** The site's strings files, by locale (src/i18n/). */
export const STRINGS = Object.fromEntries(["en", "pt"].map((locale) => [locale, JSON.parse(readFileSync(path.join(ROOT, "src", "i18n", `${locale}.json`), "utf8"))]));

/** A port nobody listens on at 127.0.0.1 right now. */
export const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once("error", reject);
  probe.listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

const temps = [];
// With `inRepo`, the folder lives inside the project (git-ignored), on its disk. A build's output and its content
// cache do: Astro moves files into the output with a rename, and an output outside the project puts its prerender
// files in the shared .astro/ instead. The edge runtime's project does too, so an npm package imported from edge/
// resolves to the repository's node_modules.
// Runs still share the project's .astro/ (types.d.ts, content-assets.mjs, content-modules.mjs, which every sync
// rewrites and every build reads), so the test files run one at a time (npm run test:build).
const IN_REPO_PARENT = path.join(ROOT, ".test-tmp");
// a process that wrote into a folder (workerd, in .wrangler/) can still be exiting when it is removed
export const REMOVE_RETRIES = 5;
export const REMOVE_RETRY_MS = 100;
export function tempDir(prefix, { inRepo = false } = {}) {
  const parent = inRepo ? IN_REPO_PARENT : tmpdir();
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, `zorzo-site-${prefix}-`));
  temps.push(dir);
  return dir;
}
/** Removes `dir` (a folder tempDir made), or every temporary folder made so far (call it in an `after` hook). */
export function cleanUp(dir) {
  const remove = (target) => rmSync(target, { recursive: true, force: true, maxRetries: REMOVE_RETRIES, retryDelay: REMOVE_RETRY_MS });
  if (dir) {
    temps.splice(0, temps.length, ...temps.filter((t) => t !== dir));
    remove(dir);
    return;
  }
  while (temps.length) remove(temps.pop());
}

const git = (dir, ...args) => execFileSync("git", ["-C", dir, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" }).trim();

// the posts of the series the brain's built and evaluated hubs open, which a corpus with posts needs
const HUB_POSTS = ["built-one", "evaluated-one"];

/**
 * A copy of tests/fixtures/zorzo-api committed into a new git repository: { dir, commit }. `posts` copies the
 * corpus post fixtures (tests/fixtures/corpus-posts/) into its corpus folder first: true for all of them, or the
 * file names' bases (["notes-on-the-site"] copies notes-on-the-site-en.md and -pt.md), the brain hub series'
 * posts (HUB_POSTS) always with them. Without `posts` the corpus has no post.
 */
export function fixtureApi({ posts } = {}) {
  const dir = tempDir("api");
  cpSync(path.join(FIXTURES, "zorzo-api"), dir, { recursive: true });
  if (posts) {
    const corpus = path.join(dir, DOMAIN, "corpus");
    const bases = posts === true ? null : [...posts, ...HUB_POSTS];
    for (const name of readdirSync(CORPUS_POSTS)) {
      if (!bases || bases.some((base) => name === `${base}-en.md` || name === `${base}-pt.md`)) cpSync(path.join(CORPUS_POSTS, name), path.join(corpus, name));
    }
  }
  git(dir, "init", "-q");
  return { dir, commit: commitApi(dir) };
}

/** Commits everything in a fixture zorzo-api checkout; returns the new commit. */
export function commitApi(dir) {
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "fixture");
  return git(dir, "rev-parse", "HEAD");
}

/** A copy of tests/fixtures/figures (one folder per post, with its figures.yaml and images), or an empty folder. */
export function fixtureFigures({ empty = false } = {}) {
  const dir = tempDir("figures");
  if (!empty) cpSync(path.join(FIXTURES, "figures"), dir, { recursive: true });
  return dir;
}

/**
 * A copy of tests/fixtures/rounds, with only the named rounds when `names` is given ([] for none). A kept round's
 * related post that is a round left out is dropped with it (the key too when none is left), since the content sync refuses a related post that
 * is no post (F05-T16).
 */
export function fixtureRounds(names) {
  const dir = tempDir("rounds");
  cpSync(path.join(FIXTURES, "rounds"), dir, { recursive: true });
  if (!names) return dir;
  const removed = readdirSync(dir).filter((name) => !names.includes(name));
  for (const name of removed) rmSync(path.join(dir, name), { recursive: true });
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name, "figures.yaml");
    if (existsSync(file)) keepRelated(file, (slug) => !removed.includes(slug));
  }
  return dir;
}

/**
 * Runs `astro <command>` on these rounds, this zorzo-api checkout and these figures (an empty folder by default,
 * so the repository's own figures never reach a test): { status, output, out }.
 */
export function astro(command, { rounds, api, figures = fixtureFigures({ empty: true }), out = command === "build" ? tempDir("dist", { inRepo: true }) : undefined }) {
  // each run has its own, empty content cache, so nothing from another run's content is reused
  const args = [command, ...(out ? ["--outDir", out] : [])];
  const result = spawnSync(path.join(ROOT, "node_modules", ".bin", "astro"), args, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: BUILD_TIMEOUT_MS,
    env: { ...process.env, SITE_ROUNDS: rounds, ZORZO_API_DIR: api, SITE_FIGURES: figures, ASTRO_CACHE_DIR: tempDir("cache", { inRepo: true }), ASTRO_TELEMETRY_DISABLED: "1", NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}`, out };
}

/** A built page's HTML, by its URL path ("/", "/pt/blog/"). */
export const page = (out, urlPath) => readFileSync(path.join(out, urlPath, "index.html"), "utf8");

/** The text of an HTML fragment: tags dropped, entities of text decoded, whitespace collapsed. */
export function textOf(html) {
  return html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

/** The content of the element with this id, up to its matching close tag. */
export function byId(html, id) {
  const start = html.search(new RegExp(`<([a-z0-9]+)[^>]*\\bid="${id}"`));
  if (start < 0) return null;
  const tag = /^<([a-z0-9]+)/.exec(html.slice(start))[1];
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return null;
}

/** Every start tag of a fragment: [{ tag, attrs: { name: value } }]. */
export function startTags(html) {
  return [...html.matchAll(/<([a-z][a-z0-9]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/?>/g)].map(([, tag, rest]) => ({
    tag,
    attrs: Object.fromEntries([...rest.matchAll(/([^\s=>]+)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, v ?? ""])),
  }));
}

/** The `<a href>` links of a fragment, as [href, text] pairs (a link with no other attribute and plain text). */
export const links = (html) => [...html.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)].map(([, href, text]) => [href, text]);

/** The cells of a page's tables, as text. */
export const cells = (html) => [...html.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, c]) => textOf(c));

/**
 * A post's measurements section, read per stage (its h3 "<Stage>: <stage>"): { [stage]: { headings, tables, runs } },
 * `headings` the stage's h4 texts, `tables` its metric tables as [{ caption, head, rows }] (each row its cells' texts,
 * the row header first), and `runs` each candidate's runs list as { [candidate]: [label, text][] } (its dl's pairs).
 */
export function resultsOf(html) {
  const section = /<section class="post-results">([\s\S]*?)<\/section>/.exec(html)[1];
  const stages = {};
  for (const [, heading, body] of section.matchAll(/<h3>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3>|$)/g)) {
    const tables = [...body.matchAll(/<table\b[\s\S]*?<\/table>/g)].map(([table]) => {
      const [head, ...rows] = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => cells(row));
      return { caption: textOf(/<caption>([\s\S]*?)<\/caption>/.exec(table)?.[1] ?? ""), head, rows };
    });
    const list = /<ul class="runs">([\s\S]*?)<\/ul>/.exec(body)?.[1] ?? "";
    const runs = Object.fromEntries([...list.matchAll(/<li>([\s\S]*?)<dl>([\s\S]*?)<\/dl>\s*<\/li>/g)].map(([, name, dl]) => [
      textOf(name),
      [...dl.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map(([, dt, dd]) => [textOf(dt), textOf(dd)]),
    ]));
    const headings = [...body.matchAll(/<h4>([\s\S]*?)<\/h4>/g)].map(([, h]) => textOf(h));
    stages[textOf(heading).split(": ").pop()] = { headings, tables, runs };
  }
  return stages;
}

/** The `dd` texts of a fragment. */
export const dds = (html) => [...html.matchAll(/<dd>([\s\S]*?)<\/dd>/g)].map(([, d]) => textOf(d));
/** The `dt` texts of a fragment. */
export const dts = (html) => [...html.matchAll(/<dt>([\s\S]*?)<\/dt>/g)].map(([, d]) => textOf(d));

/** Replaces `old` with `now` in a file, which must hold `old`. */
export function edit(file, old, now) {
  const text = readFileSync(file, "utf8");
  if (!text.includes(old)) throw new Error(`${file} doesn't hold ${JSON.stringify(old)}`);
  writeFileSync(file, text.replace(old, now));
}

/** Rewrites a results file through `change(data)`. */
export function editResults(file, change) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  change(data);
  writeFileSync(file, JSON.stringify(data));
}
