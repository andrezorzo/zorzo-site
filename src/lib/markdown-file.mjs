// A Markdown file as the content checks read it (src/content.config.ts): its front matter, as Astro extracts it,
// whether that front matter is YAML, and its body. Read again only when the file's modification time changed, so
// an edit under `astro dev` is checked against the new text.

import { extractFrontmatter } from "@astrojs/markdown-remark";
import { readFileSync, statSync } from "node:fs";

// the fence Astro reads the front matter by: `---` for YAML, `+++` for TOML (@astrojs/internal-helpers,
// frontmatter.js, `frontmatterTypeRE`)
const FENCE = /(?:^\uFEFF?|^\s*\n)(---|\+\+\+)/;
const FRONT_MATTER = /^\uFEFF?\s*---\r?\n[\s\S]*?\r?\n---\r?\n?/;

const files = new Map();   // path → { mtimeMs, file }

/** { front, yaml, body }: `front` the front matter's text (undefined with none), `yaml` true for a `---` fence. */
export function markdownFile(filePath) {
  const { mtimeMs } = statSync(filePath);
  const cached = files.get(filePath);
  if (cached?.mtimeMs === mtimeMs) return cached.file;
  const source = readFileSync(filePath, "utf8");
  const front = extractFrontmatter(source);
  const file = { front, yaml: front !== undefined && FENCE.exec(source)?.[1] === "---", body: source.replace(FRONT_MATTER, "") };
  files.set(filePath, { mtimeMs, file });
  return file;
}
