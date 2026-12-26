import { test as base, expect, type CDPSession, type Locator, type Page, type Request } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { healthy, isHealth, isTurnstile, TURNSTILE_STUB } from "./outside.mjs";

export { healthy, isHealth, isTurnstile };

/** The two screens the specs measure on: a desktop and a phone. */
export const DESKTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

// The published data of the fixture corpus, produced by the real ingest of zorzo-api's tests/fixtures/corpus
// with the fake embedder. Requests to data/ are answered from it, as the bucket would.
const DATA = path.join(__dirname, "..", "fixtures", "data");
export const manifest = JSON.parse(readFileSync(path.join(DATA, "manifest.json"), "utf8"));
const folder = path.join(DATA, manifest.path.replace(/^data\//, ""));
export const corpus = JSON.parse(readFileSync(path.join(folder, "corpus.json"), "utf8"));
export const examples: { id: string; lang: string; text: string }[] = JSON.parse(readFileSync(path.join(folder, "examples.json"), "utf8"));

// The API's streams recorded over the same fixture database (tools/record_streams.py), validated against the
// SSE schema by streams.spec.ts. Only passages and no-passages are recorded; the answer, abstained, declined,
// blocked, blocked-output, contact, cached, error, no-context, other-language, tools, tool-failures and long-answer streams are written by hand. The page only ever gets one of these files, or a part of one.
const STREAMS = path.join(__dirname, "..", "fixtures", "streams");
export const stream = (name: "passages" | "no-passages" | "error" | "answer" | "abstained" | "declined" | "blocked" | "blocked-output" | "cached" | "contact" | "no-context" | "other-language" | "tools" | "tool-failures" | "long-answer") => readFileSync(path.join(STREAMS, `${name}.sse`), "utf8");
export const isAsk = (url: URL) => url.pathname === "/api/v1/ask";
export const isAskRequest = (r: Request) => isAsk(new URL(r.url()));

/** POST /api/v1/ask answers with this stream body. */
export async function serveStream(page: Page, body: string) {
  await page.route(isAsk, (route) => route.fulfill({ status: 200, contentType: "text/event-stream", body }));
}

/** POST /api/v1/ask answers with a gate refusal: the catalog body, and these headers. */
export async function serveError(page: Page, status: number, code: string, headers: Record<string, string> = {}) {
  await page.route(isAsk, (route) => route.fulfill({
    status, headers, json: { error: { code, message: code, trace_id: "5d1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f" } },
  }));
}

export async function serveTurnstile(page: Page) {
  await page.route(isTurnstile, (route) => route.fulfill({ contentType: "text/javascript", body: TURNSTILE_STUB }));
}

/** GET /api/healthz answers with this status and body. */
export async function serveHealth(page: Page, status: number, body: object) {
  await page.route(isHealth, (route) => route.fulfill({ status, json: body }));
}

export async function serveFixture(page: Page) {
  await page.route((url) => url.pathname.startsWith("/data/"), (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/data\//, "");
    return route.fulfill({ path: path.join(DATA, rel) });
  });
}

/** A browser without WebGL: every canvas refuses a WebGL context. */
export async function withoutWebGL(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : (original as any).call(this, kind, ...rest);
    } as typeof original;
  });
}

export async function askQuestion(page: Page, question: string) {
  await page.locator("#q").fill(question);
  await page.locator("#q").press("Enter");
}

// Every test starts with the published fixture data, a healthy API, the Turnstile stub and the stream with
// passages; a test
// overrides a route by adding its own (the last route added answers first).
export const test = base.extend<{ fixtureData: void }>({
  fixtureData: [async ({ page }, use) => {
    await serveFixture(page);
    await serveHealth(page, 200, healthy);
    await serveTurnstile(page);
    await serveStream(page, stream("passages"));
    await use();
  }, { auto: true }],
});
export { expect };

/**
 * Opens the brain card titled `title`, whose label reads `labelText` (by default the title): its label sits next to its
 * point, and tapping the point opens it. `step` runs at the start of each attempt: on a still page clock it runs a
 * frame, so a missed tap is tried again on a newly drawn frame, not on the same one.
 */
export async function openCard(page: Page, title: string, labelText = title, step?: () => Promise<unknown>) {
  await expect(page.locator("#stage")).toHaveClass(/(^|\s)gl(\s|$)/);
  const label = page.locator("#labels .label", { hasText: new RegExp(`^${labelText}$`) });
  await expect(label).toBeVisible();
  const card = page.locator("#card");
  await expect(async () => {
    await step?.();
    const box = (await label.boundingBox())!;
    const flipped = await label.evaluate((el) => el.classList.contains("flip"));
    await page.mouse.click(flipped ? box.x + box.width + 8 : box.x - 6, box.y + 8);
    await expect(card).toBeVisible({ timeout: 1000 });
    await expect(card.locator("h3")).toHaveText(title, { timeout: 1000 });
  }).toPass();
  return card;
}

/** Waits until no animation runs in the locator's elements or their descendants. */
export async function settled(locator: Locator) {
  await expect.poll(() => locator.evaluateAll((els) => els.flatMap((el) => el.getAnimations({ subtree: true })).length)).toBe(0);
}

