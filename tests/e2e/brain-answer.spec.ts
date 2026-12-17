import { askQuestion, corpus, expect, freezeClock, serveError, serveStream, stream, test, type Page } from "./fixtures";

// F05-T10, AC3: after an answer, a lit point is a chunk of that answer, a cited chunk looks apart from one retrieved
// but not cited, and tapping any chunk's point says what it is and how it relates to the answer, or that it isn't
// part of it (zorzo-site LLD "Brain data", "Effects"). The brain runs in software (SwiftShader); `?debug` gives the
// tests `window.__brain`, a read-only view of what stays lit and where each chunk's point is drawn.
//
// answer.sse: claims cite chunk 2 as [1] and chunk 1 as [2]; a removed claim cites chunk 6; retrieval hits 2, 1, 3, 5.

const MAX_TURNS = 20;            // drags before a try gives up (one turn is about a third of a radian)
const TURN_SETTLE_MS = 300;      // a drag's turn shows within a few frames: the longest wait for it after a drag
const TAP_WAIT_MS = 60_000;
const DRAG_FROM = [0.88, 0.62];  // a spot of the canvas clear of the brain, the panels and the box (fractions of it)
const TURN_PX = 100;             // one drag's length
const CARD_EXCERPT_CHARS = 160;   // mirrors hubs.js: the card's text is cut before this many characters
const HELD = { cited: [1, 2], retrieved: [3, 5] };   // answer.sse's cited chunks and the hits it doesn't cite

type Point = { x: number; y: number; front: boolean; glow: number; color: string };
const point = (page: Page, id: number): Promise<Point> => page.evaluate((id) => (window as any).__brain.point(id), id);
const held = (page: Page) => page.evaluate(() => {
  const { cited, retrieved } = (window as any).__brain.held();
  return { cited: [...cited].sort(), retrieved: [...retrieved].sort() };
});
/** The point faces the viewer, so the scene can pick it, and the canvas is what a tap there lands on. */
const tappable = (page: Page, id: number) => page.evaluate((id) => {
  const p = (window as any).__brain.point(id);
  return p.front && document.elementFromPoint(p.x, p.y)?.id === "scene";
}, id);
/** Whether the point turns tappable within TURN_SETTLE_MS after a drag. */
const turnsTappable = (page: Page, id: number) =>
  expect.poll(() => tappable(page, id), { timeout: TURN_SETTLE_MS }).toBe(true).then(() => true, () => false);
const text = (id: number) => corpus.chunks.find((c: { id: number }) => c.id === id).text as string;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Opens the page with the brain and its test view, on a page clock the test can pause. */
async function openBrain(page: Page, path: string) {
  await page.clock.install();
  await page.goto(`${path}?debug`);
  await expect(page.locator("#stage")).toHaveClass(/(^|\s)gl(\s|$)/);
  await expect(page.locator("#stage")).toHaveClass(/(^|\s)ready(\s|$)/);
}

/**
 * Taps chunk `id`'s point through the scene's own picking and returns the card it opens. A chunk facing away can't be
 * picked, and the idle sway doesn't bring every one round (chunk 3 stays on the far side), so the test turns the
 * brain with a drag from empty canvas until the point faces the viewer; then it pauses the clock (as `openStillCard`
 * does), so the brain holds still while the pointer reaches the point.
 */
async function tapChunk(page: Page, id: number, title: string) {
  const card = page.locator("#card");
  const canvas = (await page.locator("#scene").boundingBox())!;
  const [x0, y0] = [canvas.x + canvas.width * DRAG_FROM[0], canvas.y + canvas.height * DRAG_FROM[1]];
  await expect(async () => {
    await page.clock.resume();
    // the card of an earlier tap may cover the point: a tap on empty canvas closes it
    if (await card.isVisible()) {
      await page.mouse.click(x0, y0);
      await expect(card).toBeHidden();
    }
    // drags in a row until the point faces the viewer with nothing over it (the steps panel may be): a released brain
    // springs back to its profile view once the pointer rests
    let ready = await tappable(page, id);
    for (let turns = 0; turns < MAX_TURNS && !ready; turns++) {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      await page.mouse.move(x0 - TURN_PX, y0, { steps: 5 });
      await page.mouse.up();
      ready = await turnsTappable(page, id);
    }
    expect(await tappable(page, id)).toBe(true);
    await freezeClock(page);
    const p = await point(page, id);
    await page.mouse.click(p.x, p.y);
    await expect(card).toBeVisible({ timeout: 1000 });
    await expect(card.locator("h3")).toHaveText(title, { timeout: 1000 });
  }).toPass({ timeout: TAP_WAIT_MS });
  return card;
}

