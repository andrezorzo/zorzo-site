import { expect, openCard, test, withoutWebGL } from "./fixtures";
import type { Page } from "@playwright/test";

// The blog (F02-T14, AC3; F05-T01), built by Astro from the fixture rounds (tests/fixtures/rounds) into the site
// these tests serve, so they don't depend on the real rounds. A blog with no round is proven by the build tests
// (tests/build/site.test.mjs).

const FIRST = "2026-12-04-first-round";
const SECOND = "2026-12-18-second-round";

/** The index lists both rounds, newest first, and opens the first round's post. */
async function expectIndexOpensThePost(page: Page) {
  await expect(page).toHaveURL(/\/blog\/$/);
  const posts = page.locator(".post-list a");
  await expect(posts).toHaveCount(2);
  await expect(posts.nth(0)).toHaveAttribute("href", `/blog/${SECOND}/`);
  await expect(posts.nth(1)).toHaveAttribute("href", `/blog/${FIRST}/`);
  await posts.nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/blog/${FIRST}/$`));
  await expect(page.locator(".post h1")).toHaveText("Which model routes the questions");
  await expect(page.locator(".post table.results").first()).toBeVisible();
}

test("the blog hub opens the index and the index opens the post", async ({ page }) => {
  await page.goto("/");
  const card = await openCard(page, "Blog");
  const link = card.getByRole("link", { name: "Read the blog" });
  await expect(link).toHaveAttribute("href", "/blog/");
  await expect(card.locator(".soon")).toHaveCount(0);
  // the card follows its point while the brain sways, so it is never still enough for a pointer click
  await link.dispatchEvent("click");
  await expectIndexOpensThePost(page);
});

// F05-T06, AC8: the "How this site works" card links to the post in the page's language, not "coming soon"
test("the how card opens its post", async ({ page }) => {
  for (const { path, title, name, href } of [
    { path: "/", title: "How this site works", name: "Read the post", href: "/blog/how-the-site-works/" },
    { path: "/pt/", title: "Como este site funciona", name: "Ler o post", href: "/pt/blog/how-the-site-works/" },
  ]) {
    await page.goto(path);
    const card = await openCard(page, title);
    const link = card.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(card).not.toContainText(/coming soon|em breve/);
    await link.dispatchEvent("click");
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator(".post h1")).toBeVisible();
  }
});

// F05-T07, AC3: two points on the back of the brain open cards that lead to their series pages
test("the series points open their series pages", async ({ page }) => {
  const brain = await (await page.request.get("/assets/data/brain.json")).json();
  for (const id of ["built", "evaluated"]) {
    const hub = brain.hubs.find((h: { id: string }) => h.id === id);
    expect(hub.p[0], `${id} sits on the back half`).toBeGreaterThan(0);
  }
  for (const { path, cards } of [
    { path: "/", cards: [
      { label: "How this was built", title: "Blog · How this was built", line: "From idea to spec, tasks and plans, code and merge: how the site was made.", name: "Read the series", href: "/blog/series/how-this-was-built/" },
      { label: "How the site is evaluated", title: "Blog · How the site is evaluated", line: "The eval set, the metrics, the judge and the gate that decides what goes live.", name: "Read the series", href: "/blog/series/how-the-site-is-evaluated/" },
    ] },
    { path: "/pt/", cards: [
      { label: "Como este site foi feito", title: "Blog · Como este site foi feito", line: "Da ideia à spec, das tarefas aos planos, do código ao merge: como o site foi feito.", name: "Ler a série", href: "/pt/blog/series/how-this-was-built/" },
      { label: "Como o site é avaliado", title: "Blog · Como o site é avaliado", line: "O conjunto de avaliação, as métricas, o juiz e o portão que decide o que vai ao ar.", name: "Ler a série", href: "/pt/blog/series/how-the-site-is-evaluated/" },
    ] },
  ]) {
    for (const { label, title, line, name, href } of cards) {
      await page.goto(path);
      const card = await openCard(page, title, label);
      await expect(card.locator("p")).toHaveText(line);
      const link = card.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", href);
      await link.dispatchEvent("click");
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.locator("main h1")).toHaveText(label);
    }
  }
});

test("the no-WebGL hub list opens the blog index", async ({ page }) => {
  await withoutWebGL(page);
  await page.goto("/");
  await expect(page.locator("#stage")).toHaveClass(/no-gl/);
  await page.locator("#hubList").getByRole("link", { name: "Blog" }).click();
  await expectIndexOpensThePost(page);
});

test("the Portuguese hub links open the Portuguese blog", async ({ page }) => {
  await withoutWebGL(page);
  await page.goto("/pt/");
  await page.locator("#hubList").getByRole("link", { name: "Blog" }).click();
  await expect(page).toHaveURL(/\/pt\/blog\/$/);
  await expect(page.locator(".post-list a").nth(1)).toHaveAttribute("href", `/pt/blog/${FIRST}/`);
});

test("each post page holds one language and its switch opens the other", async ({ page }) => {
  await page.goto(`/pt/blog/${FIRST}/`);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator(".post h1")).toHaveText("Qual modelo roteia as perguntas");
  await expect(page.locator(".post table.results").first()).toContainText("0,95 · meta 0,9 · passou");
  await expect(page.locator("body")).not.toContainText("Which model routes the questions");

  await page.locator(".blog-bar .lang a[hreflang=en]").click();
  await expect(page).toHaveURL(new RegExp(`/blog/${FIRST}/$`));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle(/^Which model routes the questions/);
  await expect(page.locator(".post table.results").first()).toContainText("0.95 · target 0.9 · passed");

  // the way back stays in the page's language
  await page.locator(".blog-path a", { hasText: "blog" }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.locator(".post-list a").first()).toHaveText("A judge on Groq");
});

test.describe("on a 360 px screen", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("the post and the index have no sideways scroll at 360 px", async ({ page }) => {
    for (const urlPath of ["/blog/", `/blog/${FIRST}/`, "/pt/blog/", `/pt/blog/${FIRST}/`]) {
      await page.goto(urlPath);
      const [scrollWidth, clientWidth] = await page.evaluate(() =>
        [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      // body clips sideways overflow, so also check that nothing is cut off at the right edge: only a
      // table's own scroll box may hold content wider than the screen
      const cut = await page.evaluate(() => [...document.querySelectorAll("main *")]
        .filter((el) => !el.closest(".table-scroll") && el.getClientRects().length > 0)
        .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
        .map((el) => el.outerHTML.slice(0, 80)));
      expect(cut).toEqual([]);
    }
    // the wide table scrolls inside its own box instead
    const box = page.locator(".post .table-scroll").first();
    const [inner, outer] = await box.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(inner).toBeGreaterThan(outer);
  });
});
