// The site's build (docs/lld.md, "Stack"; zorzo-api ADR 0021): static files, English at / and Portuguese under
// /pt/, a folder with index.html per page, and Markdown through our remark plugins (src/markdown/).

import { unified } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import { SITE } from "./src/lib/site.mjs";
import { linkHosts, sectionFiles } from "./src/lib/zorzo-api.mjs";
import allowlist from "./src/markdown/allowlist.mjs";
import disclosure from "./src/markdown/disclosure.mjs";
import headings from "./src/markdown/headings.mjs";
import links from "./src/markdown/links.mjs";
import notFoundPages from "./src/lib/not-found.mjs";
import { searchCheck } from "./src/lib/search-check.mjs";

// read once at startup: a missing zorzo-api checkout stops the build here, naming the path
const sections = sectionFiles();
const hosts = linkHosts();

export default defineConfig({
  site: SITE,
  // where the content sync keeps its data store (default node_modules/.astro). Its cache key ignores ZORZO_API_DIR,
  // SITE_ROUNDS and our plugins' code, so a build on other content gets its own folder (the tests, build:test)
  cacheDir: process.env.ASTRO_CACHE_DIR || undefined,
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  devToolbar: { enabled: false },
  // the Portuguese 404 page at pt/404.html, where Pages looks for it; then the sitemap (F05-T16: every page in both
  // languages with its alternates, its own i18n option, not Astro's routing; the 404 pages it drops itself, and only
  // slash URLs enter, so no endpoint); then the build's check of every page, which reads the sitemap written
  // (docs/lld.md, "Routes, one language per page", "Search and previews")
  integrations: [
    notFoundPages(["pt"]),
    sitemap({ i18n: { defaultLocale: "en", locales: { en: "en", pt: "pt-BR" } }, filter: (url) => url.endsWith("/") }),
    searchCheck(),
  ],
  markdown: {
    syntaxHighlight: false,
    // smart punctuation off, so the text stays as written; GFM for tables (its other constructs keep their text as
    // written: allowlist.mjs)
    processor: unified({
      smartypants: false,
      gfm: true,
      remarkPlugins: [
        [allowlist, { sectionFiles: sections }],
        [links, { linkHosts: hosts, sectionFiles: sections }],
        [headings, { sectionFiles: sections }],
        // last: it groups the filtered, shifted output of the plugins above into parts that open and close
        [disclosure, { sectionFiles: sections }],
      ],
    }),
  },
});
