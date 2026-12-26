import { expect, expectNoSidewaysScroll, FRAME_MS, frames, indexedPostPaths, openCard, stillClock, test, withoutWebGL } from "./fixtures";
import type { Page } from "@playwright/test";

// The blog (F02-T14, AC3; F05-T01), built by Astro from the fixture rounds (tests/fixtures/rounds) into the site
// these tests serve, so they don't depend on the real rounds. A blog with no round is proven by the build tests
// (tests/build/site.test.mjs).

const FIRST = "2026-12-04-first-round";
const SECOND = "2026-12-18-second-round";

/** Opens the brain's card on a still page clock: the brain draws only the frames the test runs, so the card holds
 * still and a real click lands on its link. (The brain is not drawn under reduced motion, so the page clock is the
 * way to hold it.) */
async function openStillCard(page: Page, path: string, title: string, labelText = title) {
  await stillClock(page);
  await page.goto(path);
  // the data and the brain's files load over the network; then the first frame draws the brain and places the labels
  await expect(page.locator("#stage")).toHaveClass(/(^|\s)ready(\s|$)/);
  await frames(page, "the brain draws", () => page.locator("#stage").evaluate((el) => el.classList.contains("gl")));
  const card = await openCard(page, title, labelText, () => page.clock.runFor(FRAME_MS));
  // the frame after the tap shows the card in its place
  await frames(page, "the card shows", () => card.evaluate((el) => el.classList.contains("is-on")));
  return card;
}

/** The rounds' cards' links on the index: the rounds' folder names start with their date, the corpus posts' don't. */
const rounds = (page: Page) => page.locator('.post-card-title a[href*="/blog/2026-12-"]');

/** The index lists both rounds, newest first, and opens the first round's post. */
async function expectIndexOpensThePost(page: Page) {
  await expect(page).toHaveURL(/\/blog\/$/);
  const posts = rounds(page);
  await expect(posts).toHaveCount(2);
  await expect(posts.nth(0)).toHaveAttribute("href", `/blog/${SECOND}/`);
  await expect(posts.nth(1)).toHaveAttribute("href", `/blog/${FIRST}/`);
  await posts.nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/blog/${FIRST}/$`));
  await expect(page.locator(".post h1")).toHaveText("Which model routes the questions");
  await expect(page.locator(".post table.results").first()).toBeVisible();
}

test("the blog hub opens the index and the index opens the post", async ({ page }) => {
  const card = await openStillCard(page, "/", "Blog");
  const link = card.getByRole("link", { name: "Read the blog" });
  await expect(link).toHaveAttribute("href", "/blog/");
  await expect(card.locator(".soon")).toHaveCount(0);
  await link.click();
  await expectIndexOpensThePost(page);
});

// F05-T06, AC8: the "How this site works" card links to the post in the page's language, not "coming soon"
for (const { path, title, name, href } of [
  { path: "/", title: "How this site works", name: "Read the post", href: "/blog/how-the-site-works/" },
  { path: "/pt/", title: "Como este site funciona", name: "Ler o post", href: "/pt/blog/how-the-site-works/" },
]) {
  test(`the how card on ${path} opens its post`, async ({ page }) => {
    const card = await openStillCard(page, path, title);
    const link = card.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(card).not.toContainText(/coming soon|em breve/);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator(".post h1")).toBeVisible();
  });
}

// F05-T06, AC8 above; F05-T07, AC3: two points on the back of the brain open cards that lead to their series pages
test("the series points sit on the back half of the brain", async ({ page }) => {
  const brain = await (await page.request.get("/assets/data/brain.json")).json();
  for (const id of ["built", "evaluated"]) {
    const hub = brain.hubs.find((h: { id: string }) => h.id === id);
    expect(hub.p[0], `${id} sits on the back half`).toBeGreaterThan(0);
  }
});

for (const { path, label, title, line, name, href } of [
  { path: "/", label: "How this was built", title: "Blog · How this was built", line: "From idea to spec, tasks and plans, code and merge: how the site was made.", name: "Read the series", href: "/blog/series/how-this-was-built/" },
  { path: "/", label: "How the site is evaluated", title: "Blog · How the site is evaluated", line: "The eval set, the metrics, the judge and the gate that decides what goes live.", name: "Read the series", href: "/blog/series/how-the-site-is-evaluated/" },
  { path: "/pt/", label: "Como este site foi feito", title: "Blog · Como este site foi feito", line: "Da ideia à spec, das tarefas aos planos, do código ao merge: como o site foi feito.", name: "Ler a série", href: "/pt/blog/series/how-this-was-built/" },
  { path: "/pt/", label: "Como o site é avaliado", title: "Blog · Como o site é avaliado", line: "O conjunto de avaliação, as métricas, o juiz e o portão que decide o que vai ao ar.", name: "Ler a série", href: "/pt/blog/series/how-the-site-is-evaluated/" },
]) {
  test(`the series point "${label}" on ${path} opens its series page`, async ({ page }) => {
    const card = await openStillCard(page, path, title, label);
    await expect(card.locator("p")).toHaveText(line);
    const link = card.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator("main h1")).toHaveText(label);
  });
}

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
  await expect(rounds(page).nth(1)).toHaveAttribute("href", `/pt/blog/${FIRST}/`);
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
  await expect(rounds(page).first()).toHaveText("A judge on Groq");
});

test.describe("on a 360 px screen", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  // F05-T11, AC2: the corpus post pages too, with their contents, code, callout and figure; F05-T13: both rounds and
  // every post the index links, in each language, so a post's table that overflows fails here (no scroll box)
  test("the post and the index have no sideways scroll at 360 px", async ({ page }) => {
    await page.goto("/blog/");
    const series = await page.evaluate(() => [...document.querySelectorAll("main a.series-name")].map((a) => a.getAttribute("href")!.split("/").filter(Boolean).pop()!));
    expect(series.length, "the index shows series").toBeGreaterThan(0);
    const pages = ["/blog/", "/pt/blog/", ...indexedPostPaths(), ...series.flatMap((slug) => [`/blog/series/${slug}/`, `/pt/blog/series/${slug}/`])];
    for (const urlPath of [`/blog/${FIRST}/`, `/blog/${SECOND}/`, "/blog/notes-on-the-site/"]) {
      for (const at of [urlPath, `/pt${urlPath}`]) expect(pages, `the index links ${at}`).toContain(at);
    }
    for (const urlPath of pages) {
      await page.goto(urlPath);
      await expectNoSidewaysScroll(page, urlPath);
      // body clips sideways overflow, so also check that nothing is cut off at the right edge
      const cut = await page.evaluate(() => [...document.querySelectorAll("main *")]
        .filter((el) => el.getClientRects().length > 0)
        .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
        .map((el) => el.outerHTML.slice(0, 80)));
      expect(cut, urlPath).toEqual([]);
    }
  });
});
