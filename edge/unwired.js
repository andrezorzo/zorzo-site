// The answer of a route the edge doesn't forward yet (docs/lld.md, "Edge function"): 503 with the body of zorzo-api
// LLD section 3 "Errors", for every method and path under the prefix. /api and /dash answer it off SITE_HOST or
// without the Access token (edge/backend.js, F05-T03). /data has its own route (edge/data.js, F05-T04).

import { error } from "./error.js";

/** @returns {Response} */
export function unwired() {
  return error(503, "unavailable", "The backend is not connected yet.");
}
