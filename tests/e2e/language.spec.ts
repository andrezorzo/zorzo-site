import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

// F05-T01, AC3: each page holds one language, English at / and Portuguese under /pt/ (zorzo-api ADR 0021; LLD
// "Interface language"). The switch is a link to the same page in the other language, with JavaScript on or off;
// the root's script sends a saved Portuguese choice, or a Portuguese browser with no choice, to /pt/.

const FIRST = "2026-12-04-first-round";
const PAIRS = [["/", "/pt/"], ["/blog/", "/pt/blog/"], [`/blog/${FIRST}/`, `/pt/blog/${FIRST}/`]] as const;

/** Follows the switch from `from` and expects to land on `to`, in that page's language. */
async function followSwitch(page: Page, from: string, to: string) {
  await page.goto(from);
  const pt = to.startsWith("/pt/");
  const link = page.locator(`.lang a[hreflang="${pt ? "pt-BR" : "en"}"]`);
  await expect(link).toHaveAttribute("href", to);
  await expect(page.locator(`.lang [aria-current]`)).toHaveText(pt ? "EN" : "PT");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${to.replace(/\//g, "\\/")}$`));
  await expect(page.locator("html")).toHaveAttribute("lang", pt ? "pt-BR" : "en");
}

/** Saves a language choice before the page loads, as an earlier visit would have. */
async function savedChoice(page: Page, lang: string) {
  await page.addInitScript((l) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("lang", l); sessionStorage.setItem("seeded", "1"); } }, lang);
}

test("the switch links to the same page in the other language", async ({ page }) => {
  for (const [en, pt] of PAIRS) {
    await followSwitch(page, pt, en);   // from Portuguese first: an English browser is never sent away from /
    await followSwitch(page, en, pt);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the switch works without JavaScript", async ({ page }) => {
    for (const [en, pt] of PAIRS) {
      await followSwitch(page, en, pt);
      await followSwitch(page, pt, en);
    }
  });
});

test("a saved Portuguese choice opens /pt/", async ({ page }) => {
  await savedChoice(page, "pt");
  await page.goto("/#faq");
  await expect(page).toHaveURL(/\/pt\/#faq$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
});

test.describe("in a Portuguese browser", () => {
  test.use({ locale: "pt-BR" });

  test("a Portuguese browser with no choice opens /pt/", async ({ page }) => {
    await page.goto("/#contact");
    await expect(page).toHaveURL(/\/pt\/#contact$/);
  });

  test("a saved English choice stays on /", async ({ page }) => {
    await savedChoice(page, "en");
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("a ?lang link keeps working", async ({ page }) => {
    await page.goto("/?lang=en");
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    await expect(page).toHaveURL(/\/\?lang=en$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await page.evaluate(() => localStorage.getItem("lang"))).toBeNull();   // ?lang= is not saved
  });

  test("Portuguese pages never redirect", async ({ page }) => {
    await savedChoice(page, "en");
    await page.goto("/pt/");
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    await expect(page).toHaveURL(/\/pt\/$/);
  });
});

test("?lang=pt opens /pt/ with the hash, without saving", async ({ page }) => {
  await page.goto("/?lang=pt#faq");
  await expect(page).toHaveURL(/\/pt\/#faq$/);
  expect(await page.evaluate(() => localStorage.getItem("lang"))).toBeNull();
});

test("following the switch saves the choice", async ({ page }) => {
  await page.goto("/blog/");
  await page.locator('.lang a[hreflang="pt-BR"]').click();
  await expect(page).toHaveURL(/\/pt\/blog\/$/);
  expect(await page.evaluate(() => localStorage.getItem("lang"))).toBe("pt");
  await page.goto("/");   // the saved choice now opens the Portuguese home
  await expect(page).toHaveURL(/\/pt\/$/);

  await page.locator('.lang a[hreflang="en"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await page.evaluate(() => localStorage.getItem("lang"))).toBe("en");
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});
