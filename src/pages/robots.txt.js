// robots.txt (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"): every crawler, the AI
// answer engines' included, may read the pages; /api/ and /data/ are no pages, and /dash/ is the backend's (each crawl
// a request to the VPS) and holds visitors' expiring traces. The sitemap's URL comes from SITE.
import { SITE } from "../lib/site.mjs";

const DISALLOWED = ["/api/", "/dash/", "/data/"];

export function GET() {
  const lines = ["User-agent: *", ...DISALLOWED.map((prefix) => `Disallow: ${prefix}`), "", `Sitemap: ${SITE}/sitemap-index.xml`];
  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
