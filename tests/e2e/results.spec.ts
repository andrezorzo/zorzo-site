import { expect, test } from "./fixtures";

// F05-T13, AC1: a round post's measurements fit the article column, in each language, on a wide and on a phone
// screen, with no sideways scroll box: per stage, three-column metric tables and a runs list (docs/lld.md, "Blog").
// The second fixture round holds the real round's nine route results files, its widest stage.

const ROUNDS = ["2026-12-04-first-round", "2026-12-18-second-round"];
const PAGES = ROUNDS.flatMap((round) => [`/blog/${round}/`, `/pt/blog/${round}/`]);
const VIEWPORTS = [{ width: 1440, height: 900 }, { width: 360, height: 740 }];
const EDGE_SLACK_PX = 0.5;

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    for (const urlPath of PAGES) {
      test(`the results of ${urlPath} fit the column at ${viewport.width} px`, async ({ page }) => {
        await page.goto(urlPath);
        const results = page.locator(".post-results");
        await expect(results.locator("table.results").first()).toBeVisible();
        const found = await results.evaluate((section, slack) => {
          const all = [section, ...section.querySelectorAll("*")];
          const right = document.querySelector(".post-main")!.getBoundingClientRect().right + slack;
          const drawn = (el: Element) => el.getClientRects().length > 0;
          return {
            scrollBoxes: all.filter((el) => el.classList.contains("table-scroll") || ["auto", "scroll"].includes(getComputedStyle(el).overflowX))
              .map((el) => el.outerHTML.slice(0, 80)),
            past: all.filter((el) => drawn(el) && el.getBoundingClientRect().right > right).map((el) => el.outerHTML.slice(0, 80)),
            hidden: [...section.querySelectorAll("table.results td, .runs dd")].filter((el) => !drawn(el)
              || getComputedStyle(el).visibility !== "visible" || el.getBoundingClientRect().width === 0 || el.getBoundingClientRect().height === 0)
              .map((el) => el.outerHTML.slice(0, 80)),
            values: section.querySelectorAll("table.results td, .runs dd").length,
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        }, EDGE_SLACK_PX);
        expect(found.scrollBoxes, "scroll boxes").toEqual([]);
        expect(found.past, "past the column's right edge").toEqual([]);
        expect(found.hidden, "values not drawn").toEqual([]);
        expect(found.values).toBeGreaterThan(0);
        expect(found.sideways, "sideways scroll").toBeLessThanOrEqual(0);
      });
    }
  });
}
