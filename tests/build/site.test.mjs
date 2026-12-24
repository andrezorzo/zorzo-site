// F05-T01, AC1: the site built by Astro from the fixture rounds and the fixture zorzo-api, one language per page,
// English at / and Portuguese under /pt/; and the rendering rules of the posts' tables and of the corpus sections
// (zorzo-api LLD "FAQ and career narrative on the site"; docs/lld.md, "Blog" and "Corpus sections").
// zorzo-api F04-T09, AC2, AC4 and AC5: the corpus posts, their figures and their series (docs/lld.md, "Blog").
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { OG_IMAGE_MAX_BYTES } from "../../src/lib/figures.mjs";
import { FAILURE_KINDS, STAGES } from "../../src/lib/results.mjs";
import { astro, byId, cells, cleanUp, commitApi, dds, DOMAIN, dts, edit, editResults, FIRST, fixtureApi, fixtureFigures, fixtureRounds, links, page, resultsOf, ROOT, SECOND, startTags, STRINGS, textOf } from "./helpers.mjs";

const SITE = "https://zorzo.dev.br";
const PAGES = ["/", "/blog/", `/blog/${FIRST}/`, `/blog/${SECOND}/`];
const at = (locale, urlPath) => (locale === "en" ? urlPath : `/pt${urlPath}`);
/** The results files of each fixture round, read once: { [round]: data[] }. */
const ROUND_FILES = Object.fromEntries([FIRST, SECOND].map((round) => {
  const dir = path.join(ROOT, "tests", "fixtures", "rounds", round);
  return [round, readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => JSON.parse(readFileSync(path.join(dir, name), "utf8")))];
}));

/** What only a page of this locale says, per page kind. */
function ownText(locale, urlPath) {
  const t = STRINGS[locale];
  if (urlPath === "/") return [t.career.lede, t.career.available, t.career.hire, t.hero.privacy, t.footer.privacy, t.contact.body];
  if (urlPath === "/blog/") return [t.blog.blurb];
  return [t.blog.results, t.blog.candidate, t.blog.provenance.split(" {")[0]];
}

after(() => cleanUp());

/** A JPEG's size, from its first start-of-frame marker. */
function jpegSize(bytes) {
  for (let i = 2; i < bytes.length;) {
    const marker = bytes[i + 1], length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    i += 2 + length;
  }
  return {};
}

