// What a page asks of the outside, stubbed: a healthy API and Cloudflare's Turnstile. Plain ESM, shared by the
// browser tests (fixtures.ts) and the figures' capture (tools/capture_figures.mjs), so nothing they open leaves the
// machine but the page's own requests.

/** GET /api/healthz's body when the API is healthy. */
export const healthy = { status: "ok", mode: "normal", db: "ok" };
/** @param {URL} url */
export const isHealth = (url) => url.pathname === "/api/healthz";
/** @param {URL} url */
export const isTurnstile = (url) => url.hostname === "challenges.cloudflare.com";

// Cloudflare's Turnstile script, replaced by a stub: the tests never reach Cloudflare. Like the real widget, a
// challenge after a reset hands out a new token (`stub-token-1`, `stub-token-2`…), and one without a reset
// hands out the same token again. With `window.__turnstile = "error"` set before the page loads, every
// challenge fails instead; with "held", the first challenge waits for `window.__releaseTurnstile()`.
export const TURNSTILE_STUB = `
window.turnstile = (() => {
  let n = 0, opts = null, fresh = true;
  return {
    render(el, o) { opts = o; return "widget"; },
    execute() {
      const answer = () => {
        if (window.__turnstile === "error") return opts["error-callback"]();
        if (fresh) { n++; fresh = false; }
        opts.callback("stub-token-" + n);
      };
      if (window.__turnstile !== "held") return setTimeout(answer);
      window.__releaseTurnstile = () => { window.__turnstile = "ok"; answer(); };
    },
    reset() { fresh = true; },
  };
})();`;
