// The default social card (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"): the blog's
// default cover art (src/assets/cover-default.svg, ours) cut to 1200 × 630, with "André de Castro Zorzo" and
// "zorzo.dev.br" in the vendored JetBrains Mono 600 on its dark left side and no other text, so one image serves both
// languages. Made once and committed as src/assets/og-default.png; the build makes the page's JPEG from it (getImage).
// It takes nothing from the brain's poster, a render of the CC BY-SA mesh.
//
// Run with: node tools/make_og_card.mjs   (Playwright's Chromium: npx playwright install chromium)

import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OG_IMAGE } from "../src/lib/figures.mjs";
import { AUTHOR, SITE } from "../src/lib/site.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "src", "assets", "og-default.png");
const { width: WIDTH, height: HEIGHT } = OG_IMAGE;   // Open Graph's large image
const ART = readFileSync(path.join(ROOT, "src", "assets", "cover-default.svg"), "utf8");
const FONT = readFileSync(path.join(ROOT, "public", "assets", "fonts", "jetbrains-mono-latin-600-normal.woff2")).toString("base64");
const FONT_EXT = readFileSync(path.join(ROOT, "public", "assets", "fonts", "jetbrains-mono-latin-ext-600-normal.woff2")).toString("base64");
const HOST = new URL(SITE).host;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Mono"; font-weight: 600; src: url(data:font/woff2;base64,${FONT}) format("woff2"); }
@font-face { font-family: "Mono"; font-weight: 600; src: url(data:font/woff2;base64,${FONT_EXT}) format("woff2"); unicode-range: U+0100-024F; }
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #000104; }
.art { position: absolute; inset: 0; }
.art svg { width: 100%; height: 100%; display: block; }
.text { position: absolute; left: 72px; bottom: 96px; font-family: "Mono", monospace; font-weight: 600; color: #E8EDF5; }
.name { font-size: 46px; line-height: 1.15; max-width: 520px; letter-spacing: -0.01em; }
.host { margin-top: 22px; font-size: 26px; color: #9FE1CB; }
</style></head><body>
<div class="art">${ART.replace("<svg ", '<svg preserveAspectRatio="xMidYMid slice" ')}</div>
<div class="text"><div class="name">${AUTHOR}</div><div class="host">${HOST}</div></div>
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: OUT, type: "png" });
  console.log(`wrote ${path.relative(ROOT, OUT)}`);
} finally {
  await browser.close();
}
