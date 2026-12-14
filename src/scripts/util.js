// Small helpers shared by the scene, the interface and the data modules.

import { SITE } from "../lib/site.mjs";

export const $ = (id) => document.getElementById(id);

/** Served from this machine (tools/serve.py): the demo data and Turnstile's test key apply only here. */
export const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

/** Lowercase without accents, for matching words in Portuguese and English alike. */
export const norm = (x) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Seeded random numbers in [0, 1): the brain looks the same on every load. */
export function mulberry32(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** `x` kept within [lo, hi]; when the range is empty (hi < lo), lo. */
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** The visitor asked the system for less motion: no brain, no typing, no rotating placeholder. */
export const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True when this browser can draw the brain. */
export function webglAvailable() {
  try { const c = document.createElement("canvas"); return Boolean(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

/** GET a JSON file; a non-2xx response is an error that names the file and the status. */
export async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(`${url}: ${r.status}`), { status: r.status });
  return r.json();
}

const SITE_HOST = new URL(SITE).host;
/**
 * The address a source's link opens (zorzo-api LLD "Published data", "Links to the site's own pages"): only web links,
 * never a javascript: URL from the data (null otherwise, and for a link that doesn't parse); a page of the site's own
 * domain on the origin that serves this one, so a local or preview site keeps the visitor on it; any other host as
 * written. The path is appended to the origin, never resolved: a path that starts with "//" would name another host,
 * so such a link stays as written.
 */
export function siteLink(url) {
  if (!/^https?:\/\//i.test(url || "")) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.host !== SITE_HOST || u.pathname.startsWith("//")) return url;
  return location.origin + u.pathname + u.search + u.hash;
}
