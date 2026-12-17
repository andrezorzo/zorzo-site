// The build's check of what every page tells search engines and previews (F05-T16; docs/lld.md, "Routes, one language
// per page", "Search and previews"), run on the output by an integration after the sitemap's, so a page that loses
// its canonical, its structured data or its sitemap entry fails the build, naming its file and the rule. It also holds
// the search texts' limits, which the content sync applies to a figures file (src/content.config.ts).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";
import { SITE } from "./site.mjs";

/** A post's search title, at most this many characters: a result's title is cut by width, about 600 px, near 60. */
export const SEARCH_TITLE_MAX_CHARS = 60;
/** A post names at most this many related posts. */
export const RELATED_MAX = 3;

const SCHEMA_ORG = "https://schema.org";
const SITEMAP_INDEX = "sitemap-index.xml";
const NOT_FOUND_PAGES = ["404.html", path.join("pt", "404.html")];
const CRAWL_FILES = ["robots.txt", "rss.xml", path.join("pt", "rss.xml"), "llms.txt"];
const PAGE_FILE = "index.html";
const BUILT_ASSETS = "_astro";
const PT_PREFIX = "/pt";
// each page kind's graph: its types, each with the properties it must carry; the first type is the page's own node,
// whose url is the page's canonical
const KINDS = {
  home: { ProfilePage: ["url", "inLanguage", "mainEntity"], WebSite: ["@id", "name", "url", "inLanguage"] },
  blog: { Blog: ["url", "name", "description", "inLanguage", "author"], BreadcrumbList: ["itemListElement"] },
  series: { CreativeWorkSeries: ["url", "name", "description", "inLanguage", "author", "hasPart"], BreadcrumbList: ["itemListElement"] },
  post: {
    BlogPosting: ["url", "mainEntityOfPage", "headline", "description", "image", "inLanguage", "dateModified", "author", "isPartOf"],
    BreadcrumbList: ["itemListElement"],
  },
};
const PERSON = ["@id", "name", "url", "sameAs"];

/** A page's locale and its own path (its English one) from its URL path: { locale, own }. */
function localeOf(urlPath) {
  return urlPath.startsWith(`${PT_PREFIX}/`) ? { locale: "pt", own: urlPath.slice(PT_PREFIX.length) } : { locale: "en", own: urlPath };
}

/** A page's kind from its own (English) path: home, blog, series or post, or undefined. */
function kindOf(own) {
  if (own === "/") return "home";
  if (own === "/blog/") return "blog";
  if (/^\/blog\/series\/[^/]+\/$/.test(own)) return "series";
  if (/^\/blog\/[^/]+\/$/.test(own)) return "post";
  return undefined;
}

/**
 * The head of an HTML page as the browser parses it: its elements, each { tag, attrs, text }. Only the text up to the
 * first `</head>` is parsed (all of it without one): the body is never read.
 */
function headElements(html) {
  const end = html.search(/<\/head>/i);
  const elements = [];
  const walk = (node) => {
    for (const child of node.childNodes ?? []) {
      if (!child.tagName) continue;
      const attrs = Object.fromEntries(child.attrs.map(({ name, value }) => [name, value]));
      const text = (child.childNodes ?? []).filter((n) => n.nodeName === "#text").map((n) => n.value).join("");
      elements.push({ tag: child.tagName, attrs, text });
      walk(child);
    }
  };
  const doc = parse(end === -1 ? html : html.slice(0, end));
  const head = doc.childNodes.find((n) => n.tagName === "html")?.childNodes.find((n) => n.tagName === "head");
  if (head) walk(head);
  return elements;
}

// the head's metas the check reads, by attribute and value, each to its field in headOf's result
const META_BY_PROPERTY = new Map([["og:url", "ogUrl"], ["og:image", "ogImage"]]);
const META_BY_NAME = new Map([["twitter:card", "twitterCard"], ["description", "description"]]);

