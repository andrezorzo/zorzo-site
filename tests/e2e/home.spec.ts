import { expect, markContent, openCard, settled, test, treeName } from "./fixtures";
import type { Locator, Page } from "@playwright/test";

// F05-T06: the home page below the brain. The text runs to the career strip's edge, the hero's navigation and the
// brain's cards land on their sections, long content opens and closes in place, and each section comes in on
// scroll, with nothing moving under reduced motion and everything readable without JavaScript.

const DESKTOP = { width: 1440, height: 900 };
const NAV = "#stage nav.sections";   // the hero's navigation
const PHONE = { width: 390, height: 844 };
const EDGE_TOLERANCE = 2;     // px between a text box's right edge and the career strip's
const HEADING_TOP_MAX = 64;   // px from the top of the viewport at which a section's heading counts as "at the top"
// the brain drawn in software (SwiftShader) keeps the main thread busy, and the smooth scroll can start seconds late
const SCROLL_WAIT_MS = 15_000;

const PAGES = [
  {
    path: "/",
    nav: [["career", "#career"], ["projects", "#projects"], ["faq", "#faq"], ["contact", "#contact"]],
    cards: [["Projects", "See projects", "#projects"], ["Contact", "Get in touch", "#contact"]],
    readMore: "Read more",
    readLess: "Read less",
    work: ["selected-work", "The SOC floor display", "Cross-customer threat correlation", "Multi-datacenter for UK compliance", "A CMS that AI agents can drive"],
    projects: [
      { name: "prosa", line: "Semantic search over technical PDFs that answers with the exact section and page.", lang: "Python",
        details: "Early stage and local: it indexes the PDFs and cites the section and page it read.",
        links: ["https://github.com/andrezorzo/prosa"] },
      { name: "zorzo.dev.br", line: "This site: an AI agent that answers questions about my work from reviewed sources.", lang: "Python, JavaScript",
        details: "The backend (API, ingest, evals, dashboard) in zorzo-api, the front and the 3D brain in zorzo-site; the blog tells how it was built and how it is evaluated.",
        links: ["https://github.com/andrezorzo/zorzo-api", "https://github.com/andrezorzo/zorzo-site"] },
      { name: "Battle of the Bits", line: "Robot combat in the browser.", lang: "JavaScript (Three.js)",
        details: "A game I build alone, a long-held wish.",
        links: ["https://botb.run"] },
      { name: "ArtesCalc", line: "A quoting system used daily by a family-run macramé studio.", lang: "TypeScript (React)",
        details: "Built with AI-assisted development.",
        links: [] },
    ],
  },
  {
    path: "/pt/",
    nav: [["carreira", "#career"], ["projetos", "#projects"], ["perguntas", "#faq"], ["contato", "#contact"]],
    cards: [["Projetos", "Ver projetos", "#projects"], ["Contato", "Falar comigo", "#contact"]],
    readMore: "Ler mais",
    readLess: "Ler menos",
    work: ["O painel do SOC", "Correlação de ameaças entre clientes", "Multi-datacenter para compliance no Reino Unido", "Um CMS que agentes de IA conseguem operar"],
    projects: [
      { name: "prosa", line: "Busca semântica em PDFs técnicos que responde com a seção e a página exatas.", lang: "Python",
        details: "Em estágio inicial e local: indexa os PDFs e cita a seção e a página que leu.",
        links: ["https://github.com/andrezorzo/prosa"] },
      { name: "zorzo.dev.br", line: "Este site: um agente de IA que responde perguntas sobre o meu trabalho a partir de fontes revisadas.", lang: "Python, JavaScript",
        details: "O backend (API, ingestão, avaliações, painel) no zorzo-api, o front e o cérebro 3D no zorzo-site; o blog conta como foi feito e como é avaliado.",
        links: ["https://github.com/andrezorzo/zorzo-api", "https://github.com/andrezorzo/zorzo-site"] },
      { name: "Battle of the Bits", line: "Combate de robôs no navegador.", lang: "JavaScript (Three.js)",
        details: "Um jogo que eu construo sozinho, um desejo antigo.",
        links: ["https://botb.run"] },
      { name: "ArtesCalc", line: "Um sistema de orçamentos usado todo dia por um ateliê familiar de macramê.", lang: "TypeScript (React)",
        details: "Feito com desenvolvimento assistido por IA.",
        links: [] },
    ],
  },
];

