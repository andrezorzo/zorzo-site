import { expect, markContent, test } from "./fixtures";
import type { Page } from "@playwright/test";

// F05-T11, AC1 and AC2: a blog post takes the mock's look in the site's palette: the hero band, the contents column
// of its own h2s (sticky on a wide screen, a closed <details> on a phone) and the body styles (docs/lld.md, "Blog").
// The fixture round post and the fixture corpus post (tests/fixtures/corpus-posts/notes-on-the-site-*.md).

const ROUND = "/blog/2026-12-04-first-round/";
const NOTES = "/blog/notes-on-the-site/";
const MINT = "rgb(159, 225, 203)";
const LILAC = "rgb(192, 192, 224)";
const NEAR_TOP_PX = 80;

const POSTS = [
  { path: ROUND, kind: "Model rounds", date: "2026-12-04", title: "Which model routes the questions",
    toc: [["what-i-measured", "What I measured"], ["results", "Measurements"]] },
  { path: `/pt${ROUND}`, kind: "Rodadas de modelos", date: "2026-12-04", title: "Qual modelo roteia as perguntas",
    toc: [["o-que-eu-medi", "O que eu medi"], ["results", "Medições"]] },
  { path: NOTES, kind: "How it works", date: "Updated 2026-12-09", title: "Notes on the site",
    toc: [["the-gate", "The gate"], ["the-answer", "The answer"], ["what-i-measured", "What I measured"]] },
  { path: `/pt${NOTES}`, kind: "Como funciona", date: "Atualizado em 2026-12-09", title: "Notas sobre o site",
    toc: [["o-portao", "O portão"], ["a-resposta", "A resposta"], ["o-que-eu-medi", "O que eu medi"]] },
];

/** The heading this contents link leads to is at the top of the window. */
async function expectHeadingNearTop(page: Page, id: string) {
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
  await expect.poll(() => page.locator(`[id="${id}"]`).evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(NEAR_TOP_PX);
  expect(await page.locator(`[id="${id}"]`).evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
}

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const post of POSTS) {
    test(`a post page takes the post design: ${post.path}`, async ({ page }) => {
      await page.goto(post.path);
      const hero = page.locator(".post-hero");
      await expect(hero.locator(".post-kind")).toHaveText(post.kind);
      await expect(hero.locator(".post-date")).toHaveText(post.date);
      await expect(hero.locator("h1")).toHaveText(post.title);
      // F05-T12: the hero holds the cover layer, the text over it
      await expect(hero.locator(".post-cover img")).toHaveCount(1);
      const [width, window] = await hero.evaluate((el) => [el.getBoundingClientRect().width, document.documentElement.clientWidth]);
      expect(width, `${post.path}: the hero spans the window`).toBe(window);
    });
  }

  for (const post of POSTS) {
    test(`the contents list the page's sections and lead to them: ${post.path}`, async ({ page }) => {
      await page.goto(post.path);
      const links = page.locator(".post-toc a");
      await expect(links).toHaveText(post.toc.map(([, text]) => text));
      expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(post.toc.map(([id]) => `#${id}`));
      // the labels are the page's h2s, in order, and each link names its own h2; the related posts' heading has no
      // contents entry (docs/lld.md, "Blog", "Output")
      const h2s = await page.locator("article h2:not(.post-related h2)").evaluateAll((hs) => hs.map((h) => [h.id, h.textContent]));
      expect(h2s).toEqual(post.toc);
      // the whole page's ids, the bar's and the hero's included
      const ids = await page.locator("[id]").evaluateAll((els) => els.map((el) => el.id));
      expect(new Set(ids).size, `${post.path}: unique ids`).toBe(ids.length);
      await expect(page.locator(".post-toc-compact")).toBeHidden();
    });
  }

  test("the contents column stays in view", async ({ page }) => {
    await page.goto(NOTES);
    const toc = page.locator(".post-toc");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const box = await toc.evaluate((el) => el.getBoundingClientRect().toJSON());
    expect(box.top).toBeCloseTo(32, 0);   // its sticky offset, 2rem
    expect(box.bottom).toBeLessThanOrEqual(900);
    await page.evaluate(() => window.scrollTo(0, 0));
    await toc.locator("a").nth(1).click();
    await expectHeadingNearTop(page, "the-answer");
  });

  test("the body draws the mock's headings, code, callout and figure", async ({ page }) => {
    await page.goto(NOTES);
    const h2 = page.locator(".doc h2").first();
    expect(await h2.evaluate((el) => getComputedStyle(el, "::before").color)).toBe(MINT);
    expect(await markContent(h2)).toMatch(/## /);
    const code = page.locator(".doc p > code").first();
    await expect(code).toHaveText("zorzo-site/src/components/Results.astro:42");
    expect(await code.evaluate((el) => getComputedStyle(el).color)).toBe(MINT);
    const callout = page.locator(".doc blockquote");
    await expect(callout.locator("strong")).toHaveText("Note:");
    const border = await callout.evaluate((el) => { const s = getComputedStyle(el); return [s.borderLeftWidth, s.borderLeftStyle, s.borderLeftColor]; });
    expect(border).toEqual(["3px", "solid", LILAC]);
    // the raster figure (F05-T12: the post also has two inline SVG diagrams)
    const figure = page.locator(".doc figure:has(img)");
    await expect(figure.locator(".figure-card img")).toHaveCount(1);
    const [card, caption] = await Promise.all([figure.locator(".figure-card").boundingBox(), figure.locator("figcaption").boundingBox()]);
    expect(caption!.y).toBeGreaterThanOrEqual(card!.y + card!.height);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const post of POSTS) {
    test(`on a phone the contents open above the prose: ${post.path}`, async ({ page }) => {
      await page.goto(post.path);
      await expect(page.locator(".post-toc")).toBeHidden();
      const details = page.locator("details.post-toc-compact");
      await expect(details).toBeVisible();
      expect(await details.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(false);
      // one column: the hero, then the contents, then the prose
      const [hero, contents, prose] = await Promise.all([".post-hero", "details.post-toc-compact", ".doc"].map((s) => page.locator(s).boundingBox()));
      expect(contents!.y).toBeGreaterThanOrEqual(hero!.y + hero!.height);
      expect(prose!.y).toBeGreaterThanOrEqual(contents!.y + contents!.height);
      expect(Math.abs(contents!.x - prose!.x)).toBeLessThan(1);
      await details.locator("summary").click();
      const second = details.locator("a").nth(1);
      await second.click();
      await expectHeadingNearTop(page, post.toc[1][0]);
    });
  }
});

// owner, 2026-12-14 (docs/lld.md, "Blog", "Styles"): between a phone and 64rem the prose keeps the 44rem reading
// measure, as on a wide screen, instead of the gutter's whole width
test.describe("between a phone and the wide layout", () => {
  test.use({ viewport: { width: 1000, height: 800 } });
  const ARTICLE_PX = 704;

  test("the prose keeps its reading measure", async ({ page }) => {
    for (const path of [ROUND, NOTES]) {
      await page.goto(path);
      await expect(page.locator(".post-toc")).toBeHidden();
      const width = await page.locator(".doc").evaluate((el) => el.getBoundingClientRect().width);
      expect(width, path).toBeLessThanOrEqual(ARTICLE_PX);
      expect(width, path).toBeGreaterThan(ARTICLE_PX - 1);
    }
  });
});
