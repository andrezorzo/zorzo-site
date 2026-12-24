import { expect, indexedPostPaths, PHONE, DESKTOP, test } from "./fixtures";
import type { Locator, Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { CARD_EAGER, CARD_MAX_BYTES } from "../../src/lib/figures.mjs";

// F05-T29, AC1 and AC2: the blog's index and its series pages show each post as a card (cover or default art, title,
// summary, date, series line), in a grid that fits every width, with images the page's own origin serves compressed
// and at the size shown. Every post the indexes link is checked, so a new post is covered with no test change; what
// each card shows comes from the post's figures file, read as the build reads it (docs/lld.md, "Blog").

const ROOT = path.join(__dirname, "..", "..");
const STRINGS = {
  en: JSON.parse(readFileSync(path.join(ROOT, "src", "i18n", "en.json"), "utf8")),
  pt: JSON.parse(readFileSync(path.join(ROOT, "src", "i18n", "pt.json"), "utf8")),
};
const FIGURES_DIRS = [
  path.join(ROOT, "tests", "fixtures", "figures"),
  path.join(ROOT, "src", "content", "figures"),
  path.join(ROOT, "tests", "fixtures", "rounds"),
];
const ROUND_SLUG = /^\d{4}-\d\d-\d\d-/;   // a round's folder name starts with its date
const GEOMETRY_TOLERANCE_PX = 1;
const RATIO = 16 / 9;
const MAX_DRAWN_FACTOR = 2;   // a WebP may be at most twice as wide as drawn, times the screen's scale
const SCALE = 2;
const SCROLL_STEP_MS = 100;
const IMAGES_TIMEOUT_MS = 15_000;
const BASE_TIMEOUT_MS = 30_000;
const PER_PAGE_TIMEOUT_MS = 3_000;

const LANGS = ["en", "pt"] as const;
const indexPath = (lang: "en" | "pt") => (lang === "en" ? "/blog/" : "/pt/blog/");
const langOf = (urlPath: string) => (urlPath.startsWith("/pt/") ? "pt" : "en");
const slugOf = (href: string) => href.replace(/^\/pt/, "").split("/")[2];
const figuresFile = (slug: string) => {
  const file = FIGURES_DIRS.map((dir) => path.join(dir, slug, "figures.yaml")).find((f) => existsSync(f));
  return file ? (parse(readFileSync(file, "utf8")) ?? {}) : {};
};

/** The series the index shows: each group's slug (from its name link) and the hrefs of the cards inside a group. */
async function readSeries(page: Page) {   // on an index page
  const found = await page.evaluate(() => ({
    slugs: [...document.querySelectorAll("main a.series-name")].map((a) => a.getAttribute("href")!.split("/").filter(Boolean).pop()!),
    members: [...document.querySelectorAll("main section.series-group li.post-card .post-card-title a")].map((a) => a.getAttribute("href")!),
  }));
  expect(found.slugs.length, "the index shows series").toBeGreaterThan(0);
  return { slugs: found.slugs, members: new Set(found.members) };
}

/** What a card shows, read from the page. */
async function readCard(card: Locator) {
  return card.evaluate((el) => {
    const text = (selector: string) => el.querySelector(selector)?.textContent?.trim() ?? null;
    const img = el.querySelector<HTMLImageElement>(".post-card-image img");
    return {
      href: el.querySelector(".post-card-title a")?.getAttribute("href") ?? null,
      links: el.querySelectorAll("a").length,
      title: text(".post-card-title a"),
      summary: text(".post-card-summary"),
      datetime: el.querySelector(".post-card-date time[datetime]")?.getAttribute("datetime") ?? null,
      date: text(".post-card-date time"),
      series: text(".post-card-series"),
      seriesLinks: el.querySelectorAll(".post-card-series a").length,
      cover: el.getAttribute("data-cover"),
      src: img?.getAttribute("src") ?? null,
      alt: img?.getAttribute("alt") ?? null,
      loaded: !!img && img.complete && img.naturalWidth > 0,
    };
  });
}

/** Every card of the page: its link, and what it shows. */
async function cardsOf(page: Page) {
  const cards = page.locator("main li.post-card");
  const n = await cards.count();
  return Promise.all(Array.from({ length: n }, (_, i) => readCard(cards.nth(i))));
}

function expectCardMatchesPost(card: Awaited<ReturnType<typeof readCard>>, lang: "en" | "pt", inSeries: Set<string>) {
  const t = STRINGS[lang].blog;
  const slug = slugOf(card.href!);
  const { cover, subtitle } = figuresFile(slug);
  const label = card.href!;
  expect(card.links, `${label}: the title's link is the card's only link`).toBe(1);
  expect(card.cover, label).toBe(cover ? "own" : "default");
  expect(card.alt, `${label}: the image is decorative`).toBe("");
  expect(card.loaded, `${label}: its image loads`).toBe(true);
  expect(card.title, label).toBeTruthy();
  if (subtitle) expect(card.summary, label).toBe(subtitle[lang]);
  else expect(card.summary, label).toBeNull();
  expect(card.datetime, label).toMatch(/^\d{4}-\d\d-\d\d$/);
  if (ROUND_SLUG.test(slug)) expect(card.date, label).toBe(card.datetime);
  else expect(card.date, label).toBe(t.updated.replace("{date}", card.datetime!));
  if (ROUND_SLUG.test(slug) || !inSeries.has(card.href!)) expect(card.series, label).toBeNull();
  else {
    const pattern = lang === "en" ? /^.+ · part \d+ of \d+$/ : /^.+ · parte \d+ de \d+$/;
    expect(card.series, label).toMatch(pattern);
    expect(card.seriesLinks, `${label}: the series line is plain text`).toBe(0);
  }
}

/** The first round's card (the rounds section, under its heading) has no summary, draws the default art and fits the grid. */
async function expectBareCardFits(page: Page, urlPath: string, lang: "en" | "pt") {
  const round = page.locator("main h2", { hasText: STRINGS[lang].blog.rounds }).locator("xpath=following-sibling::ol[1]").locator("li.post-card").first();
  await expect(round, urlPath).toHaveCount(1);
  await expect(round, urlPath).toHaveAttribute("data-cover", "default");
  await expect(round.locator(".post-card-summary"), urlPath).toHaveCount(0);
  await expect(round.locator(".post-card-image img"), urlPath).toHaveAttribute("src", /^\/_astro\/.+\.svg/);
  await expectGridFits(page, urlPath);
}

/** Scrolls to the page's end in steps so every lazy image starts loading, then waits until every image of the page has loaded. */
async function scrollThrough(page: Page) {
  await page.evaluate(async (stepMs) => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, stepMs)); }
    scrollTo(0, document.body.scrollHeight);
  }, SCROLL_STEP_MS);
  await page.waitForFunction(() => [...document.querySelectorAll("main img")].every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0), undefined, { timeout: IMAGES_TIMEOUT_MS });
}