/** The URL's hash is the section's id and its heading sits at the top of the viewport, or as close as the page's
 * end allows (the last section is shorter than the screen, and no section is stretched to the screen's height). */
async function expectLandedOn(page: Page, hash: string) {
  await expect(page).toHaveURL(new RegExp(`${hash}$`));
  const heading = page.locator(`${hash} h2`);
  await expect.poll(() => heading.evaluate((h, max) => {
    const top = h.getBoundingClientRect().top;
    const atEnd = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
    return top >= 0 && (top <= max || (atEnd && top < innerHeight));
  }, HEADING_TOP_MAX), { timeout: SCROLL_WAIT_MS }).toBe(true);
}

/** The parts of a `<details>` other than its summary. */
const body = (details: Locator) => details.locator(":scope > :not(summary)");

/** A click on the part's summary shows `content`; another closes the part and hides it. `whileOpen` runs in between. */
async function expectOpensAndCloses(part: Locator, content: Locator, whileOpen?: () => Promise<void>) {
  const summary = part.locator(":scope > summary");
  await expect(part).not.toHaveAttribute("open");
  await expect(content).toBeHidden();
  await summary.click();
  await expect(content).toBeVisible();
  await whileOpen?.();
  await summary.click();
  await expect(part).not.toHaveAttribute("open");
  await expect(content).toBeHidden();
}

/** Clicks the part's summary and counts the animations running in it right after. */
const clickAndCountAnimations = (part: Locator) => part.evaluate((details) => {
  details.querySelector("summary")!.click();
  return details.getAnimations({ subtree: true }).length;
});

/** Every section and each of its children is visible and in place: nothing hidden, faded or moved. */
async function expectSectionsAtRest(page: Page) {
  const states = await page.locator(".block, .block > *").evaluateAll((els) => els.map((el) => {
    const s = getComputedStyle(el);
    return { id: el.id || el.className, transform: s.transform, opacity: s.opacity, visible: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) };
  }));
  expect(states.length).toBeGreaterThan(0);
  for (const s of states) expect(s, s.id).toEqual({ id: s.id, transform: "none", opacity: "1", visible: true });
}

