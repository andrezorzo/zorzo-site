import type { Page, Route } from "@playwright/test";
import { askQuestion, examples, expect, isAsk, isAskRequest, sendQuestion, serveError, serveHealth, serveStream, stillClock, stream, test } from "./fixtures";

// One question at a time (zorzo-api LLD "Front against the API", "Asking"): while a question runs the box takes no
// other and shows it is working; every way the question ends frees it.

const QUESTION = "Which cloud services does he use?";
const down = { status: "down", mode: "unknown", db: "down" };

/** The ask route holds every request open, never answering, and counts them. */
async function holdAsk(page: Page) {
  const held: Route[] = [];
  await page.route(isAsk, (route) => { held.push(route); });
  return held;
}

async function ready(page: Page) {
  await page.goto("/");
  await expect(page.locator("#stage")).toHaveClass(/ready/);
}

async function expectBusy(page: Page) {
  await expect(page.locator("#ask")).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#askGo")).toBeDisabled();
  await expect(page.locator("#askGo")).toHaveAccessibleName("Answering…");
  await expect(page.locator("#q")).toHaveJSProperty("readOnly", true);
}

async function expectFree(page: Page, { offline = false } = {}) {
  await expect(page.locator("#ask")).not.toHaveAttribute("aria-busy", /.*/);
  await expect(page.locator("#ask")).not.toHaveClass(/is-busy/);
  await expect(page.locator("#q")).toHaveJSProperty("readOnly", false);
  await expect(page.locator("#askGo")).toHaveAccessibleName("↵");
  if (offline) {
    await expect(page.locator("#q")).toBeDisabled();
    await expect(page.locator("#askGo")).toBeDisabled();
  } else {
    await expect(page.locator("#q")).toBeEnabled();
    await expect(page.locator("#askGo")).toBeEnabled();
  }
}

test("a running question holds the box", async ({ page }) => {
  const held = await holdAsk(page);
  await ready(page);
  const sent = page.waitForRequest(isAskRequest);
  await askQuestion(page, QUESTION);
  await sent;
  await expectBusy(page);
  await expect(page.locator("#stage")).toHaveClass(/is-asking/);
  await expect(page.locator("#askExamples button").first()).toHaveAttribute("aria-disabled", "true");
  // Enter again, the send button and an example: none sends a second question, and the field keeps the first
  await page.locator("#q").press("Enter");
  await page.locator("#askGo").click({ force: true });
  await page.locator("#askExamples button").first().click({ force: true });   // aria-disabled: Playwright won't click it unforced
  await page.waitForTimeout(300);
  expect(held).toHaveLength(1);
  await expect(page.locator("#q")).toHaveValue(QUESTION);
  await expectBusy(page);
});

// each ending answers the ask route with a recorded stream or a status
const streamEndings: [string, string][] = [
  ["a full answer", stream("answer")],
  ["an abstention", stream("abstained")],
  ["a decline", stream("declined")],
  ["a block", stream("blocked")],
  ["an error event", stream("error")],
  ["a stream cut before done", stream("passages").split("event: done")[0]],
];
for (const [name, body] of streamEndings) {
  test(`${name} frees the box`, async ({ page }) => {
    await serveStream(page, body);
    await ready(page);
    await askQuestion(page, QUESTION);
    await expect(page.locator("#answer")).toBeVisible();
    await expectFree(page);
    await expect(page.locator("#stage")).not.toHaveClass(/is-asking/);
  });
}

// each refusal frees the box and shows its message
const statusEndings: [string, (page: Page) => Promise<void>, (page: Page) => Promise<void>][] = [
  ["a 422 frees the box with its message", (page) => serveError(page, 422, "invalid_input"),
    (page) => expect(page.locator("#askError")).toBeVisible()],
  ["a second 403 frees the box", (page) => serveError(page, 403, "bot_check_failed"),
    (page) => expect(page.locator("#ansText")).toHaveText("The bot check failed. Reload the page and try again.")],
  ["a 429 frees the box", (page) => serveError(page, 429, "rate_limited", { "Retry-After": "300" }),
    (page) => expect(page.locator("#ansText")).toContainText("5 minutes")],
];
for (const [name, setup, shown] of statusEndings) {
  test(name, async ({ page }) => {
    await setup(page);
    await ready(page);
    await askQuestion(page, QUESTION);
    await shown(page);
    await expectFree(page);
  });
}

test("a 503 ends the question, and the offline state keeps the box disabled", async ({ page }) => {
  await ready(page);
  await page.route(isAsk, (route) => route.fulfill({ status: 503, body: "" }));
  await serveHealth(page, 503, down);
  await askQuestion(page, QUESTION);
  await expect(page.locator("#ansText")).toHaveText("The backend is unreachable. The box comes back by itself when it returns.");
  await expectFree(page, { offline: true });
});

test("the steps panel's close stops the question and frees the box", async ({ page }) => {
  // The page's clock stands still, so the steps panel, which follows the brain every frame, holds still for the
  // click however long the checks take (a brain idle for 2.5 s sways, and Playwright's click waits for a still box).
  const held = await holdAsk(page);
  await stillClock(page);
  await ready(page);
  const aborted = page.waitForEvent("requestfailed", isAskRequest);
  await sendQuestion(page, QUESTION);
  await expectBusy(page);
  await page.locator("#teleClose").click();
  await aborted;
  await expectFree(page);
  expect(held).toHaveLength(1);
});

test("New conversation stops the question and frees the box", async ({ page }) => {
  let first = true;
  await page.route(isAsk, (route) => {
    if (!first) return;   // the second question stays open
    first = false;
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: stream("answer") });
  });
  await ready(page);
  await askQuestion(page, QUESTION);
  await expectFree(page);
  await expect(page.locator("#answer")).toBeVisible();
  const aborted = page.waitForEvent("requestfailed", isAskRequest);
  await askQuestion(page, "Has he led a migration?");
  await expectBusy(page);
  await page.locator("#ansNew").click();
  await aborted;
  await expectFree(page);
  await expect(page.locator("#answer")).toBeHidden();
});

test("an example under the box asks once the box is free", async ({ page }) => {
  let first = true;
  await page.route(isAsk, (route) => {
    if (first) { first = false; return route.fulfill({ status: 422, json: { error: { code: "invalid_input", message: "", trace_id: "x" } } }); }
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: stream("passages") });
  });
  await ready(page);
  await askQuestion(page, QUESTION);   // a 422 leaves no panel, so the examples under the box stay
  await expectFree(page);
  const sent = page.waitForRequest(isAskRequest);
  const example = examples.find((e) => e.lang === "en")!;
  await page.locator("#askExamples button", { hasText: example.text }).click();
  expect((await sent).postDataJSON().q).toBe(example.text);
});

test("the box keeps the keyboard's place when sent with the button", async ({ page }) => {
  await holdAsk(page);
  await ready(page);
  await page.locator("#q").fill(QUESTION);
  await page.locator("#askGo").focus();
  await page.keyboard.press("Enter");
  await expectBusy(page);
  await expect(page.locator("#q")).toBeFocused();
});