const LINES = {
  en: { path: "/", cited: "Cited in this answer as [1]", retrieved: "Found for this question, not cited in the answer", none: "Not part of this answer" },
  pt: { path: "/pt/", cited: "Citado nesta resposta como [1]", retrieved: "Encontrado para esta pergunta, não citado na resposta", none: "Não faz parte desta resposta" },
};

for (const [lang, lines] of Object.entries(LINES)) {
  test(`the brain lights the answer's chunks and a tap says how each relates (${lang})`, async ({ page }) => {
    test.slow();
    await serveStream(page, stream("answer"));
    await openBrain(page, lines.path);
    const rest = await point(page, 3);   // a chunk at rest, before any answer
    await askQuestion(page, "Which AWS services has he used?");
    await expect(page.locator("#ansText .claim")).toHaveCount(4);
    await expect.poll(() => held(page)).toEqual(HELD);

    // the looks: cited amber at full glow; retrieved softer, in its own colour; everything else at rest
    const [c1, c2, r3, r5] = await Promise.all([1, 2, 3, 5].map((id) => point(page, id)));
    expect(c1.glow).toBe(c2.glow);
    expect(r3.glow).toBe(r5.glow);
    expect(c2.glow).toBeGreaterThan(r3.glow);
    expect(r3.glow).toBeGreaterThan(rest.glow);
    expect(r3.color).toBe(rest.color);
    for (const c of [c1, c2]) {
      const [r, g, b] = rgb(c.color);
      expect(r > g && g > b && b < r / 3, `${c.color} reads amber`).toBe(true);
    }
    for (const p of await Promise.all([4, 6, 7].map((id) => point(page, id)))) expect(p.glow).toBe(rest.glow);

    const cited = await tapChunk(page, 2, "FAQ › Cloud");
    await expect(cited.locator("p").first()).toHaveText(text(2));
    await expect(cited.locator(".card-rel")).toHaveText(lines.cited);
    expect(await held(page)).toEqual(HELD);   // the tap's wave lights its neighbours only while it passes

    const found = await tapChunk(page, 3, "FAQ › Availability");
    await expect(found.locator(".card-rel")).toHaveText(lines.retrieved);
    expect(await held(page)).toEqual(HELD);

    // chunk 6: cited only by a removed claim; chunk 4: not retrieved at all
    for (const [id, title] of [[6, "How this site works › Retrieval"], [4, "Narrativa de carreira › Início"]] as const) {
      const card = await tapChunk(page, id, title);
      await expect(card.locator(".card-rel")).toHaveText(lines.none);
      expect(await held(page)).toEqual(HELD);
    }
  });
}

test("with no answer, a tapped chunk shows what it is", async ({ page }) => {
  test.slow();
  await serveStream(page, stream("answer"));
  await openBrain(page, "/");
  // before any question: its title and heading, its text cut short, no relation line
  const card = await tapChunk(page, 1, "FAQ › Experience");
  const excerpt = await card.locator("p").first().textContent();
  expect(excerpt!.endsWith("…")).toBe(true);
  expect(excerpt!.length).toBeLessThanOrEqual(CARD_EXCERPT_CHARS);
  expect(text(1).startsWith(excerpt!.slice(0, -1))).toBe(true);
  await expect(card.locator(".card-rel")).toHaveCount(0);

  // after an answer and the panel closed: nothing stays lit, and a tapped chunk has no relation line
  await page.clock.resume();
  await askQuestion(page, "Which AWS services has he used?");
  await expect(page.locator("#ansText .claim")).toHaveCount(4);
  await expect.poll(() => held(page)).toEqual(HELD);
  await page.locator("#ansClose").click();
  expect(await held(page)).toEqual({ cited: [], retrieved: [] });
  const after = await tapChunk(page, 2, "FAQ › Cloud");
  await expect(after.locator("p").first()).toHaveText(text(2));
  await expect(after.locator(".card-rel")).toHaveCount(0);
});

test("a refused question leaves the last answer lit", async ({ page }) => {
  // the last reply stays until a question is accepted: a 422 keeps the panel, the brain and the cards as they were
  test.slow();
  await serveStream(page, stream("answer"));
  await openBrain(page, "/");
  await askQuestion(page, "Which AWS services has he used?");
  await expect(page.locator("#ansText .claim")).toHaveCount(4);
  await expect.poll(() => held(page)).toEqual(HELD);

  await serveError(page, 422, "invalid_input");
  await askQuestion(page, "x".repeat(10));
  await expect(page.locator("#askError")).toBeVisible();
  await expect(page.locator("#ansText .claim")).toHaveCount(4);
  expect(await held(page)).toEqual(HELD);
});