describe("the fixture site", () => {
  let out, api;
  const results = {};   // each round page's measurements section, per locale: { [round]: { [locale]: resultsOf(…) } }
  before(() => {
    api = fixtureApi();
    const result = astro("build", { rounds: fixtureRounds(), api: api.dir });
    assert.equal(result.status, 0, result.output);
    out = result.out;
    for (const round of [FIRST, SECOND]) {
      results[round] = Object.fromEntries(["en", "pt"].map((locale) => [locale, resultsOf(page(out, at(locale, `/blog/${round}/`)))]));
    }
  });

  test("builds each page in both languages with hreflang alternates", () => {
    for (const urlPath of PAGES) {
      for (const [locale, other] of [["en", "pt"], ["pt", "en"]]) {
        const html = page(out, at(locale, urlPath));
        assert.equal(/<html lang="([^"]+)"/.exec(html)[1], STRINGS[locale].lang, `${at(locale, urlPath)} lang`);
        const alternates = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(([, h, u]) => [h, u]));
        assert.deepEqual(alternates, {
          en: `${SITE}${urlPath}`,
          "pt-BR": `${SITE}/pt${urlPath}`,
          "x-default": `${SITE}${urlPath}`,
        }, `${at(locale, urlPath)} alternates`);
        const text = textOf(html);
        for (const own of ownText(locale, urlPath)) assert.ok(text.includes(own), `${at(locale, urlPath)} says "${own}"`);
        for (const foreign of ownText(other, urlPath)) assert.ok(!text.includes(foreign), `${at(locale, urlPath)} doesn't say "${foreign}"`);
      }
    }
  });

  // F05-T20, AC1: the footer names what the Llama credit credits, next to the free-tier paragraph
  test("the footer names the injection filter next to Built with Llama in each language", () => {
    const sentences = {
      en: "Prompt injection filter: Llama Prompt Guard 2, under the Llama 4 Community License. Built with Llama.",
      pt: "Filtro contra prompt injection: Llama Prompt Guard 2, sob a Llama 4 Community License. Built with Llama.",
    };
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, "/"));
      const credit = byId(html, "footCredit");
      assert.notEqual(credit, null, `${locale}: #footCredit exists`);
      assert.equal(textOf(credit.replace(/<\/?(?:a|span)\b[^>]*>/g, "")), sentences[locale], `${locale}: the credit's text`);
      const link = startTags(credit).find(({ tag }) => tag === "a");
      assert.ok(link, `${locale}: the credit holds a link`);
      assert.equal(link.attrs.href, "https://www.llama.com/llama4/license/");
      assert.equal(link.attrs.target, "_blank");
      assert.equal(link.attrs.rel, "noopener");
      assert.match(credit, /<a\b[^>]*>Llama 4 Community License<\/a>/);
      assert.match(credit, /<span lang="en">Built with Llama\.<\/span>/);
      const footer = /<footer class="foot">([\s\S]*?)<\/footer>/.exec(html)[1];
      const from = footer.indexOf('id="footPrivacy"'), to = footer.indexOf('id="footCredit"');
      assert.ok(from >= 0 && to > from, `${locale}: the privacy paragraph comes before the credit`);
      assert.equal((footer.slice(from, to).match(/<p\b/g) ?? []).length, 1, `${locale}: no paragraph between them`);
      assert.equal(textOf(html).split("Built with Llama").length - 1, 1, `${locale}: the phrase appears once`);
    }
  });

  // F05-T21, AC1: the hiring line right after the remote-work line, in the page's language
  test("the hiring line follows the remote-work line in each language", () => {
    for (const locale of ["en", "pt"]) {
      const t = STRINGS[locale];
      const career = byId(page(out, at(locale, "/")), "career");
      const subs = [...career.matchAll(/<p class="lede-sub"[^>]*>[\s\S]*?<\/p>\s*<p class="hire"[^>]*>([\s\S]*?)<\/p>/g)];
      assert.equal(subs.length, 1, `${locale}: p.hire right after p.lede-sub`);
      assert.equal(textOf(subs[0][1]), `${t.career.available} ${t.career.hire}`);
      assert.match(subs[0][1], /<b>/);
    }
  });

  // F05-T21, AC4: no role is marked current; the periods and the strip's end label are years
  test("no role shows as current and the page says he is available", () => {
    for (const locale of ["en", "pt"]) {
      const t = STRINGS[locale];
      const career = byId(page(out, at(locale, "/")), "career");
      const roles = career.slice(career.indexOf('<ol class="roles"'));
      assert.doesNotMatch(roles, /<li[^>]*class="[^"]*\bcurrent\b/, `${locale}: no li.current`);
      assert.doesNotMatch(career, /class="[^"]*\bseg\b[^"]*\bnow\b/, `${locale}: no .seg.now`);
      const whens = [...career.matchAll(/<span class="when"[^>]*>([^<]*)<\/span>/g)].map(([, w]) => w);
      assert.deepEqual(whens, ["2024 – 2026", "2024 – 2025", "2006 – 2024", "2003 – 2006", "2002"], `${locale}: periods`);
      assert.match(career, /<span class="end"[^>]*>2026<\/span>/, `${locale}: end label`);
      assert.ok(textOf(career).includes(t.career.available));
    }
    assert.equal(STRINGS.en.career.available, "Available now for a new contract.");
    assert.equal(STRINGS.pt.career.available, "Disponível agora para um novo contrato.");
  });

  // a corpus with no post has no series: the hub list leaves the two series links out
  test("without corpus posts the home page's hub list links no series", () => {
    for (const locale of ["en", "pt"]) assert.doesNotMatch(byId(page(out, at(locale, "/")), "hubList"), /\/blog\/series\//);
  });

  test("the home page carries the FAQ and the narrative of its language", () => {
    const expected = {
      en: { faq: ["Which languages does he use?", "Where is his code?"], narrative: ["André builds systems that have to stay up.", "Early years (2002 to 2006)"] },
      pt: { faq: ["Quais linguagens ele usa?", "Onde está o código dele?"], narrative: ["André constrói sistemas que não podem cair.", "Começo (2002 a 2006)"] },
    };
    for (const [locale, other] of [["en", "pt"], ["pt", "en"]]) {
      const html = page(out, at(locale, "/"));
      for (const id of ["faq", "narrative"]) {
        const section = byId(html, id);
        assert.ok(section, `#${id} on ${at(locale, "/")}`);
        assert.match(section, new RegExp(`<div class="doc" lang="${STRINGS[locale].lang}">`));
        for (const line of expected[locale][id]) assert.ok(textOf(section).includes(line), `#${id} says "${line}"`);
        for (const line of expected[other][id]) assert.ok(!textOf(section).includes(line), `#${id} doesn't say "${line}"`);
      }
      // the FAQ's title (`#`, an h3) is dropped, since the section's h2 names it; each question (`##`, an h4) opens its
      // answer in a part, and no heading keeps an id that could clash with the page's
      assert.doesNotMatch(byId(html, "faq"), /<h3>/);
      assert.ok(byId(html, "faq").includes(`<details><summary><h4>${expected[locale].faq[0]}</h4></summary>`));
      assert.equal(html.match(/id="faq"/g).length, 1);
    }
  });

  test("the blog index lists the rounds newest first", () => {
    for (const locale of ["en", "pt"]) {
      const cards = cardsOf(page(out, at(locale, "/blog/")));
      assert.deepEqual(cards.map(({ datetime, href }) => [datetime, href]), [
        ["2026-12-18", at(locale, `/blog/${SECOND}/`)],
        ["2026-12-04", at(locale, `/blog/${FIRST}/`)],
      ]);
      assert.deepEqual(cards.map(({ title }) => title), locale === "en"
        ? ["A judge on Groq", "Which model routes the questions"]
        : ["Um juiz no Groq", "Qual modelo roteia as perguntas"]);
    }
  });

  test("a post shows its prose and the tables from its results files", () => {
    const html = page(out, `/blog/${FIRST}/`);
    const text = textOf(html), all = cells(html), values = dds(html);
    assert.match(html, /<h1>Which model routes the questions<\/h1>/);
    assert.ok(text.includes("What I measured") && text.includes("The chosen order"));
    assert.match(html, /<h2 id="what-i-measured">What I measured<\/h2>/);   // `#` sits under the post's h1, with the page's id
    assert.ok(all.includes("google/gemini-3.5-flash-lite") && all.includes("meta/llama-5-70b"));
    assert.ok(all.includes("0.95 · target 0.9 · passed") && all.includes("0.9 · reported"));
    assert.ok(all.includes("not measured · target 0.85 · failed"));
    assert.ok(values.includes("800 / 2100") && values.includes("— / —") && values.includes("rate limited 3, timeout 1, empty 1"));
    // every string from a results file is escaped: the candidate named with markup shows as text
    assert.ok(html.includes("example/tiny-&lt;b&gt;model&lt;/b&gt;") && !html.includes("<b>model</b>"));
    assert.ok(text.includes("Measured on eval set zorzo@3f2a9c1b7d04 · corpus version 2."));
    assert.ok(startTags(html).some(({ tag, attrs }) => tag === "a" && attrs.href === "https://github.com/andrezorzo/zorzo-api"));
    const ptHtml = page(out, `/pt/blog/${FIRST}/`);
    assert.ok(cells(ptHtml).includes("0,95 · meta 0,9 · passou"));
    assert.ok(dds(ptHtml).includes("limite de taxa 3, tempo esgotado 1, vazia 1"));
  });

  // F05-T13, AC2: every value of the tables the post had before, each with its labels, in the page's language; a
  // candidate with no metric is in no metric table (decided 3) and keeps its runs list
  test("the results show every value with its labels", () => {
    const TINY = "example/tiny-<b>model</b>", FLASH = "google/gemini-3.5-flash-lite", LLAMA = "meta/llama-5-70b";
    const expected = {
      en: {
        "route › google/gemini-3.5-flash-lite › abstention en": "0.95 · target 0.9 · passed",
        "route › google/gemini-3.5-flash-lite › abstention pt": "0.85 · target 0.9 · failed",
        "route › google/gemini-3.5-flash-lite › route_accuracy en": "0.9 · reported",
        "route › google/gemini-3.5-flash-lite › route_accuracy pt": "—",
        "answer › meta/llama-5-70b › faithfulness en": "0.92 · target 0.85 · passed",
        "answer › meta/llama-5-70b › faithfulness pt": "not measured · target 0.85 · failed",
      },
      pt: {
        "route › google/gemini-3.5-flash-lite › abstention en": "0,95 · meta 0,9 · passou",
        "route › google/gemini-3.5-flash-lite › abstention pt": "0,85 · meta 0,9 · falhou",
        "route › google/gemini-3.5-flash-lite › route_accuracy en": "0,9 · informativa",
        "route › google/gemini-3.5-flash-lite › route_accuracy pt": "—",
        "answer › meta/llama-5-70b › faithfulness en": "0,92 · meta 0,85 · passou",
        "answer › meta/llama-5-70b › faithfulness pt": "não medida · meta 0,85 · falhou",
      },
    };
    const runs = {
      en: {
        [`route › ${TINY}`]: [["Probe", "failed"], ["Requests", "2 (0 ok)"], ["p50 / p95 ms", "— / —"], ["Failures", "schema miss 2"], ["Failed to measure", "0"], ["Run date (UTC)", "2026-12-02"], ["Commit", "abc1234"], ["Models config", "aaaa00000002"]],
        [`route › ${FLASH}`]: [["Probe", "passed"], ["Requests", "120 (115 ok)"], ["p50 / p95 ms", "800 / 2100"], ["Failures", "rate limited 3, timeout 1, empty 1"], ["Failed to measure", "0"], ["Run date (UTC)", "2026-12-02"], ["Commit", "abc1234"], ["Models config", "aaaa00000001"]],
        [`answer › ${LLAMA}`]: [["Probe", "passed"], ["Requests", "120 (115 ok)"], ["p50 / p95 ms", "800 / 2100"], ["Failures", "rate limited 3, timeout 1, empty 1"], ["Failed to measure", "3"], ["Run date (UTC)", "2026-12-03"], ["Commit", "def5678"], ["Models config", "aaaa00000003"]],
      },
      pt: {
        [`route › ${TINY}`]: [["Sonda", "falhou"], ["Requisições", "2 (0 ok)"], ["p50 / p95 ms", "— / —"], ["Falhas", "fora do schema 2"], ["Sem medida", "0"], ["Data da execução (UTC)", "2026-12-02"], ["Commit", "abc1234"], ["Configuração de modelos", "aaaa00000002"]],
        [`route › ${FLASH}`]: [["Sonda", "passou"], ["Requisições", "120 (115 ok)"], ["p50 / p95 ms", "800 / 2100"], ["Falhas", "limite de taxa 3, tempo esgotado 1, vazia 1"], ["Sem medida", "0"], ["Data da execução (UTC)", "2026-12-02"], ["Commit", "abc1234"], ["Configuração de modelos", "aaaa00000001"]],
        [`answer › ${LLAMA}`]: [["Sonda", "passou"], ["Requisições", "120 (115 ok)"], ["p50 / p95 ms", "800 / 2100"], ["Falhas", "limite de taxa 3, tempo esgotado 1, vazia 1"], ["Sem medida", "3"], ["Data da execução (UTC)", "2026-12-03"], ["Commit", "def5678"], ["Configuração de modelos", "aaaa00000003"]],
      },
    };
    const headings = { en: ["Metrics", "Runs"], pt: ["Métricas", "Execuções"] };
    for (const locale of ["en", "pt"]) {
      const stages = results[FIRST][locale];
      assert.deepEqual(Object.keys(stages), ["route", "answer"], locale);
      const metricMap = {}, runMap = {};
      for (const [stage, { headings: h4s, tables, runs: lists }] of Object.entries(stages)) {
        assert.deepEqual(h4s, headings[locale], `${locale} ${stage} headings`);
        for (const { caption, head: [first, ...langs], rows } of tables) {
          assert.equal(first, STRINGS[locale].blog.candidate, `${locale} ${stage} ${caption} head`);
          for (const [candidate, ...values] of rows) values.forEach((value, i) => { metricMap[`${stage} › ${candidate} › ${caption} ${langs[i]}`] = value; });
        }
        for (const [candidate, pairs] of Object.entries(lists)) runMap[`${stage} › ${candidate}`] = pairs;
      }
      assert.deepEqual(metricMap, expected[locale], `${locale} metric values`);
      assert.deepEqual(runMap, runs[locale], `${locale} runs`);
    }
  });

  // F05-T13, AC2: the real round's nine route candidates: each once in the runs list, and one metric cell per
  // (candidate that has the metric, metric, language of the stage)
  test("the second round's stages hold every candidate and every metric cell", () => {
    const files = ROUND_FILES[SECOND];
    for (const locale of ["en", "pt"]) {
      const stages = results[SECOND][locale];
      assert.deepEqual(Object.keys(stages), ["route", "judge"], locale);
      for (const [stage, { tables, runs }] of Object.entries(stages)) {
        const mine = files.filter((f) => f.stage === stage);
        assert.deepEqual(Object.keys(runs).sort(), mine.map((f) => f.candidate).sort(), `${locale} ${stage} runs`);
        const langs = new Set(mine.flatMap((f) => f.metrics.map((m) => m.lang)));
        const names = new Set(mine.flatMap((f) => f.metrics.map((m) => m.name)));
        const expectedCells = [...names].reduce((sum, name) => sum + mine.filter((f) => f.metrics.some((m) => m.name === name)).length * langs.size, 0);
        assert.equal(tables.reduce((sum, { rows }) => sum + rows.reduce((n, [, ...values]) => n + values.length, 0), 0), expectedCells, `${locale} ${stage} cells`);
      }
      // the real round's route: four of nine candidates carry eight metrics in two languages
      assert.equal(Object.keys(stages.route.runs).length, 9);
      assert.equal(stages.route.tables.length, 8);
      assert.deepEqual(stages.route.tables.map(({ rows }) => rows.length), Array(8).fill(4));
    }
  });

  // F02-T37, AC2 (T32-55): the commit and the config each candidate ran on, each its own pair of its runs list
  test("each row shows the commit and config it ran on", () => {
    const expected = {
      route: { "google/gemini-3.5-flash-lite": ["abc1234", "aaaa00000001"], "example/tiny-<b>model</b>": ["abc1234", "aaaa00000002"] },
      answer: { "meta/llama-5-70b": ["def5678", "aaaa00000003"] },
    };
    for (const locale of ["en", "pt"]) {
      const t = STRINGS[locale].blog;
      const html = page(out, at(locale, `/blog/${FIRST}/`));
      const stages = results[FIRST][locale];
      for (const [stage, candidates] of Object.entries(expected)) {
        const { runs } = stages[stage];
        assert.deepEqual(Object.keys(runs).sort(), Object.keys(candidates).sort(), `${locale} ${stage} candidates`);
        for (const [candidate, pairs] of Object.entries(runs)) {
          const labels = pairs.map(([label]) => label);
          const [commit, config] = [labels.indexOf(t.commit), labels.indexOf(t.config)];
          assert.equal(commit, labels.indexOf(t.run) + 1, `${locale} ${stage} commit follows the run date`);
          assert.equal(config, commit + 1, `${locale} ${stage} config follows the commit`);
          assert.deepEqual([pairs[commit][1], pairs[config][1]], candidates[candidate], `${locale} ${stage} ${candidate}`);
        }
      }
      const text = textOf(html);
      assert.ok(!text.includes("1b7e1b7e") && !/aaaa00000001, |abc1234, def5678/.test(text), `${locale} lists no config or commit together`);
      assert.ok(text.includes(t.provenance.replace("{eval_set}", "zorzo@3f2a9c1b7d04").replace("{corpus}", "2")));
    }
  });

  // F02-T37, AC3 (T32-59): the run's date is labelled UTC
  test("the run column says its date is UTC", () => {
    for (const [locale, label] of [["en", "Run date (UTC)"], ["pt", "Data da execução (UTC)"]]) {   // the wording F02-T32 recorded, apart from the strings it checks
      for (const round of [FIRST, SECOND]) {
        const html = page(out, at(locale, `/blog/${round}/`));
        assert.ok(dts(html).includes(label), `${locale} ${round}`);
      }
    }
  });

  // F02-T37, AC6 (T32-72): a 404 page is no page to index or to alternate with another language
  test("only the 404 pages are noindex and have no alternates", () => {
    const found = readdirSync(out, { recursive: true }).filter((name) => name.endsWith(".html"));
    for (const notFound of ["404.html", path.join("pt", "404.html")]) assert.ok(found.includes(notFound), notFound);
    for (const file of found) {
      const html = readFileSync(path.join(out, file), "utf8");
      const tags = startTags(html);
      const robots = tags.filter(({ tag, attrs }) => tag === "meta" && attrs.name === "robots");
      const ogUrl = tags.filter(({ tag, attrs }) => tag === "meta" && attrs.property === "og:url");
      // the hreflang alternates only: the feed link is also rel="alternate" (F05-T16)
      const alternates = tags.filter(({ tag, attrs }) => tag === "link" && attrs.rel === "alternate" && attrs.hreflang);
      const canonical = tags.filter(({ tag, attrs }) => tag === "link" && attrs.rel === "canonical");
      if (file.endsWith("404.html")) {
        assert.deepEqual(robots.map(({ attrs }) => attrs.content), ["noindex"], `${file} robots`);
        assert.equal(ogUrl.length + alternates.length + canonical.length, 0, `${file} og:url, alternates and canonical`);
        assert.ok(tags.some(({ tag, attrs }) => tag === "meta" && attrs.property === "og:title"), `${file} keeps og:title`);
      } else {
        assert.equal(robots.length, 0, `${file} robots`);
        assert.equal(ogUrl.length, 1, `${file} og:url`);
        assert.equal(canonical.length, 1, `${file} canonical`);
        assert.deepEqual(alternates.map(({ attrs }) => attrs.hreflang).sort(), ["en", "pt-BR", "x-default"], `${file} alternates`);
      }
    }
  });

  test("every page records the zorzo-api commit it read", () => {
    for (const urlPath of PAGES) for (const locale of ["en", "pt"]) {
      assert.match(page(out, at(locale, urlPath)), new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}">`));
    }
  });
});


