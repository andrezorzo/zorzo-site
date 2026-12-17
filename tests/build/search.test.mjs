// zorzo-api F05-T16, AC1 to AC3: what each page tells search engines, social previews and AI answer engines, on the
// fixture site built with the fixture rounds, every corpus post fixture and the fixture figures (docs/lld.md, "Routes,
// one language per page", "Search and previews"; "Blog", "Output"): the canonical, the structured data and the sitemap
// of every indexed page, the build's own check (checkSite) on a copy of the output with one rule broken per page,
// robots.txt, the two feeds, llms.txt and a post's related posts.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { checkSite, searchCheck } from "../../src/lib/search-check.mjs";
import { astro, byId, cleanUp, FIRST, fixtureApi, fixtureFigures, fixtureRounds, links, page, SECOND, startTags, tempDir, textOf } from "./helpers.mjs";

const SITE = "https://zorzo.dev.br";
const PERSON = `${SITE}/#person`;
const PROFILES = ["https://www.linkedin.com/in/andrezorzo", "https://github.com/andrezorzo"];
const LANG = { en: "en", pt: "pt-BR" };
const at = (locale, urlPath) => (locale === "en" ? urlPath : `/pt${urlPath}`);
const SERIES = { "a-fixture-series": ["series-one", "series-two"], "how-this-was-built": ["built-one"], "how-the-site-is-evaluated": ["evaluated-one"] };
const CORPUS = ["built-one", "evaluated-one", "notes-on-the-site", "series-one", "series-two"];
const POSTS = [FIRST, SECOND, ...CORPUS];
/** Every indexed page of the fixture site, by its English path: the home page, the blog index, each post and series. */
const INDEXED = ["/", "/blog/", ...POSTS.map((slug) => `/blog/${slug}/`), ...Object.keys(SERIES).map((slug) => `/blog/series/${slug}/`)];
const KINDS = { home: ["WebSite", "ProfilePage"], blog: ["Blog", "BreadcrumbList"], series: ["CreativeWorkSeries", "BreadcrumbList"], post: ["BlogPosting", "BreadcrumbList"] };
const kindOf = (urlPath) => (urlPath === "/" ? "home" : urlPath === "/blog/" ? "blog" : urlPath.startsWith("/blog/series/") ? "series" : "post");

after(() => cleanUp());

/** A page's head tags, by what they are: { canonical: [href], ogUrl, ogImage, twitterCard, hreflang: {}, feeds: [], jsonLd: [text], title, description }. */
function headOf(html) {
  const tags = startTags(html.split("</head>")[0]);
  const meta = (key, value) => tags.filter(({ tag, attrs }) => tag === "meta" && attrs[key] === value).map(({ attrs }) => attrs.content);
  return {
    canonical: tags.filter(({ tag, attrs }) => tag === "link" && attrs.rel === "canonical").map(({ attrs }) => attrs.href),
    ogUrl: meta("property", "og:url"),
    ogImage: meta("property", "og:image"),
    twitterCard: meta("name", "twitter:card"),
    hreflang: Object.fromEntries(tags.filter(({ tag, attrs }) => tag === "link" && attrs.rel === "alternate" && attrs.hreflang && attrs.hreflang !== "x-default").map(({ attrs }) => [attrs.hreflang, attrs.href])),
    feeds: tags.filter(({ tag, attrs }) => tag === "link" && attrs.rel === "alternate" && attrs.type === "application/rss+xml").map(({ attrs }) => attrs.href),
    jsonLd: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, json]) => json),
    title: textOf(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? ""),
    description: meta("name", "description")[0],
  };
}

/** The `<url>` entries of the sitemap that sitemap-index.xml names: { [loc]: { en, "pt-BR" } }, its alternates. */
function sitemapOf(out) {
  const index = readFileSync(path.join(out, "sitemap-index.xml"), "utf8");
  const entries = {};
  for (const [, loc] of index.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const xml = readFileSync(path.join(out, new URL(loc).pathname), "utf8");
    for (const [, url] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
      const own = /<loc>([^<]+)<\/loc>/.exec(url)[1];
      entries[own] = Object.fromEntries([...url.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)].map(([, h, u]) => [h, u]));
    }
  }
  return entries;
}

