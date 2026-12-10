// F05-T01, AC2: the build refuses a round, a post or a corpus section that breaks a rule, exiting non-zero with
// an error that names the file (docs/lld.md, "Blog" and "Corpus sections"). zorzo-api F04-T09, AC3 to AC5: a
// corpus post, its series or its figures that break a rule. Each case changes one thing in a
// copy of the fixture rounds or of the fixture zorzo-api; the refusals all happen in the content sync, so they
// run `astro sync`, and the cases that must build run `astro build`.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { copyFileSync, cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { astro, cells, cleanUp, DOMAIN, edit, editResults, FIRST, fixtureApi, fixtureFigures, fixtureRounds, page, ROOT, tempDir } from "./helpers.mjs";

after(() => cleanUp());

let api;
before(() => { api = fixtureApi(); });

/** Syncs a copy of the fixture rounds after `change(roundsDir)`, and expects a refusal naming `name` and giving
 * `why` (a fragment of the message), so a case can't pass for another rule's reason. */
function refuses(change, name, why) {
  const rounds = fixtureRounds();
  change(rounds);
  const result = astro("sync", { rounds, api: api.dir });
  assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
  assert.ok(result.output.includes(name), `the error names ${name}:\n${result.output}`);
  assert.ok(result.output.includes(why), `the error says "${why}":\n${result.output}`);
}

/** Syncs a copy of the fixture rounds after `change(roundsDir)`, and expects it to pass. */
function accepts(change) {
  const rounds = fixtureRounds();
  change(rounds);
  const result = astro("sync", { rounds, api: api.dir });
  assert.equal(result.status, 0, result.output);
}

const post = (rounds, lang) => path.join(rounds, FIRST, `post-${lang}.md`);
const LINK_HOSTS_MESSAGE = "a link must point to one of the domain's link_hosts";
const results = (rounds) => path.join(rounds, FIRST, "route-flash-lite.json");

describe("a post", () => {
  for (const [id, flag] of [["false", "reviewed_by_owner: false\n"], ["missing", ""]]) {
    test(`refuses a text with reviewed_by_owner ${id}`, () => {
      refuses((r) => edit(post(r, "pt"), "reviewed_by_owner: true\n", flag), "post-pt.md", "reviewed_by_owner: Invalid input: expected true");
    });
  }

  for (const [id, lang, old, now, why] of [
    ["a wrong lang", "en", "lang: en", "lang: pt", "lang must be the file's language (en)"],
    ["a missing lang", "en", "lang: en\n", "", "lang: Invalid option"],
    ["a wrong date", "en", "date: 2026-12-04", "date: 2026-12-05", "date must be the folder's date"],
    // YAML rolls 2026-11-34 over to the folder's date, 2026-12-04: the date as written is what counts
    ["an impossible date", "en", "date: 2026-12-04", "date: 2026-11-34", "date must be a real date written YYYY-MM-DD"],
    ["a timestamp date", "en", "date: 2026-12-04", "date: 2026-12-04T10:00:00Z", "date must be a real date written YYYY-MM-DD"],
    ["a space-separated timestamp date", "en", "date: 2026-12-04", "date: 2026-12-04 09:00:00", "date must be a real date written YYYY-MM-DD"],
    ["a date from a merge key", "en", "date: 2026-12-04", "<<: {date: 2026-12-04}", "date must be written as YYYY-MM-DD, as its own value"],
    ["a missing date", "en", "date: 2026-12-04\n", "", "date: Did not match union"],
    ["a missing title", "pt", "title: Qual modelo roteia as perguntas\n", "", "title: Required"],
    ["an empty title", "pt", "title: Qual modelo roteia as perguntas", "title: \"  \"", "title: must be a non-empty text"],
    ["an extra key", "pt", "lang: pt\n", "lang: pt\nauthor: someone\n", "Unrecognized key: \"author\""],
  ]) {
    test(`refuses a front matter with ${id}`, () => refuses((r) => edit(post(r, lang), old, now), `post-${lang}.md`, why));
  }

  // the date as written is read from the YAML Astro parses, so any YAML front matter Astro reads passes
  for (const [id, old, now] of [
    ["a quoted date", "date: 2026-12-04", "date: \"2026-12-04\""],
    ["a quoted date key", "date: 2026-12-04", "\"date\": 2026-12-04"],
    ["the date on the next line", "date: 2026-12-04", "date:\n  2026-12-04"],
    ["a blank line before the front matter", "---\ntitle:", "\n---\ntitle:"],
  ]) {
    test(`accepts a front matter with ${id}`, () => accepts((r) => edit(post(r, "en"), old, now)));
  }

  test("refuses a TOML front matter", () => {
    refuses((r) => writeFileSync(post(r, "en"), '+++\ntitle = "Which model routes the questions"\ndate = 2026-12-04\nlang = "en"\nreviewed_by_owner = true\n+++\nText.\n'), "post-en.md", "the front matter must be YAML");
  });

  test("refuses raw HTML in a text", () => {
    refuses((r) => edit(post(r, "en"), "## The chosen order", "<script>alert(1)</script>\n\n## The chosen order"), "post-en.md", "raw HTML is not allowed in a post");
  });

  test("refuses inline raw HTML in a text", () => {
    refuses((r) => edit(post(r, "pt"), "O estágio **route**", "O estágio <b>route</b>"), "post-pt.md", "raw HTML is not allowed in a post");
  });

  test("refuses a link to a host outside link_hosts", () => {
    refuses((r) => edit(post(r, "en"), "(https://github.com/andrezorzo/zorzo-api)", "(https://evil.example/x)"), "post-en.md", LINK_HOSTS_MESSAGE);
  });

  test("refuses a link that isn't http or https", () => {
    refuses((r) => edit(post(r, "en"), "(https://github.com/andrezorzo/zorzo-api)", "(javascript:alert(1))"), "post-en.md", LINK_HOSTS_MESSAGE);
  });
});