/** What the check reads in a page's head, in one pass over its elements. */
function headOf(html) {
  const head = { canonical: [], ogUrl: [], ogImage: [], twitterCard: [], description: [], title: [], hreflang: [], jsonLd: [] };
  for (const { tag, attrs, text } of headElements(html)) {
    if (tag === "meta") {
      for (const field of [META_BY_PROPERTY.get(attrs.property), META_BY_NAME.get(attrs.name)]) {
        if (field) head[field].push(attrs.content ?? "");
      }
    } else if (tag === "link" && attrs.rel === "canonical") head.canonical.push(attrs.href);
    else if (tag === "link" && attrs.rel === "alternate" && attrs.hreflang && attrs.hreflang !== "x-default") {
      head.hreflang.push([attrs.hreflang, attrs.href]);
    } else if (tag === "title") head.title.push(text.trim());
    else if (tag === "script" && attrs.type === "application/ld+json") head.jsonLd.push(text);
  }
  return head;
}

/** The sitemap's entries, { [url]: [[hreflang, href]] }, or null without the index. Findings about it go to `findings`. */
function sitemapOf(dir, findings) {
  const indexFile = path.join(dir, SITEMAP_INDEX);
  if (!existsSync(indexFile)) {
    findings.push(`${SITEMAP_INDEX}: missing`);
    return null;
  }
  const entries = {};
  for (const [, loc] of readFileSync(indexFile, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const file = new URL(loc).pathname.slice(1);
    if (!existsSync(path.join(dir, file))) {
      findings.push(`${SITEMAP_INDEX}: names ${loc}, which is not in the output`);
      continue;
    }
    for (const [, url] of readFileSync(path.join(dir, file), "utf8").matchAll(/<url>([\s\S]*?)<\/url>/g)) {
      const own = /<loc>([^<]+)<\/loc>/.exec(url)?.[1];
      if (own) entries[own] = [...url.matchAll(/<xhtml:link\b[^>]*\bhreflang="([^"]+)"[^>]*\bhref="([^"]+)"/g)].map(([, lang, href]) => [lang, href]);
    }
  }
  return entries;
}

const sameLinks = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const nonEmpty = (value) => value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);

/** The findings of one indexed page's JSON-LD, its kind's graph with `url` its canonical. */
function jsonLdFindings(file, scripts, kind, url) {
  if (scripts.length !== 1) return [`${file}: ${scripts.length} JSON-LD scripts, exactly one is required`];
  let data;
  try {
    data = JSON.parse(scripts[0]);
  } catch {
    return [`${file}: the JSON-LD doesn't parse`];
  }
  if (data?.["@context"] !== SCHEMA_ORG) return [`${file}: the JSON-LD's @context is not ${SCHEMA_ORG}`];
  const graph = Array.isArray(data["@graph"]) ? data["@graph"] : [];
  const findings = [];
  const types = Object.entries(KINDS[kind]);
  for (const [type, properties] of types) {
    const node = graph.find((n) => n?.["@type"] === type);
    if (!node) {
      findings.push(`${file}: the JSON-LD has no ${type}, which a ${kind} page's graph needs`);
      continue;
    }
    const missing = properties.filter((p) => !nonEmpty(node[p]));
    if (missing.length) findings.push(`${file}: the JSON-LD's ${type} lacks ${missing.join(", ")}`);
    if (type === types[0][0] && node.url !== undefined && node.url !== url) findings.push(`${file}: the JSON-LD's ${type} url ${node.url} is not the canonical ${url}`);
    if (type === "ProfilePage" && node.mainEntity) {
      const lacks = node.mainEntity["@type"] === "Person" ? PERSON.filter((p) => !nonEmpty(node.mainEntity[p])) : ["@type Person"];
      if (lacks.length) findings.push(`${file}: the JSON-LD's Person lacks ${lacks.join(", ")}`);
    }
    if (type === "BreadcrumbList" && Array.isArray(node.itemListElement) && node.itemListElement.at(-1)?.item !== url) {
      findings.push(`${file}: the JSON-LD's last breadcrumb is not the page, ${url}`);
    }
  }
  return findings;
}

