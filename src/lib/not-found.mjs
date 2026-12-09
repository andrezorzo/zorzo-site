// Astro writes src/pages/404.astro to 404.html, but src/pages/pt/404.astro to pt/404/index.html. Pages serves a
// path with no file the nearest 404.html up the tree (docs/lld.md, "Edge function"), so after the build the
// Portuguese page moves to pt/404.html.

import { existsSync, renameSync, rmdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** An Astro integration that moves `<prefix>/404/index.html` to `<prefix>/404.html` for each prefix. */
export default function notFoundPages(prefixes) {
  return {
    name: "zorzo-not-found-pages",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const out = fileURLToPath(dir);
        for (const prefix of prefixes) {
          const folder = path.join(out, prefix, "404");
          const written = path.join(folder, "index.html");
          if (!existsSync(written)) throw new Error(`the 404 page under /${prefix}/ was not built at ${written}`);
          renameSync(written, path.join(out, prefix, "404.html"));
          rmdirSync(folder);
        }
      },
    },
  };
}