/** The cards of a blog page (F05-T29, docs/lld.md, "Blog", "Output"): { cover, datetime, date, href, title, summary, series }. */
const cardsOf = (html) => [...html.matchAll(/<li class="post-card"([^>]*)>([\s\S]*?)<\/li>/g)].map(([, attrs, card]) => ({
  cover: /data-cover="([^"]+)"/.exec(attrs)?.[1],
  datetime: /<time datetime="([^"]+)"/.exec(card)?.[1],
  date: textOf(/<time [^>]*>([\s\S]*?)<\/time>/.exec(card)[1]),
  href: /<a href="([^"]+)"/.exec(card)[1],
  title: textOf(/<a href="[^"]+">([\s\S]*?)<\/a>/.exec(card)[1]),
  summary: /<p class="post-card-summary">([\s\S]*?)<\/p>/.exec(card)?.[1] ?? null,
  series: /<p class="post-card-series">([\s\S]*?)<\/p>/.exec(card)?.[1] ?? null,
}));

test("a blog with no round says the first post is coming", () => {
  const result = astro("build", { rounds: fixtureRounds([]), api: fixtureApi().dir });
  assert.equal(result.status, 0, result.output);
  for (const locale of ["en", "pt"]) {
    const html = page(result.out, at(locale, "/blog/"));
    assert.match(html, new RegExp(`<p class="note">${STRINGS[locale].blog.empty}</p>`));
    assert.doesNotMatch(html, /<li class="post-card"/);
  }
});