describe("a results file", () => {
  const set = (...pathAndValue) => (data) => {
    const value = pathAndValue.pop();
    let target = data;
    for (const key of pathAndValue.slice(0, -1)) target = target[key];
    target[pathAndValue.at(-1)] = value;
  };
  const drop = (key) => (data) => { delete data[key]; };

  test("refuses a file that isn't JSON", () => {
    refuses((r) => writeFileSync(results(r), "{not json"), "route-flash-lite.json", "failed to parse");
  });

  for (const [id, why, change] of [
    ["missing-field", "failed_to_measure: Required", drop("failed_to_measure")],
    ["unknown-field", "Unrecognized key: \"question\"", set("question", "what is it?")],
    ["wrong-type", "candidate: Expected type", set("candidate", 5)],
    ["unknown-stage", "stage: Invalid option", set("stage", "rerank")],
    ["round-two-days-after-the-post", "round must be a date at most 1 day after the folder's date", set("round", "2026-12-06")],
    ["round-not-a-date", "round: must be a YYYY-MM-DD date", set("round", "2026-12-4")],
    ["round-impossible-date", "round: must be a YYYY-MM-DD date", set("round", "2026-02-30")],
    ["eval-set-not-a-version", "eval_set: must be <domain>@<12 hex>", set("eval_set", "9f2c".repeat(16))],
    ["config-not-a-sha256", "model_config_version: must be a 64-hex sha256", set("model_config_version", "abc1234")],
    ["latency-not-an-int", "calls.p50_ms: Expected type", set("calls", "p50_ms", 800.5)],
    ["bool-as-int", "corpus_version: Expected type", set("corpus_version", true)],
    ["bool-as-float", "probe.calls.0.seconds: Expected type", set("probe", "calls", 0, "seconds", true)],
    ["unknown-failure", "Unrecognized key: \"unknown\"", set("calls", "failures", "unknown", 1)],
    ["negative-count", "calls.requests: Too small", set("calls", "requests", -1)],
    ["metric-missing-n", "metrics.0.n: Required", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true }])],
    ["metric-unknown-lang", "metrics.0.lang: Invalid option", set("metrics", [{ name: "abstention", lang: "de", value: 0.9, target: 0.9, passed: true, n: 1 }])],
    ["verdict-without-target", "a metric has a target and a verdict, or neither", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: null, passed: true, n: 1 }])],
    ["target-without-verdict", "a metric has a target and a verdict, or neither", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: null, n: 1 }])],
    ["metric-repeated-for-a-language", "a metric is repeated for one language", set("metrics", [
      { name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true, n: 1 },
      { name: "abstention", lang: "en", value: 0.8, target: 0.9, passed: false, n: 1 },
    ])],
    ["failed-probe-with-metrics", "a failed probe has no metrics", set("probe", "passed", false)],
    ["probe-call-with-text", "Unrecognized key: \"answer\"", set("probe", "calls", [{ call: "route", lang: "en", answered: true, valid: true, tokens_out: 1, seconds: 0.1, answer: "the text" }])],
  ]) {
    test(`refuses an invalid results file: ${id}`, () => refuses((r) => editResults(results(r), change), "route-flash-lite.json", why));
  }

  test("refuses two results files with the same stage and candidate", () => {
    refuses((r) => copyFileSync(results(r), path.join(r, FIRST, "route-flash-lite-again.json")), FIRST, "two results files have the same stage and candidate");
  });
});

