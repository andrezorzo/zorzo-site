import { expect, test, type Page } from "@playwright/test";

// F02-T02, AC3: the FAQ and the career narrative, generated from the corpus by tools/build_sections.py, read in
// full below the brain with no JavaScript, and in the selected language when the page's inline script sets it.

const SECTIONS = ["#faq", "#narrative"];
const TEXT = ":is(h3, h4, h5, h6, p, li, th, td)";

/** Every heading, paragraph, list item and table cell of the generated sections, in the given language(s). */
async function textOf(page: Page, lang: "en" | "pt" | "*") {
  const doc = lang === "*" ? ".doc" : `.doc.${lang}`;
  return page.locator(SECTIONS.map((s) => `${s} ${doc} ${TEXT}`).join(", ")).all();
}

/** Only the inline script in <head> runs: the module never loads, so nothing builds or changes the sections. */
async function blockModule(page: Page) {
  await page.route("**/assets/js/**", (route) => route.abort());
}

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the FAQ and narrative read with JavaScript off", async ({ page }) => {
    await page.goto("/");
    for (const lang of ["en", "pt"] as const) {
      for (const section of SECTIONS) await expect(page.locator(`${section} .doc.${lang}`)).toHaveCount(1);
    }
    const items = await textOf(page, "*");
    expect(items.length).toBeGreaterThan(20);
    for (const item of items) {
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
    }
    await expect(page.locator("#faq .doc.en h4").first()).toHaveText("How many years of experience does André have?");
    await expect(page.locator("#faq .doc.pt h4").first()).toBeVisible();
  });
});

test("only the selected language shows", async ({ page }) => {
  await blockModule(page);
  for (const [shown, hidden] of [["en", "pt"], ["pt", "en"]] as const) {
    await page.goto(`/?lang=${shown}`);
    for (const section of SECTIONS) {
      await expect(page.locator(`${section} .doc.${shown}`)).toBeVisible();
      await expect(page.locator(`${section} .doc.${hidden}`)).toBeHidden();
    }
    for (const item of await textOf(page, shown)) await expect(item).toBeVisible();
    for (const item of await textOf(page, hidden)) await expect(item).toBeHidden();
  }
});

test.describe("on a 360 px screen", () => {
  test.use({ viewport: { width: 360, height: 740 }, javaScriptEnabled: false });

  test("the sections fit a 360 px screen", async ({ page }) => {
    await page.goto("/");
    for (const section of SECTIONS) {
      await page.locator(section).scrollIntoViewIfNeeded();
      const box = await page.locator(`${section} table, ${section} .doc`).evaluateAll((els) =>
        Math.max(...els.map((el) => el.getBoundingClientRect().right)));
      expect(box).toBeLessThanOrEqual(360);
    }
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(width[0]).toBeLessThanOrEqual(width[1]);
  });
});