test("a dirty domain folder marks the recorded commit", () => {
  const api = fixtureApi();
  edit(path.join(api.dir, DOMAIN, "corpus", "faq-en.md"), "his main language", "his first language");
  const result = astro("build", { rounds: fixtureRounds([]), api: api.dir });
  assert.equal(result.status, 0, result.output);
  assert.match(page(result.out, "/"), new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}-dirty">`));
});

test("a narrative with only a link definition after its first paragraph has no read more", () => {
  const api = fixtureApi();
  const file = path.join(api.dir, DOMAIN, "corpus", "narrative-en.md");
  const head = readFileSync(file, "utf8").split("\n---\n")[0];
  writeFileSync(file, `${head}\n---\n# Career narrative\n\nAndré builds systems that have to stay up.\n\n[code]: https://github.com/andrezorzo\n`);
  const result = astro("build", { rounds: fixtureRounds([]), api: api.dir });
  assert.equal(result.status, 0, result.output);
  const narrative = byId(page(result.out, "/"), "narrative");
  assert.ok(textOf(narrative).includes("André builds systems that have to stay up."));
  assert.doesNotMatch(narrative, /<details/);
});

// src/lib/results.mjs keeps its own copy of the stages and failure kinds `rag_core.evals.stage` defines
// (zorzo-api): the fixture results files, written by that code's schema, must agree with it.
test("the results table's stages and failure kinds are the results files'", () => {
  const files = [FIRST, SECOND].flatMap((round) => ROUND_FILES[round]);
  assert.deepEqual(STAGES, [...new Set(files.map((f) => f.stage))].sort((a, b) => STAGES.indexOf(a) - STAGES.indexOf(b)));
  for (const file of files) assert.deepEqual(Object.keys(file.calls.failures), FAILURE_KINDS, `${file.stage} ${file.candidate}`);
});