describe("a round", () => {
  test("refuses a round with no results file", () => {
    refuses((r) => { for (const f of ["route-flash-lite.json", "route-tiny.json", "answer-llama.json"]) rmSync(path.join(r, FIRST, f)); }, FIRST, "the round has no results file");
  });

  test("refuses a round missing a post", () => refuses((r) => rmSync(post(r, "pt")), FIRST, "the round has no post-pt.md"));

  for (const name of ["first-round", "2026-12-04_first", "2026-13-04-first-round", "2026-12-04-First"]) {
    test(`refuses a folder named ${name}`, () => refuses((r) => renameSync(path.join(r, FIRST), path.join(r, name)), name, "a round folder is named <YYYY-MM-DD>-<slug>"));
  }

  test("runs a day past the post and on earlier days build and show each run date", () => {
    // the folder's date is the owner's local date (UTC-3): a run at 21:30 there is already the next day in UTC
    const rounds = fixtureRounds([FIRST]);
    editResults(results(rounds), (d) => { d.round = "2026-12-05"; });
    editResults(path.join(rounds, FIRST, "route-tiny.json"), (d) => { d.round = "2026-11-30"; });
    editResults(path.join(rounds, FIRST, "answer-llama.json"), (d) => { d.round = "2026-12-02"; });
    const result = astro("build", { rounds, api: api.dir });
    assert.equal(result.status, 0, result.output);
    const all = cells(page(result.out, `/blog/${FIRST}/`));
    for (const day of ["2026-12-05", "2026-11-30", "2026-12-02"]) assert.ok(all.includes(day), `shows ${day}`);
  });
});

describe("the corpus sections", () => {
  /** Syncs the fixture rounds with a copy of the fixture zorzo-api changed by `change(domainDir)`. */
  function refusesDomain(change, name) {
    const changed = fixtureApi();
    change(path.join(changed.dir, DOMAIN));
    const result = astro("sync", { rounds: fixtureRounds(), api: changed.dir });
    assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
    assert.ok(result.output.includes(name), `the error names ${name}:\n${result.output}`);
  }

  for (const [id, flag] of [["false", "reviewed_by_owner: false\n"], ["missing", ""]]) {
    test(`refuses a section file with reviewed_by_owner ${id}`, () => {
      refusesDomain((d) => edit(path.join(d, "corpus", "narrative-pt.md"), "reviewed_by_owner: true\n", flag), "narrative-pt");
    });
  }

  test("refuses a section file declaring another language", () => {
    refusesDomain((d) => edit(path.join(d, "corpus", "faq-pt.md"), "lang: pt", "lang: en"), "faq-pt.md");
  });

  test("refuses a section file whose front matter is not readable YAML", () => {
    // a document that isn't a post (the FAQ, here) stops the build too, with the same message as a post's
    refusesDomain((d) => edit(path.join(d, "corpus", "faq-en.md"), "lang: en\n", "lang: en\nlang: pt\n"), "faq-en.md: its front matter is not readable YAML");
  });

  test("refuses a missing section file", () => refusesDomain((d) => rmSync(path.join(d, "corpus", "faq-pt.md")), "faq-pt.md"));

  test("refuses a domain folder without link_hosts", () => {
    refusesDomain((d) => edit(path.join(d, "domain.yaml"), "link_hosts: [zorzo.dev.br, github.com, linkedin.com]", "link_hosts: []"), "domain.yaml");
  });

  test("refuses a zorzo-api checkout without the domain folder", () => {
    const empty = tempDir("api");
    const result = astro("sync", { rounds: fixtureRounds(), api: empty });
    assert.notEqual(result.status, 0, result.output);
    assert.ok(result.output.includes(path.join(empty, DOMAIN, "domain.yaml")), result.output);
  });

  test("refuses a zorzo-api folder that isn't a git checkout", () => {
    const notGit = tempDir("api");
    const copy = fixtureApi();
    rmSync(path.join(copy.dir, ".git"), { recursive: true });
    renameSync(copy.dir, path.join(notGit, "checkout"));
    const result = astro("build", { rounds: fixtureRounds([]), api: path.join(notGit, "checkout") });
    assert.notEqual(result.status, 0, result.output);
    assert.ok(result.output.includes("no git commit"), result.output);
  });

  test("refuses a plain folder inside another git repository", () => {
    // git would report the outer repository's commit, not the checkout's
    const outer = fixtureApi();
    const nested = path.join(outer.dir, "nested");
    cpSync(path.join(ROOT, "tests", "fixtures", "zorzo-api"), nested, { recursive: true });
    const result = astro("build", { rounds: fixtureRounds([]), api: nested });
    assert.notEqual(result.status, 0, result.output);
    assert.ok(result.output.includes(`${nested} is not the top of a git checkout`), result.output);
  });
});

