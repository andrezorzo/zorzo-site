import { askQuestion, DESKTOP, expect, PHONE, serveStream, stream, test, type Page } from "./fixtures";

// F05-T10, AC1 and AC2: a long answer stays inside its panel. The panel's header stays put and everything under it
// (the text, the notes, the sources, the contact options and the trace link) scrolls as one body, so the panel never
// runs over the question box and the sources list never collapses (zorzo-site LLD "Modules", "Answer panel").

const VIEWPORTS = [
  { name: "desktop", use: { viewport: DESKTOP } },
  { name: "phone", use: { viewport: PHONE, hasTouch: true, isMobile: true } },
];
const CLAIMS = 5;   // long-answer.sse: five claims citing four chunks
// whole, give or take a fraction of a pixel: the panel is sized in fractional pixels and the body scrolls in whole ones
const WHOLE = 0.99;

/** Asks with the long answer's stream and waits until its checked claims and trace link are drawn. */
async function askLong(page: Page) {
  await serveStream(page, stream("long-answer"));
  await page.goto("/");
  await expect(page.locator("#stage")).toHaveClass(/ready/);
  await askQuestion(page, "What has he built on AWS, and how does he work?");
  await expect(page.locator("#ansText .claim")).toHaveCount(CLAIMS);
  await expect(page.locator("#answer .ans-trace a")).toHaveCount(1);
  // the panel's entrance has ended, so its boxes hold still (its animation fills `both`, so it stays listed once done)
  await page.locator("#answer").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

for (const { name, use } of VIEWPORTS) {
  test.describe(`on ${name}`, () => {
    test.use(use);

    // one long answer per page, asked once (the `page` fixture is per test): AC1's checks, then AC2's
    test("a long answer stays inside the panel, and a citation shows its source in view", async ({ page }) => {
      await askLong(page);

      // AC1: a long answer stays inside the panel
      const viewport = page.viewportSize()!;
      const panel = await box(page, "#answer"), ask = await box(page, "#ask"), below = await box(page, "#askBelow");
      expect(panel.y).toBeGreaterThanOrEqual(0);
      expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height);
      expect(panel.y + panel.height).toBeLessThanOrEqual(ask.y);
      expect(panel.y + panel.height).toBeLessThanOrEqual(below.y);
      // the body scrolls: its content is taller than its box
      const body = page.locator("#ansBody");
      const [scrollHeight, clientHeight] = await body.evaluate((el) => [el.scrollHeight, el.clientHeight]);
      expect(scrollHeight).toBeGreaterThan(clientHeight);
      // scrolled to its end, the header has not moved and the trace link is in view
      const header = await box(page, "#answer header");
      await body.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(page.locator("#answer .ans-trace a")).toBeInViewport({ ratio: WHOLE });
      expect(await box(page, "#answer header")).toEqual(header);

      // AC2: a citation shows its source in view, from the body at its top (as a fresh answer opens)
      await body.evaluate((el) => { el.scrollTop = 0; });
      const sources = page.locator("#ansSources");
      const [height, contentHeight] = await sources.evaluate((el) => [el.clientHeight, el.scrollHeight]);
      expect(height).toBeGreaterThan(0);
      expect(height).toBeGreaterThanOrEqual(contentHeight);   // as tall as its items: it doesn't scroll on its own
      await page.locator("#ansText .cite").last().click();   // [4]
      const open = page.locator("#ansSources li.is-open");
      await expect(open).toHaveCount(1);
      await expect(open).toContainText("[4] Narrativa de carreira › Sistemas distribuídos");
      await expect(open).toBeInViewport({ ratio: WHOLE });
    });
  });
}

// F05-T18, AC1: on a phone the restart link and the contact options are as large as the panel's other secondary text
test.describe("on phone, secondary text sizes", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("at 390 px the contact options and the restart link are as large as the panel's other secondary text", async ({ page }) => {
    await askLong(page);
    const size = (selector: string) =>
      page.locator(selector).evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
    const references = [
      ...(await size("#answer .ans-trace")).slice(0, 1),
      ...(await size("#ansSources .src-top")).slice(0, 1),
      ...(await size("#ansSources .src-link")).slice(0, 1),
      ...(await size("#ansSources h4")).slice(0, 1),
    ];
    expect(references).toHaveLength(4);
    const largest = Math.max(...references);
    const restart = await size("#ansNew");
    const contacts = await size("#answer .ans-contact a");
    expect(restart).toHaveLength(1);
    expect(contacts).toHaveLength(3);
    for (const fontSize of [...restart, ...contacts]) expect(fontSize).toBeGreaterThanOrEqual(largest);
  });
});