// The rendering rules, on a section (FAQ) and on a post, built once with every construct in them.
describe("the Markdown rules", () => {
  const LINKS = {
    code: "https://github.com/andrezorzo",
    profile: "https://www.linkedin.com/in/andrezorzo",
    evil: "https://evil.com/x",
    lookalike: "https://zorzo.dev.br.evil.com/",
    script: "javascript:alert(1)",
    mail: "mailto:someone@example.com",
    anchor: "/#faq",
  };
  const SECTION_TAGS = new Set(["div", "h3", "h4", "h5", "h6", "p", "ul", "ol", "li", "strong", "em", "table", "thead", "tbody", "tr", "th", "td", "a"]);
  const ATTRS = new Set(["div class", "div lang", "a href", "ol start"]);
  let faq, post, built;

  before(() => {
    const api = fixtureApi();
    const faqFile = path.join(api.dir, DOMAIN, "corpus", "faq-en.md");
    const head = readFileSync(faqFile, "utf8").split("\n---\n")[0];
    writeFileSync(faqFile, `${head}\n---\n${[
      "# FAQ",
      "<script>alert(1)</script>",
      "A picture <img src=x onerror=alert(1)> inline.",
      "<div>raw block</div>",
      "> A quoted line.",
      "Some `inline code` here.",
      "    indented code",
      "```\nfenced code\n```",
      "![a brain picture](https://github.com/brain.png)",
      "---",
      "Line one  \nline two.",
      "| Left | Right |\n| :--- | ---: |\n| a | b |",
      "3. third\n4. fourth",
      "Between the lists.",
      "0. zero\n1. one",
      "Again between.",
      "1. first\n2. second",
      "A bare www.evil.com and someone@example.com stay text.",
      "- [ ] a task",
      "~~struck~~ text",
      "~one~ text",
      Object.entries(LINKS).map(([label, href]) => `- [${label}](${href})`).join("\n"),
      "###### deep heading",
    ].join("\n\n")}\n`);
    const rounds = fixtureRounds([FIRST]);
    // the Markdown rules only: the round's figure (F05-T12) is the figures tests'
    rmSync(path.join(rounds, FIRST, "figures.yaml"));
    const postFile = path.join(rounds, FIRST, "post-en.md");
    writeFileSync(postFile, `${readFileSync(postFile, "utf8")}\n> Quoted.\n>\n> > Nested.\n\nSome \`inline <b>code</b>\` here.\n\n\`\`\`js title="x.js"\ncode <i>block</i>\n\`\`\`\n\n![alt words](https://github.com/x.png)\n\n| A | B |\n| --- | ---: |\n| 1 | 2 |\n\n##### five\n`);
    // a value that misses its target, for the results test below, so one build serves both
    editResults(path.join(rounds, FIRST, "route-flash-lite.json"), (d) => { d.metrics = [{ name: "abstention", lang: "en", value: 0.9996, target: 1.0, passed: false, n: 20 }]; });
    const result = astro("build", { rounds, api: api.dir });
    assert.equal(result.status, 0, result.output);
    built = result.out;
    faq = /<div class="doc"[\s\S]*<\/div>/.exec(byId(page(result.out, "/"), "faq"))[0];
    post = /<div class="doc">([\s\S]*?)<\/div>\s*<section class="post-results">/.exec(page(result.out, `/blog/${FIRST}/`))[1];
  });

  test("raw HTML in a section is escaped text", () => {
    const tags = startTags(faq).map(({ tag }) => tag);
    assert.ok(!tags.includes("script") && !tags.includes("img"));
    assert.equal(tags.filter((t) => t === "div").length, 1);   // only the language block
    assert.ok(textOf(faq).includes("<script>alert(1)</script>"));
    assert.ok(textOf(faq).includes("<img src=x onerror=alert(1)>"));
    assert.ok(textOf(faq).includes("<div>raw block</div>"));
  });

  test("a section keeps only the allowed tags and attributes", () => {
    const tags = startTags(faq);
    assert.deepEqual([...new Set(tags.map(({ tag }) => tag))].filter((t) => !SECTION_TAGS.has(t)), []);
    assert.deepEqual([...new Set(tags.flatMap(({ tag, attrs }) => Object.keys(attrs).map((a) => `${tag} ${a}`)))].filter((a) => !ATTRS.has(a)), []);
    const text = textOf(faq);
    for (const kept of ["A quoted line.", "inline code", "indented code", "fenced code", "a brain picture", "Line one", "line two.", "Left", "Right", "[ ] a task", "~~struck~~ text", "~one~ text", "deep heading"]) {
      assert.ok(text.includes(kept), `keeps "${kept}"`);
    }
    assert.match(faq, /<h6>deep heading<\/h6>/);   // h6 shifted two levels stays h6
  });

  test("an ordered list keeps its start", () => {
    const starts = startTags(faq).filter(({ tag }) => tag === "ol").map(({ attrs }) => attrs.start ?? null);
    assert.deepEqual(starts, ["3", "0", null]);
  });

  test("a section drops links to hosts outside the link hosts, keeping their text", () => {
    const hrefs = startTags(faq).filter(({ tag }) => tag === "a").map(({ attrs }) => attrs.href);
    assert.deepEqual(hrefs, [LINKS.code, LINKS.profile]);
    for (const label of Object.keys(LINKS)) assert.ok(textOf(faq).includes(label));
    assert.ok(textOf(faq).includes("A bare www.evil.com and someone@example.com stay text."));
  });

  test("a value that misses its target never prints as the target", () => {
    assert.ok(cells(page(built, `/blog/${FIRST}/`)).includes("0.9996 · target 1 · failed"));
  });

  // F05-T11: a post also keeps inline code, code blocks (no highlighting, no class) and block quotes, the callout
  test("a post keeps only the allowed tags, with the same text rules", () => {
    const tags = new Set(startTags(post).map(({ tag }) => tag));
    assert.deepEqual([...tags].filter((t) => !new Set(["h2", "h3", "h4", "h5", "h6", "p", "ol", "ul", "li", "strong", "em", "table", "thead", "tbody", "tr", "th", "td", "a", "code", "pre", "blockquote"]).has(t)), []);
    // a heading id is the page's own (src/lib/toc.mjs), on an h2 only
    assert.deepEqual([...new Set(startTags(post).flatMap(({ tag, attrs }) => Object.keys(attrs).map((a) => `${tag} ${a}`)))].filter((a) => a !== "a href" && a !== "h2 id"), []);
    for (const kept of ["Quoted.", "code <i>block</i>", "alt words"]) assert.ok(textOf(post).includes(kept));
    assert.match(post, /<blockquote>\s*<p>Quoted\.<\/p>\s*<blockquote>\s*<p>Nested\.<\/p>\s*<\/blockquote>\s*<\/blockquote>/);
    assert.match(post, /<p>Some <code>inline &#x3C;b>code&#x3C;\/b><\/code> here\.<\/p>/);
    assert.match(post, /<pre><code>code &#x3C;i>block&#x3C;\/i>\n<\/code><\/pre>/);
    assert.match(post, /<h6>five<\/h6>/);
  });
});

// zorzo-api F04-T09: a corpus document of kind `post` is a blog page in each language, read from the checkout.
describe("corpus posts", () => {
  const NOTES = "/blog/notes-on-the-site/";
  const POST = {
    en: { title: "Notes on the site", updated: "Updated 2026-12-09", gate: "The gate", next: "The answer", gateId: "the-gate", nextId: "the-answer",
      sentence: "Every question passes the gate before it reaches a model.", alt: "The gate checks every question", caption: "The gate, drawn" },
    pt: { title: "Notas sobre o site", updated: "Atualizado em 2026-12-09", gate: "O portão", next: "A resposta", gateId: "o-portao", nextId: "a-resposta",
      sentence: "Toda pergunta passa pelo portão antes de chegar a um modelo.", alt: "O portão confere cada pergunta", caption: "O portão, desenhado" },
  };
  let out, api;
  before(() => {
    api = fixtureApi({ posts: true });
    const result = astro("build", { rounds: fixtureRounds(), api: api.dir, figures: fixtureFigures() });
    assert.equal(result.status, 0, result.output);
    out = result.out;
  });

  test("a corpus post is a page in each language, built from the corpus file", () => {
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, NOTES)), want = POST[locale];
      assert.equal(/<html lang="([^"]+)"/.exec(html)[1], STRINGS[locale].lang);
      assert.match(html, new RegExp(`<h1>${want.title}</h1>`));
      assert.match(html, /<time datetime="2026-12-09">/);
      const text = textOf(html);
      assert.ok(text.includes(want.updated), `${at(locale, NOTES)} says "${want.updated}"`);
      assert.ok(text.includes(want.sentence), `${at(locale, NOTES)} has the corpus file's prose`);
      assert.ok(!text.includes(POST[locale === "en" ? "pt" : "en"].sentence), "only its own language");
      // `#` sits under the page's h1, with the id the page gives it (src/lib/toc.mjs) and no other heading id
      assert.match(html, new RegExp(`<h2 id="${want.gateId}">${want.gate}</h2>`));
      assert.doesNotMatch(html, /<h[13-6] id=/);
      const alternates = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(([, h, u]) => [h, u]));
      assert.deepEqual(alternates, { en: `${SITE}${NOTES}`, "pt-BR": `${SITE}/pt${NOTES}`, "x-default": `${SITE}${NOTES}` });
      assert.doesNotMatch(html, /post-results|class="results"/);
      assert.doesNotMatch(html, /class="series/, "a post outside a series shows no series line");
      assert.ok(startTags(html).some(({ tag, attrs }) => tag === "a" && attrs.href === "https://github.com/andrezorzo/zorzo-api"));
      assert.match(html, new RegExp(`<meta name="zorzo-api-commit" content="${api.commit}">`));
    }
  });

  // F05-T12: the fixture post has three figures, a PNG, a diagram and the moving diagram, one per section
  const SVG_FIGURES = {
    en: [["The answer", "the-answer", "Passages, then claims, then the answer; each claim cites a passage", "Claims"],
      ["What I measured", "what-i-measured", "The path of a question: question, gate, agent, search, model, cited answer", "Cited answer"]],
    pt: [["A resposta", "a-resposta", "Trechos, depois claims, depois a resposta; cada claim cita um trecho", "Claims"],
      ["O que eu medi", "o-que-eu-medi", "O caminho de uma pergunta: pergunta, portão, agente, busca, modelo, resposta citada", "Resposta citada"]],
  };

  test("a figure from zorzo-site closes its section in each language", () => {
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, NOTES)), want = POST[locale];
      const figures = [...html.matchAll(/<figure\b[\s\S]*?<\/figure>/g)];
      assert.equal(figures.length, 3, `three figures on ${at(locale, NOTES)}`);
      const [img] = startTags(figures[0][0]).filter(({ tag }) => tag === "img");
      assert.equal(img.attrs.alt, want.alt);
      assert.match(img.attrs.width, /^\d+$/);
      assert.match(img.attrs.height, /^\d+$/);
      assert.equal(img.attrs.loading, "lazy");
      assert.equal(img.attrs.decoding, "async");
      assert.equal(img.attrs.sizes, "(min-width: 30rem) 30rem, 100vw");
      assert.match(img.attrs.srcset, /^\/_astro\/\S+\.webp \d+w/, "the raster figure's srcset is WebP under /_astro/");
      assert.ok(textOf(figures[0][0]).includes(want.caption));
      const at_ = figures[0].index;
      const gate = html.indexOf(`<h2 id="${want.gateId}">${want.gate}</h2>`), next = html.indexOf(`<h2 id="${want.nextId}">${want.next}</h2>`);
      const lastParagraph = html.lastIndexOf("</p>", at_);
      assert.ok(gate < lastParagraph && lastParagraph < at_ && at_ < next, "after the section's last paragraph, before the next h2");
    }
    for (const lang of ["en", "pt"]) {
      const file = readFileSync(path.join(api.dir, DOMAIN, "corpus", `notes-on-the-site-${lang}.md`), "utf8");
      assert.ok(!file.includes("gate.png") && !file.includes("!["), "the corpus file holds no image");
    }
  });

  test("an SVG figure is inlined with its alt text as its label", () => {
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, NOTES));
      const figures = [...html.matchAll(/<figure\b[\s\S]*?<\/figure>/g)].slice(1);
      SVG_FIGURES[locale].forEach(([heading, headingId, alt, label], i) => {
        const [figure, index] = [figures[i][0], figures[i].index];
        assert.ok(!/<img\b/.test(figure), `${heading}: no <img>, the SVG itself`);
        const [svg] = startTags(figure).filter(({ tag }) => tag === "svg");
        assert.equal(svg.attrs.role, "img");
        assert.equal(svg.attrs["aria-label"], alt);
        assert.ok(textOf(figure).includes(label), `${heading}: its labels are text in the page's language`);
        assert.ok(html.indexOf(`<h2 id="${headingId}">${heading}</h2>`) < index, `${heading}: after its section's heading`);
      });
      // the moving one has its replay button, hidden, and the page its motion script
      assert.match(figures[1][0], /<button type="button" class="figure-replay" hidden>/);
      assert.ok(!/class="figure-replay"/.test(figures[0][0]), "a still diagram has no replay button");
      assert.match(html, /<script[^>]*src="\/_astro\/[^"]+\.js"|<script type="module">[\s\S]*?beginElement/, "the page has the motion script");
    }
  });

  test("a round post's figure closes its section in each language", () => {
    for (const [locale, heading, id, caption, subtitle] of [
      ["en", "What I measured", "what-i-measured", "What was measured", "A fixture round with a subtitle and one figure."],
      ["pt", "O que eu medi", "o-que-eu-medi", "O que foi medido", "Uma rodada de teste com subtítulo e uma figura."],
    ]) {
      const html = page(out, at(locale, `/blog/${FIRST}/`));
      const [figure] = [...html.matchAll(/<figure\b[\s\S]*?<\/figure>/g)];
      assert.ok(figure, `${at(locale, `/blog/${FIRST}/`)} has its figure`);
      assert.ok(textOf(figure[0]).includes(caption));
      assert.ok(html.indexOf(`<h2 id="${id}">${heading}</h2>`) < figure.index);
      assert.ok(figure.index < html.indexOf('<section class="post-results">'), "before the measurements");
      assert.ok(textOf(/<p class="post-subtitle">[\s\S]*?<\/p>/.exec(html)[0]) === subtitle);
      assert.match(html, /data-cover="default"/);
    }
  });

  /** A page's og:image tags, checked as a 1200 × 630 JPEG within OG_IMAGE_MAX_BYTES with this alt text. */
  function expectOgImage(html, alt) {
    const meta = Object.fromEntries([...html.matchAll(/<meta property="(og:image[^"]*)" content="([^"]*)">/g)].map(([, k, v]) => [k, v]));
    assert.match(meta["og:image"] ?? "", /^https:\/\/zorzo\.dev\.br\/_astro\/\S+\.jpg$/);
    assert.equal(meta["og:image:width"], "1200");
    assert.equal(meta["og:image:height"], "630");
    assert.equal(meta["og:image:type"], "image/jpeg");
    assert.equal(meta["og:image:alt"], alt);
    const file = path.join(out, new URL(meta["og:image"]).pathname);
    const bytes = readFileSync(file);
    assert.ok(bytes.length <= OG_IMAGE_MAX_BYTES, `${file} is ${bytes.length} bytes`);
    assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8], "a JPEG");
    const { width, height } = jpegSize(bytes);
    assert.deepEqual([width, height], [1200, 630]);
    return meta["og:image"];
  }

  test("a post's cover is its og:image", () => {
    for (const [locale, alt] of [["en", "A test cover of ribbons of light"], ["pt", "Uma capa de teste com fitas de luz"]]) {
      const html = page(out, at(locale, NOTES));
      expectOgImage(html, alt);
      assert.match(html, /data-cover="own"/);
    }
    // F05-T16: a page without its own cover, and every other page, has the default social card, its alt text in the
    // page's language
    for (const locale of ["en", "pt"]) {
      const cards = new Set([`/blog/${FIRST}/`, "/blog/built-one/", "/", "/blog/", "/blog/series/a-fixture-series/"]
        .map((urlPath) => expectOgImage(page(out, at(locale, urlPath)), STRINGS[locale].head.ogImageAlt)));
      cards.add(expectOgImage(readFileSync(path.join(out, locale === "en" ? "404.html" : "pt/404.html"), "utf8"), STRINGS[locale].head.ogImageAlt));
      assert.equal(cards.size, 1, `${locale}: one default card`);
    }
  });

  test("a series shows its name and links its parts in order in each language", () => {
    const series = { en: "A fixture series", pt: "Uma série de teste" };
    const words = { en: ["part", "of", "Previous", "Next"], pt: ["parte", "de", "Anterior", "Próximo"] };
    for (const locale of ["en", "pt"]) {
      const [part, of, previous, next] = words[locale];
      const one = page(out, at(locale, "/blog/series-one/")), two = page(out, at(locale, "/blog/series-two/"));
      assert.ok(textOf(one).includes(`${series[locale]} · ${part} 1 ${of} 2`));
      assert.ok(textOf(two).includes(`${series[locale]} · ${part} 2 ${of} 2`));
      const navLinks = (html) => startTags(byId(html, "series-nav") ?? "").filter(({ tag }) => tag === "a").map(({ attrs }) => [attrs.rel, attrs.href]);
      assert.deepEqual(navLinks(one), [["next", at(locale, "/blog/series-two/")]]);
      assert.deepEqual(navLinks(two), [["prev", at(locale, "/blog/series-one/")]]);
      assert.ok(textOf(byId(one, "series-nav")).includes(next) && !textOf(byId(one, "series-nav")).includes(previous));
      assert.ok(textOf(byId(two, "series-nav")).includes(previous) && !textOf(byId(two, "series-nav")).includes(next));
      assert.equal(byId(page(out, at(locale, NOTES)), "series-nav"), null);
      // F05-T11: the only part of a series has its series line but no empty links box after the prose
      const only = page(out, at(locale, "/blog/built-one/"));
      assert.match(only, /<p class="series">/);
      assert.equal(byId(only, "series-nav"), null);
    }
  });

  // F05-T07, AC1: a series is a page in each language, listing its parts in order
  test("a series is a page in each language, its parts in order", () => {
    const want = {
      en: { name: "A fixture series", parts: [["/blog/series-one/", "The series begins"], ["/blog/series-two/", "The series goes on"]], other: "/pt/blog/series/a-fixture-series/" },
      pt: { name: "Uma série de teste", parts: [["/pt/blog/series-one/", "A série começa"], ["/pt/blog/series-two/", "A série continua"]], other: "/blog/series/a-fixture-series/" },
    };
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, "/blog/series/a-fixture-series/")), { name, parts, other } = want[locale];
      assert.equal(/<html lang="([^"]+)"/.exec(html)[1], STRINGS[locale].lang);
      assert.match(html, new RegExp(`<h1>${name}</h1>`));
      assert.match(html, new RegExp(`<title>${name} · Blog · André de Castro Zorzo</title>`));
      const cards = cardsOf(html);
      assert.deepEqual(cards.map(({ href, title }) => [href, title]), parts);
      assert.deepEqual(cards.map(({ datetime }) => datetime), ["2026-12-01", "2026-12-05"]);
      // F05-T29: the hero's pill, and the description of a series with no `blog.seriesHead` entry
      assert.match(html, new RegExp(`<p class="post-kind">${STRINGS[locale].blog.seriesKind}</p>`));
      assert.match(html, new RegExp(`<p class="post-subtitle">${STRINGS[locale].blog.seriesFallback.replace("{series}", name).replace("{n}", "2")}</p>`));
      assert.match(html, /<header class="post-hero list-hero">/);
      assert.equal(html.match(/<h1\b/g).length, 1);
      const switchLink = startTags(html).find(({ tag, attrs }) => tag === "a" && attrs["data-lang"]);
      assert.equal(switchLink.attrs.href, other);
    }
  });

  // F05-T29, AC2: a series of one part has one card and, its part having no cover, the default art in its hero
  test("a series of one part has one card and the default art", () => {
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, "/blog/series/how-this-was-built/"));
      assert.deepEqual(cardsOf(html).map(({ href, cover }) => [href, cover]), [[at(locale, "/blog/built-one/"), "default"]]);
      assert.match(html, /<div class="post-cover" data-cover="default">/);
    }
  });

  // F05-T07, AC2: the index and the series line link to the series page
  test("the index and the series line link to the series page", () => {
    for (const locale of ["en", "pt"]) {
      const series = at(locale, "/blog/series/a-fixture-series/"), name = locale === "en" ? "A fixture series" : "Uma série de teste";
      const group = /<section class="series-group">([\s\S]*?)<\/section>/.exec(page(out, at(locale, "/blog/")))[1];
      assert.match(group, new RegExp(`<a class="series-name" href="${series}">${name}</a>`));
      for (const part of ["/blog/series-one/", "/blog/series-two/"]) {
        const line = /<p class="series">([\s\S]*?)<\/p>/.exec(page(out, at(locale, part)))[1];
        assert.deepEqual(links(line), [[series, name]], `${at(locale, part)}: only the series name is a link`);
      }
    }
  });

  // F05-T07: without 3D, the hub list links the series the brain's built and evaluated hubs open, by their names
  test("the home page's hub list links the brain hub series in its language", () => {
    const want = {
      en: [["/blog/series/how-this-was-built/", "How this was built"], ["/blog/series/how-the-site-is-evaluated/", "How the site is evaluated"]],
      pt: [["/pt/blog/series/how-this-was-built/", "Como este site foi feito"], ["/pt/blog/series/how-the-site-is-evaluated/", "Como o site é avaliado"]],
    };
    for (const locale of ["en", "pt"]) {
      const list = byId(page(out, at(locale, "/")), "hubList");
      const series = [...list.matchAll(/<a href="([^"]*\/blog\/series\/[^"]*)"[^>]*>([^<]*)<\/a>/g)].map(([, href, name]) => [href, name]);
      assert.deepEqual(series, want[locale]);
    }
  });

  test("a corpus document that isn't a post is no blog page", () => {
    for (const locale of ["en", "pt"]) assert.ok(!existsSync(path.join(out, at(locale, "/blog/site-notes/"))));
    assert.deepEqual(readdirSync(path.join(out, "blog")).sort(), [FIRST, SECOND, "built-one", "evaluated-one", "index.html", "notes-on-the-site", "series", "series-one", "series-two"].sort());
    assert.ok(textOf(byId(page(out, "/"), "faq")).includes("Which languages does he use?"));
    assert.ok(textOf(byId(page(out, "/"), "narrative")).includes("André builds systems that have to stay up."));
  });

  // src/lib/rendered.mjs drops the ids the Markdown pipeline gives headings, in the posts and the corpus sections;
  // a post's h2s then take the page's own ids (src/lib/toc.mjs, F05-T11): the Markdown's HTML runs from its
  // <div class="doc"> to the end of its article or section
  test("no page keeps a heading id from the Markdown", () => {
    const pages = readdirSync(out, { recursive: true }).filter((name) => name.endsWith(".html"));
    const docs = pages.flatMap((name) => [...readFileSync(path.join(out, name), "utf8").matchAll(/<div class="doc"[\s\S]*?<\/(?:article|section)>/g)].map(([doc]) => [name, doc]));
    assert.ok(docs.some(([name]) => name.startsWith("blog")) && docs.some(([name]) => name === "index.html"));
    for (const [name, doc] of docs) {
      if (name.startsWith("blog") || name.startsWith("pt/blog")) assert.doesNotMatch(doc, /<h[13-6]\b[^>]*\sid=/, name);
      else assert.doesNotMatch(doc, /<h[1-6]\b[^>]*\sid=/, name);
    }
    assert.match(page(out, NOTES), /<h2 id="what-i-measured">What I measured<\/h2>/);
  });

  test("the index lists the corpus posts apart from the rounds", () => {
    const headings = { en: ["How it works", "Model rounds"], pt: ["Como funciona", "Rodadas de modelos"] };
    for (const locale of ["en", "pt"]) {
      const html = page(out, at(locale, "/blog/"));
      const [posts, rounds] = headings[locale];
      assert.ok(html.indexOf(`<h2>${posts}</h2>`) < html.indexOf('<li class="post-card"'));
      assert.ok(html.indexOf('<li class="post-card"') < html.indexOf(`<h2>${rounds}</h2>`));
      assert.ok(html.indexOf(`<h2>${rounds}</h2>`) < html.lastIndexOf('<li class="post-card"'));
      const list = html.slice(html.indexOf(`<h2>${posts}</h2>`), html.indexOf(`<h2>${rounds}</h2>`));
      const hrefs = startTags(list).filter(({ tag }) => tag === "a").map(({ attrs }) => attrs.href);
      // newest `updated` first; a series by its newest part, its page link, then its parts in order
      const series = at(locale, "/blog/series/a-fixture-series/");
      assert.deepEqual(hrefs, [at(locale, NOTES), series, at(locale, "/blog/series-one/"), at(locale, "/blog/series-two/"),
        at(locale, "/blog/series/how-the-site-is-evaluated/"), at(locale, "/blog/evaluated-one/"), at(locale, "/blog/series/how-this-was-built/"), at(locale, "/blog/built-one/")]);
      assert.ok(textOf(list).includes(locale === "en" ? "A fixture series" : "Uma série de teste"));
      const rows = cardsOf(html.slice(html.indexOf(`<h2>${rounds}</h2>`))).map(({ href }) => href);
      assert.deepEqual(rows, [at(locale, `/blog/${SECOND}/`), at(locale, `/blog/${FIRST}/`)]);
    }
  });
});

