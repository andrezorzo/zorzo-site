import { execFileSync } from "node:child_process";
import path from "node:path";
import { askQuestion, expect, test } from "./fixtures";

// F05-T01, AC5: the built pages load nothing from another origin but Turnstile's script (docs/lld.md, "Stack"),
// and each records the zorzo-api commit the build read.

const FIRST = "2026-12-04-first-round";
const NOTES = "notes-on-the-site";   // the fixture corpus post (F05-T11, AC3)
const SERIES = "how-this-was-built";   // a series page (F05-T29)
const PAGES = ["/", "/blog/", `/blog/${FIRST}/`, `/blog/${NOTES}/`, `/blog/series/${SERIES}/`, "/pt/", "/pt/blog/", `/pt/blog/${FIRST}/`, `/pt/blog/${NOTES}/`, `/pt/blog/series/${SERIES}/`];
const DOMAIN = "domains/zorzo/src/domain_zorzo";

/** The commit the test build read: the checkout at ZORZO_API_DIR (default ../zorzo-api), -dirty when its domain folder changed.
 * Deliberately not imported from src/lib/zorzo-api.mjs: the test checks the build's answer against an independent
 * reading of the checkout, so a bug in that module can't agree with itself. */
function apiCommit() {
  const dir = path.resolve(process.env.ZORZO_API_DIR || "../zorzo-api");
  const git = (...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  const head = git("rev-parse", "HEAD").trim();
  return git("status", "--porcelain", "--", DOMAIN).trim() ? `${head}-dirty` : head;
}

test("pages load nothing from another origin but Turnstile", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol === "data:" || url.origin === origin) return;
    if (url.origin === "https://challenges.cloudflare.com" && r.resourceType() === "script") return;
    foreign.push(r.url());
  });
  for (const urlPath of PAGES) {
    await page.goto(urlPath);
    await page.waitForLoadState("networkidle");
    if (urlPath === "/" || urlPath === "/pt/") {
      await expect(page.locator("#stage")).toHaveClass(/ready/);
      await page.locator("#q").focus();   // the first interaction loads Turnstile
      await askQuestion(page, "Which cloud services does he use?");
      await expect(page.locator("#answer")).toBeVisible();
    }
  }
  expect(foreign).toEqual([]);
});

test("every page records the zorzo-api commit", async ({ page }) => {
  const commit = apiCommit();
  expect(commit).toMatch(/^[0-9a-f]{40}(-dirty)?$/);
  for (const urlPath of PAGES) {
    await page.goto(urlPath);
    await expect(page.locator('meta[name="zorzo-api-commit"]')).toHaveAttribute("content", commit);
  }
});

// F05-T11, AC3: the blog post's 600 face is vendored and loads only on the pages that draw text in it, so the home
// page's look and weight are unchanged
test("the 600 face loads only where it is used", async ({ page, baseURL }) => {
  const fonts: string[] = [];
  page.on("request", (r) => { if (r.resourceType() === "font") fonts.push(r.url()); });
  const face600 = () => fonts.filter((url) => /-600-normal\.woff2$/.test(url));
  for (const urlPath of ["/", "/pt/"]) {
    await page.goto(urlPath);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
  }
  expect(face600()).toEqual([]);
  for (const urlPath of [`/blog/${FIRST}/`, `/pt/blog/${NOTES}/`]) {
    fonts.length = 0;
    await page.goto(urlPath);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    expect(face600().length, `${urlPath} loads the 600 face`).toBeGreaterThan(0);
    for (const url of face600()) expect(url).toMatch(new RegExp(`^${new URL(baseURL!).origin}/assets/fonts/`));
  }
});
