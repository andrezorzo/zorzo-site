import { DESKTOP, expect, PHONE, settled, test } from "./fixtures";
import type { Page } from "@playwright/test";

// F05-T08: the career strip points to its cards. A stretch under the pointer (or a tap on a phone) names its
// company and period in a pop-up and lights its card; a card under the pointer or the keyboard lights its stretch.
// The strip stays hidden from screen readers, nothing moves under reduced motion, and without JavaScript the strip
// and the cards are as before.

const STRIP = ".strip";
const TIP = ".strip .strip-tip";
const CARDS = ".roles li";
const LIT = /(^|\s)is-lit(\s|$)/;
const LIT_STRETCHES = `${STRIP} .seg.is-lit`;
const LIT_CARDS = `${CARDS}.is-lit`;
const LEAD_IN = `${STRIP} .seg-part[data-role="titan"]`;
// a pen tip sliding this far while it touches is still a tap; this far from the lift point, it hovers
const PEN_DRIFT_PX = 6;
const PEN_AWAY_PX = 10;
const STRIP_TOP_PX = 10;   // the strip this far from the top of the screen leaves no room above it
const AMBER = "rgb(245, 213, 138)";   // --amber

// the strip's stretches in order, and the pop-up text each one shows, as its card writes it
const PAGES = [
  {
    path: "/",
    tips: [
      ["government", "Rio Grande do Sul State Government · 2002"],
      ["instrodi", "InStrodi · 2003 – 2006"],
      ["alert", "Alert Logic · 2006 – 2024"],
      ["aleo", "Aleo Network Foundation · 2024 – 2025"],
      ["titan", "Titan Shark Technology Group · 2024 – 2026"],
    ],
  },
  {
    path: "/pt/",
    tips: [
      ["government", "Governo do Estado do RS · 2002"],
      ["instrodi", "InStrodi · 2003 – 2006"],
      ["alert", "Alert Logic · 2006 – 2024"],
      ["aleo", "Aleo Network Foundation · 2024 – 2025"],
      ["titan", "Titan Shark Technology Group · 2024 – 2026"],
    ],
  },
];

const stretch = (page: Page, role: string) => page.locator(`${STRIP} .seg[data-role="${role}"]`);
const card = (page: Page, role: string) => page.locator(`${CARDS}[data-role="${role}"]`);

/** Scrolls the strip to the middle of the screen at once (the page scrolls smoothly otherwise). */
async function centerStrip(page: Page) {
  await page.locator(STRIP).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
}

/** Opens the page with the strip in the middle of the screen, once the module has wired the cards and the career
 * section has come in and stopped moving. */
async function openStrip(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator(`${CARDS}[tabindex="0"]`)).toHaveCount(5);
  await centerStrip(page);
  await expect.poll(() => page.locator("#career").evaluate((b) =>
    !document.documentElement.classList.contains("reveal") || b.classList.contains("is-in"))).toBe(true);
  await settled(page.locator("#career"));
}

