import { askQuestion, expect, test, withoutWebGL } from "./fixtures";

// AC3: without 3D graphics (no WebGL, or reduced motion), asking and reading work the same and the brain is a
// still image (F01 PRD, story S11).

async function expectAskingWorks(page: import("@playwright/test").Page) {
  await expect(page.locator("#stage")).toHaveClass(/no-gl/);
  await expect(page.locator(".poster")).toBeVisible();
  await expect(page.locator("#q")).toBeVisible();
  await askQuestion(page, "Which cloud services does he use?");
  await expect(page.locator("#telemetry li").first()).toBeVisible();
  await expect(page.locator("#answer")).toBeVisible();
  await expect(page.locator("#ansSources .src").first()).toContainText("FAQ");
}

test("asks without WebGL", async ({ page }) => {
  await withoutWebGL(page);
  await page.goto("/");
  await expectAskingWorks(page);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("asks with reduced motion", async ({ page }) => {
    await page.goto("/");
    await expectAskingWorks(page);
    await expect(page.locator("#stage")).not.toHaveClass(/(^|\s)gl(\s|$)/);
  });
});

test.describe("when the GPU drops the brain", () => {
  test("falls back without 3D and keeps answering", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/(^|\s)gl(\s|$)/);
    await page.evaluate(() => {
      const canvas = document.getElementById("scene") as HTMLCanvasElement;
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await expect(page.locator("#stage")).toHaveClass(/no-gl/);
    await expect(page.locator("#scene")).toBeHidden();
    await askQuestion(page, "Which cloud services does he use?");
    await expect(page.locator("#ansSources .src").first()).toContainText("FAQ");
    await expect(page.locator(".tok")).toHaveCount(0);
  });
});

// F05-T06, AC8: without the brain, the plain hub list has the "How this site works" card's link
test("the hub list links the how post", async ({ page }) => {
  await withoutWebGL(page);
  for (const { path, name, href } of [
    { path: "/", name: "How this site works", href: "/blog/how-the-site-works/" },
    { path: "/pt/", name: "Como este site funciona", href: "/pt/blog/how-the-site-works/" },
  ]) {
    await page.goto(path);
    await expect(page.locator("#stage")).toHaveClass(/no-gl/);
    const link = page.locator("#hubList").getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator(".post h1")).toBeVisible();
  }
});

// F05-T07, AC5: without the brain, the hub list also links the two series the brain's back points open
test("the hub list links the series pages", async ({ page }) => {
  await withoutWebGL(page);
  for (const { path, links } of [
    { path: "/", links: [["How this was built", "/blog/series/how-this-was-built/"], ["How the site is evaluated", "/blog/series/how-the-site-is-evaluated/"]] },
    { path: "/pt/", links: [["Como este site foi feito", "/pt/blog/series/how-this-was-built/"], ["Como o site é avaliado", "/pt/blog/series/how-the-site-is-evaluated/"]] },
  ]) {
    await page.goto(path);
    // after "How this site works"
    const texts = await page.locator("#hubList a").allTextContents();
    expect(texts.slice(-2)).toEqual(links.map(([name]) => name));
    expect(texts.at(-3)).toBe(path === "/" ? "How this site works" : "Como este site funciona");
    for (const [name, href] of links) {
      await page.goto(path);
      await expect(page.locator("#stage")).toHaveClass(/no-gl/);
      const link = page.locator("#hubList").getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", href);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.locator("main h1")).toHaveText(name);
    }
  }
});

/** The hub list's box overlaps none of the name, the role and the sections' navigation. */
async function expectHubListClear(page: import("@playwright/test").Page, path: string) {
  const hubs = (await page.locator("#hubList").boundingBox())!;
  for (const selector of [".name", "#role", "#stage nav.sections"]) {
    const box = (await page.locator(selector).boundingBox())!;
    const overlaps = hubs.x < box.x + box.width && box.x < hubs.x + hubs.width
      && hubs.y < box.y + box.height && box.y < hubs.y + hubs.height;
    expect(overlaps, `${path} ${selector}`).toBe(false);
  }
}

// F05-T06: without the brain, the hub list sits below the name and role and wraps freely, so it never covers them,
// nor the sections' navigation under it
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    test(`the hub list stays clear of the name and role at ${viewport.width} px`, async ({ page }) => {
      await withoutWebGL(page);
      for (const path of ["/", "/pt/"]) {
        await page.goto(path);
        await expect(page.locator("#stage")).toHaveClass(/(^|\s)ready(\s|$)/);
        await expect(page.locator("#stage")).toHaveClass(/no-gl/);
        await expectHubListClear(page, path);
      }
    });
  });
}

test.describe("on a short phone with JavaScript off", () => {
  test.use({ viewport: { width: 360, height: 640 }, javaScriptEnabled: false });

  test("the hub list stays clear of the name and role with JavaScript off", async ({ page }) => {
    for (const path of ["/", "/pt/"]) {
      await page.goto(path);
      await expect(page.locator("#hubList")).toBeVisible();
      await expectHubListClear(page, path);
    }
  });
});
