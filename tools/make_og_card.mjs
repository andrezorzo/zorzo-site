// The default social card (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"): 1200 × 630,
// "André de Castro Zorzo" and "zorzo.dev.br" in the vendored JetBrains Mono 600 on the dark left side, the brain's
// render (tools/make_poster.py's crop) on the right fading into the background, and the brain's
// credit in a bottom corner, so one image serves both languages. The poster renders the CC BY-SA 4.0 mesh, so the card
// is CC BY-SA 4.0 too and carries the same credit the home page shows (public/assets/data/LICENSE).
// Made once and committed as src/assets/og-default.png; the build makes the page's JPEG from it (getImage).
//
// Run with: node tools/make_og_card.mjs [brain.png]   (Playwright's Chromium: npx playwright install chromium)

import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OG_IMAGE } from "../src/lib/figures.mjs";
import { AUTHOR, SITE } from "../src/lib/site.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "src", "assets", "og-default.png");
const { width: WIDTH, height: HEIGHT } = OG_IMAGE;   // Open Graph's large image
// The brain: a lossless capture when given (the poster tool's crop saved as PNG, before its lossy WebP step), sharper
// than the committed poster.webp, which is the fallback.
const BRAIN_FILE = process.argv[2] ?? path.join(ROOT, "public", "assets", "poster.webp");
const BRAIN_TYPE = BRAIN_FILE.endsWith(".png") ? "image/png" : "image/webp";
const BRAIN = readFileSync(BRAIN_FILE).toString("base64");
const FONT = readFileSync(path.join(ROOT, "public", "assets", "fonts", "jetbrains-mono-latin-600-normal.woff2")).toString("base64");
const FONT_EXT = readFileSync(path.join(ROOT, "public", "assets", "fonts", "jetbrains-mono-latin-ext-600-normal.woff2")).toString("base64");
const HOST = new URL(SITE).host;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Mono"; font-weight: 600; src: url(data:font/woff2;base64,${FONT}) format("woff2"); }
@font-face { font-family: "Mono"; font-weight: 600; src: url(data:font/woff2;base64,${FONT_EXT}) format("woff2"); unicode-range: U+0100-024F; }
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #000104; }
/* the home page's backdrop (src/styles/styles.css, body): dark blue at the brain, fading to black */
body { background: radial-gradient(circle 520px at 68% 46%, #0D1426 0, #05080F 55%, #000104 100%) #000104; }
/* shot on black: screen lets the backdrop show through, as on the home page */
.brain { position: absolute; right: 0px; top: 6px; height: 640px; mix-blend-mode: screen;
  filter: contrast(1.15) saturate(1.3) brightness(1.1);
  -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 14%), linear-gradient(to top, transparent 0%, #000 22%);
  -webkit-mask-composite: source-in; mask-composite: intersect; }
.credit { position: absolute; right: 20px; bottom: 12px; font-family: "Mono", monospace; font-weight: 600; font-size: 9px;
  color: #4A5B85; }
.text { position: absolute; left: 72px; bottom: 96px; font-family: "Mono", monospace; font-weight: 600; color: #E8EDF5; }
.name { font-size: 38px; line-height: 1.15; white-space: nowrap; letter-spacing: -0.01em; }
.host { margin-top: 22px; font-size: 26px; color: #9FE1CB; }
</style></head><body>
<img class="brain" src="data:${BRAIN_TYPE};base64,${BRAIN}" alt="">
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