/** The center of a stretch, in page coordinates of the viewport. */
async function center(page: Page, role: string) {
  const box = (await stretch(page, role).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function hover(page: Page, role: string) {
  const { x, y } = await center(page, role);
  await page.mouse.move(x, y);
}

async function tap(page: Page, role: string) {
  const { x, y } = await center(page, role);
  await page.touchscreen.tap(x, y);
}

/** Exactly the card for `role` is lit, and the pop-up reads `text`. */
async function expectShown(page: Page, role: string, text: string) {
  await expect(page.locator(TIP)).toBeVisible();
  await expect(page.locator(TIP)).toHaveText(text);
  await expect(page.locator(LIT_CARDS)).toHaveCount(1);
  await expect(card(page, role)).toHaveClass(LIT);
  await expect(stretch(page, role)).toHaveClass(LIT);
  // the lit card's left border and name turn amber, whatever border the card has at rest
  await expect(card(page, role)).toHaveCSS("border-left-color", AMBER);
  await expect(card(page, role).locator("b")).toHaveCSS("color", AMBER);
}

/** The pop-up's box lies inside the viewport, across (`axes` "x") or across and down (the default). */
async function expectTipOnScreen(page: Page, axes: "x" | "xy" = "xy") {
  const box = (await page.locator(TIP).boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  if (axes === "x") return;   // the clamp only moves the pop-up sideways; its y is the strip's, tested below
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
}

async function expectCleared(page: Page) {
  await expect(page.locator(TIP)).toBeHidden();
  await expect(page.locator(LIT_CARDS)).toHaveCount(0);
  await expect(page.locator(LIT_STRETCHES)).toHaveCount(0);
}

test.describe("on a desktop", () => {
  test.use({ viewport: DESKTOP });

  test("hovering a stretch names its company and lights its card", async ({ page }) => {
    for (const { path, tips } of PAGES) {
      await openStrip(page, path);
      for (const [role, text] of tips) {
        await hover(page, role);
        await expectShown(page, role, text);
      }
      await page.mouse.move(5, 5);
      await expectCleared(page);
    }
  });

  test("Titan Shark's card lights its lead-in, and the lead-in never takes the pointer", async ({ page }) => {
    await openStrip(page, "/");
    await card(page, "titan").hover();
    await expect(stretch(page, "titan")).toHaveClass(LIT);
    await expect(page.locator(LEAD_IN)).toHaveClass(LIT);
    await page.mouse.move(5, 5);
    await expect(page.locator(LEAD_IN)).not.toHaveClass(LIT);
    await card(page, "titan").focus();
    await expect(page.locator(LEAD_IN)).toHaveClass(LIT);
    await card(page, "titan").blur();
    await expect(page.locator(LEAD_IN)).not.toHaveClass(LIT);
    // the lead-in lies under Aleo's stretch: the pointer over it picks Aleo, not Titan Shark
    const box = (await page.locator(LEAD_IN).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expectShown(page, "aleo", "Aleo Network Foundation · 2024 – 2025");
    await expect(page.locator(LEAD_IN)).not.toHaveClass(LIT);
  });

  test("a pen tap on a stretch shows it", async ({ page }) => {
    await openStrip(page, "/");
    const { x, y } = await center(page, "alert");
    // a pen without hover sends no pointermove before its pointerdown
    await page.locator(STRIP).dispatchEvent("pointerdown", { pointerType: "pen", clientX: x, clientY: y, bubbles: true });
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
    // and, lifted, it leaves the strip at once: the pop-up stays until a tap elsewhere
    await page.locator(STRIP).dispatchEvent("pointerup", { pointerType: "pen", clientX: x, clientY: y, bubbles: true });
    // some platforms send a move with no contact where the pen lifted, even for a pen that can't hover
    await page.locator(STRIP).dispatchEvent("pointermove", { pointerType: "pen", clientX: x, clientY: y, buttons: 0, bubbles: true });
    await page.locator(STRIP).dispatchEvent("pointerleave", { pointerType: "pen", clientX: x, clientY: y });
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
  });

  test("a pen that hovers closes the pop-up when it leaves the strip after a tap", async ({ page }) => {
    await openStrip(page, "/");
    const { x, y } = await center(page, "alert");
    const other = await center(page, "instrodi");
    const strip = page.locator(STRIP);
    await strip.dispatchEvent("pointerdown", { pointerType: "pen", clientX: x, clientY: y, buttons: 1, bubbles: true });
    await strip.dispatchEvent("pointerup", { pointerType: "pen", clientX: x, clientY: y, bubbles: true });
    // lifted, it hovers over another stretch, then off the strip
    // its barrel button held (buttons 2): still no contact
    await strip.dispatchEvent("pointermove", { pointerType: "pen", clientX: other.x, clientY: other.y, buttons: 2, bubbles: true });
    await expectShown(page, "instrodi", "InStrodi · 2003 – 2006");
    await strip.dispatchEvent("pointerleave", { pointerType: "pen", clientX: 5, clientY: 5 });
    await expectCleared(page);
  });

  test("a pen that can't hover keeps the pop-up when its tip drifts before it lifts", async ({ page }) => {
    await openStrip(page, "/");
    const { x, y } = await center(page, "alert");
    const strip = page.locator(STRIP);
    const lift = x + PEN_DRIFT_PX;
    await strip.dispatchEvent("pointerdown", { pointerType: "pen", clientX: x, clientY: y, buttons: 1, bubbles: true });
    await strip.dispatchEvent("pointerup", { pointerType: "pen", clientX: lift, clientY: y, bubbles: true });
    await strip.dispatchEvent("pointermove", { pointerType: "pen", clientX: lift, clientY: y, buttons: 0, bubbles: true });
    await strip.dispatchEvent("pointerleave", { pointerType: "pen", clientX: lift, clientY: y, buttons: 0 });
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
  });

  test("a pen that hovers away closes the pop-up even with no move before it leaves", async ({ page }) => {
    await openStrip(page, "/");
    const { x, y } = await center(page, "alert");
    const strip = page.locator(STRIP);
    await strip.dispatchEvent("pointerdown", { pointerType: "pen", clientX: x, clientY: y, buttons: 1, bubbles: true });
    await strip.dispatchEvent("pointerup", { pointerType: "pen", clientX: x, clientY: y, bubbles: true });
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
    await strip.dispatchEvent("pointerleave", { pointerType: "pen", clientX: x + PEN_AWAY_PX, clientY: y, buttons: 0 });
    await expectCleared(page);
  });

  test("a card under the pointer or the keyboard lights its stretch", async ({ page }) => {
    await openStrip(page, "/");
    await expect(page.locator(STRIP)).toHaveAttribute("aria-hidden", "true");

    await card(page, "aleo").hover();
    await expect(stretch(page, "aleo")).toHaveClass(LIT);
    await expect(page.locator(LIT_STRETCHES)).toHaveCount(1);
    await page.mouse.move(5, 5);
    await expect(page.locator(LIT_STRETCHES)).toHaveCount(0);

    // Tab from the first card reaches the second, and from the last leaves the cards
    await card(page, "titan").focus();
    await expect(stretch(page, "titan")).toHaveClass(LIT);
    await page.keyboard.press("Tab");
    await expect(card(page, "aleo")).toBeFocused();
    await expect(stretch(page, "aleo")).toHaveClass(LIT);
    await expect(page.locator(LIT_STRETCHES)).toHaveCount(1);
    await card(page, "government").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator(`${CARDS}:focus`)).toHaveCount(0);
    await expect(page.locator(LIT_STRETCHES)).toHaveCount(0);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("a tap on a stretch shows it, another switches, outside closes", async ({ page }) => {
    await openStrip(page, "/");
    await tap(page, "alert");
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
    await tap(page, "aleo");
    await expectShown(page, "aleo", "Aleo Network Foundation · 2024 – 2025");
    const lede = (await page.locator("#career .lede").boundingBox())!;
    await page.touchscreen.tap(lede.x + 20, lede.y + 10);
    await expectCleared(page);
  });

  test("the pop-up stays on screen at both ends", async ({ page }) => {
    await openStrip(page, "/");
    for (const role of ["government", "titan"]) {
      await tap(page, role);
      await expect(page.locator(TIP)).toBeVisible();
      await expect(stretch(page, role)).toHaveClass(LIT);
      await expectTipOnScreen(page, "x");
    }
  });

  test("an open pop-up drops below the strip when a scroll takes the strip to the top", async ({ page }) => {
    await openStrip(page, "/");
    await tap(page, "alert");
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
    await page.locator(STRIP).evaluate((el, gap) => scrollBy({ top: el.getBoundingClientRect().top - gap, behavior: "instant" }), STRIP_TOP_PX);
    await expect(page.locator(TIP)).toBeVisible();
    await expect(async () => expectTipOnScreen(page)).toPass({ timeout: 2000 });
  });

  test("the pop-up drops below the strip when the strip is at the top of the screen", async ({ page }) => {
    await openStrip(page, "/");
    await page.locator(STRIP).evaluate((el, gap) => scrollBy({ top: el.getBoundingClientRect().top - gap, behavior: "instant" }), STRIP_TOP_PX);
    await tap(page, "alert");
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
    await expectTipOnScreen(page);
  });
});

test.describe("on a phone turned sideways", () => {
  test.use({ viewport: { width: PHONE.height, height: PHONE.width }, hasTouch: true, isMobile: true });

  test("turning the phone closes an open pop-up", async ({ page }) => {
    await openStrip(page, "/");
    await tap(page, "titan");
    await expect(page.locator(TIP)).toBeVisible();
    await page.setViewportSize(PHONE);
    await expectCleared(page);
  });
});

test.describe("with reduced motion", () => {
  test.use({ viewport: DESKTOP, reducedMotion: "reduce" });

  test("reduced motion shows it without moving", async ({ page }) => {
    await openStrip(page, "/");
    await hover(page, "alert");
    await expectShown(page, "alert", "Alert Logic · 2006 – 2024");
    for (const el of [page.locator(TIP), stretch(page, "alert"), card(page, "alert")]) {
      expect(await el.evaluate((e) => getComputedStyle(e).transitionDuration)).toMatch(/^0s(, 0s)*$/);
    }
  });
});

test.describe("with JavaScript off", () => {
  test.use({ viewport: DESKTOP, javaScriptEnabled: false });

  test("without JavaScript the strip is as before", async ({ page }) => {
    for (const { path } of PAGES) {
      await page.goto(path);
      await centerStrip(page);
      await expect(page.locator(STRIP)).toHaveAttribute("aria-hidden", "true");
      await expect(page.locator(`${CARDS}[tabindex]`)).toHaveCount(0);
      const borders = () => page.locator(CARDS).evaluateAll((cs) => cs.map((c) => getComputedStyle(c).borderLeftColor));
      const fills = () => page.locator(`${STRIP} .seg`).evaluateAll((ss) => ss.map((s) => getComputedStyle(s).backgroundImage + getComputedStyle(s).backgroundColor));
      const [cardsBefore, segsBefore] = [await borders(), await fills()];
      await hover(page, "alert");
      await expect(page.locator(TIP)).toBeHidden();
      await expect(page.locator(".is-lit")).toHaveCount(0);
      expect(await borders()).toEqual(cardsBefore);
      expect(await fills()).toEqual(segsBefore);
    }
  });
});
