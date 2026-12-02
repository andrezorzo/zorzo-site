import { expect, test, type Page } from "@playwright/test";

// F02-T02, AC3: the FAQ and the career narrative, generated from the corpus by tools/build_sections.py, read in
// full below the brain with no JavaScript, and in the selected language when the page's inline script sets it.

const SECTIONS = ["#faq", "#narrative"];
const TEXT = ":is(h3, h4, h5, h6, p, li, th, td)";
const MIN_QUESTIONS = 3;
const MIN_PARAGRAPHS = 2;
const MIN_HEADINGS = 1;

/** Every heading, paragraph, list item and table cell of the given sections inside `doc` blocks. */
const textOf = (doc: string, sections = SECTIONS) => sections.map((s) => `${s} ${doc} ${TEXT}`).join(", ");

/** How many of the matching elements render with a box, and how many in all (checked in the browser). */
async function rendered(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) => ({
    total: els.length,
    shown: els.filter((el) => el.checkVisibility() && el.getClientRects().length > 0).length,
  }));
}

/** Only the inline script in <head> runs: the module never loads, so nothing builds or changes the sections. */
async function blockModule(page: Page) {
  await page.route("**/assets/js/**", (route) => route.abort());
}

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the FAQ and narrative read with JavaScript off", async ({ page }) => {
    await page.goto("/");
    for (const lang of ["en", "pt"]) {
      for (const section of SECTIONS) {
        await expect(page.locator(`${section} .doc.${lang}`)).toHaveCount(1);
        const { total, shown } = await rendered(page, textOf(`.doc.${lang}`, [section]));
        expect(shown).toBe(total);
      }
      // a floor that holds whatever the owner writes: the FAQ is questions, the narrative is paragraphs under a heading
      for (const [selector, floor] of [
        [`#faq .doc.${lang} h4`, MIN_QUESTIONS],
        [`#narrative .doc.${lang} p`, MIN_PARAGRAPHS],
        [`#narrative .doc.${lang} :is(h3, h4, h5, h6)`, MIN_HEADINGS],
      ] as const) {
        const { total, shown } = await rendered(page, selector);
        expect(total).toBeGreaterThanOrEqual(floor);
        expect(shown).toBe(total);
        for (const text of await page.locator(selector).allTextContents()) expect(text.trim()).not.toBe("");
      }
    }
  });
});

test("only the selected language shows", async ({ page }) => {
  await blockModule(page);
  for (const [shown, hidden] of [["en", "pt"], ["pt", "en"]]) {
    await page.goto(`/?lang=${shown}`);
    for (const section of SECTIONS) {
      await expect(page.locator(`${section} .doc.${shown}`)).toBeVisible();
      await expect(page.locator(`${section} .doc.${hidden}`)).toBeHidden();
    }
    const visible = await rendered(page, textOf(`.doc.${shown}`));
    expect(visible.shown).toBe(visible.total);
    expect((await rendered(page, textOf(`.doc.${hidden}`))).shown).toBe(0);
  }
});

test.describe("on a 360 px screen", () => {
  test.use({ viewport: { width: 360, height: 740 }, javaScriptEnabled: false });

  test("the sections fit a 360 px screen", async ({ page }) => {
    await page.goto("/");
    const [scrollWidth, clientWidth] = await page.evaluate(() =>
      [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
});