test.describe("at 1440 px", () => {
  test.use({ viewport: DESKTOP });

  test("section text reaches the career strip's edge", async ({ page }) => {
    for (const { path } of PAGES) {
      await page.goto(path);
      const edge = (await page.locator("#career .strip").boundingBox())!;
      const right = edge.x + edge.width;
      for (const selector of ["#career .lede", "#narrative .doc", "#projects .repos", "#faq .doc", "#contact > p"]) {
        const box = (await page.locator(selector).boundingBox())!;
        expect(Math.abs(box.x + box.width - right), `${path} ${selector}`).toBeLessThanOrEqual(EDGE_TOLERANCE);
      }
    }
  });

  for (const { path, nav, cards } of PAGES) {
    test(`every nav link on ${path} lands on its section`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator(`${NAV} a`)).toHaveCount(nav.length);
      for (const [name, hash] of nav) {
        await page.goto(path);
        const link = page.locator(NAV).getByRole("link", { name, exact: true });
        await expect(link).toHaveAttribute("href", hash);
        await link.click();
        await expectLandedOn(page, hash);
      }
    });

    test(`every card link on ${path} lands on its section`, async ({ page }) => {
      for (const [title, name, hash] of cards) {
        await page.goto(path);
        const link = (await openCard(page, title)).getByRole("link", { name, exact: true });
        await expect(link).toHaveAttribute("href", hash);
        // the card follows its point while the brain sways, so it is never still enough for a pointer click
        await link.dispatchEvent("click");
        await expectLandedOn(page, hash);
      }
    });
  }

  test("the narrative opens and closes under read more", async ({ page }) => {
    for (const { path, readMore, readLess } of PAGES) {
      await page.goto(path);
      const doc = page.locator("#narrative .doc");
      await expect(doc.locator(":scope > p").first()).toBeVisible();
      const more = doc.locator(":scope > details.read-more");
      await expect(more).toHaveCount(1);
      const summary = more.locator(":scope > summary");
      await expect(summary).toHaveText(readMore, { useInnerText: true });
      await expectOpensAndCloses(more, body(more).first(), () => expect(summary).toHaveText(readLess, { useInnerText: true }));
      await expect(summary).toHaveText(readMore, { useInnerText: true });

      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(body(more).first()).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(more).not.toHaveAttribute("open");
      await expect(body(more).first()).toBeHidden();
    }
  });

  test("selected work is gone", async ({ page }) => {
    for (const { path, work } of PAGES) {
      await page.goto(path);
      await expect(page.locator("#work")).toHaveCount(0);
      const text = await page.locator("body").textContent();
      for (const title of work) expect(text, `${path} "${title}"`).not.toContain(title);
    }
  });

  test("projects lists every project", async ({ page }) => {
    for (const { path, projects } of PAGES) {
      await page.goto(path);
      const items = page.locator("#projects .repos > li > details");
      await expect(items).toHaveCount(projects.length);
      for (const [i, project] of projects.entries()) {
        const item = items.nth(i);
        const summary = item.locator(":scope > summary");
        await expect(summary.locator(".repo-name")).toHaveText(project.name);
        await expect(summary.locator(".desc")).toHaveText(project.line);
        await expect(summary.locator(".lang-tag")).toHaveText(project.lang);
        const hrefs = await item.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
        expect(hrefs, project.name).toEqual(project.links);

        await expectOpensAndCloses(item, item.getByText(project.details, { exact: true }));
      }
      await expect(page.locator("#projects .note")).toContainText("GitHub");
    }
  });

  // One test per page: opening and closing every question of both languages in one test ran past the 30 s
  // timeout on CI's slower runners.
  for (const { path } of PAGES) {
    test(`the FAQ on ${path} has one heading and opens each answer`, async ({ page }) => {
      await page.goto(path);
      const faq = page.locator("#faq");
      // the section's h2 is its only heading above the questions: no document title (h3)
      await expect(faq.locator(":is(h1, h2, h3)")).toHaveCount(1);
      await expect(faq.locator("h2")).toHaveCount(1);
      const questions = faq.locator(".doc > details");
      const count = await questions.count();
      expect(count).toBeGreaterThan(0);
      // every other heading is a question, inside its control
      await expect(faq.locator(":is(h4, h5, h6)")).toHaveCount(await faq.locator(".doc > details > summary > h4").count());
      for (let i = 0; i < count; i++) await expectOpensAndCloses(questions.nth(i), body(questions.nth(i)).first());
    });
  }

  // F02-T37, AC1: the marks are drawn by CSS and left out of the names (CSS alternative text, `content: ">" / ""`)
  test("the FAQ's questions are named without their mark", async ({ page }) => {
    for (const { path, projects } of PAGES) {
      await page.goto(path);
      const questions = page.locator("#faq .doc > details > summary > h4");
      const count = await questions.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const text = (await questions.nth(i).textContent())!.trim();
        await expect(questions.nth(i)).toHaveAccessibleName(text);
        expect(await treeName(page, "#faq .doc > details > summary > h4", i), `${path} question ${i}`).toBe(text);
        expect(await markContent(questions.nth(i))).toMatch(/^">/);
      }
      // the projects' names share the rotating mark's rule
      const summary = page.locator("#projects .repos > li > details > summary").first();
      expect(await treeName(page, "#projects .repos > li > details > summary")).not.toMatch(/^>/);
      expect(await markContent(summary.locator(".repo-name"))).toMatch(/^">/);
      await expect(summary.locator(".repo-name")).toHaveText(projects[0].name);
    }
  });

  test("opening and entering are animated", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/(^|\s)reveal(\s|$)/);
    // a part runs its animation when it opens and when it closes
    const more = page.locator("#narrative details.read-more");
    for (const step of ["open", "close"]) {
      expect(await clickAndCountAnimations(more), step).toBeGreaterThan(0);
      await settled(more);
    }
    // a section runs its entrance when it scrolls into view
    const faq = page.locator("#faq");
    await expect(faq).not.toHaveClass(/(^|\s)is-in(\s|$)/);
    const entering = await faq.evaluate((block) => new Promise<number>((resolve) => {
      new MutationObserver(() => {
        if (block.classList.contains("is-in")) resolve(block.getAnimations({ subtree: true }).length);
      }).observe(block, { attributes: true, attributeFilter: ["class"] });
      block.scrollIntoView();
    }));
    expect(entering).toBeGreaterThan(0);
  });
});

