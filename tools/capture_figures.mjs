#!/usr/bin/env node
// Captures the site's figures of the blog posts (zorzo-api F05-T12, plan "Figures: kinds, and how each is made",
// "Captures"), in one language per run, each written `<name>-<lang>.png`. A manual tool, not CI; it only reads the
// pages. Phone layout: a 390 × 844 viewport at 3× (380 px wide for the answer panel, below), each crop at most
// PHONE_MAX_CSS wide, so a 360 px phone shows it at 0.87 or more of its size (F02-T38's rule).
//
// From the real build (`npm run serve`, at --site), with data/ copied from a local ingest of the real corpus
// (AGENTS.md, "Use the API's published data"):
// - home-page: the home page's first screen down to the question box: the brain with its points of light, the intro
//   and the question box;
// - brain: the brain alone (the page's other layers hidden), cropped to make_poster.py's box around it.
// Both draw the brain with WebGL in headless Chromium as make_poster.py does (SwiftShader, `?tier=2`, the shot taken
// BRAIN_SETTLE_MS after the page started, before the idle sway begins), so they run with motion allowed: with
// reduced motion the page never starts the brain. /api/healthz is answered healthy and Turnstile by a stub, so no
// API runs and nothing reaches Cloudflare.
//
// From the browser tests' build (`npm run build:test`, then `python3 tools/serve.py 4174 --root dist-test`, at
// --test-site), as the Playwright tests do (tests/e2e/fixtures.ts):
// - answer-panel: the answer panel after a question, /api/v1/ask answered by tests/fixtures/streams/answer.sse and
//   /data/ by tests/fixtures/data/ (the recorded stream's ids belong to that corpus); reduced motion, so the panel is
//   drawn at once.
//
// The PNGs are written as the browser takes them; the palette reduction (Pillow's quantize(256)) is a later step,
// in the zorzo-api task's capture.md.
//
//   node tools/capture_figures.mjs --lang <en|pt> [--site <url>] [--test-site <url>] [--only <name,…>] [--out <dir>]
//
// --site defaults to http://127.0.0.1:4173, --test-site to http://127.0.0.1:4174; --only takes some of the figures
// (only those need their server); the PNGs go to <dir> (default: a new folder under the OS temp dir). Exit code 1 if
// a figure fails, 2 on a usage error.

import { chromium } from "@playwright/test";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const USAGE = "usage: node tools/capture_figures.mjs --lang <en|pt> [--site <url>] [--test-site <url>] [--only <name,…>] [--out <dir>]";
const LANGS = ["en", "pt"];
const SITE = "http://127.0.0.1:4173"; // npm run serve
const TEST_SITE = "http://127.0.0.1:4174"; // the browser tests' port (playwright.config.ts)
const VIEWPORT = { width: 390, height: 844 };
// The answer panel spans the viewport less 20 px, 370 px at 390: its figure takes a 380 px viewport so the panel is
// PHONE_MAX_CSS wide.
const ANSWER_VIEWPORT = { width: 380, height: 844 };
const SCALE = 3;
const PHONE_MAX_CSS = 360;
const MARGIN = 6; // CSS px of the page around a panel, as the dashboard's figures
// Software WebGL, as the browser tests and make_poster.py draw the brain.
const GL_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const LOAD_TIMEOUT_MS = 60_000;
// make_poster.py's shot time: after the brain's first frames, before the idle sway starts (scene.js, 2.5 s idle).
const BRAIN_SETTLE_MS = 1600;
// make_poster.py's box around the brain on a portrait screen, in brain units u from its centre (cx = W/2,
// cy = 0.31 H, u = min(0.46 W, 0.27 H): targetGeo in src/scripts/scene/scene.js); its width is capped at
// PHONE_MAX_CSS around the centre.
const BRAIN_CY = 0.31;
const BRAIN_U = { width: 0.46, height: 0.27 };
const BRAIN_BOX = { top: 0.7, bottom: 1.34 };
// The layers over the brain the `brain` figure hides: everything in the stage but the canvas and its labels.
const BRAIN_ONLY = ".stage > *:not(.scene):not(.labels):not(.leader) { display: none !important; }";
const HOME_ASK = "#ask"; // the home page's question box, where the home-page figure ends
const DATA = path.join(ROOT, "tests", "fixtures", "data");
const ANSWER_STREAM = path.join(ROOT, "tests", "fixtures", "streams", "answer.sse");
const QUESTION = { en: "Which AWS services has he used?", pt: "Quais serviços da AWS ele já usou?" };
const ANSWER_CLAIMS = 4; // the claims answer.sse publishes (tests/e2e/answer.spec.ts)
const HEALTHY = { status: "ok", mode: "normal", db: "ok" };
// Cloudflare's Turnstile replaced by a stub that hands out a token at once (tests/e2e/fixtures.ts's, trimmed).
const TURNSTILE_STUB = `window.turnstile = { render(el, o) { this.o = o; return "widget"; },
  execute() { setTimeout(() => this.o.callback("capture-token")); }, reset() {} };`;

const FIGURES = [
  { name: "home-page", server: "site", motion: true, shoot: homePage },
  { name: "brain", server: "site", motion: true, shoot: brain },
  { name: "answer-panel", server: "test", motion: false, viewport: ANSWER_VIEWPORT, shoot: answerPanel },
];

function usage(message) {
  if (message) console.error(message);
  console.error(USAGE);
  process.exit(2);
}