test("a changed corpus file changes its page at the next build", () => {
  const api = fixtureApi({ posts: ["notes-on-the-site"] });
  const before = astro("build", { rounds: fixtureRounds([]), api: api.dir });
  assert.equal(before.status, 0, before.output);
  assert.ok(textOf(page(before.out, "/blog/notes-on-the-site/")).includes("The gate fails closed."));
  edit(path.join(api.dir, DOMAIN, "corpus", "notes-on-the-site-en.md"), "The gate fails closed.", "The gate refuses when in doubt.");
  const commit = commitApi(api.dir);
  const after_ = astro("build", { rounds: fixtureRounds([]), api: api.dir });
  assert.equal(after_.status, 0, after_.output);
  const html = page(after_.out, "/blog/notes-on-the-site/");
  assert.ok(textOf(html).includes("The gate refuses when in doubt.") && !textOf(html).includes("The gate fails closed."));
  assert.match(html, new RegExp(`<meta name="zorzo-api-commit" content="${commit}">`));
});

// F05-T07, AC1: a new `series` value in the corpus makes its page, with no code change
test("a new series gets its page", () => {
  const api = fixtureApi({ posts: true });
  const corpus = path.join(api.dir, DOMAIN, "corpus");
  const NAMES = { en: "Café & Code: the sequel!", pt: "Café e código: a sequência" };
  const TITLES = { en: ["Brewing", "Pouring"], pt: ["Passando", "Servindo"] };
  ["brew", "pour"].forEach((base, i) => {
    for (const lang of ["en", "pt"]) {
      writeFileSync(path.join(corpus, `${base}-${lang}.md`), [
        "---", `doc_key: ${base}-${lang}`, `title: ${TITLES[lang][i]}`, "kind: post", `lang: ${lang}`, "authority: 2",
        `source_url: https://zorzo.dev.br${lang === "en" ? "" : "/pt"}/blog/${base}/`, "updated: 2026-12-07", "reviewed_by_owner: true",
        `series: "${NAMES[lang]}"`, `part: ${i + 1}`, "---", "# One", "", "Text.", "",
      ].join("\n"));
    }
  });
  commitApi(api.dir);
  const result = astro("build", { rounds: fixtureRounds([]), api: api.dir });
  assert.equal(result.status, 0, result.output);
  for (const locale of ["en", "pt"]) {
    const html = page(result.out, at(locale, "/blog/series/cafe-code-the-sequel/"));
    assert.match(html, new RegExp(`<h1>${NAMES[locale].replace("&", "&amp;")}</h1>`));
    assert.deepEqual(cardsOf(html).map(({ href, title }) => [href, title]),
      [[at(locale, "/blog/brew/"), TITLES[locale][0]], [at(locale, "/blog/pour/"), TITLES[locale][1]]]);
    // F05-T29: the fallback description, with the name's characters escaped as in any text
    assert.ok(textOf(/<p class="post-subtitle">[\s\S]*?<\/p>/.exec(html)[0]).includes(STRINGS[locale].blog.seriesFallback.replace("{series}", NAMES[locale]).replace("{n}", "2")));
    assert.ok(existsSync(path.join(result.out, at(locale, "/blog/series/a-fixture-series/index.html"))));
  }
});