test.describe("on scroll and in print, at 1440 px", () => {
  test.use({ viewport: DESKTOP });

  test("a section comes in only once 15% of it shows", async ({ page }) => {
    // the page is scrolled before its modules run (the document is parsed, the deferred scripts not yet run), so
    // the watch starts with only the top 60 px of the FAQ in view: a sliver of it and of the screen
    await page.addInitScript(() => document.addEventListener("readystatechange", () => {
      if (document.readyState !== "interactive") return;
      const top = document.getElementById("faq")!.getBoundingClientRect().top;
      scrollTo({ top: scrollY + top - innerHeight + 60, behavior: "instant" });
    }));
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/(^|\s)ready(\s|$)/);
    await expect(page.locator("html")).toHaveClass(/(^|\s)reveal(\s|$)/);
    const faq = page.locator("#faq");
    const shown = await faq.evaluate((block) => innerHeight - block.getBoundingClientRect().top);
    expect(shown).toBeGreaterThan(0);
    expect(shown / await faq.evaluate((block) => block.offsetHeight)).toBeLessThan(0.1);
    await page.waitForTimeout(500);
    await expect(faq).not.toHaveClass(/(^|\s)is-in(\s|$)/);
    // its whole height in view: in
    await faq.evaluate((block) => scrollBy({ top: block.getBoundingClientRect().top, behavior: "instant" }));
    await expect(faq).toHaveClass(/(^|\s)is-in(\s|$)/);
  });

  test("a link inside a part's summary still navigates", async ({ page }) => {
    await page.goto("/");
    const question = page.locator("#faq .doc > details").first();
    // a corpus question may hold a link: one is put in the first question's heading
    await question.locator("summary h4").evaluate((h) => {
      const a = document.createElement("a"); a.href = "#contact"; a.textContent = "contact"; h.append(" ", a);
    });
    await question.locator("summary a").click();
    await expect(page).toHaveURL(/#contact$/);
  });

  test("sections never scrolled to still print", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/(^|\s)reveal(\s|$)/);
    await expect(page.locator("#contact")).not.toHaveClass(/(^|\s)is-in(\s|$)/);
    await page.emulateMedia({ media: "print" });
    await expectSectionsAtRest(page);
  });
});

test.describe("with reduced motion", () => {
  test.use({ viewport: DESKTOP, reducedMotion: "reduce" });

  test("reduced motion moves nothing", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/(^|\s)ready(\s|$)/);
    await expect(page.locator("html")).not.toHaveClass(/(^|\s)reveal(\s|$)/);
    await expectSectionsAtRest(page);
    const more = page.locator("#narrative details.read-more");
    expect(await clickAndCountAnimations(more)).toBe(0);
    await expect(more).toHaveAttribute("open");
    await page.locator("#contact").scrollIntoViewIfNeeded();
    expect(await page.locator(".block").evaluateAll((bs) => bs.flatMap((b) => b.getAnimations({ subtree: true })).length)).toBe(0);
    await expectSectionsAtRest(page);
  });
});