// zorzo-api F04-T09: the corpus post fixtures (tests/fixtures/corpus-posts/) and their figures, one change each.
const corpusFile = (dir, name) => path.join(dir, DOMAIN, "corpus", name);

/** Syncs a fixture zorzo-api with every corpus post and the fixture figures, after `change({ corpus, figures })`. */
function syncPosts(change) {
  const changed = fixtureApi({ posts: true });
  const figures = fixtureFigures();
  change({ corpus: (name) => corpusFile(changed.dir, name), figures });
  return astro("sync", { rounds: fixtureRounds(), api: changed.dir, figures });
}
function refusesPosts(change, name) {
  const result = syncPosts(change);
  assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
  assert.ok(result.output.includes(name), `the error names ${name}:\n${result.output}`);
}

/** Moves a fixture post pair to another base, its doc_keys and source_urls with it. */
function rebase(corpus, from, to) {
  for (const lang of ["en", "pt"]) {
    const text = readFileSync(corpus(`${from}-${lang}.md`), "utf8").replaceAll(from, to);
    rmSync(corpus(`${from}-${lang}.md`));
    writeFileSync(corpus(`${to}-${lang}.md`), text);
  }
}

test("the fixture corpus posts and figures sync", () => {
  const result = syncPosts(() => {});
  assert.equal(result.status, 0, result.output);
});

describe("a corpus post", () => {
  for (const [id, flag] of [["false", "reviewed_by_owner: false\n"], ["missing", ""]]) {
    test(`refuses a corpus post with reviewed_by_owner ${id}`, () => {
      refusesPosts(({ corpus }) => edit(corpus("notes-on-the-site-pt.md"), "reviewed_by_owner: true\n", flag), "notes-on-the-site-pt.md");
    });
  }

  for (const [id, file, old, now] of [
    ["a lang other than its file's", "notes-on-the-site-pt.md", "lang: pt", "lang: en"],
    ["a doc_key other than its file name", "notes-on-the-site-en.md", "doc_key: notes-on-the-site-en", "doc_key: notes-en"],
    ["a missing title", "notes-on-the-site-en.md", "title: Notes on the site\n", ""],
    ["a missing updated date", "notes-on-the-site-en.md", "updated: 2026-12-09\n", ""],
    ["an updated timestamp", "notes-on-the-site-en.md", "updated: 2026-12-09", "updated: 2026-12-09T10:00:00Z"],
    ["an impossible updated date", "notes-on-the-site-en.md", "updated: 2026-12-09", "updated: 2026-11-34"],
    ["a source_url of another page", "notes-on-the-site-pt.md", "https://zorzo.dev.br/pt/blog/notes-on-the-site/", "https://zorzo.dev.br/blog/notes-on-the-site/"],
    ["a missing source_url", "notes-on-the-site-en.md", "source_url: https://zorzo.dev.br/blog/notes-on-the-site/\n", ""],
    ["raw HTML", "notes-on-the-site-en.md", "The gate fails closed.", "The gate <b>fails</b> closed."],
    ["a link outside link_hosts", "notes-on-the-site-en.md", "(https://github.com/andrezorzo/zorzo-api)", "(https://evil.example/x)"],
    ["a heading repeating the title", "notes-on-the-site-en.md", "# The gate", "# Notes on the site\n\n# The gate"],
  ]) {
    test(`refuses a corpus post with ${id}`, () => refusesPosts(({ corpus }) => edit(corpus(file), old, now), file));
  }

  test("refuses a corpus file whose front matter repeats a key", () => {
    // yaml refuses it, while the ingest's PyYAML would keep the last value: the build stops instead of guessing
    refusesPosts(({ corpus }) => edit(corpus("notes-on-the-site-en.md"), "lang: en\n", "lang: en\nlang: pt\n"), "notes-on-the-site-en.md: its front matter is not readable YAML");
  });

  test("refuses a corpus post without its other language", () => {
    refusesPosts(({ corpus }) => rmSync(corpus("notes-on-the-site-pt.md")), "notes-on-the-site-en.md");
  });

  test("refuses a corpus post whose twin isn't a post", () => {
    refusesPosts(({ corpus }) => edit(corpus("notes-on-the-site-pt.md"), "kind: post", "kind: site_doc"), "notes-on-the-site-en.md");
  });

  test("refuses a corpus post named like a round", () => {
    refusesPosts(({ corpus }) => rebase(corpus, "notes-on-the-site", FIRST), FIRST);
  });
});

