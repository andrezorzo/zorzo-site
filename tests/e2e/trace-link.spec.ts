import { askQuestion, expect, serveStream, stream, test } from "./fixtures";

// The public trace link (zorzo-api F02-T01, AC6): every answer whose `done` names a trace links to it, in the
// page's language (zorzo-api LLD "Front against the API", "Interface language").

const cases = [
  { name: "answer", traceId: "7a2f9c4e-1b3d-4e5f-8a6b-9c0d1e2f3a4b" },
  { name: "error", traceId: "3f1c2b9a-8d4e-4f6a-b2c1-9e7d5a3b1c0f" },   // a failure links its trace too
] as const;
const pages = [
  { path: "/", lang: "en", label: "See the trace of this question", question: "Which AWS services has he used?" },
  { path: "/pt/", lang: "pt", label: "Ver o trace desta pergunta", question: "Quais serviços da AWS ele usou?" },
] as const;

test.describe("the trace link carries the page's language", () => {
  for (const { path, lang, label, question } of pages) {
    for (const { name, traceId } of cases) {
      test(`on ${path}, on the ${name} stream`, async ({ page }) => {
        await serveStream(page, stream(name));
        await page.goto(path);
        await expect(page.locator("#stage")).toHaveClass(/ready/);
        await askQuestion(page, question);
        await expect(page.getByRole("link", { name: label })).toHaveAttribute("href", `/dash/t/${traceId}?lang=${lang}`);
      });
    }
  }
});
