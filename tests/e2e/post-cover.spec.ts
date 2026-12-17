import { expect, indexedPostPaths, test } from "./fixtures";
import type { Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

// F05-T12, AC1: every post opens with its cover, its own or the blog's default art, as an image in the hero, and the
// kind pill, the date line, the title and the subtitle as text in the page's language over it (from 64rem, at the
// page's gutter, over the art's dark left side) or below it (on a phone). Every post the two indexes link is checked, so a new post is covered with no test change; what
// each should show comes from its figures file, read here as the build reads it (docs/lld.md, "Blog", "Figures").

const ROOT = path.join(__dirname, "..", "..");
const STRINGS = {
  en: JSON.parse(readFileSync(path.join(ROOT, "src", "i18n", "en.json"), "utf8")),
  pt: JSON.parse(readFileSync(path.join(ROOT, "src", "i18n", "pt.json"), "utf8")),
};
// the folders a post's figures file may be in, in the browser tests' build (tools/build-test.mjs)
const FIGURES_DIRS = [
  path.join(ROOT, "tests", "fixtures", "figures"),
  path.join(ROOT, "src", "content", "figures"),
  path.join(ROOT, "tests", "fixtures", "rounds"),
];
const NOTES = "/blog/notes-on-the-site/";
const NO_FIGURES_ROUND = "/blog/2026-12-18-second-round/";
const BASE_TIMEOUT_MS = 30_000;
const PER_POST_TIMEOUT_MS = 3_000;
const EDGE_TOLERANCE_PX = 1;
const TEXT_MAX_PX = 36 * 16;   // the hero's text box from 64rem, 36rem

const langOf = (urlPath: string) => (urlPath.startsWith("/pt/") ? "pt" : "en");
const slugOf = (urlPath: string) => urlPath.replace(/^\/pt/, "").split("/")[2];

const figuresFiles = new Map<string, any>();
/** The post's figures file as the build reads it, or {} when it has none; read once per slug. */
function figuresFile(slug: string) {
  if (!figuresFiles.has(slug)) {
    const file = FIGURES_DIRS.map((dir) => path.join(dir, slug, "figures.yaml")).find((f) => existsSync(f));
    figuresFiles.set(slug, file ? (parse(readFileSync(file, "utf8")) ?? {}) : {});
  }
  return figuresFiles.get(slug);
}

async function expectCover(page: Page, urlPath: string, wide: boolean) {
  const lang = langOf(urlPath), t = STRINGS[lang].blog;
  const { cover, subtitle } = figuresFile(slugOf(urlPath));
  await page.goto(urlPath);
  await expect(page.locator("html"), urlPath).toHaveAttribute("lang", STRINGS[lang].lang);
  const hero = page.locator("header.post-hero");
  const art = hero.locator(".post-cover");
  await expect(art, urlPath).toHaveAttribute("data-cover", cover ? "own" : "default");
  const img = art.locator("img");
  await expect(img, urlPath).toHaveCount(1);
  await expect(img, urlPath).toHaveAttribute("alt", cover ? cover.alt[lang] : t.cover.defaultAlt);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), urlPath).toBe(true);

  // the text is the page's, in its language
  const kinds = [t.posts, t.rounds];
  expect(kinds, urlPath).toContain((await hero.locator(".post-kind").textContent())?.trim());
  await expect(hero.locator(".post-date time"), urlPath).not.toBeEmpty();
  await expect(hero.locator("h1"), urlPath).not.toBeEmpty();
  if (subtitle) await expect(hero.locator(".post-subtitle"), urlPath).toHaveText(subtitle[lang]);
  else await expect(hero.locator(".post-subtitle"), urlPath).toHaveCount(0);

  // over the art from 64rem; below it, a 16:9 block, on a phone
  const [artBox, textBox, title] = await Promise.all([art.boundingBox(), hero.locator(".post-hero-text").boundingBox(), hero.locator("h1").boundingBox()]);
  if (wide) {
    // at the page's gutter, aligned with the bar's logo, over the art's dark left side (owner, 2026-12-15)
    const logo = await page.locator(".blog-bar .blog-home").boundingBox();
    expect(Math.abs(textBox!.x - logo!.x), `${urlPath}: the text starts at the gutter, with the logo`).toBeLessThanOrEqual(EDGE_TOLERANCE_PX);
    expect(textBox!.width, `${urlPath}: the text box is at most 36rem`).toBeLessThanOrEqual(TEXT_MAX_PX + EDGE_TOLERANCE_PX);
    expect(textBox!.y, `${urlPath}: the text sits on the art`).toBeGreaterThanOrEqual(artBox!.y - EDGE_TOLERANCE_PX);
    expect(textBox!.y + textBox!.height, `${urlPath}: the text sits on the art`).toBeLessThanOrEqual(artBox!.y + artBox!.height + EDGE_TOLERANCE_PX);
  } else {
    expect(title!.y, `${urlPath}: the title is below the art`).toBeGreaterThanOrEqual(artBox!.y + artBox!.height);
    expect(artBox!.width / artBox!.height, `${urlPath}: a 16:9 block`).toBeCloseTo(16 / 9, 1);
  }
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height } });

    test(`every post opens with its cover and its text over it, at ${width} px`, async ({ page }) => {
      const posts = await indexedPostPaths(page);
      test.setTimeout(BASE_TIMEOUT_MS + posts.length * PER_POST_TIMEOUT_MS);
      for (const at of [NOTES, `/pt${NOTES}`, NO_FIGURES_ROUND, `/pt${NO_FIGURES_ROUND}`]) expect(posts, `the index links ${at}`).toContain(at);
      for (const urlPath of posts) await expectCover(page, urlPath, width >= 1024);
    });
  });
}

test("a post without a cover shows the default art", async ({ page }) => {
  for (const lang of ["en", "pt"] as const) {
    const prefix = lang === "pt" ? "/pt" : "";
    await page.goto(`${prefix}${NO_FIGURES_ROUND}`);
    const art = page.locator(".post-hero .post-cover");
    await expect(art).toHaveAttribute("data-cover", "default");
    await expect(art.locator("img")).toHaveAttribute("alt", STRINGS[lang].blog.cover.defaultAlt);
    await expect(page.locator(".post-subtitle")).toHaveCount(0);
    // F05-T16: a post without a cover shares the site's default social card, not another post's cover
    const ogImage = page.locator('meta[property="og:image"]');
    await expect(ogImage).toHaveAttribute("content", /^https:\/\//);
    const defaultCard = await ogImage.getAttribute("content");
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", STRINGS[lang].head.ogImageAlt);

    // the fixture post, with its own cover and subtitle, and that cover as its og:image
    await page.goto(`${prefix}${NOTES}`);
    await expect(page.locator(".post-hero .post-cover")).toHaveAttribute("data-cover", "own");
    await expect(page.locator(".post-subtitle")).toHaveText(figuresFile("notes-on-the-site").subtitle[lang]);
    await expect(ogImage).toHaveAttribute("content", /^https:\/\//);
    expect(await ogImage.getAttribute("content"), "a cover post's og:image is its own, not the default card").not.toBe(defaultCard);
  }
});
