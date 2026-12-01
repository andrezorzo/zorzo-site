import { askQuestion, expect, serveStream, stream, test } from "./fixtures";

// The public trace link (zorzo-api F02-T01, AC6): every answer whose `done` names a trace links to it, in the
// interface language (zorzo-api LLD "Front against the API", "Interface language").

test.describe("the trace link carries the interface language", () => {
  test.use({ locale: "pt-BR" });

  test("on an answer, and it follows a switch of language", async ({ page }) => {
    await serveStream(page, stream("answer"));
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    await expect(page.locator("html")).toHaveAttribute("data-lang", "pt");
    await askQuestion(page, "Quais serviços da AWS ele usou?");
    const link = page.getByRole("link", { name: "Ver o trace desta pergunta" });
    await expect(link).toHaveAttribute("href", "/dash/t/7a2f9c4e-1b3d-4e5f-8a6b-9c0d1e2f3a4b?lang=pt");

    await page.locator(".lang button[data-lang='en']").click();
    await expect(page.getByRole("link", { name: "See the trace of this question" }))
      .toHaveAttribute("href", "/dash/t/7a2f9c4e-1b3d-4e5f-8a6b-9c0d1e2f3a4b?lang=en");
  });

  test("on a failure too", async ({ page }) => {
    await serveStream(page, stream("error"));
    await page.goto("/");
    await expect(page.locator("#stage")).toHaveClass(/ready/);
    await askQuestion(page, "Quais serviços da AWS ele usou?");
    await expect(page.getByRole("link", { name: "Ver o trace desta pergunta" }))
      .toHaveAttribute("href", "/dash/t/3f1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f?lang=pt");
  });
});