/** Runs `fn` on a CDP session, with the DOM node of the `index`th element matching `selector`. */
async function withNode<T>(page: Page, selector: string, index: number, fn: (cdp: CDPSession, nodeId: number) => Promise<T>) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
    if (nodeIds[index] === undefined) throw new Error(`no element ${index} of ${selector}: ${nodeIds.length} match`);
    return await fn(cdp, nodeIds[index]);
  } finally {
    await cdp.detach();
  }
}

/**
 * The accessible name Chromium's own accessibility tree gives the `index`th element matching `selector`: what a
 * screen reader is handed (Playwright's `toHaveAccessibleName` computes the name itself).
 */
export const treeName = (page: Page, selector: string, index = 0) => withNode(page, selector, index, async (cdp, nodeId) => {
  const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
  return String(nodes[0].name?.value ?? "");
});

/**
 * What Chromium's accessibility tree holds as text under the `index`th element matching `selector`, for an element
 * with no name of its own (a paragraph, a list item): its StaticText nodes in order, the drawn marks included.
 */
export const treeText = (page: Page, selector: string, index = 0) => withNode(page, selector, index, async (cdp, nodeId) => {
  const { node } = await cdp.send("DOM.describeNode", { nodeId });
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const start = nodes.find((n) => n.backendDOMNodeId === node.backendNodeId);
  if (!start) throw new Error(`element ${index} of ${selector} is not in the accessibility tree`);
  const text = (n: typeof nodes[number]): string => n.role?.value === "StaticText" ? String(n.name?.value ?? "") : (n.childIds ?? []).map((id) => text(byId.get(id)!)).join("");
  return text(start);
});

/** The computed `content` of the element's `::before`. */
export const markContent = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el, "::before").content);

/** A post page's path: a round or a corpus post, in either language (not the index or a series page). */
const POST_PATH = /^(\/pt)?\/blog\/(?!series\/)[^/]+\/$/;
// the site the tests serve, as `npm run build:test` built it (playwright.config.ts)
const BUILT = path.join(__dirname, "..", "..", "dist-test");
let postPaths: string[] | undefined;

/**
 * Every post page the English and the Portuguese blog index link (in their `main`), once each, read from the served
 * build's files: once per worker, on the first call (the files exist only once the web server has built them).
 */
export function indexedPostPaths() {
  postPaths ??= ["blog", path.join("pt", "blog")].flatMap((index) => {
    const html = readFileSync(path.join(BUILT, index, "index.html"), "utf8");
    const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
    const hrefs = [...main.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)].map(([, href]) => href);
    return [...new Set(hrefs.filter((href) => POST_PATH.test(href)))];
  });
  return postPaths;
}

/** The page shows no sideways scroll: its document is no wider than the window. */
export async function expectNoSidewaysScroll(page: Page, label?: string) {
  const [scrollWidth, clientWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scrollWidth, label).toBeLessThanOrEqual(clientWidth);
}

// A fixed start for a page clock the test drives: before the page loads, so no page timer or frame runs on real time
const CLOCK_START = new Date("2026-01-01T00:00:00Z").getTime();
/** One animation frame of a driven page clock. */
export const FRAME_MS = 16;

/**
 * Starts the page's clock paused, before the page loads: a frame (the brain's turn, its sway, a label's place) or a
 * timer moves only when the test runs the clock, so the page holds still between the test's steps.
 */
export async function stillClock(page: Page) {
  await page.clock.pauseAt(CLOCK_START);
}

// The most frames a frame poll runs before it fails: 10 s of page time, far past any wait the tests have (the slowest,
// the card hiding after a tap on empty canvas, takes 10)
const MAX_FRAMES = 600;

/**
 * Runs the still clock one frame at a time, reading `state` after each, until `holds` is true of it (by default, until
 * the state is `true`); fails after MAX_FRAMES frames, naming `what` and the last state read. Bounded by page time, not
 * real time, so it is only for state that waits on page time (frames, page timers): a state that waits on the network
 * (a fetch, a script) is waited for in real time first, with a locator or a response, since frames can run out before
 * a response lands and move page timers on (a fetch's timeout) while they wait.
 */
export async function frames<T>(page: Page, what: string, state: () => Promise<T>, holds: (value: T) => boolean = (value) => value === true) {
  let last: T | undefined;
  for (let n = 0; n < MAX_FRAMES; n++) {
    await page.clock.runFor(FRAME_MS);
    last = await state();
    if (holds(last)) return;
  }
  throw new Error(`${what}: not reached after ${MAX_FRAMES} frames; last state ${JSON.stringify(last)}`);
}

/**
 * Asks `question` on a still page clock and returns its request once the page has sent it. The Turnstile stub's
 * script comes over the network, so the test waits for it in real time; the stub's token comes on a page timer, so
 * frames run until the question goes out.
 */
export async function sendQuestion(page: Page, question: string) {
  let sent: Request | undefined;
  const onRequest = (r: Request) => { if (isAskRequest(r)) sent ??= r; };
  page.on("request", onRequest);
  try {
    await askQuestion(page, question);
    // the stub itself: `window.turnstile` is the page's #turnstile element until the script replaces it
    await expect.poll(() => page.evaluate(() => typeof (window as any).turnstile?.execute === "function")).toBe(true);
    await frames(page, "the question is sent", async () => sent !== undefined);
  } finally {
    page.off("request", onRequest);
  }
  return sent!;
}