describe("a corpus post's series", () => {
  for (const [id, file, old, now] of [
    ["two parts with the same number", "series-two-en.md", "part: 2", "part: 1"],
    ["a skipped part", "series-two-pt.md", "part: 2", "part: 3"],
    ["a pair with different parts", "series-two-pt.md", "part: 2", "part: 1"],
    ["twins with two series names", "series-two-pt.md", "series: Uma série de teste", "series: Outra série"],
    ["a series without its part", "series-two-en.md", "part: 2\n", ""],
    ["a part without its series", "series-two-en.md", "series: A fixture series\n", ""],
  ]) {
    test(`refuses ${id}`, () => refusesPosts(({ corpus }) => edit(corpus(file), old, now), file.replace(/-(en|pt)\.md$/, "")));
  }
});

// F05-T07, AC1: the series pages live under /blog/series/<slug>/, so nothing else may take that folder or slug
describe("a series page's path", () => {
  test("a corpus post can't be named series", () => {
    refusesPosts(({ corpus, figures }) => {
      rmSync(path.join(figures, "notes-on-the-site"), { recursive: true });
      rebase(corpus, "notes-on-the-site", "series");
    }, "series-en.md");
  });

  test("two series can't share a slug", () => {
    // "A Fixture Series!" makes the same slug as "A fixture series": a-fixture-series
    const result = syncPosts(({ corpus }) => {
      for (const lang of ["en", "pt"]) {
        edit(corpus(`series-two-${lang}.md`), "part: 2", "part: 1");
        if (lang === "en") edit(corpus("series-two-en.md"), "series: A fixture series", "series: A Fixture Series!");
        else edit(corpus("series-two-pt.md"), "series: Uma série de teste", "series: Outra série");
      }
    });
    assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
    for (const name of ["series-one-en.md", "series-two-en.md"]) assert.ok(result.output.includes(name), `the error names ${name}:\n${result.output}`);
  });

  test("a series name with no letter or digit makes no slug", () => {
    const result = syncPosts(({ corpus }) => edit(corpus("series-one-en.md"), "series: A fixture series", 'series: "?!"'));
    assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
    for (const name of ["series-one-en.md", '"?!"']) assert.ok(result.output.includes(name), `the error names ${name}:\n${result.output}`);
  });

  // the brain's built and evaluated hubs open these series' pages (src/scripts/hub-series.js)
  for (const [base, slug] of [["built-one", "how-this-was-built"], ["evaluated-one", "how-the-site-is-evaluated"]]) {
    test(`a corpus without the brain hub series ${slug} fails`, () => {
      const result = syncPosts(({ corpus }) => { for (const lang of ["en", "pt"]) rmSync(corpus(`${base}-${lang}.md`)); });
      assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
      for (const text of [slug, "brain hub series"]) assert.ok(result.output.includes(text), `the error names ${text}:\n${result.output}`);
    });
  }
});

describe("a post's figures", () => {
  const FIGURES = "notes-on-the-site/figures.yaml";
  const figuresFile = (figures) => path.join(figures, "notes-on-the-site", "figures.yaml");
  for (const [id, change] of [
    ["a section the post doesn't have in one language", (f) => edit(figuresFile(f), "pt: O portão}", "pt: A porta}")],
    ["a missing image file", (f) => rmSync(path.join(f, "notes-on-the-site", "gate.png"))],
    ["an empty alt text", (f) => edit(figuresFile(f), "en: The gate checks every question,", "en: \"\",")],
    ["a folder that names no corpus post", (f) => renameSync(path.join(f, "notes-on-the-site"), path.join(f, "no-such-post"))],
  ]) {
    test(`refuses ${id}`, () => {
      const name = id.startsWith("a folder") ? "no-such-post/figures.yaml" : FIGURES;
      refusesPosts(({ figures }) => change(figures), name);
    });
  }
});
