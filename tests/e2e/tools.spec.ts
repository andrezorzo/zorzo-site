import { askQuestion, expect, markContent, serveStream, stream, test, treeName, treeText, type Page } from "./fixtures";

// F04-T04: each `tool` event is one line of the steps list, with a fixed label per tool and argument and its
// status; each tool source a checked claim cites is a numbered citation and an item with its link (zorzo-api
// LLD "Front against the API", `tool` and `claim`).

async function ask(page: Page, name: "tools" | "tool-failures" | "contact" | "no-context" | "declined") {
  await serveStream(page, stream(name));
  await page.goto("/");
  await expect(page.locator("#stage")).toHaveClass(/ready/);
  await askQuestion(page, "What projects has he built?");
}

/** The focused element's tag and where it sits: in a tool source's item, in a chunk's, or outside the sources. */
const focusStop = (page: Page) => page.evaluate(() => {
  const el = document.activeElement!;
  let where = "outside";
  if (el.closest("#ansSources li")) where = el.closest("li")!.querySelector(".src--tool") ? "tool" : "chunk";
  return { tag: el.tagName.toLowerCase(), where };
});

/** The steps-list lines right before the `tools` stage line, once the stream has ended. */
async function toolLines(page: Page, count: number) {
  await expect(page.locator("#telemetry li").filter({ hasText: /^(latency|latência) · / })).toHaveCount(1);
  const lines = await page.locator("#telemetry li").allTextContents();
  const end = lines.findIndex((l) => /^tools · \d+ ms$/.test(l));
  expect(end, lines.join("\n")).toBeGreaterThanOrEqual(count);
  return lines.slice(end - count, end);
}

const TEXT = {
  en: {
    lines: [
      "opening “How this site works” · 40 ms",
      "searching the FAQ · 85 ms",
      "listing the projects · 3 ms",
      "opening “How this site works” · reused",
    ],
    failures: [
      "refused tool call · refused",
      "opening “gone-en” · unavailable",
      "searching the sources · nothing found",
      "using other_tool · 5 ms",
      "opening “How this site works” · cut",
    ],
    contact: "getting the contact options · 0 ms",
    heading: "Sources · 2",
    projects: "[2] Projects list",
  },
  pt: {
    lines: [
      "abrindo “How this site works” · 40 ms",
      "buscando nas perguntas frequentes · 85 ms",
      "listando os projetos · 3 ms",
      "abrindo “How this site works” · reaproveitado",
    ],
    failures: [
      "chamada de ferramenta recusada · recusada",
      "abrindo “gone-en” · indisponível",
      "buscando nas fontes · nada encontrado",
      "usando other_tool · 5 ms",
      "abrindo “How this site works” · cortada",
    ],
    contact: "buscando as opções de contato · 0 ms",
    heading: "Fontes · 2",
    projects: "[2] Lista de projetos",
  },
};

