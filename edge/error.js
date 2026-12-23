// The edge function's error answers: the body of zorzo-api LLD section 3 "Errors", never cached.

/** `{"error": {"code", "message", "trace_id": null}}` with `status`, `Content-Type: application/json`, `no-store`. */
export function error(status, code, message) {
  return new Response(JSON.stringify({ error: { code, message, trace_id: null } }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