test.describe("with JavaScript off", () => {
  test.use({ viewport: DESKTOP, javaScriptEnabled: false });

  test("without JavaScript everything can be read", async ({ page }) => {
    for (const { path } of PAGES) {
      await page.goto(path);
      await expectSectionsAtRest(page);
      const parts = page.locator(".content details");
      const count = await parts.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const part = parts.nth(i);
        await expect(part).not.toHaveAttribute("open");
        await part.locator(":scope > summary").click();
        await expect(part).toHaveAttribute("open");
        await expect(body(part).first()).toBeVisible();
      }
    }
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("nothing scrolls sideways on a phone", async ({ page }) => {
    for (const { path } of PAGES) {
      await page.goto(path);
      const [scrollWidth, clientWidth] = await page.evaluate(() =>
        [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    }
  });
});

// F05-T07, AC5: with seven points on the brain, no label covers another, on a phone and on desktop, in each language
const LABELS = 7;
const STILL_PX = 0.5;   // a label that moved less than this between two looks is at rest
for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    test("no point label overlaps another", async ({ page }) => {
      for (const path of ["/", "/pt/"]) {
        await page.goto(path);
        await expect(page.locator("#stage")).toHaveClass(/(^|\s)gl(\s|$)/);
        const labels = page.locator("#labels .label");
        await expect(labels).toHaveCount(LABELS);
        const boxes = () => labels.evaluateAll((els) => els.map((el) => {
          const r = el.getBoundingClientRect();
          return { text: el.textContent, x: r.x, y: r.y, w: r.width, h: r.height };
        }));
        // the brain at rest: the pointer at the canvas' centre keeps it in its profile view (no tilt, no idle sway)
        const canvas = (await page.locator("#scene").boundingBox())!;
        let still: Awaited<ReturnType<typeof boxes>> = [];
        await expect(async () => {
          await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
          const first = await boxes();
          await page.waitForTimeout(250);
          const second = await boxes();
          expect(second.every((b, i) => Math.abs(b.x - first[i].x) < STILL_PX && Math.abs(b.y - first[i].y) < STILL_PX)).toBe(true);
          still = second;
        }).toPass({ timeout: 20_000 });
        for (let i = 0; i < still.length; i++) {
          for (let j = i + 1; j < still.length; j++) {
            const a = still[i], b = still[j];
            const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
            expect(overlap, `${path}: "${a.text}" and "${b.text}"`).toBe(false);
          }
        }
      }
    });
  });
}

// F05-T10, AC4 (the site's half): the home page links to the dashboard in its language, beside the language switch,
// on desktop, on a phone and with JavaScript off (zorzo-api LLD "Interface language")
const DASHBOARD_LINKS = [
  { path: "/", text: "dashboard", href: "/dash/?lang=en" },
  { path: "/pt/", text: "painel", href: "/dash/?lang=pt" },
];
for (const { name, use } of [
  { name: "on desktop", use: { viewport: DESKTOP } },
  { name: "on a phone", use: { viewport: PHONE, hasTouch: true, isMobile: true } },
  { name: "with JavaScript off", use: { viewport: DESKTOP, javaScriptEnabled: false } },
]) {
  test.describe(name, () => {
    test.use(use);

    test("the home page links to the dashboard in its language", async ({ page }) => {
      for (const { path, text, href } of DASHBOARD_LINKS) {
        await page.goto(path);
        const link = page.locator("#stage").getByRole("link", { name: text, exact: true });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute("href", href);
        await expect(link).toBeInViewport();
      }
    });
  });
}
