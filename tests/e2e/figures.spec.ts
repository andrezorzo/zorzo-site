import { expect, indexedPostPaths, test } from "./fixtures";
import type { Locator, Page } from "@playwright/test";
import { COVER_MAX_BYTES, COVER_SVG_MAX_BYTES, FIGURE_MAX_BYTES, MOTION_MAX_SECONDS } from "../../src/lib/figures.mjs";

// F05-T12: the figures and covers on the page (docs/lld.md, "Blog", "Figures"). AC2 step 4: the one moving diagram,
// "The path of a question" (a fixture copy in notes-on-the-site, "What I measured"), plays once when it is in view,
// can be played again, and stays still, whole and lit, under reduced motion or without JavaScript. AC3: every cover
// and figure image comes from the site's /_astro/, as WebP (or SVG for the default art), within its byte limit and
// at about the size it is drawn; the cover loads first and the figures below the fold only when scrolled to.

const NOTES = "/blog/notes-on-the-site/";
const MOVING = 'figure[data-motion]';
const REPLAY = { en: "Play again", pt: "Reproduzir de novo" };
// how long a still check watches for motion: the dot moves several units a frame while it plays
const SETTLE_MS = 300;
// the gap between the two reads of a steady dot: longer than the last 2 % of its pass (about 84 ms of 4.2 s), when
// it is already hidden but still travels
const STEADY_MS = 120;
const END_MARGIN_MS = 1_000;
// Chromium starts a lazy image up to this far below the window (its widest load-in distance, for a connection of
// unknown type), so only a figure farther down is surely not requested before the scroll
const LAZY_MARGIN_PX = 3_000;
const BASE_TIMEOUT_MS = 30_000;
const PER_POST_TIMEOUT_MS = 3_000;
const WIDE = { width: 1440, height: 900 };

/** The opacity of the moving figure's dot. */
const dotOpacity = (figure: Locator) => figure.locator(".dg-dot").evaluate((el) => getComputedStyle(el).opacity);
/** The opacity of each box of the moving figure. */
const boxes = (figure: Locator) => figure.locator(".dg-node").evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
/** Whether the moving figure is at rest: the dot gone, the whole diagram lit. */
const atRest = async (figure: Locator) => (await dotOpacity(figure)) === "0" && (await boxes(figure)).every((o) => o === "1");
/** The dot's position relative to the figure, so a scroll doesn't count as motion. */
const dotInFigure = (figure: Locator) => figure.evaluate((el) => {
  const svg = el.querySelector("svg")!.getBoundingClientRect(), d = el.querySelector(".dg-dot")!.getBoundingClientRect();
  return `${Math.round(d.x - svg.x)},${Math.round(d.y - svg.y)}`;
});

/**
 * Whether the moving figure has ended: at rest, and its dot in the same place across two reads STEADY_MS apart. The
 * dot hides at keyTimes 0.98 of its pass and keeps moving until the pass ends, so opacity alone ends too early.
 */
async function ended(page: Page, figure: Locator) {
  if (!(await atRest(figure))) return false;
  const before = await dotInFigure(figure);
  await page.waitForTimeout(STEADY_MS);
  return (await dotInFigure(figure)) === before && atRest(figure);
}

/** The dot stays where it is for SETTLE_MS. */
async function expectNoMotion(page: Page, figure: Locator, message: string) {
  const before = await dotInFigure(figure);
  await page.waitForTimeout(SETTLE_MS);
  expect(await dotInFigure(figure), message).toBe(before);
}

async function expectStill(page: Page, figure: Locator) {
  await figure.scrollIntoViewIfNeeded();
  await expectNoMotion(page, figure, "nothing moves");
  expect(await dotOpacity(figure), "the dot isn't shown at rest").toBe("0");
  expect(new Set(await boxes(figure)), "the whole diagram lit").toEqual(new Set(["1"]));
  await expect(figure.locator(".figure-replay")).toBeHidden();
}

