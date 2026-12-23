// The answer of a route the edge doesn't forward yet (docs/lld.md, "Edge function"): 503 with the body of zorzo-api
// LLD section 3 "Errors", for every method and path under the prefix. /api and /dash answer it off SITE_HOST or
// without the Access token (edge/backend.js, F05-T03); F05-T04 wires /data.

const BODY = JSON.stringify({ error: { code: "unavailable", message: "The backend is not connected yet.", trace_id: null } });

/** @returns {Response} */
export function unwired() {
  return new Response(BODY, {
    status: 503,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