/** Every item of an RSS feed: [{ title, link, guid, pubDate, description, category }]. */
function feedItems(xml) {
  const field = (item, name) => {
    const m = new RegExp(`<${name}(?: [^>]*)?>([\\s\\S]*?)</${name}>`).exec(item);
    return m && m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  };
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    title: field(item, "title"), link: field(item, "link"), guid: field(item, "guid"), pubDate: field(item, "pubDate"),
    description: field(item, "description"), category: field(item, "category"),
  }));
}

describe("the fixture site's search tags and crawl files", () => {
  let out;
  before(() => {
    const result = astro("build", { rounds: fixtureRounds(), api: fixtureApi({ posts: true }).dir, figures: fixtureFigures() });
    assert.equal(result.status, 0, result.output);
    out = result.out;
  });

  test("every indexed page has its canonical, its structured data and its sitemap entry, in each language", () => {
    const seen = { en: { title: new Map(), description: new Map() }, pt: { title: new Map(), description: new Map() } };
    const sitemap = sitemapOf(out);
    for (const urlPath of INDEXED) for (const locale of ["en", "pt"]) {
      const own = at(locale, urlPath), url = `${SITE}${own}`, html = page(out, own), head = headOf(html);
      assert.deepEqual(head.canonical, [url], `${own}: one canonical, its own URL`);
      assert.deepEqual(head.ogUrl, [url], `${own}: og:url is the canonical`);
      assert.ok(sitemap[url], `${own} is in the sitemap`);
      assert.deepEqual(head.twitterCard, ["summary_large_image"], `${own}: twitter:card`);
      assert.equal(head.ogImage.length, 1, `${own}: one og:image`);
      assert.ok(existsSync(path.join(out, new URL(head.ogImage[0]).pathname)), `${own}: the og:image ${head.ogImage[0]} is in dist`);
      for (const key of ["title", "description"]) {
        assert.ok(head[key], `${own}: a ${key}`);
        const other = seen[locale][key].get(head[key]);
        assert.equal(other, undefined, `${own}: its ${key} "${head[key]}" is also ${other}'s`);
        seen[locale][key].set(head[key], own);
      }

      assert.equal(head.jsonLd.length, 1, `${own}: one JSON-LD script`);
      const data = JSON.parse(head.jsonLd[0]);
      assert.equal(data["@context"], "https://schema.org", own);
      const kind = kindOf(urlPath), nodes = data["@graph"];
      assert.deepEqual(nodes.map((node) => node["@type"]).sort(), [...KINDS[kind]].sort(), `${own}: the graph of a ${kind} page`);
      const node = (type) => nodes.find((n) => n["@type"] === type);
      const crumbs = node("BreadcrumbList")?.itemListElement;
      if (crumbs) {
        assert.deepEqual(crumbs.map((c) => c.position), crumbs.map((_, i) => i + 1), `${own}: breadcrumb positions from 1`);
        assert.equal(crumbs.at(-1).item, url, `${own}: the last breadcrumb is the page`);
        assert.deepEqual(crumbs.slice(0, 2).map((c) => [c.name, c.item]), [[locale === "en" ? "Home" : "Início", `${SITE}${at(locale, "/")}`], ["Blog", `${SITE}${at(locale, "/blog/")}`]], `${own}: home, then blog`);
      }
      if (kind === "home") {
        const profile = node("ProfilePage");
        assert.equal(profile.url, url);
        assert.equal(profile.inLanguage, LANG[locale]);
        assert.equal(profile.mainEntity["@type"], "Person");
        assert.equal(profile.mainEntity["@id"], PERSON);
        assert.equal(profile.mainEntity.name, "André de Castro Zorzo");
        for (const profileUrl of PROFILES) assert.ok(profile.mainEntity.sameAs.includes(profileUrl), `${own}: sameAs ${profileUrl}`);
        assert.ok(existsSync(path.join(out, new URL(profile.mainEntity.image).pathname)), `${own}: the person's image is in dist`);
        assert.equal(node("WebSite").url, `${SITE}/`);
        assert.deepEqual(node("WebSite").inLanguage, ["en", "pt-BR"]);
      } else if (kind === "blog") {
        const blog = node("Blog");
        assert.deepEqual([blog.url, blog.inLanguage, blog.author["@id"]], [url, LANG[locale], PERSON], own);
        assert.equal(crumbs.length, 2, `${own}: home, blog`);
      } else if (kind === "series") {
        const series = node("CreativeWorkSeries"), parts = SERIES[urlPath.split("/")[3]];
        assert.deepEqual([series.url, series.inLanguage, series.author["@id"]], [url, LANG[locale], PERSON], own);
        assert.deepEqual(series.hasPart.map((p) => [p["@type"], p.url]), parts.map((slug) => ["BlogPosting", `${SITE}${at(locale, `/blog/${slug}/`)}`]), `${own}: its parts in order`);
        assert.equal(crumbs.length, 3, `${own}: home, blog, the series`);
        assert.equal(crumbs[2].name, series.name);
      } else {
        const post = node("BlogPosting"), slug = urlPath.split("/")[2];
        assert.equal(post.url, url);
        assert.equal(post.mainEntityOfPage, url);
        assert.equal(post.headline, textOf(/<h1>([\s\S]*?)<\/h1>/.exec(html)[1]), `${own}: the headline is the h1's title`);
        assert.equal(post.description, head.description, `${own}: the description is the page's`);
        assert.equal(post.image, head.ogImage[0], `${own}: the image is the og:image`);
        assert.equal(post.inLanguage, LANG[locale]);
        assert.equal(post.author["@id"], PERSON);
        assert.match(post.dateModified, /^\d{4}-\d{2}-\d{2}$/);
        const round = slug === FIRST || slug === SECOND;
        assert.equal(post.datePublished, round ? slug.slice(0, 10) : undefined, `${own}: a round's datePublished is its date, a corpus post has none`);
        const inSeries = Object.entries(SERIES).find(([, parts]) => parts.includes(slug));
        if (inSeries) {
          assert.deepEqual([post.isPartOf["@type"], post.isPartOf.url], ["CreativeWorkSeries", `${SITE}${at(locale, `/blog/series/${inSeries[0]}/`)}`], own);
          assert.deepEqual(crumbs.map((c) => c.item), [at(locale, "/"), at(locale, "/blog/"), at(locale, `/blog/series/${inSeries[0]}/`), own].map((p) => `${SITE}${p}`), own);
        } else {
          assert.deepEqual([post.isPartOf["@type"], post.isPartOf.url], ["Blog", `${SITE}${at(locale, "/blog/")}`], own);
          assert.equal(crumbs.length, 3, `${own}: home, blog, the post`);
        }
      }
    }
    // a post's search title and summary, from its figures file; without them, its title as before
    const notes = headOf(page(out, "/pt/blog/notes-on-the-site/"));
    assert.equal(notes.title, "Um post de teste com cada construção do corpo");
    assert.equal(notes.description, "Um post de teste com cada construção do corpo, para os testes de navegador.");
    const plain = headOf(page(out, "/blog/series-one/"));
    assert.deepEqual([plain.title, plain.description], ["The series begins · André de Castro Zorzo", "The series begins"]);
    // the 404 pages: no canonical and no JSON-LD, but a preview
    for (const file of ["404.html", "pt/404.html"]) {
      const head = headOf(readFileSync(path.join(out, file), "utf8"));
      assert.deepEqual([head.canonical, head.jsonLd, head.feeds], [[], [], []], `${file}: no canonical, JSON-LD or feed link`);
      assert.deepEqual(head.twitterCard, ["summary_large_image"], file);
      assert.ok(existsSync(path.join(out, new URL(head.ogImage[0]).pathname)), `${file}: the default card is in dist`);
    }
  });

  test("the sitemap lists exactly the indexed pages with their alternates", () => {
    const sitemap = sitemapOf(out);
    const want = INDEXED.flatMap((urlPath) => [`${SITE}${urlPath}`, `${SITE}/pt${urlPath}`]).sort();
    assert.deepEqual(Object.keys(sitemap).sort(), want);
    for (const urlPath of INDEXED) for (const locale of ["en", "pt"]) {
      const own = at(locale, urlPath);
      assert.deepEqual(sitemap[`${SITE}${own}`], headOf(page(out, own)).hreflang, `${own}: the sitemap's alternates are its hreflang ones`);
      assert.deepEqual(sitemap[`${SITE}${own}`], { en: `${SITE}${urlPath}`, "pt-BR": `${SITE}/pt${urlPath}` }, own);
    }
    assert.ok(!Object.keys(sitemap).some((url) => url.includes("404")), "no 404 page");
  });

  test("a page that loses its canonical, its structured data or its sitemap entry is a finding", async () => {
    const copy = tempDir("search-check");
    cpSync(out, copy, { recursive: true });
    assert.deepEqual(checkSite(copy), [], "the fixture site has no finding");
    const rewrite = (file, change) => writeFileSync(path.join(copy, file), change(readFileSync(path.join(copy, file), "utf8")));
    rewrite("blog/index.html", (html) => html.replace(/<link rel="canonical"[^>]*>/, ""));
    rewrite("pt/blog/built-one/index.html", (html) => html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ""));
    const sitemapFile = readdirSync(copy).find((name) => /^sitemap-\d+\.xml$/.test(name));
    rewrite(sitemapFile, (xml) => xml.replace(/<url><loc>https:\/\/zorzo\.dev\.br\/blog\/series\/a-fixture-series\/<\/loc>[\s\S]*?<\/url>/, ""));
    const findings = checkSite(copy);
    assert.equal(findings.length, 3, findings.join("\n"));
    for (const [file, rule] of [["blog/index.html", "canonical"], ["pt/blog/built-one/index.html", "JSON-LD"], ["blog/series/a-fixture-series/index.html", "sitemap"]]) {
      assert.ok(findings.some((f) => f.startsWith(`${file}: `) && f.includes(rule)), `a finding names ${file} and the ${rule}:\n${findings.join("\n")}`);
    }
    // the integration throws on any finding, so the build fails
    await assert.rejects(async () => searchCheck().hooks["astro:build:done"]({ dir: pathToFileURL(`${copy}/`) }), /blog\/index\.html: /);
  });

  test("robots.txt points to the sitemap and keeps crawlers off the backend", () => {
    const lines = readFileSync(path.join(out, "robots.txt"), "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
    assert.deepEqual(lines, ["User-agent: *", "Disallow: /api/", "Disallow: /dash/", "Disallow: /data/", `Sitemap: ${SITE}/sitemap-index.xml`]);
  });

  test("each language's feed lists its posts", () => {
    const TITLES = {
      en: { [SECOND]: "A judge on Groq", "notes-on-the-site": "Notes on the site", "series-two": "The series goes on", [FIRST]: "Which model routes the questions", "series-one": "The series begins", "evaluated-one": "What is measured", "built-one": "How it began" },
      pt: { [SECOND]: "Um juiz no Groq", "notes-on-the-site": "Notas sobre o site", "series-two": "A série continua", [FIRST]: "Qual modelo roteia as perguntas", "series-one": "A série começa", "evaluated-one": "O que se mede", "built-one": "Como começou" },
    };
    const DATES = { [SECOND]: "2026-12-18", "notes-on-the-site": "2026-12-09", "series-two": "2026-12-05", [FIRST]: "2026-12-04", "series-one": "2026-12-01", "evaluated-one": "2026-11-02", "built-one": "2026-11-01" };
    const SUBTITLES = {
      en: { "notes-on-the-site": "A fixture post with every body construct, for the browser tests.", [FIRST]: "A fixture round with a subtitle and one figure." },
      pt: { "notes-on-the-site": "Um post de teste com cada construção do corpo, para os testes de navegador.", [FIRST]: "Uma rodada de teste com subtítulo e uma figura." },
    };
    const SERIES_NAMES = { en: { "series-one": "A fixture series", "series-two": "A fixture series", "built-one": "How this was built", "evaluated-one": "How the site is evaluated" }, pt: { "series-one": "Uma série de teste", "series-two": "Uma série de teste", "built-one": "Como este site foi feito", "evaluated-one": "Como o site é avaliado" } };
    for (const locale of ["en", "pt"]) {
      const file = locale === "en" ? "rss.xml" : "pt/rss.xml";
      const xml = readFileSync(path.join(out, file), "utf8");
      assert.match(xml, /<rss version="2\.0"/, `${file} is RSS 2.0`);
      assert.match(xml, new RegExp(`<language>${LANG[locale]}</language>`), `${file}: its language`);
      assert.match(xml, new RegExp(`<atom:link href="${SITE}/${file}" rel="self" type="application/rss\\+xml"/>`), `${file}: its self link`);
      assert.match(xml, new RegExp(`<link>${SITE}${at(locale, "/blog/")}</link>`), `${file}: the channel links the blog index`);
      const items = feedItems(xml);
      assert.deepEqual(items.map((item) => item.link), Object.keys(DATES).map((slug) => `${SITE}${at(locale, `/blog/${slug}/`)}`), `${file}: every post once, newest first`);
      for (const [i, slug] of Object.keys(DATES).entries()) {
        const item = items[i];
        assert.equal(item.title, TITLES[locale][slug], `${file} ${slug} title`);
        assert.equal(item.guid, item.link, `${file} ${slug} guid`);
        assert.equal(item.pubDate, new Date(`${DATES[slug]}T00:00:00Z`).toUTCString(), `${file} ${slug} pubDate`);
        assert.equal(item.description, SUBTITLES[locale][slug] ?? TITLES[locale][slug], `${file} ${slug} description: the subtitle, else the title`);
        assert.equal(item.category, SERIES_NAMES[locale][slug] ?? null, `${file} ${slug} category`);
      }
      // every indexed page of the language links its feed
      for (const urlPath of INDEXED) assert.deepEqual(headOf(page(out, at(locale, urlPath))).feeds, [`${SITE}/${file}`], `${at(locale, urlPath)} links ${file}`);
    }
  });

  test("llms.txt maps the pages and the posts of both languages", () => {
    const text = readFileSync(path.join(out, "llms.txt"), "utf8");
    const lines = text.split("\n");
    assert.equal(lines[0], "# André de Castro Zorzo");
    assert.ok(lines.some((line) => line.startsWith("> ") && line.length > 2), "a summary line");
    const headings = lines.filter((line) => line.startsWith("## "));
    assert.deepEqual(headings, ["## About", "## Posts", "## Posts em português", "## Series"]);
    /** The `- [title](url): description` lines under a heading. */
    const under = (heading) => {
      const start = lines.indexOf(heading), end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
      return lines.slice(start + 1, end < 0 ? undefined : end).filter((line) => line.startsWith("- "));
    };
    const entry = /^- \[((?:\\.|[^\]\\])+)\]\((https:\/\/[^)\s]+)\)(?:: (.+))?$/;
    for (const line of lines.filter((l) => l.startsWith("- "))) assert.match(line, entry, `an entry: ${line}`);
    for (const [heading, locale] of [["## Posts", "en"], ["## Posts em português", "pt"]]) {
      const posts = under(heading).map((line) => entry.exec(line));
      assert.deepEqual(posts.map(([, , url]) => url).sort(), POSTS.map((slug) => `${SITE}${at(locale, `/blog/${slug}/`)}`).sort(), `${heading}: every post once`);
      for (const [line, , , description] of posts) assert.ok(description, `${heading}: a description on ${line}`);
      const notes = posts.find(([, , url]) => url.endsWith("/notes-on-the-site/"));
      assert.equal(notes[3], locale === "en" ? "A fixture post with every body construct, for the browser tests." : "Um post de teste com cada construção do corpo, para os testes de navegador.");
      // a series' parts together, in order
      const urls = posts.map(([, , url]) => url), one = urls.indexOf(`${SITE}${at(locale, "/blog/series-one/")}`);
      assert.equal(urls[one + 1], `${SITE}${at(locale, "/blog/series-two/")}`, `${heading}: series-two follows series-one`);
    }
    const about = under("## About").map((line) => entry.exec(line)[2]);
    for (const url of [`${SITE}/`, `${SITE}/pt/`, `${SITE}/andre-zorzo-resume.pdf`, ...PROFILES]) assert.ok(about.includes(url), `About lists ${url}`);
    assert.deepEqual(under("## Series").map((line) => entry.exec(line)[2]).sort(), Object.keys(SERIES).flatMap((slug) => [`${SITE}/blog/series/${slug}/`, `${SITE}/pt/blog/series/${slug}/`]).sort());
    const indexed = new Set(INDEXED.flatMap((urlPath) => [`${SITE}${urlPath}`, `${SITE}/pt${urlPath}`]));
    for (const [, url] of text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
      const allowed = indexed.has(url) || url === `${SITE}/andre-zorzo-resume.pdf` || PROFILES.includes(url) || url.startsWith("https://github.com/andrezorzo/");
      assert.ok(allowed, `${url} is an indexed page, the résumé, a profile or a repository`);
    }
  });

  test("a post links its series and its related posts in each language", () => {
    const RELATED = {
      en: { "notes-on-the-site": [["/blog/built-one/", "How it began"], [`/blog/${FIRST}/`, "Which model routes the questions"]], [FIRST]: [[`/blog/${SECOND}/`, "A judge on Groq"]] },
      pt: { "notes-on-the-site": [["/pt/blog/built-one/", "Como começou"], [`/pt/blog/${FIRST}/`, "Qual modelo roteia as perguntas"]], [FIRST]: [[`/pt/blog/${SECOND}/`, "Um juiz no Groq"]] },
    };
    const HEADING = { en: "Related posts", pt: "Posts relacionados" };
    for (const locale of ["en", "pt"]) {
      for (const slug of POSTS) {
        const own = at(locale, `/blog/${slug}/`), html = page(out, own);
        const nav = /<nav class="post-related"[\s\S]*?<\/nav>/.exec(html)?.[0];
        const want = RELATED[locale][slug];
        if (!want) {
          assert.equal(nav, undefined, `${own}: no related posts, no list`);
          continue;
        }
        assert.ok(nav, `${own}: nav.post-related`);
        assert.equal(textOf(/<h2 id="related">([\s\S]*?)<\/h2>/.exec(nav)?.[1] ?? ""), HEADING[locale], `${own}: its heading`);
        assert.deepEqual(links(nav), want, `${own}: each related post by its title, in the file's order`);
        // after the prose's figures and series links, before the byline
        assert.ok(html.indexOf(nav) < html.indexOf('class="post-byline"'), `${own}: before the byline`);
      }
      // a post in a series links its neighbours and its series page (existing)
      const one = page(out, at(locale, "/blog/series-one/")), two = page(out, at(locale, "/blog/series-two/"));
      const rel = (html) => startTags(byId(html, "series-nav") ?? "").filter(({ tag }) => tag === "a").map(({ attrs }) => [attrs.rel, attrs.href]);
      assert.deepEqual(rel(one), [["next", at(locale, "/blog/series-two/")]]);
      assert.deepEqual(rel(two), [["prev", at(locale, "/blog/series-one/")]]);
      for (const html of [one, two]) assert.equal(links(/<p class="series">([\s\S]*?)<\/p>/.exec(html)[1])[0][0], at(locale, "/blog/series/a-fixture-series/"));
    }
  });
});