for (const { locale, lang } of [{ locale: "en-US", lang: "en" as const }, { locale: "pt-BR", lang: "pt" as const }]) {
  test.describe(`in ${lang}`, () => {
    test.use({ locale });
    const text = TEXT[lang];

    test("each tool event shows its fixed label and status in the steps list", async ({ page }) => {
      await ask(page, "tools");
      await expect(page.locator("html")).toHaveAttribute("lang", lang === "pt" ? "pt-BR" : "en");   // the Portuguese browser lands on /pt/
      expect(await toolLines(page, 4)).toEqual(text.lines);
    });

    test("a failed, refused, unknown or cut call shows its status", async ({ page }) => {
      await ask(page, "tool-failures");
      expect(await toolLines(page, 5)).toEqual(text.failures);
      const line = (t: string) => page.locator("#telemetry li", { hasText: t });
      await expect(line(text.failures[0])).toHaveClass(/warn/);
      await expect(line(text.failures[1])).toHaveClass(/warn/);
      await expect(line(text.failures[2])).not.toHaveClass(/warn/);
    });

    test("the contact reply shows its tool step", async ({ page }) => {
      await ask(page, "contact");
      expect(await toolLines(page, 1)).toEqual([text.contact]);
      await expect(page.locator("#ansText")).toHaveText(/To reach André|Para falar com o André/);
      await expect(page.locator("#answer .ans-contact a")).toHaveText(["LinkedIn", "GitHub", "Email"]);
    });

    test("a tool source shows with its link like a chunk's source", async ({ page }) => {
      await ask(page, "tools");
      const answer = page.locator("#ansText");
      await expect(answer.locator(".claim")).toHaveCount(3);
      await expect(answer.locator(".cite")).toHaveText(["[1]", "[1]", "[2]"]);   // chunks first, then tool sources
      await expect(answer.locator(".claim.unsupported s")).toHaveText("He built Prosa in a weekend.");
      await expect(answer.locator(".claim.unsupported .cite")).toHaveCount(0);
      await expect(page.locator("#ansSources h4")).toHaveText(text.heading);
      const items = page.locator("#ansSources li");
      await expect(items).toHaveCount(2);
      const item = items.nth(1);
      await expect(item).toContainText(text.projects);
      const link = item.locator("a");
      await expect(link).toHaveAttribute("href", "https://github.com/andrezorzo/zorzo-api");
      await expect(link).toHaveText("https://github.com/andrezorzo/zorzo-api");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener");
      await expect(page.locator("#ansSources")).not.toContainText("prosa");   // a removed claim's source isn't listed
      await answer.locator(".cite").nth(2).click();
      await expect(page.locator("#ansSources li.is-open")).toHaveCount(1);
      await expect(page.locator("#ansSources li.is-open")).toContainText(text.projects);
    });

    // F02-T37, AC1: the answer panel's marks are drawn and not read
    test("the answer's marks are not read", async ({ page }) => {
      for (const [name, selector] of [["no-context", ".ans-examples button"], ["declined", ".ans-suggest"]] as const) {
        await ask(page, name);
        const mark = page.locator(`#answer ${selector}`).first();
        await expect(mark).toBeVisible();
        const text = (await mark.textContent())!.trim();
        await expect(mark).toHaveAccessibleName(text);
        expect(await treeName(page, `#answer ${selector}`)).toBe(text);
        expect(await markContent(mark)).toMatch(/^">/);
        const question = page.locator("#ansQ");
        const asked = (await question.textContent())!.trim();
        expect(await treeText(page, "#ansQ")).toBe(asked);
        expect(await markContent(question)).toMatch(/^">/);
      }
      await ask(page, "tools");
      const line = page.locator("#telemetry li").first();
      const lineText = (await line.textContent())!.trim();
      expect(await treeText(page, "#telemetry li")).toBe(lineText);
      expect(await markContent(line)).toMatch(/^"›/);
    });

    // F02-T37, AC4 (T32-61): the item holds nothing a keyboard stops on but its link
    test("a tool source is no tab stop", async ({ page }) => {
      await ask(page, "tools");
      const items = page.locator("#ansSources li");
      await expect(items).toHaveCount(2);
      const [chunk, tool] = [items.nth(0), items.nth(1)];
      await expect(tool.locator(".src--tool")).toHaveJSProperty("tagName", "DIV");
      await expect(tool.locator("button")).toHaveCount(0);
      // the stops from the chunk's item on, as "<tag> in <item>": its link (when it has one), then the tool source's link
      await chunk.locator(".src").focus();
      const stops: string[] = [];
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press("Tab");
        const { tag, where } = await focusStop(page);
        stops.push(`${tag} in ${where}`);
      }
      expect(stops.filter((stop) => stop.endsWith("in tool"))).toEqual(["a in tool"]);   // its link, nothing else
      await expect(tool.locator("a")).not.toBeFocused();   // focus moved on past it
      await page.locator("#ansText .cite").nth(2).click();   // a citation still opens the tool source's item
      await expect(tool).toHaveClass(/is-open/);
    });

    // F02-T37, AC5 (T32-62): the link under a source at 390 x 844, and unchanged at 1440 x 900
    test("a source's link is readable on a phone", async ({ page }) => {
      const linkSize = () => page.locator("#ansSources li").nth(1).locator("a.src-link").evaluate((a) => getComputedStyle(a).fontSize);
      await page.setViewportSize({ width: 390, height: 844 });
      await ask(page, "tools");
      await expect(page.locator("#ansSources li")).toHaveCount(2);
      expect(await linkSize()).toBe("12px");
      await page.setViewportSize({ width: 1440, height: 900 });
      expect(await linkSize()).toBe("12.375px");   // 11 * min(1440 / 1280, 900 / 716), as before
    });

    test("a tool source without a web link shows no link", async ({ page }) => {
      await ask(page, "tool-failures");
      const items = page.locator("#ansSources li");
      await expect(items).toHaveCount(2);
      await expect(items).toHaveText(["[1] other_tool", "[2] other_tool"]);
      await expect(page.locator("#ansSources a")).toHaveCount(0);
    });
  });
}
