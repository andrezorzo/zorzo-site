// What the build reads from zorzo-api (docs/lld.md, "Stack", "Corpus sections" and "Blog"): the checkout named by
// ZORZO_API_DIR (default ../zorzo-api, beside this repository), of which only the domain folder is read, and the
// commit the build used, recorded on every page. Any missing piece stops the build, naming the path.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { markdownFile } from "./markdown-file.mjs";

const DEFAULT_DIR = "../zorzo-api";
const DOMAIN = "domains/zorzo/src/domain_zorzo";
const COMMIT = /^[0-9a-f]{40}$/;

/** The zorzo-api checkout, absolute (a relative ZORZO_API_DIR is read from the folder the build runs in). */
export function apiDir() {
  return path.resolve(process.env.ZORZO_API_DIR || DEFAULT_DIR);
}

/** The domain folder: domain.yaml and corpus/. */
export function domainDir() {
  const dir = path.join(apiDir(), DOMAIN);
  if (!existsSync(path.join(dir, "domain.yaml"))) {
    throw new Error(`zorzo-api: ${path.join(dir, "domain.yaml")} not found; set ZORZO_API_DIR to a zorzo-api checkout (npm run fetch-api makes one in .zorzo-api)`);
  }
  return dir;
}

/** The domain's corpus folder, where the sections' and the posts' Markdown files live. */
export const corpusDir = () => path.join(domainDir(), "corpus");

/** The corpus documents the home page's sections are built from, one file per language: `<name>-<lang>.md`. */
export const SECTION_NAMES = ["faq", "narrative"];

/** The four corpus files the home page's sections are built from (FAQ and narrative), absolute. */
export function sectionFiles() {
  const corpus = corpusDir();
  return SECTION_NAMES.flatMap((name) => ["en", "pt"].map((lang) => path.join(corpus, `${name}-${lang}.md`)));
}

// A corpus file's name is its doc_key, <base>-<lang>; only such a name can be a glob pattern safely
const POST_NAME = /^[a-z0-9][a-z0-9-]*-(?:en|pt)\.md$/;

/**
 * The corpus files of kind `post`, by name: the kind in their front matter is the only mark of a blog post (zorzo-api
 * LLD "Configuration", "Domain values"), never the file name. A front matter that can't be read (a duplicated key
 * too, which the ingest's YAML reader would take silently) or a post whose name isn't a doc_key stops the build,
 * naming the file. Each file is read again only when its modification time changed (`markdownFile`). `corpus` is the
 * corpus folder, the checkout's by default.
 */
export function corpusPostFiles(corpus = corpusDir()) {
  return readdirSync(corpus).filter((name) => name.endsWith(".md")).sort().filter((name) => {
    const { front } = markdownFile(path.join(corpus, name));
    let kind;
    try {
      kind = front === undefined ? undefined : parse(front)?.kind;
    } catch (error) {
      throw new Error(`${name}: its front matter is not readable YAML (${error.message.split("\n")[0]})`);
    }
    if (kind !== "post") return false;
    if (!POST_NAME.test(name)) throw new Error(`${name}: a corpus post's file is named <base>-<en|pt>.md, its doc_key`);
    return true;
  });
}

/** The domain's link_hosts, lowercased: the hosts a link in a post or a section may point to. */
export function linkHosts() {
  const file = path.join(domainDir(), "domain.yaml");
  let hosts;
  try {
    hosts = parse(readFileSync(file, "utf8"))?.link_hosts;
  } catch {
    throw new Error(`zorzo-api: ${file} is not readable YAML`);
  }
  if (!Array.isArray(hosts) || !hosts.length || !hosts.every((h) => typeof h === "string" && h.trim())) {
    throw new Error(`zorzo-api: ${file}: link_hosts must be a list of host names`);
  }
  return hosts.map((h) => h.trim().toLowerCase());
}

let commit = null;
// ZORZO_API_COMMIT: the commit of the checkout a copied domain folder came from, read only for a copy the browser
// tests' build made (tools/build-test.mjs, in .test-tmp/test-build-*); any other build reads its checkout's git
const RECORDED = /^[0-9a-f]{40}(-dirty)?$/;
// the project's .test-tmp/, from the folder the build runs in (the repository root, as ZORZO_API_DIR is read)
const TEST_COPIES = path.resolve(".test-tmp");
const isTestCopy = (dir) => {
  const relative = path.relative(TEST_COPIES, dir);
  return relative.startsWith("test-build-") && !relative.includes("..") && !path.isAbsolute(relative);
};

/** The checkout's commit, with "-dirty" when the domain folder has uncommitted changes; no commit, no build. */
export function apiCommit() {
  if (commit) return commit;
  const dir = apiDir();
  const given = process.env.ZORZO_API_COMMIT;
  if (given !== undefined && isTestCopy(dir)) {
    if (!RECORDED.test(given)) throw new Error(`zorzo-api: ZORZO_API_COMMIT is not a commit (40 hex characters, -dirty allowed)`);
    commit = given;
    return commit;
  }
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  let head, status, top;
  try {
    top = git("rev-parse", "--show-toplevel").trim();
    head = git("rev-parse", "HEAD").trim();
    status = git("status", "--porcelain", "--", DOMAIN);
  } catch {
    throw new Error(`zorzo-api: ${dir} has no git commit to record; the build reads a git checkout of zorzo-api`);
  }
  // a plain folder inside another repository would report that repository's commit
  if (realpathSync(top) !== realpathSync(dir)) throw new Error(`zorzo-api: ${dir} is not the top of a git checkout (git finds ${top}); no git commit to record`);
  if (!COMMIT.test(head)) throw new Error(`zorzo-api: ${dir} has no git commit to record`);
  commit = status.trim() ? `${head}-dirty` : head;
  return commit;
}
