// The default social card (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"): 1200 × 630,
// "André de Castro Zorzo" and "zorzo.dev.br" in the vendored JetBrains Mono 600 on the dark left side, the brain's
// poster (public/assets/poster.webp, tools/make_poster.py) on the right fading into the background, and the brain's
// credit in a bottom corner, so one image serves both languages. The poster renders the CC BY-SA 4.0 mesh, so the card
// is CC BY-SA 4.0 too and carries the same credit the home page shows (public/assets/data/LICENSE).
// Made once and committed as src/assets/og-default.png; the build makes the page's JPEG from it (getImage).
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
const POSTER = readFileSync(path.join(ROOT, "public", "assets", "poster.webp")).toString("base64");
const FONT = readFileSync(path.join(ROOT, "public", "assets", "fonts", "jetbrains-mono-latin-600-normal.woff2")).toString("base64");
const FONT_EXT = readFileSync(path.join(ROOT, "public", "assets", "fonts", "jetbrains-mono-latin-ext-600-normal.woff2")).toString("base64");
const HOST = new URL(SITE).host;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Mono"; font-weight: 600; src: url(data:font/woff2;base64,${FONT}) format("woff2"); }
@font-face { font-family: "Mono"; font-weight: 600; src: url(data:font/woff2;base64,${FONT_EXT}) format("woff2"); unicode-range: U+0100-024F; }
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #000104; }
.brain { position: absolute; right: 0px; top: 6px; height: 640px;
  -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 34%), linear-gradient(to top, transparent 0%, #000 22%);
  -webkit-mask-composite: source-in; mask-composite: intersect; }
.credit { position: absolute; right: 20px; bottom: 12px; font-family: "Mono", monospace; font-weight: 600; font-size: 9px;
  color: #4A5B85; }
.text { position: absolute; left: 72px; bottom: 96px; font-family: "Mono", monospace; font-weight: 600; color: #E8EDF5; }
.name { font-size: 38px; line-height: 1.15; white-space: nowrap; letter-spacing: -0.01em; }
.host { margin-top: 22px; font-size: 26px; color: #9FE1CB; }
</style></head><body>
<img class="brain" src="data:image/webp;base64,${POSTER}" alt="">
<div class="text"><div class="name">${AUTHOR}</div><div class="host">${HOST}</div></div>
<div class="credit">3D brain: Nevit Dilmen, NIH 3D · CC BY-SA 4.0</div>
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
