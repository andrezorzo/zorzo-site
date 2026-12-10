import { expect, test, type Page } from "@playwright/test";

// F02-T02, AC3 (F05-T01): the FAQ and the career narrative, built from the corpus, read in full below the brain,
// each page with its own language's sections, with or without JavaScript. Since F05-T06 their parts start closed:
// the tests open each one (a click on its summary, which works without JavaScript too) before counting.

const SECTIONS = ["#faq", "#narrative"];
const TEXT = ":is(h3, h4, h5, h6, p, li, th, td)";
const MIN_QUESTIONS = 3;
const MIN_PARAGRAPHS = 2;
const MIN_HEADINGS = 1;
const PAGES = [{ path: "/", lang: "en" }, { path: "/pt/", lang: "pt-BR" }];

/** Every heading, paragraph, list item and table cell of the given sections' `doc` blocks. */
const textOf = (sections = SECTIONS) => sections.map((s) => `${s} .doc ${TEXT}`).join(", ");

/** How many of the matching elements render with a box, and how many in all (checked in the browser). */
async function rendered(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) => ({
    total: els.length,
    shown: els.filter((el) => el.checkVisibility() && el.getClientRects().length > 0).length,
  }));
}

/** Opens every closed part of the given sections and waits until each is open and still. */
async function openParts(page: Page, sections = SECTIONS) {
  const parts = page.locator(sections.map((s) => `${s} details`).join(", "));
  for (let i = 0; i < await parts.count(); i++) {
    const part = parts.nth(i);
    await part.locator(":scope > summary").click();
    await expect(part).toHaveAttribute("open");
  }
  await expect.poll(() => parts.evaluateAll((els) => els.flatMap((el) => el.getAnimations({ subtree: true })).length)).toBe(0);
}

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the FAQ and narrative read with JavaScript off", async ({ page }) => {
    for (const { path, lang } of PAGES) {
      await page.goto(path);
      await openParts(page);
      for (const section of SECTIONS) {
        await expect(page.locator(`${section} .doc`)).toHaveCount(1);
        await expect(page.locator(`${section} .doc`)).toHaveAttribute("lang", lang);
        const { total, shown } = await rendered(page, textOf([section]));
        expect(shown).toBe(total);
      }
      // a floor that holds whatever the owner writes: the FAQ is questions, the narrative is paragraphs under a heading
      for (const [selector, floor] of [
        ["#faq .doc h4", MIN_QUESTIONS],
        ["#narrative .doc p", MIN_PARAGRAPHS],
        ["#narrative .doc :is(h3, h4, h5, h6)", MIN_HEADINGS],
      ] as const) {
        const { total, shown } = await rendered(page, selector);
        expect(total).toBeGreaterThanOrEqual(floor);
        expect(shown).toBe(total);
        for (const text of await page.locator(selector).allTextContents()) expect(text.trim()).not.toBe("");
      }
    }
  });
});

test("each page has its own language's sections", async ({ page }) => {
  for (const { path, lang } of PAGES) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    for (const section of SECTIONS) {
      await expect(page.locator(`${section} .doc`)).toHaveCount(1);
      await expect(page.locator(`${section} .doc`)).toHaveAttribute("lang", lang);
      await expect(page.locator(`${section} .doc`)).toBeVisible();
    }
    await openParts(page);
    const visible = await rendered(page, textOf());
    expect(visible.shown).toBe(visible.total);
  }
});

test.describe("on a 360 px screen", () => {
  test.use({ viewport: { width: 360, height: 740 }, javaScriptEnabled: false });

  test("the sections fit a 360 px screen", async ({ page }) => {
    for (const { path } of PAGES) {
      await page.goto(path);
      const [scrollWidth, clientWidth] = await page.evaluate(() =>
        [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    }
  });
});