let parsed;
try {
  parsed = parseArgs({
    options: {
      lang: { type: "string" },
      site: { type: "string", default: SITE },
      "test-site": { type: "string", default: TEST_SITE },
      only: { type: "string" },
      out: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (error) {
  usage(error.message);
}
const opts = parsed.values;
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!LANGS.includes(opts.lang)) usage(`--lang must be one of ${LANGS.join(", ")}`);
const lang = opts.lang;
const names = FIGURES.map((figure) => figure.name);
const only = opts.only ? opts.only.split(",").map((name) => name.trim()).filter(Boolean) : names;
const unknown = only.filter((name) => !names.includes(name));
if (unknown.length || !only.length) usage(`--only takes ${names.join(", ")}`);
const servers = { site: opts.site.replace(/\/$/, ""), test: opts["test-site"].replace(/\/$/, "") };
// The home page in the run's language (?lang=en keeps the root's redirect from following the browser's language).
const homeOf = (server) => `${server}${lang === "pt" ? "/pt/" : "/?lang=en"}`;

/* Shared by every figure: a healthy API and the Turnstile stub, so nothing leaves the machine but the page's own
   requests. */
async function stubOutside(page) {
  await page.route((url) => url.pathname === "/api/healthz", (route) => route.fulfill({ status: 200, json: HEALTHY }));
  await page.route((url) => url.hostname === "challenges.cloudflare.com",
    (route) => route.fulfill({ contentType: "text/javascript", body: TURNSTILE_STUB }));
}

/* Opens the home page with the brain at full quality, waits for its first frames and the typed intro, then holds
   until BRAIN_SETTLE_MS after the page started. */
async function openWithBrain(page, server) {
  const url = new URL(homeOf(server));
  url.searchParams.set("tier", "2");
  await page.goto(url.href);
  await page.locator("#stage.ready.gl").waitFor({ timeout: LOAD_TIMEOUT_MS });
  await page.waitForFunction(() => {
    const typed = document.getElementById("typed");
    return typed.textContent === typed.dataset.text;
  }, null, { timeout: LOAD_TIMEOUT_MS });
  await page.evaluate(() => document.fonts.ready);
  const left = await page.evaluate((settle) => settle - performance.now(), BRAIN_SETTLE_MS);
  if (left > 0) await page.waitForTimeout(left);
}

/* The PHONE_MAX_CSS-wide strip around the viewport's centre, from `top`, `height` tall. */
function centred(top, height) {
  return { x: (VIEWPORT.width - PHONE_MAX_CSS) / 2, y: top, width: PHONE_MAX_CSS, height };
}

async function homePage(page) {
  await openWithBrain(page, servers.site);
  // The first screen down to the question box: the suggestions and the credit below it took the figure's WebP over
  // FIGURE_MAX_BYTES (src/lib/figures.mjs).
  const ask = await page.locator(HOME_ASK).boundingBox();
  if (!ask) throw new Error("the question box isn't shown");
  return centred(0, Math.min(VIEWPORT.height, ask.y + ask.height + MARGIN));
}

async function brain(page) {
  await openWithBrain(page, servers.site);
  await page.addStyleTag({ content: BRAIN_ONLY });
  const u = Math.min(BRAIN_U.width * VIEWPORT.width, BRAIN_U.height * VIEWPORT.height);
  const cy = BRAIN_CY * VIEWPORT.height;
  return centred(cy - BRAIN_BOX.top * u, (BRAIN_BOX.top + BRAIN_BOX.bottom) * u);
}

async function answerPanel(page) {
  await page.route((url) => url.pathname.startsWith("/data/"), (route) => {
    const relative = new URL(route.request().url()).pathname.replace(/^\/data\//, "");
    return route.fulfill({ path: path.join(DATA, relative) });
  });
  const stream = readFileSync(ANSWER_STREAM, "utf8");
  await page.route((url) => url.pathname === "/api/v1/ask",
    (route) => route.fulfill({ status: 200, contentType: "text/event-stream", body: stream }));
  await page.goto(homeOf(servers.test));
  await page.locator("#stage.ready").waitFor({ timeout: LOAD_TIMEOUT_MS });
  await page.locator("#q").fill(QUESTION[lang]);
  await page.locator("#q").press("Enter");
  await page.locator("#ansText .claim").nth(ANSWER_CLAIMS - 1).waitFor({ timeout: LOAD_TIMEOUT_MS });
  await page.locator("#ansText:not(.draft)").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const box = await page.locator("#answer").boundingBox();
  if (!box) throw new Error("the answer panel isn't shown");
  if (box.width > PHONE_MAX_CSS) throw new Error(`the answer panel is ${box.width} px wide, over ${PHONE_MAX_CSS}`);
  const margin = Math.min(MARGIN, (PHONE_MAX_CSS - box.width) / 2);
  const scrollY = await page.evaluate(() => window.scrollY); // the clip of a full-page shot is relative to the page
  return { x: box.x - margin, y: box.y + scrollY - margin, width: box.width + 2 * margin, height: box.height + 2 * margin };
}

const out = opts.out ?? mkdtempSync(path.join(tmpdir(), "site-figures-"));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: GL_ARGS });
let failed = false;
try {
  for (const figure of FIGURES.filter((figure) => only.includes(figure.name))) {
    const file = `${figure.name}-${lang}.png`;
    const context = await browser.newContext({
      viewport: figure.viewport ?? VIEWPORT,
      deviceScaleFactor: SCALE,
      locale: lang === "pt" ? "pt-BR" : "en-US",
      reducedMotion: figure.motion ? "no-preference" : "reduce",
    });
    try {
      const page = await context.newPage();
      await stubOutside(page);
      const clip = await figure.shoot(page);
      const shot = path.join(out, file);
      await page.screenshot({ path: shot, clip, fullPage: true, animations: figure.motion ? "allow" : "disabled" });
      console.log(`${shot}  ${Math.round(clip.width * SCALE)} × ${Math.round(clip.height * SCALE)}`);
    } catch (error) {
      failed = true;
      console.error(`${file}: ${error.message}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
