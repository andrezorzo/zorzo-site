import { askQuestion, expect, frames, healthy, isAsk, isHealth, serveHealth, stillClock, test } from "./fixtures";

// AC4: GET /api/healthz drives the online, degraded and offline states (zorzo-api LLD "Front against the API",
// "Health"); offline disables the box and recovers by itself every HEALTH_POLL_INTERVAL (30 s).

const down = { status: "down", mode: "unknown", db: "down" };

test("goes offline and recovers by itself", async ({ page }) => {
  // The page's clock stands still from before the load, so only the test moves it: an installed clock that
  // kept running would let a slow machine reach the interval before the "not yet" check. pauseAt alone, not
  // install then pauseAt: the installed clock runs between the two calls and pauseAt can't move it back.
  // fastForward, not runFor: runFor would also play every animation frame of the brain.
  await stillClock(page);
  // Health checks counted in the page, when fetch is called: a check the timer starts inside fastForward has
  // already counted when fastForward returns, so "no check yet" is a fact, not a race with the request.
  await page.addInitScript(() => {
    const w = window as typeof window & { __healthChecks: number };
    const original = w.fetch.bind(w);
    w.__healthChecks = 0;
    w.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname === "/api/healthz") w.__healthChecks++;
      return original(input, init);
    };
  });
  const checks = () => page.evaluate(() => (window as typeof window & { __healthChecks: number }).__healthChecks);
  await serveHealth(page, 503, down);
  await page.goto("/");
  await expect(page.locator("#q")).toBeDisabled();
  await expect(page.locator("#askNote")).toHaveText("The backend is unreachable. The box comes back by itself when it returns.");
  await expect(page.locator("#askExamples")).toBeHidden();
  expect(await checks()).toBe(1);   // the check on load

  await serveHealth(page, 200, healthy);
  await page.clock.fastForward(29_000);
  expect(await checks()).toBe(1);   // not before the interval
  await expect(page.locator("#q")).toBeDisabled();
  await page.clock.fastForward(1_500);
  expect(await checks()).toBe(2);   // the interval's check
  await expect(page.locator("#q")).toBeEnabled();
  await expect(page.locator("#askNote")).toBeHidden();
  await expect(page.locator("#askExamples")).toBeVisible();
});

test("shows the degraded notice from health", async ({ page }) => {
  await serveHealth(page, 200, { ...healthy, mode: "degraded" });
  await page.goto("/");
  await expect(page.locator("#askNote")).toHaveText("Search-only mode: answers show the source passages, with no AI-written text.");
  await expect(page.locator("#q")).toBeEnabled();
});

test("a stream after search-only mode checks health again", async ({ page }) => {
  await serveHealth(page, 200, { ...healthy, mode: "degraded" });
  await page.goto("/");
  await expect(page.locator("#askNote")).toHaveText(/Search-only mode/);
  await serveHealth(page, 200, healthy);   // the models are back
  await askQuestion(page, "Which cloud services does he use?");
  await expect(page.locator("#askNote")).toBeHidden();
});

test("a failed request goes offline", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#stage")).toHaveClass(/ready/);
  await expect(page.locator("#q")).toBeEnabled();
  await page.route(isAsk, (route) => route.abort("connectionrefused"));
  await serveHealth(page, 503, down);
  await askQuestion(page, "Which cloud services does he use?");
  await expect(page.locator("#q")).toBeDisabled();
  await expect(page.locator("#ansText")).toHaveText("The backend is unreachable. The box comes back by itself when it returns.");
});

// 503 from the API or the edge function; 502 from the edge function when the Tunnel can't be reached; 504, 524 and 530
// from Cloudflare (zorzo-api LLD "Front against the API")
for (const status of [502, 503, 504, 524, 530]) {
  test(`an unavailable API (${status}) goes offline`, async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    await page.route(isAsk, (route) => route.fulfill({ status, body: "" }));
    await askQuestion(page, "Which cloud services does he use?");
    await expect(page.locator("#q")).toBeDisabled();
  });
}

test("any other status shows the generic message and stays online", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#stage")).toHaveClass(/ready/);
  await page.route(isAsk, (route) => route.fulfill({ status: 500, body: "" }));
  await askQuestion(page, "Which cloud services does he use?");
  await expect(page.locator("#ansText")).toHaveText("Something went wrong. Ask again.");
  await expect(page.locator("#q")).toBeEnabled();
});

// A question's outcome is fresher than a health check already in flight: the check after it decides. The page's
// clock stands still and the test runs it frame by frame to each state, so the brain draws no frame on its own and
// a loaded machine only makes the run slower: the Turnstile stub's answer and the sources, which appear one by one
// on timers, come with the frames the test runs.
test.describe("a question's outcome beats an older health check", () => {
  /** Holds the first /api/healthz until `release` is called with its answer; later checks get `after`. */
  async function holdFirstHealth(page: import("@playwright/test").Page, after: { status: number; body: object }) {
    let release!: (answer: { status: number; body: object }) => void;
    const first = new Promise<{ status: number; body: object }>((resolve) => { release = resolve; });
    let calls = 0;
    await page.route(isHealth, async (route) => {
      const answer = calls++ === 0 ? await first : after;
      await route.fulfill({ status: answer.status, json: answer.body });
    });
    return release;
  }

  test("a stream keeps the page online after an old check says offline", async ({ page }) => {
    const release = await holdFirstHealth(page, { status: 200, body: { ...healthy, mode: "degraded" } });
    await stillClock(page);
    await page.goto("/");
    await frames(page, "the page is ready", () => page.locator("#stage").evaluate((el) => el.classList.contains("ready")));
    await askQuestion(page, "Which cloud services does he use?");
    await frames(page, "the six sources show", () => page.locator("#ansSources .src").count(), (n) => n === 6);
    release({ status: 503, body: down });
    // the check after the stream says degraded: the box stays usable, with the search-only notice
    await frames(page, "the search-only notice shows", async () => /Search-only mode/.test(await page.locator("#askNote").innerText()));
    await expect(page.locator("#q")).toBeEnabled();
  });

  test("a failed question keeps the page offline after an old check says online", async ({ page }) => {
    const release = await holdFirstHealth(page, { status: 503, body: down });
    await stillClock(page);
    await page.goto("/");
    await frames(page, "the page is ready", () => page.locator("#stage").evaluate((el) => el.classList.contains("ready")));
    await page.route(isAsk, (route) => route.abort("connectionrefused"));
    await askQuestion(page, "Which cloud services does he use?");
    await frames(page, "the box is disabled", () => page.locator("#q").isDisabled());
    // from now on, record whether the box ever comes back: the old check's "online" must never reach the page
    await page.evaluate(() => {
      const q = document.getElementById("q") as HTMLInputElement;
      new MutationObserver(() => { if (!q.disabled) document.body.dataset.reopened = "yes"; }).observe(q, { attributes: true });
    });
    const recheck = page.waitForResponse((r) => isHealth(new URL(r.url())) && r.status() === 503);
    release({ status: 200, body: healthy });
    await recheck;   // the old check said online; the one after the failure says offline, and decides
    await expect(page.locator("#q")).toBeDisabled();
    expect(await page.evaluate(() => document.body.dataset.reopened)).toBeUndefined();
    await expect(page.locator("#askNote")).toHaveText(/unreachable/);
  });
});
