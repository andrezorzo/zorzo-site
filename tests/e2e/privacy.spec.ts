import { expect, test } from "./fixtures";

// The free-tier notice: visible under the box before a question is sent, with the providers named in the footer,
// the paid reranker included (zorzo-api F05-T33).

const shown = { useInnerText: true };

test.use({ locale: "en-US" });   // an English browser stays on /

test("the free-tier notice shows under the box and names the providers in the footer", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#askPrivacy")).toBeVisible();
  await expect(page.locator(".ask-rag")).toHaveText(/^\s*A real RAG system: ask about André's career/, shown);
  await expect(page.locator("#askPrivacy")).toHaveText(/^\s*Answers come mostly from free AI plans, which may use questions for training/, shown);
  await expect(page.locator("#footPrivacy")).toContainText("free tiers of Groq and Google AI Studio and, when those run out, a paid model on OpenRouter", shown);
  await expect(page.locator("#footPrivacy")).toContainText("a paid reranker, Voyage AI by MongoDB through OpenRouter, orders the passages", shown);
  await expect(page.locator("#q")).toHaveAttribute("aria-describedby", "askPrivacy");
  await page.goto("/pt/");
  await expect(page.locator("#askPrivacy")).toHaveText(/^\s*As respostas vêm sobretudo de planos gratuitos de IA, que podem usar as perguntas para treino/, shown);
  await expect(page.locator(".ask-rag")).toHaveText(/^\s*Um RAG de verdade: pergunte sobre a carreira/, shown);
  await expect(page.locator("#footPrivacy")).toContainText("free tiers do Groq e do Google AI Studio e, quando eles acabam, um modelo pago no OpenRouter", shown);
  await expect(page.locator("#footPrivacy")).toContainText("um reranker pago, o Voyage AI by MongoDB via OpenRouter, ordena os trechos", shown);
});

// Narrower than 17:20 the intro is placed from the top and the box from the bottom, so a taller stack could push
// the box onto it; in landscape both move together with the stack's height. Smaller phones than these already
// overlap on main.
const sizes = [["390x844", { width: 390, height: 844 }], ["412x760", { width: 412, height: 760 }], ["844x390", { width: 844, height: 390 }]] as const;
for (const locale of ["en-US", "pt-BR"]) {
  for (const [name, viewport] of sizes) {
    test.describe(`${locale} ${name}`, () => {
      test.use({ locale, viewport });
      test("the notice fits: three examples, and in portrait the box clear of the intro", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("#stage")).toHaveClass(/ready/);
        await expect(page.locator("html")).toHaveAttribute("lang", locale === "pt-BR" ? "pt-BR" : "en");   // a Portuguese browser lands on /pt/
        await expect(page.locator("#askExamples li").first()).toBeVisible();
        await expect(page.locator("#askExamples li:visible")).toHaveCount(3);
        await expect(page.locator("#askPrivacy")).toBeVisible();
        await expect(page.locator(".ask-rag")).toBeVisible({ visible: viewport.height > 520 });   // left out in a landscape phone
        if (viewport.width / viewport.height > 17 / 20) return;   // the phone layout's breakpoint
        const role = await page.locator("#role").boundingBox();
        const ask = await page.locator("#ask").boundingBox();
        expect(ask!.y).toBeGreaterThanOrEqual(role!.y + role!.height);
      });
    });
  }
}

// The section links stay inside a narrow phone's screen in Portuguese, the longer labels.
for (const width of [360, 320]) {
  test.describe(`pt-BR ${width}px`, () => {
    test.use({ locale: "pt-BR", viewport: { width, height: 700 } });
    test("the section links fit the screen", async ({ page }) => {
      await page.goto("/pt/");
      const box = await page.locator("nav.sections").boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    });
  });
}
