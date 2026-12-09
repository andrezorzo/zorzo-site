// The site's build (docs/lld.md, "Stack"; zorzo-api ADR 0021): static files, English at / and Portuguese under
// /pt/, a folder with index.html per page, and Markdown through our remark plugins (src/markdown/).

import { unified } from "@astrojs/markdown-remark";
import { defineConfig } from "astro/config";
import path from "node:path";
import { domainDir, linkHosts } from "./src/lib/zorzo-api.mjs";
import allowlist from "./src/markdown/allowlist.mjs";
import headings from "./src/markdown/headings.mjs";
import links from "./src/markdown/links.mjs";

// read once at startup: a missing zorzo-api checkout stops the build here, naming the path
const corpusDir = path.join(domainDir(), "corpus");
const hosts = linkHosts();

export default defineConfig({
  site: "https://zorzo.dev.br",
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  i18n: {
    defaultLocale: "en",
    locales: ["en", "pt"],
    routing: { prefixDefaultLocale: false },
  },
  devToolbar: { enabled: false },
  markdown: {
    syntaxHighlight: false,
    // smart punctuation off, so the text stays as written; GFM for tables (its other constructs keep their text)
    processor: unified({
      smartypants: false,
      gfm: true,
      remarkPlugins: [
        [allowlist, { corpusDir }],
        [links, { linkHosts: hosts, corpusDir }],
        [headings, { corpusDir }],
      ],
    }),
  },
});
