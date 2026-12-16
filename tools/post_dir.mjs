// Where a post's own files live (F05-T12; docs/lld.md, "Blog", "Figures"): a round's beside its posts, in
// src/content/rounds/<base>/; a corpus post's in src/content/figures/<base>/. One rule for the tools that write
// there (import_cover.mjs, draw_figures.mjs) and the tests that read there.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The folder of the post `base` under `root`: its round folder when one exists, else its figures folder. */
export function postDir(base, root = ROOT) {
  const round = path.join(root, "src", "content", "rounds", base);
  return existsSync(round) ? round : path.join(root, "src", "content", "figures", base);
}
