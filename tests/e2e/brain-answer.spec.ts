import { corpus, expect, FRAME_MS, frames, sendQuestion, serveError, serveStream, stillClock, stream, test, type Page } from "./fixtures";
import { isDeepStrictEqual } from "node:util";

// F05-T10, AC3: after an answer, a lit point is a chunk of that answer, a cited chunk looks apart from one retrieved
// but not cited, and tapping any chunk's point says what it is and how it relates to the answer, or that it isn't
// part of it (zorzo-site LLD "Brain data", "Effects"). The brain runs in software (SwiftShader); `?debug` gives the
// tests `window.__brain`, a read-only view of what stays lit and where each chunk's point is drawn.
//
// answer.sse: claims cite chunk 2 as [1] and chunk 1 as [2]; a removed claim cites chunk 6; retrieval hits 2, 1, 3, 5.

const MAX_TURNS = 20;            // drags before the test gives up (one drag turns the brain about 0.6 rad)
// spots of the canvas away from the brain, the panels and the box (fractions of it), in order of choice: a drag starts
// and a closing tap lands on the first one that nothing covers (an open card may) and the scene picks nothing at (the
// brain turned by drags may bring a hub or a chunk near one)
const BARE_SPOTS = [[0.88, 0.62], [0.95, 0.9], [0.95, 0.1], [0.6, 0.95]];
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
const text = (id: number) => corpus.chunks.find((c: { id: number }) => c.id === id).text as string;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Opens the page with the brain and its test view, on a still page clock: the brain draws only the frames the test runs. */
async function openBrain(page: Page, path: string) {
  await stillClock(page);
  await page.goto(`${path}?debug`);
  // the data and the brain's files load over the network; then the first frame draws the brain
  await expect(page.locator("#stage")).toHaveClass(/(^|\s)ready(\s|$)/);
  await frames(page, "the brain draws", () => page.locator("#stage").evaluate((el) => el.classList.contains("gl")));
}

/**
 * Asks `question`, waits for the answer's stream over the network, then runs frames until the answer's four claims
 * show and the brain holds its chunks lit (both come once the question's tokens have flown, on page timers).
 */
async function askForAnswer(page: Page, question: string) {
  await (await sendQuestion(page, question)).response();
  await frames(page, "the answer's four claims, its chunks lit", async () => [await page.locator("#ansText .claim").count(), await held(page)], (got) => isDeepStrictEqual(got, [4, HELD]));
}

/**
 * The first of BARE_SPOTS where a tap lands on the canvas itself, outside the card, and picks nothing. The scene's own
 * pick decides: the pointer moves onto the spot (no frame runs) and the canvas's cursor shows what the pick found
 * there ("pointer" on a hub or a chunk). Hovering a hub opens its card: the caller closes any card left open.
 */
async function bareSpot(page: Page) {
  const scene = page.locator("#scene");
  for (const [fx, fy] of BARE_SPOTS) {
    const spot = await page.evaluate(([fx, fy]) => {
      const scene = document.getElementById("scene")!, r = scene.getBoundingClientRect();
      const card = document.getElementById("card")!, c = card.hidden ? null : card.getBoundingClientRect();
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      const onCard = c && x >= c.left && x <= c.right && y >= c.top && y <= c.bottom;
      return !onCard && document.elementFromPoint(x, y) === scene ? { x, y } : null;
    }, [fx, fy]);
    if (!spot) continue;
    await page.mouse.move(spot.x, spot.y);
    if ((await scene.evaluate((el) => el.style.cursor)) !== "pointer") return spot;
  }
  throw new Error("no spot of bare canvas: each is covered or near a point the scene picks");
}

/**
 * Taps chunk `id`'s point through the scene's own picking and returns the card it opens. A chunk facing away can't be
 * picked, and the idle sway doesn't bring every one round (chunk 3 stays on the far side), so the test turns the
 * brain with drags from empty canvas until the point faces the viewer. No frame runs while the pointer moves: a drag
 * turns the brain on the one frame run after it, the point is read on that still frame, and the tap lands there. A
 * tap may still pick a hub or a chunk drawn near the point (the scene picks hubs first): then the test closes that
 * card, turns the brain once more and taps again, within the same drags.
 */
async function tapChunk(page: Page, id: number, title: string) {
  const card = page.locator("#card");
  const opened = async () => (await card.isVisible()) && (await card.locator("h3").textContent())?.trim() === title;
  // a card left open may cover the point or the drag's start (it would take the drag's press, and the brain would not
  // turn): a tap on bare canvas, away from the card, closes it
  const closeCard = async (spot?: { x: number; y: number }) => {
    if (!(await card.isVisible())) return;
    const { x, y } = spot ?? await bareSpot(page);
    await page.mouse.click(x, y);
    await frames(page, "the card closes", () => card.isHidden());
  };
  await closeCard();   // the card of an earlier tap
  for (let turns = 0; ; turns++) {
    // the point faces the viewer with nothing over it (the steps panel may be): tap it, and the next frame shows the card
    if (await tappable(page, id)) {
      const p = await point(page, id);
      await page.mouse.click(p.x, p.y);
      await page.clock.runFor(FRAME_MS);
      if (await opened()) return card;
      await closeCard();   // the tap picked a hub or another chunk
    }
    expect(turns, `a tap on chunk ${id} opens "${title}" within ${MAX_TURNS} drags`).toBeLessThan(MAX_TURNS);
    const start = await bareSpot(page);
    await closeCard(start);   // a hub the search for the spot hovered opened its card
    const { x: x0, y: y0 } = start;
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 - TURN_PX, y0, { steps: 5 });
    await page.mouse.up();
    await page.clock.runFor(FRAME_MS);   // the frame that shows the turn
  }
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
    await askForAnswer(page, "Which AWS services has he used?");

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
  await askForAnswer(page, "Which AWS services has he used?");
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
  await askForAnswer(page, "Which AWS services has he used?");

  await serveError(page, 422, "invalid_input");
  await (await sendQuestion(page, "x".repeat(10))).response();
  await expect(page.locator("#askError")).toBeVisible();
  await expect(page.locator("#ansText .claim")).toHaveCount(4);
  expect(await held(page)).toEqual(HELD);
});
