import { expect, indexedPostPaths, test } from "./fixtures";
import type { Page } from "@playwright/test";

// The post names its author (F05-T15): his photo, name and role in the hero, and at the end of the post, in the
// article column, his name and his LinkedIn and GitHub profiles. Every post the two blog indexes link is checked, so
// a new post is covered with no test change.

const AUTHOR = "André de Castro Zorzo";
const LINKEDIN = "https://www.linkedin.com/in/andrezorzo";
const GITHUB = "https://github.com/andrezorzo";
const TEXT = {
  en: {
    home: "/",
    photo: "Photo of André de Castro Zorzo",
    role: "Senior Backend Engineer | Python, AWS, Distributed Systems | LLM Integrations & MCP",
    linkedin: "LinkedIn profile",
    github: "GitHub profile",
  },
  pt: {
    home: "/pt/",
    photo: "Foto de André de Castro Zorzo",
    role: "Engenheiro Backend Sênior | Python, AWS, Sistemas Distribuídos | Integrações com LLMs e MCP",
    linkedin: "Perfil no LinkedIn",
    github: "Perfil no GitHub",
  },
};
const AVATAR_PX = 40;
const EDGE_TOLERANCE_PX = 0.5;
const PHOTO_MAX_BYTES = 4 * 1024;
// each test walks every post, so its time budget grows with the post count (CI passed the 30 s default with ~44)
const BASE_TIMEOUT_MS = 30_000;
const PER_POST_TIMEOUT_MS = 3_000;
const FIXTURE_POSTS = ["/blog/2026-12-04-first-round/", "/blog/2026-12-18-second-round/", "/blog/notes-on-the-site/"];

const textOf = (path: string) => (path.startsWith("/pt/") ? TEXT.pt : TEXT.en);

/** Every post the indexes link, checked to hold the fixture posts in each language, so an empty list can't pass. */
function everyPost() {
  const posts = indexedPostPaths();
  test.setTimeout(BASE_TIMEOUT_MS + posts.length * PER_POST_TIMEOUT_MS);
  for (const path of FIXTURE_POSTS) {
    for (const at of [path, `/pt${path}`]) expect(posts, `the index links ${at}`).toContain(at);
  }
  return posts;
}

/** True when `a` comes before `b` in the document. */
const precedes = (page: Page, a: string, b: string) => page.evaluate(([first, second]) => {
  const x = document.querySelector(first)!, y = document.querySelector(second)!;
  return Boolean(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING);
}, [a, b]);

/** The hero names the author: his photo, name and role, after the title and the series line. */
async function expectHeroAuthor(page: Page, path: string) {
  const t = textOf(path);
  const author = page.locator(".post-hero .post-author");
  await expect(author, path).toHaveCount(1);
  const photo = author.locator("img");
  await expect(photo, path).toHaveAttribute("alt", t.photo);
  const box = (await photo.boundingBox())!;
  expect([box.width, box.height], path).toEqual([AVATAR_PX, AVATAR_PX]);
  expect(await photo.evaluate((img) => getComputedStyle(img).borderRadius), path).toBe("50%");
  await expect(author.locator(".post-author-name"), path).toHaveText(AUTHOR);
  await expect(author.locator(".post-author-role"), path).toHaveText(t.role);
  expect(await precedes(page, ".post-hero h1", ".post-author"), path).toBe(true);
  if (await page.locator(".post-hero .series").count()) expect(await precedes(page, ".post-hero .series", ".post-author"), path).toBe(true);
}

/**
 * The end names the author: one byline, the last thing in the article column, at its left edge and within its right
 * edge, with his name and his profiles; and no other footer names him.
 */
async function expectByline(page: Page, path: string) {
  const t = textOf(path);
  const byline = page.locator(".post-main > footer.post-byline");
  await expect(byline, path).toHaveCount(1);
  expect(await page.locator(".post-main").evaluate((main) => main.lastElementChild?.matches("footer.post-byline")), path).toBe(true);
  const home = byline.getByRole("link", { name: AUTHOR, exact: true });
  await expect(home, path).toHaveAttribute("href", t.home);
  const column = (await page.locator(".post-main").boundingBox())!;
  const name = (await home.boundingBox())!;
  expect(Math.abs(name.x - column.x), `${path}: the name starts at the article column`).toBeLessThanOrEqual(EDGE_TOLERANCE_PX);
  // the byline's own box always spans the column, so measure what it draws: the farthest right edge of its content
  const end = await byline.evaluate((footer) =>
    Math.max(...[...footer.querySelectorAll("*")].map((el) => el.getBoundingClientRect().right)));
  expect(end, `${path}: the byline ends inside the article column`).toBeLessThanOrEqual(column.x + column.width + EDGE_TOLERANCE_PX);
  for (const [label, href] of [[t.linkedin, LINKEDIN], [t.github, GITHUB]]) {
    const link = byline.getByRole("link", { name: label, exact: true });
    await expect(link, `${path}: ${label}`).toHaveAttribute("href", href);
    const icon = link.locator("svg");
    await expect(icon, `${path}: ${label}`).toHaveAttribute("aria-hidden", "true");
    await expect(icon, `${path}: ${label}`).toBeVisible();
    const drawn = (await icon.boundingBox())!;
    expect(drawn.width * drawn.height, `${path}: ${label}'s icon has a size`).toBeGreaterThan(0);
  }

  // the blog's footer is gone from a post page: one footer names the author
  await expect(page.locator("footer", { hasText: AUTHOR }), path).toHaveCount(1);
}

async function expectPhotoFromTheSite(page: Page, path: string, checkedFiles: Set<string>) {
  const photo = page.locator(".post-hero .post-author img");
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), path).toBe(true);
  const { currentSrc, srcset, natural, drawn } = await photo.evaluate((img: HTMLImageElement) => ({
    currentSrc: img.currentSrc, srcset: img.srcset, natural: img.naturalWidth, drawn: img.getBoundingClientRect().width,
  }));
  const origin = new URL(page.url()).origin;
  const onSite = (url: string) => { const u = new URL(url, page.url()); return u.origin === origin && u.pathname.startsWith("/_astro/"); };
  expect(onSite(currentSrc), `${path}: ${currentSrc}`).toBe(true);
  expect(drawn, path).toBeLessThanOrEqual(natural);
  expect(natural, path).toBeLessThanOrEqual(2 * drawn);

  const candidates = srcset.split(",").map((c) => c.trim().split(/\s+/)).map(([url, density]) => ({ url, density }));
  expect(candidates.map((c) => c.density).sort(), path).toEqual(["1x", "2x"]);
  for (const { url } of candidates) {
    expect(onSite(url), `${path}: ${url}`).toBe(true);
    // every post links the same two files: fetch and decode each once
    if (checkedFiles.has(url)) continue;
    checkedFiles.add(url);
    const response = await page.request.get(new URL(url, page.url()).href);
    expect(response.headers()["content-type"], url).toBe("image/webp");
    expect((await response.body()).length, url).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    const width = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth;
    }, url);
    expect(width, `${url}: no file wider than twice the drawn photo`).toBeLessThanOrEqual(2 * drawn);
  }
}

for (const [width, height] of [[1440, 900], [360, 740]]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: 1 });

    // one visit per post: the hero, the byline and the photo's files
    test(`every post names its author in its hero and at its end, his photo from the site at the size it shows, at ${width} px`, async ({ page }) => {
      const checkedFiles = new Set<string>();
      for (const path of everyPost()) {
        await page.goto(path);
        await expectHeroAuthor(page, path);
        await expectByline(page, path);
        await expectPhotoFromTheSite(page, path, checkedFiles);
      }
    });
  });
}
