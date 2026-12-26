// The edge function's /data/* route (zorzo-api F05-T04): the published data, read from the zorzo-data bucket bound as
// DATA. What it answers is zorzo-api's docs/lld.md, "Published data"; how it is built, this repository's docs/lld.md,
// "Edge function".

import { error } from "./error.js";

const PREFIX = "/data/";
const MANIFEST = "manifest.json";
// a published folder's file: the folder's SHA-256 in lowercase hex, then a plain .json name
const HASHED_KEY = /^[0-9a-f]{64}\/[a-z0-9_-]+\.json$/;
// the manifest changes on each activation, so the browser revalidates it on every load; a folder's files never change
const MANIFEST_CACHE = "no-cache";
const HASHED_CACHE = "public, max-age=31536000, immutable";
// If-None-Match as RFC 9110 writes it: `*`, or a list of entity tags (weak or not), with OWS (space and tab, not
// JavaScript's wider \s) around the commas. R2 may throw on anything else.
const ENTITY_TAG = '(?:W/)?"[!#-~\\x80-\\xff]*"';
const IF_NONE_MATCH = new RegExp(`^[ \\t]*(?:\\*|${ENTITY_TAG}(?:[ \\t]*,[ \\t]*${ENTITY_TAG})*)[ \\t]*$`);

const ALLOWED_METHODS = ["GET", "HEAD"];
const ALLOW = ALLOWED_METHODS.join(", ");

const notFound = () => error(404, "not_found", "No such file.");

/** 405 with `Allow`, for any path under /data: the route exists, only not with that method. */
function notAllowed() {
  const response = error(405, "method_not_allowed", "Only GET and HEAD are allowed.");
  response.headers.set("Allow", ALLOW);
  return response;
}

/**
 * Answers a request under /data with the bucket's object at the path's key.
 * @returns {Promise<Response>}
 */
export async function data(context) {
  const { request, env } = context;
  if (!ALLOWED_METHODS.includes(request.method)) return notAllowed();
  const { pathname } = new URL(request.url);
  const key = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : "";
  // checked before any bucket call, so a probe or a traversal costs no R2 read
  if (key !== MANIFEST && !HASHED_KEY.test(key)) return notFound();
  // HEAD reads only the metadata. On GET, the one conditional the contract reads is If-None-Match: it alone goes to
  // R2, and only when well formed, so no other conditional, and no malformed one, turns a GET into a 304 or an R2
  // error; it is then read as absent. A match gives the object without its body.
  const ifNoneMatch = request.headers.get("If-None-Match");
  const options = ifNoneMatch !== null && IF_NONE_MATCH.test(ifNoneMatch)
    ? { onlyIf: new Headers({ "If-None-Match": ifNoneMatch }) }
    : {};
  let object;
  try {
    object = request.method === "HEAD" ? await env.DATA.head(key) : await env.DATA.get(key, options);
  } catch {   // a failed R2 call, or no binding at all
    return error(503, "unavailable", "The data can't be read right now.");
  }
  if (object === null) return notFound();
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", key === MANIFEST ? MANIFEST_CACHE : HASHED_CACHE);
  headers.set("X-Content-Type-Options", "nosniff");
  if (request.method === "HEAD") return new Response(null, { headers });
  // R2 answers a GET whose onlyIf precondition failed with the object's metadata and no body
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  return new Response(object.body, { headers });
}
