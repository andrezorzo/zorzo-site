// The edge function's backend routes, /api/* and /dash/* (zorzo-api F05-T03). What it forwards and answers is
// zorzo-api's docs/lld.md, section 3 "Security" ("Edge access") and section "Errors" for the body; how it is built,
// this repository's docs/lld.md, "Edge function". Plain fetch: the runtime pipes the answer's body, so a stream
// costs no CPU time of ours.

import { error } from "./error.js";
import { unwired } from "./unwired.js";

// MAX_BODY_BYTES (zorzo-api LLD "Values and configuration"): a larger request body is refused here, before it reaches
// the Tunnel. The API keeps its own copy, `max_body_bytes` in zorzo-api's limits.yaml: change both together. The
// API's cap stands behind this one, so a drift only changes which layer refuses.
const MAX_BODY_BYTES = 8192;
// The request headers the backend gets from the visitor; every other one stays behind.
const FORWARDED_HEADERS = ["Accept", "Accept-Language", "Content-Type"];
// Cache-Control directives that keep an answer out of the edge cache even with a public max-age.
const PER_VISITOR_DIRECTIVES = ["private", "no-store", "no-cache"];
// The query parameters a dashboard page reads, in the order they are forwarded; every other one is dropped.
const DASHBOARD_PARAMS = ["lang", "window"];

/**
 * The request's body, read whole, or null when it is over MAX_BODY_BYTES: a `Content-Length` over the cap is
 * refused before reading, and the bytes are counted as they arrive, so a body sent without it is refused too.
 * @returns {Promise<Uint8Array | null>}
 */
async function cappedBody(request) {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) return null;
  if (!request.body) return new Uint8Array();
  const chunks = [];
  let size = 0;
  const reader = request.body.getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(read.value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

const isDashboard = (pathname) => pathname === "/dash" || pathname.startsWith("/dash/");

/**
 * The backend's URL for `url`, also the `/dash/*` cache key: the same path, with the query kept on /api/*; on a
 * dashboard path only `lang`, then `window`, so a reordered or padded query shares the page's entry.
 */
function backendUrl(origin, url, dashboard) {
  if (!dashboard) return `${origin}${url.pathname}${url.search}`;
  const kept = new URLSearchParams();
  for (const name of DASHBOARD_PARAMS) {
    const value = url.searchParams.get(name);
    if (value !== null) kept.set(name, value);
  }
  return `${origin}${url.pathname}${kept.size ? `?${kept}` : ""}`;
}

/** A header's comma-separated list, lower-cased and trimmed. */
const listOf = (response, name) =>
  (response.headers.get(name) ?? "").toLowerCase().split(",").map((item) => item.trim());

/**
 * Whether a dashboard answer may be stored: `public` with a `max-age` above zero, and nothing that makes it
 * per-visitor (`private`, `no-store`, `no-cache`, or a `Vary` on anything but `Accept-Encoding`), since its
 * Set-Cookie is already gone and can no longer tell.
 */
function cacheable(response) {
  const directives = listOf(response, "Cache-Control");
  const maxAge = directives.find((d) => d.startsWith("max-age="));
  if (!directives.includes("public") || !(Number(maxAge?.slice("max-age=".length)) > 0)) return false;
  // by name, so the field-name forms (`private="Set-Cookie"`) count too
  if (directives.some((d) => PER_VISITOR_DIRECTIVES.includes(d.split("=")[0].trim()))) return false;
  return listOf(response, "Vary").every((field) => field === "" || field === "accept-encoding");
}

/** The headers the backend gets: the allowlisted ones, the Access token and the visitor's address. */
function backendHeaders(request, env) {
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set("CF-Access-Client-Id", env.ACCESS_CLIENT_ID);
  headers.set("CF-Access-Client-Secret", env.ACCESS_CLIENT_SECRET);
  // replaces any Visitor-IP the visitor sent; without CF-Connecting-IP there is none, and the API refuses in production
  const visitor = request.headers.get("CF-Connecting-IP");
  if (visitor) headers.set("Visitor-IP", visitor);
  return headers;
}

/**
 * Forwards a request under /api/ or /dash/ to `BACKEND_ORIGIN` with the Access token.
 * @returns {Promise<Response>}
 */
export async function backend(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (url.hostname !== env.SITE_HOST || !env.BACKEND_ORIGIN || !env.ACCESS_CLIENT_ID || !env.ACCESS_CLIENT_SECRET) {
    return unwired();
  }

  const dashboard = isDashboard(url.pathname);
  const target = backendUrl(env.BACKEND_ORIGIN, url, dashboard);
  const dashboardGet = request.method === "GET" && dashboard;
  if (dashboardGet) {
    let hit;
    try {
      hit = await caches.default.match(target);
    } catch { /* a cache that fails is a miss */ }
    if (hit) return hit;
  }
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await cappedBody(request);
    if (body === null) return error(422, "invalid_input", "The request body is too large.");
  }
  let upstream;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers: backendHeaders(request, env),
      body,
      redirect: "manual",
      signal: request.signal,   // a visitor who leaves cancels the forwarded request
    });
  } catch {
    return error(502, "unavailable", "The backend can't be reached.");
  }
  // Every Set-Cookie is dropped, a departure from the plan's "headers unchanged" (owner's decision, 2026-12-23):
  // Access may answer the service token with CF_Authorization, a bearer token for the Tunnel's hostname that a
  // visitor must never get, and the public backend sets no cookie of its own. Status and body pass as they are.
  const headers = new Headers(upstream.headers);
  headers.delete("Set-Cookie");
  const answer = new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
  if (dashboardGet && cacheable(answer)) {
    // a failed put, sync or not, only loses the entry: the answer goes out either way, and the function has no
    // logger. The async function runs up to its first await now, so the clone is taken before the body is passed on.
    context.waitUntil((async () => caches.default.put(target, answer.clone()))().catch(() => {}));
  }
  return answer;
}