/** The geometry every grid keeps: one width, 16:9 images, rows with one top and one height, nothing past main. */
async function expectGridFits(page: Page, label: string) {
  const boxes = await page.evaluate(() => {
    const main = document.querySelector("main")!.getBoundingClientRect();
    return {
      mainRight: main.right,
      cards: [...document.querySelectorAll("main li.post-card")].map((el) => {
        const r = el.getBoundingClientRect(), i = el.querySelector(".post-card-image")!.getBoundingClientRect();
        return { top: r.top + scrollY, left: r.left, right: r.right, width: r.width, height: r.height, imageWidth: i.width, imageHeight: i.height };
      }),
    };
  });
  expect(boxes.cards.length, label).toBeGreaterThan(0);
  const first = boxes.cards[0];
  for (const card of boxes.cards) {
    expect(Math.abs(card.width - first.width), `${label}: one width`).toBeLessThanOrEqual(GEOMETRY_TOLERANCE_PX);
    expect(Math.abs(card.imageHeight - card.imageWidth / RATIO), `${label}: a 16:9 image`).toBeLessThanOrEqual(GEOMETRY_TOLERANCE_PX);
    expect(card.right, `${label}: inside main`).toBeLessThanOrEqual(boxes.mainRight + GEOMETRY_TOLERANCE_PX);
  }
  for (const a of boxes.cards) for (const b of boxes.cards) {
    if (Math.abs(a.top - b.top) <= GEOMETRY_TOLERANCE_PX) {
      expect(Math.abs(a.height - b.height), `${label}: a row has one height`).toBeLessThanOrEqual(GEOMETRY_TOLERANCE_PX);
    }
  }
}