test.describe("the path of a question", () => {
  test.use({ viewport: WIDE });

  for (const lang of ["en", "pt"] as const) {
    test(`the path of a question plays once in view and again on the button (${lang})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto(lang === "pt" ? `/pt${NOTES}` : NOTES);
      const figure = page.locator(MOVING);
      await expect(figure).toHaveCount(1);
      // still before it is in view
      const rest = await dotInFigure(figure);
      expect(await dotOpacity(figure)).toBe("0");
      await figure.scrollIntoViewIfNeeded();
      const started = Date.now();
      await expect.poll(() => dotInFigure(figure), { message: "the dot travels once in view" }).not.toBe(rest);
      expect(await boxes(figure), "the boxes ahead of the dot wait unlit").toContain("0.3");
      const replay = figure.getByRole("button", { name: REPLAY[lang] });
      await expect(replay).toBeVisible();
      // it ends within MOTION_MAX_SECONDS on its rest state: the whole diagram lit, the dot gone
      const left = MOTION_MAX_SECONDS * 1000 + END_MARGIN_MS - (Date.now() - started);
      await expect.poll(() => ended(page, figure), { message: "it ends lit, the dot gone", timeout: Math.max(1, left) }).toBe(true);
      await expectNoMotion(page, figure, "it played once and stopped");
      // scrolled away and back, it doesn't start again by itself
      const end = await dotInFigure(figure);
      await page.evaluate(() => window.scrollTo(0, 0));
      await figure.scrollIntoViewIfNeeded();
      await page.waitForTimeout(SETTLE_MS);
      expect(await dotInFigure(figure), "once only").toBe(end);
      expect(await atRest(figure), "once only").toBe(true);
      // the button plays it again
      await replay.click();
      await expect.poll(() => dotOpacity(figure), { message: "the button plays it again" }).toBe("1");
    });
  }

  test("the path of a question stays still under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(NOTES);
    await expectStill(page, page.locator(MOVING));
  });

  test("the path of a question stays still without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: WIDE, baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    await page.goto(NOTES);
    await expectStill(page, page.locator(MOVING));
    await context.close();
  });
});

type Shown = { src: string; srcset: string; natural: number; drawn: number; kind: "cover" | "figure"; loading: string | null; priority: string | null };

/** Every cover and figure <img> of the page, after it is scrolled to its end so every lazy figure has loaded. */
async function shownImages(page: Page): Promise<Shown[]> {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  const imgs = page.locator(".post-hero .post-cover img, .doc figure img");
  await expect.poll(() => imgs.evaluateAll((els) => els.every((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0))).toBe(true);
  return imgs.evaluateAll((els) => els.map((el) => {
    const img = el as HTMLImageElement;
    return {
      src: img.currentSrc, srcset: img.srcset, natural: img.naturalWidth, drawn: img.getBoundingClientRect().width,
      kind: img.closest(".post-cover") ? "cover" : "figure", loading: img.getAttribute("loading"), priority: img.getAttribute("fetchpriority"),
    } as Shown;
  }));
}

for (const [width, height, scale] of [[1440, 900, 1], [390, 844, 2]]) {
  test.describe(`at ${width} px, scale ${scale}`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: scale });

    test(`covers and figures load from the site, compressed, at the size shown, at ${width} px`, async ({ page }) => {
      const posts = await indexedPostPaths(page);
      test.setTimeout(BASE_TIMEOUT_MS + posts.length * PER_POST_TIMEOUT_MS);
      expect(posts).toContain(NOTES);
      const sizes = new Map<string, number>();
      for (const urlPath of posts) {
        await page.goto(urlPath);
        const origin = new URL(page.url()).origin;
        for (const img of await shownImages(page)) {
          const url = new URL(img.src);
          const where = `${urlPath}: ${img.src}`;
          expect(url.origin, where).toBe(origin);
          expect(url.pathname, where).toMatch(/^\/_astro\//);
          const svg = url.pathname.endsWith(".svg");
          expect(svg || url.pathname.endsWith(".webp"), `${where}: WebP or SVG`).toBe(true);
          if (svg) expect(img.kind, `${where}: only a cover (or the default art) is an SVG <img>`).toBe("cover");
          if (!sizes.has(img.src)) sizes.set(img.src, (await (await page.request.get(img.src)).body()).length);
          const max = svg ? COVER_SVG_MAX_BYTES : img.kind === "cover" ? COVER_MAX_BYTES : FIGURE_MAX_BYTES;
          expect(sizes.get(img.src)!, `${where}: at most ${max} bytes`).toBeLessThanOrEqual(max);
          if (!svg) {
            // at most twice the drawn width at this scale, or the smallest file it offers
            const offered = img.srcset.split(",").map((c) => Number(c.trim().split(/\s+/)[1]?.replace(/w$/, ""))).filter(Boolean);
            const smallest = Math.min(...offered);
            expect(img.natural <= 2 * img.drawn * scale || img.natural <= smallest, `${where}: ${img.natural} px for ${img.drawn} px drawn`).toBe(true);
          }
        }
      }
    });
  });
}

test.describe("loading", () => {
  test.use({ viewport: WIDE });

  test("figures below the fold load lazily", async ({ page }) => {
    const posts = await indexedPostPaths(page);
    test.setTimeout(BASE_TIMEOUT_MS + posts.length * PER_POST_TIMEOUT_MS);
    for (const urlPath of posts) {
      const requested = new Set<string>();
      const listen = (request: { url: () => string; resourceType: () => string }) => { if (request.resourceType() === "image") requested.add(request.url()); };
      page.on("request", listen);
      await page.goto(urlPath);
      await page.waitForLoadState("load");
      const cover = page.locator(".post-hero .post-cover img");
      await expect(cover, urlPath).toHaveAttribute("loading", "eager");
      await expect(cover, urlPath).toHaveAttribute("fetchpriority", "high");
      const figures = await page.locator(".doc figure img").evaluateAll((els) => els.map((el) => {
        const img = el as HTMLImageElement;
        return { loading: img.getAttribute("loading"), top: img.getBoundingClientRect().top, srcset: img.srcset, src: img.src };
      }));
      for (const figure of figures) {
        expect(figure.loading, urlPath).toBe("lazy");
        if (figure.top <= 900 + LAZY_MARGIN_PX) continue;
        const files = [figure.src, ...figure.srcset.split(",").map((c) => new URL(c.trim().split(/\s+/)[0], page.url()).href)];
        expect(files.filter((f) => requested.has(f)), `${urlPath}: a figure ${Math.round(figure.top)} px down was requested before the scroll`).toEqual([]);
      }
      page.off("request", listen);
    }
  });
});
