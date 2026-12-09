// What the build reads from zorzo-api (docs/lld.md, "Stack" and "Corpus sections"): the checkout named by
// ZORZO_API_DIR (default ../zorzo-api, beside this repository), of which only the domain folder is read, and the
// commit the build used, recorded on every page. Any missing piece stops the build, naming the path.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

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

/** The checkout's commit, with "-dirty" when the domain folder has uncommitted changes; no commit, no build. */
export function apiCommit() {
  if (commit) return commit;
  const dir = apiDir();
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