test("each index lists the corpus posts by its own language's updated date", () => {
  const api = fixtureApi({ posts: true });
  edit(path.join(api.dir, DOMAIN, "corpus", "series-two-pt.md"), "updated: 2026-12-05", "updated: 2026-12-10");
  const result = astro("build", { rounds: fixtureRounds([]), api: api.dir });
  assert.equal(result.status, 0, result.output);
  const list = (urlPath) => /<h2>[\s\S]*?(?=<footer)/.exec(page(result.out, urlPath))[0];
  const order = (urlPath) => startTags(list(urlPath)).filter(({ tag }) => tag === "a").map(({ attrs }) => attrs.href);
  const hubs = (locale) => [`${locale}/blog/series/how-the-site-is-evaluated/`, `${locale}/blog/evaluated-one/`, `${locale}/blog/series/how-this-was-built/`, `${locale}/blog/built-one/`];
  assert.deepEqual(order("/blog/"), ["/blog/notes-on-the-site/", "/blog/series/a-fixture-series/", "/blog/series-one/", "/blog/series-two/", ...hubs("")]);
  assert.deepEqual(order("/pt/blog/"), ["/pt/blog/series/a-fixture-series/", "/pt/blog/series-one/", "/pt/blog/series-two/", "/pt/blog/notes-on-the-site/", ...hubs("/pt")]);
  assert.match(list("/pt/blog/"), /<time datetime="2026-12-10">Atualizado em 2026-12-10<\/time>/);
  assert.doesNotMatch(list("/blog/"), /2026-12-10/);
});
