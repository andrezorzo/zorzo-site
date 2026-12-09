import { expect, test } from "@playwright/test";

// AC3 of zorzo-api F05-T02, in the `edge` project: the fixture build behind Pages' local runtime
// (tests/edge/serve.mjs), where /api and /data answer the edge function's 503. Nothing is intercepted: the page
// meets the edge as it will in production before the backend is connected.

const OFFLINE = {
  "/": "The backend is unreachable. The box comes back by itself when it returns.",
  "/pt/": "O backend está fora do ar. A caixa volta sozinha quando ele voltar.",
};

for (const [path, note] of Object.entries(OFFLINE)) {
  test(`the home page behind the edge function shows the offline state (${path})`, async ({ page }) => {
    const health = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/healthz");
    await page.goto(path);
    expect((await health).status()).toBe(503);
    await expect(page.locator("#q")).toBeDisabled();
    await expect(page.locator("#askNote")).toHaveText(note);
  });
}