for (const { width, height } of [DESKTOP, PHONE]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height } });

    test(`the index shows every post as a card, in each language, and a post without a cover or a summary still gets a card that fits the grid, at ${width} px`, async ({ page }) => {
      const posts = indexedPostPaths();
      test.setTimeout(BASE_TIMEOUT_MS + posts.length * PER_PAGE_TIMEOUT_MS);
      for (const lang of LANGS) {
        const urlPath = indexPath(lang);
        await page.goto(urlPath);
        await scrollThrough(page);
        const cards = await cardsOf(page);
        const { members } = await readSeries(page);
        const expected = posts.filter((p) => langOf(p) === lang);
        expect(cards.map((c) => c.href).sort(), `${urlPath}: one card per post`).toEqual([...expected].sort());
        for (const card of cards) expectCardMatchesPost(card, lang, members);
        await expectGridFits(page, urlPath);
        await expectBareCardFits(page, urlPath, lang);
      }
    });

    test(`a series page shows its name, its description and its parts as the index's cards, in order, at ${width} px`, async ({ page }) => {
      for (const lang of LANGS) {
        const prefix = lang === "pt" ? "/pt" : "";
        const t = STRINGS[lang].blog;
        await page.goto(`${prefix}/blog/`);
        await scrollThrough(page);
        const indexCards = new Map((await cardsOf(page)).map((c) => [c.href, c]));
        for (const slug of (await readSeries(page)).slugs) {
          const urlPath = `${prefix}/blog/series/${slug}/`;
          await page.goto(urlPath);
          const hero = page.locator("header.post-hero.list-hero");
          await expect(hero.locator(".post-kind"), urlPath).toHaveText(t.seriesKind);
          await expect(page.locator("main h1"), urlPath).toHaveCount(1);
          await expect(hero.locator("p.post-subtitle"), urlPath).toHaveText(t.seriesHead[slug].description);
          const art = hero.locator(".post-cover");
          await expect(art, urlPath).toHaveAttribute("data-cover", "own");
          const img = art.locator("img");
          await expect(img, urlPath).toHaveAttribute("alt", "");
          await expect(img, urlPath).toHaveAttribute("loading", "eager");
          await expect(img, urlPath).toHaveAttribute("fetchpriority", "high");
          await scrollThrough(page);
          const cards = await cardsOf(page);
          expect(cards.length, urlPath).toBeGreaterThan(0);
          // the parts in order: the part numbers of the series lines count up from 1
          cards.forEach((card, i) => expect(card.series, urlPath).toContain(lang === "en" ? `part ${i + 1} of ${cards.length}` : `parte ${i + 1} de ${cards.length}`));
          for (const card of cards) {
            const onIndex = indexCards.get(card.href!);
            expect(onIndex, `${urlPath}: ${card.href} is on the index`).toBeTruthy();
            expect(card, `${urlPath}: the index's card`).toEqual({ ...onIndex, loaded: card.loaded });
          }
          await expectGridFits(page, urlPath);
        }
      }
    });

    test.describe("with a 2x screen", () => {
      test.use({ deviceScaleFactor: SCALE });

      test(`card images load from the site, compressed, at the size shown, at ${width} px`, async ({ page, baseURL }) => {
        await page.goto("/blog/");
        const [, secondSeries] = (await readSeries(page)).slugs;
        for (const urlPath of ["/blog/", "/pt/blog/", `/blog/series/${secondSeries}/`]) {
          const requests: string[] = [];
          page.on("request", (r) => requests.push(r.url()));
          await page.goto(urlPath);
          await scrollThrough(page);
          const images = page.locator("main li.post-card .post-card-image img");
          const n = await images.count();
          expect(n, urlPath).toBeGreaterThan(0);
          for (let i = 0; i < n; i++) {
            const img = images.nth(i);
            const info = await img.evaluate((el: HTMLImageElement) => ({
              src: el.currentSrc, loading: el.loading, priority: el.getAttribute("fetchpriority"), drawn: el.getBoundingClientRect().width,
              srcset: el.getAttribute("srcset"), natural: el.naturalWidth,
            }));
            expect(info.natural, `${urlPath} #${i}: loaded`).toBeGreaterThan(0);
            const url = new URL(info.src);
            expect(url.origin, `${urlPath} #${i}: the site's own`).toBe(new URL(baseURL!).origin);
            expect(url.pathname, urlPath).toMatch(/^\/_astro\/.+\.(webp|svg)$/);
            expect(info.priority, `${urlPath} #${i}: no priority`).toBeNull();
            expect(info.loading, `${urlPath} #${i}`).toBe(i < CARD_EAGER ? "eager" : "lazy");
            if (url.pathname.endsWith(".webp")) {
              const transferred = await page.evaluate((src) => performance.getEntriesByName(src)[0]?.encodedBodySize ?? 0, info.src);
              const bytes = transferred || (await (await page.request.get(info.src)).body()).length;
              expect(bytes, `${urlPath} #${i}: ${bytes} bytes`).toBeLessThanOrEqual(CARD_MAX_BYTES);
              const widths = [...(info.srcset ?? "").matchAll(/ (\d+)w/g)].map(([, w]) => Number(w));
              const smallest = widths.length ? Math.min(...widths) : info.natural;
              expect(info.natural, `${urlPath} #${i}: no wider than needed`).toBeLessThanOrEqual(Math.max(MAX_DRAWN_FACTOR * info.drawn * SCALE, smallest));
            }
          }
          expect(requests.filter((u) => u.includes("/assets/vendor/three/")), urlPath).toEqual([]);
          await expect(page.locator("canvas"), urlPath).toHaveCount(0);
          page.removeAllListeners("request");
        }
      });
    });
  });
}