/**
 * The findings of the built site in `dir` (docs/lld.md, "Search and previews", "The build's check"), each
 * "<file>: <rule>": every indexed page (each index.html) has exactly one canonical, its own URL and its og:url, one
 * JSON-LD script of its kind's graph, a title and a description no other page of its language has, and its sitemap
 * entry with its hreflang alternates; every page, the 404 pages included, a twitter:card and an og:image in the output;
 * the sitemap lists no other URL; a 404 page has no canonical, JSON-LD or sitemap entry; the crawl files exist.
 */
export function checkSite(dir) {
  const findings = [];
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".html") && !f.startsWith(`${BUILT_ASSETS}${path.sep}`)).sort();
  const sitemap = sitemapOf(dir, findings);
  const indexed = new Set();
  const seen = new Map();   // "<locale>\0<key>\0<value>" → the first file with it
  for (const file of files) {
    const head = headOf(readFileSync(path.join(dir, file), "utf8"));
    const notFound = NOT_FOUND_PAGES.includes(file);
    if (head.twitterCard.length !== 1 || !head.twitterCard[0]) findings.push(`${file}: no twitter:card`);
    if (head.ogImage.length !== 1) findings.push(`${file}: ${head.ogImage.length} og:image tags, exactly one is required`);
    else if (!head.ogImage[0].startsWith(`${SITE}/`) || !existsSync(path.join(dir, decodeURIComponent(new URL(head.ogImage[0]).pathname)))) {
      findings.push(`${file}: its og:image ${head.ogImage[0]} is not a file of the output`);
    }
    if (notFound) {
      if (head.canonical.length) findings.push(`${file}: a 404 page has a canonical`);
      if (head.jsonLd.length) findings.push(`${file}: a 404 page has JSON-LD`);
      continue;
    }
    if (path.basename(file) !== PAGE_FILE) continue;
    const urlPath = `/${path.dirname(file).split(path.sep).join("/")}/`.replace(/^\/\.\/$/, "/");
    const { locale, own } = localeOf(urlPath);
    const url = `${SITE}${urlPath}`, kind = kindOf(own);
    indexed.add(url);
    if (!kind) {
      findings.push(`${file}: an indexed page of no kind the check knows (home, blog, series or post)`);
      continue;
    }
    if (head.canonical.length !== 1) findings.push(`${file}: ${head.canonical.length} canonical links, exactly one is required`);
    else if (head.canonical[0] !== url) findings.push(`${file}: the canonical ${head.canonical[0]} is not its own URL, ${url}`);
    else if (head.ogUrl.length !== 1 || head.ogUrl[0] !== url) findings.push(`${file}: the canonical is not its og:url`);
    findings.push(...jsonLdFindings(file, head.jsonLd, kind, url));
    for (const [key, values] of [["title", head.title], ["description", head.description]]) {
      const value = values.length === 1 ? values[0].trim() : "";
      if (!value) {
        findings.push(`${file}: ${values.length > 1 ? `${values.length} ${key}s` : `an empty ${key}`}`);
        continue;
      }
      const seenKey = `${locale}\0${key}\0${value}`, other = seen.get(seenKey);
      if (other) findings.push(`${file}: its ${key} "${value}" is also ${other}'s`);
      else seen.set(seenKey, file);
    }
    if (sitemap) {
      if (!sitemap[url]) findings.push(`${file}: not in the sitemap`);
      else if (!sameLinks(sitemap[url], head.hreflang)) findings.push(`${file}: its sitemap alternates differ from its hreflang ones`);
    }
  }
  for (const url of Object.keys(sitemap ?? {})) if (!indexed.has(url)) findings.push(`${SITEMAP_INDEX}: lists ${url}, which is no indexed page`);
  for (const file of CRAWL_FILES) if (!existsSync(path.join(dir, file))) findings.push(`${file}: missing`);
  return findings;
}

/** The integration that runs checkSite on the output at astro:build:done and fails the build on any finding. */
export function searchCheck() {
  return {
    name: "zorzo-search-check",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const findings = checkSite(fileURLToPath(dir));
        if (findings.length) throw new Error(`the build's search check found ${findings.length} problem(s):\n${findings.join("\n")}`);
      },
    },
  };
}
