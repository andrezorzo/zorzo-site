// F05-T01, AC2: the build refuses a round, a post or a corpus section that breaks a rule, exiting non-zero with
// an error that names the file (docs/lld.md, "Blog" and "Corpus sections"). zorzo-api F04-T09, AC3 to AC5: a
// corpus post, its series or its figures that break a rule. Each case changes one thing in a
// copy of the fixture rounds or of the fixture zorzo-api; the refusals all happen in the content sync, so they
// run `astro sync`, and the cases that must build run `astro build`.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { svgFindings } from "../../src/lib/figures.mjs";
import { RELATED_MAX, SEARCH_TITLE_MAX_CHARS } from "../../src/lib/search-check.mjs";
import { astro, cleanUp, dds, DOMAIN, edit, editResults, FIRST, fixtureApi, fixtureFigures, fixtureRounds, page, ROOT, tempDir } from "./helpers.mjs";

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
    // the round's figures file goes too, or its section check (the new text has no heading of a figure's section)
    // could be the one to report: the collections sync in parallel
    refuses((r) => {
      rmSync(path.join(r, FIRST, "figures.yaml"));
      writeFileSync(post(r, "en"), '+++\ntitle = "Which model routes the questions"\ndate = 2026-12-04\nlang = "en"\nreviewed_by_owner = true\n+++\nText.\n');
    }, "post-en.md", "the front matter must be YAML");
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
    ["interval-with-an-unknown-key", "Unrecognized key: \"mid\"", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true, n: 1, interval: { low: 0.2, high: 1, mid: 0.5 } }])],
    ["interval-ends-reversed", "an interval runs from its low end to its high end", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true, n: 1, interval: { low: 0.95, high: 0.2 } }])],
    ["interval-without-a-value", "an interval goes only on a measured gated metric", set("metrics", [{ name: "abstention", lang: "en", value: null, target: 0.9, passed: false, n: 0, interval: { low: 0.2, high: 0.9 } }])],
    ["interval-on-a-reported-metric", "an interval goes only on a measured gated metric", set("metrics", [{ name: "recall", lang: "en", value: 0.9, target: null, passed: null, n: 5, interval: { low: 0.2, high: 0.9 } }])],
    ["interval-without-its-high-end", "metrics.0.interval.high: Required", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true, n: 1, interval: { low: 0.2 } }])],
    ["probe-call-with-text", "Unrecognized key: \"answer\"", set("probe", "calls", [{ call: "route", lang: "en", answered: true, valid: true, tokens_out: 1, seconds: 0.1, answer: "the text" }])],
  ]) {
    test(`refuses an invalid results file: ${id}`, () => refuses((r) => editResults(results(r), change), "route-flash-lite.json", why));
  }

  // F05-T36 (zorzo-api): a gated rate's 95% interval beside its verdict, absent in a file written before it.
  for (const [id, interval] of [["an interval", { low: 0.2065, high: 1 }], ["a null interval", null]]) {
    test(`accepts a metric with ${id}`, () => accepts((r) => editResults(results(r), set("metrics", [
      { name: "abstention", lang: "en", value: 1, target: 0.9, passed: true, n: 1, interval },
    ]))));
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
    const all = dds(page(result.out, `/blog/${FIRST}/`));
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
/** The sync refuses the posts after `change`, its error naming `names`: one name, or a list of which it names one. */
function refusesPosts(change, names) {
  const result = syncPosts(change);
  const accepted = [names].flat();
  assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
  assert.ok(accepted.some((name) => result.output.includes(name)), `the error names ${accepted.join(" or ")}:\n${result.output}`);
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
    // its figures folder goes too, or the figures check (a folder without its post) could be the one to report
    refusesPosts(({ corpus, figures }) => {
      rmSync(path.join(figures, "notes-on-the-site"), { recursive: true });
      rmSync(corpus("notes-on-the-site-pt.md"));
    }, "notes-on-the-site-en.md");
  });

  test("refuses a corpus post whose twin isn't a post", () => {
    // its figures folder goes too, or the figures check (a folder without its post) could be the one to report
    refusesPosts(({ corpus, figures }) => {
      rmSync(path.join(figures, "notes-on-the-site"), { recursive: true });
      edit(corpus("notes-on-the-site-pt.md"), "kind: post", "kind: site_doc");
    }, ["notes-on-the-site-en.md", "notes-on-the-site-pt.md"]);   // the content checks run in parallel: either twin
  });

  test("refuses a corpus post named like a round", () => {
    // its figures folder goes too, or the figures check (a folder without its post) could be the one to report
    refusesPosts(({ corpus, figures }) => {
      rmSync(path.join(figures, "notes-on-the-site"), { recursive: true });
      rebase(corpus, "notes-on-the-site", FIRST);
    }, FIRST);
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
    }, ["series-en.md", "series-pt.md"]);   // the content checks run in parallel: either twin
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

// F05-T12, AC2 step 2: the figures file's cover, subtitle and figures, and its SVG rules (docs/lld.md, "Blog",
// "Figures"). Each case changes one thing in the fixture figures (tests/fixtures/figures/notes-on-the-site/) or the
// fixture round's figures file, and expects the sync to refuse it naming the file and, where there is one, the figure.
describe("a post's figures", () => {
  const FIGURES = "notes-on-the-site/figures.yaml";
  const dir = (f) => path.join(f, "notes-on-the-site");
  const figuresFile = (f) => path.join(dir(f), "figures.yaml");
  const svg = (f, name) => path.join(dir(f), name);
  const DIAGRAM = "answer-flow-en.svg", MOVING = "path-of-a-question-en.svg";
  /** A WebP of this size written as the fixture's cover. */
  const coverOf = (width, height) => async (f) => {
    const { default: sharp } = await import("sharp");
    await sharp({ create: { width, height, channels: 3, background: "#0F1626" } }).webp().toFile(path.join(dir(f), "cover.webp"));
  };
  const svgCover = (extra) => (f) => {
    writeFileSync(path.join(dir(f), "cover.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><rect width="1920" height="1080"/>${extra}</svg>`);
    edit(figuresFile(f), "image: ./cover.webp", "image: ./cover.svg");
  };
  for (const [id, change, figure] of [
    ["a section the post doesn't have in one language", (f) => edit(figuresFile(f), "pt: O portão}", "pt: A porta}"), "figure 1"],
    ["a missing caption", (f) => edit(figuresFile(f), '    caption: {en: "The gate, drawn", pt: "O portão, desenhado"}\n', ""), "figure 1"],
    ["an empty alt text", (f) => edit(figuresFile(f), "en: The gate checks every question,", "en: \"\","), "figure 1"],
    ["an empty caption in one language", (f) => edit(figuresFile(f), 'pt: "O portão, desenhado"', 'pt: ""'), "figure 1"],
    ["a missing image file", (f) => rmSync(path.join(dir(f), "gate.png")), "figure 1"],
    ["an image file of another type", (f) => writeFileSync(path.join(dir(f), "gate.png"), "not a picture"), "figure 1"],
    ["an image of a type the page can't show", (f) => { copyFileSync(path.join(dir(f), "gate.png"), path.join(dir(f), "gate.gif")); edit(figuresFile(f), "./gate.png", "./gate.gif"); }, "figure 1"],
    ["a per-language image with one language missing", (f) => edit(figuresFile(f), "{en: ./answer-flow-en.svg, pt: ./answer-flow-pt.svg}", "{en: ./answer-flow-en.svg}"), "figure 2"],
    ["an SVG figure with a script", (f) => edit(svg(f, DIAGRAM), "</svg>", "<script>alert(1)</script></svg>"), "figure 2"],
    ["an SVG figure with a foreignObject", (f) => edit(svg(f, DIAGRAM), "</svg>", "<foreignObject><p>x</p></foreignObject></svg>"), "figure 2"],
    ["an SVG figure with a style element", (f) => edit(svg(f, DIAGRAM), "</svg>", "<style>text{fill:red}</style></svg>"), "figure 2"],
    ["an SVG figure with an on… attribute", (f) => edit(svg(f, DIAGRAM), "<svg ", '<svg onload="go()" '), "figure 2"],
    ["an SVG figure with an outside href", (f) => edit(svg(f, DIAGRAM), "</svg>", '<use href="https://evil.example/a.svg#x"/></svg>'), ["figure 2", "a reference https://evil.example/a.svg#x"]],
    ["an SVG figure with an outside url(", (f) => edit(svg(f, DIAGRAM), 'fill="url(#notes-on-the-site-answer-flow-bg)"', 'fill="url(https://evil.example/a.svg#bg)"'), "figure 2"],
    ["an SVG figure with an id without the file's prefix", (f) => edit(svg(f, DIAGRAM), "</svg>", '<g id="other"/></svg>'), "figure 2"],
    ["an SVG figure with no viewBox", (f) => edit(svg(f, DIAGRAM), ' viewBox="0 0 400 150"', ""), "figure 2"],
    ["an SVG figure wider than DIAGRAM_MAX_WIDTH", (f) => edit(svg(f, DIAGRAM), 'viewBox="0 0 400 150"', 'viewBox="0 0 401 150"'), "figure 2"],
    ["an SVG figure with a font size under DIAGRAM_MIN_FONT", (f) => edit(svg(f, DIAGRAM), 'font-size="14"', 'font-size="13"'), "figure 2"],
    ["an SVG figure over FIGURE_SVG_MAX_BYTES", (f) => edit(svg(f, DIAGRAM), "</svg>", `<!-- ${"x".repeat(41_000)} --></svg>`), "figure 2"],
    // the scan parses the SVG as the page's HTML parser reads it inlined (parse5): "/" separates attributes, names are
    // lower-cased, and any parse error, such as a duplicate attribute, is refused
    // (no XML parser reads it, so the image read refuses it before the scan, which svgFindings would refuse too)
    ["an SVG root with an on… attribute after a slash", (f) => edit(svg(f, DIAGRAM), "<svg ", "<svg/onload=alert(1) "), "figure 2"],
    ["a script element with a slash after its name", (f) => edit(svg(f, DIAGRAM), "</svg>", "<script/x>alert(1)</script></svg>"), ["figure 2", "a <script> element"]],
    ["an element with an on… attribute after a slash", (f) => edit(svg(f, DIAGRAM), '<g class="dg-arrow', '<g/onclick=alert(1) class="dg-arrow'), ["figure 2", "an onclick attribute on <g>"]],
    ["a lower-case repeatdur", (f) => edit(svg(f, MOVING), 'begin="indefinite"', 'begin="indefinite" repeatdur="indefinite"'), ["figure 3", 'with repeatDur="indefinite"']],
    ["a duplicate begin", (f) => edit(svg(f, MOVING), 'begin="indefinite"', 'begin="indefinite" begin="0s"'), ["figure 3", "duplicate-attribute"]],
    ["an <Animate> that starts on its own", (f) => edit(svg(f, MOVING), "</svg>", '<Animate href="#notes-on-the-site-path-of-a-question-dot" attributeName="opacity" to="1" begin="0s" dur="1s"/></svg>'), ["figure 3", 'begin="0s"']],
    ["an animation that rewrites a link", (f) => edit(svg(f, MOVING), "</svg>", '<a><set attributeName="href" to="javascript:alert(1)" begin="indefinite" dur="1s"/></a></svg>'), ["figure 3", "an <a> element", "changes href"]],
    ["CSS that loads a file without url(", (f) => edit(svg(f, DIAGRAM), "<svg ", `<svg style="fill:image-set('https://x/p.png' 1x)" `), ["figure 2", "a style attribute on <svg>"]],
    ["a figure path out of its post folder", (f) => {
      copyFileSync(svg(f, DIAGRAM), path.join(f, DIAGRAM));
      edit(figuresFile(f), "./answer-flow-en.svg", "../answer-flow-en.svg");
    }, ["figure 2", "../answer-flow-en.svg is outside its post folder"]],
    ["a figure that is a symbolic link out of its post folder", (f) => {
      copyFileSync(svg(f, DIAGRAM), path.join(f, DIAGRAM));
      rmSync(svg(f, DIAGRAM));
      symlinkSync(path.join(f, DIAGRAM), svg(f, DIAGRAM));
    }, ["figure 2", "./answer-flow-en.svg is outside its post folder"]],
    ["an animation that starts on its own", (f) => edit(svg(f, MOVING), 'begin="indefinite"', 'begin="0s"'), ["figure 3", 'begin="0s"']],
    ["an animation with no begin", (f) => edit(svg(f, MOVING), ' begin="indefinite"', ""), ["figure 3", "(no begin)"]],
    ["an animation with a syncbase begin, even on its own ids", (f) => edit(svg(f, MOVING), 'calcMode="discrete" begin="indefinite"', 'calcMode="discrete" begin="notes-on-the-site-path-of-a-question-run.begin+1s"'), ["figure 3", "<animate> whose begin isn't \"indefinite\""]],
    ["an animation with a repeatDur", (f) => edit(svg(f, MOVING), 'begin="indefinite"', 'begin="indefinite" repeatDur="60s"'), ["figure 3", 'with repeatDur="60s"']],
    ["an animation with an end", (f) => edit(svg(f, MOVING), 'begin="indefinite"', 'begin="indefinite" end="60s"'), ["figure 3", 'with end="60s"']],
    ["an animation whose repeatCount is no number", (f) => edit(svg(f, MOVING), 'begin="indefinite"', 'begin="indefinite" repeatCount="abc"'), ["figure 3", 'repeatCount="abc"']],
    ["an <animateMotion> with no dur (it would never end)", (f) => edit(svg(f, MOVING), 'begin="indefinite" dur="4.2s" fill="freeze" path=', 'begin="indefinite" fill="freeze" path='), ["figure 3", "an <animateMotion> with no dur"]],
    ["an <animateMotion> with a zero dur (it would never end either)", (f) => edit(svg(f, MOVING), 'begin="indefinite" dur="4.2s" fill="freeze" path=', 'begin="indefinite" dur="0s" fill="freeze" path='), ["figure 3", "a dur of zero"]],
    ["an animation that ends after MOTION_MAX_SECONDS", (f) => writeFileSync(svg(f, MOVING), readFileSync(svg(f, MOVING), "utf8").replaceAll('dur="4.2s"', 'dur="5.5s"')), "figure 3"],
    ["a cover with an empty alt text", (f) => edit(figuresFile(f), 'en: "A test cover of ribbons of light"', 'en: ""'), "cover"],
    ["a cover whose image is missing", (f) => rmSync(path.join(dir(f), "cover.webp")), "cover"],
    ["a raster cover under 1344 × 756", coverOf(1280, 720), "1344 × 756"],
    ["a raster cover off 16:9", coverOf(1344, 800), "16:9"],
    ["an SVG cover, even a clean one (a cover is the og:image's raster source)", svgCover(""), ["cover", "cover.svg is an SVG"]],
    ["an empty subtitle in one language", (f) => edit(figuresFile(f), 'pt: "Um post de teste com cada construção do corpo, para os testes de navegador."', 'pt: ""'), "subtitle"],
    ["a subtitle over SUBTITLE_MAX_CHARS", (f) => edit(figuresFile(f), 'en: "A fixture post with every body construct, for the browser tests."', `en: "${"word ".repeat(33)}"`), "subtitle"],
    ["a figures file with none of its keys", (f) => writeFileSync(figuresFile(f), "notes: nothing here\n"), "a subtitle, a cover, figures, a searchTitle, a keyword or related posts"],
    ["a folder that names no corpus post", (f) => {
      // a subtitle only, so no image's id prefix (which names the folder) is refused first
      writeFileSync(figuresFile(f), 'subtitle: {en: "A subtitle", pt: "Um subtítulo"}\n');
      renameSync(dir(f), path.join(f, "no-such-post"));
    }, "names no corpus post"],
  ]) {
    test(`refuses ${id}`, async () => {
      const name = id.startsWith("a folder") ? "no-such-post/figures.yaml" : FIGURES;
      const changed = fixtureApi({ posts: true }), figures = fixtureFigures();
      await change(figures);
      const result = astro("sync", { rounds: fixtureRounds(), api: changed.dir, figures });
      assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
      for (const text of [name, figure].flat()) assert.ok(result.output.includes(text), `the error names ${text}:\n${result.output}`);
    });
  }

  test("the scan itself refuses <svg/onload=…>, which the image read refuses first", () => {
    const findings = svgFindings('<svg/onload=alert(1) viewBox="0 0 10 10"></svg>', "x.svg");
    assert.ok(findings.includes("x.svg: an onload attribute on <svg>"), findings.join("\n"));
  });

  // markup that breaks out of the SVG, or hides a tag or attribute from a scan that doesn't parse as the page does,
  // each added to the fixture diagram; svgFindings directly, as the image read refuses some of them first
  const clean = readFileSync(path.join(ROOT, "tests/fixtures/figures/notes-on-the-site", DIAGRAM), "utf8");
  for (const [payload, why] of [
    ["<scr<?xml?>ipt>alert(1)</scr<?xml?>ipt>", "a <scr<?xml?> element"],
    ["<?xml <!-- ?><image href=//evil/><!-- -->", "an <image> element"],
    ["<p/><iframe src=javascript:alert(1)>", "an HTML <iframe> element"],
    ["<title><iframe src=javascript:alert(1)></title>", "an HTML <iframe> element"],
    ['<desc><iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></desc>', "an HTML <iframe> element"],
    ["<span/><meta http-equiv=refresh content=0;url=https://evil/>", "an HTML <meta> element"],
    ["<image b=\u00a0' href=https://evil/p.png '/>", "a reference https://evil/p.png"],
    [`</g a="<b c='"><image href="https://evil/p.png"/><g d="'"/>`, "a reference https://evil/p.png"],
    ["<!-->", "abrupt-closing-of-empty-comment"],
    ["<!-- x --!>", "incorrectly-closed-comment"],
    ["<title><![CDATA[><iframe src=javascript:alert(1)>]]></title>", "an HTML <iframe> element"],
    ['<text class="dg-s" x="1" y="20" font-size="14"><![CDATA[<b>]]></text>', "a CDATA section"],
    ['<g style="animation: blink 1s infinite"/>', "a style attribute on <g>"],
    ['<animate to="javascript:1" begin="indefinite"/>', "names no attributeName"],
    ['<svg:animate attributeName="opacity" begin="indefinite" dur="1s"/>', "a <svg:animate> element"],
    ['<g xml:base="https://evil/"/>', "a xml:base attribute on <g>"],
    ['<set attributeName="opacity" to="1" begin="indefinite" dur="1s"/>', "a <set> element"],
    ['<svg viewBox="0 0 10 10"/>', "a <svg> element"],
  ]) {
    test(`the scan refuses ${JSON.stringify(payload)}`, () => {
      const findings = svgFindings(clean.replace("</svg>", `${payload}</svg>`), "x.svg");
      assert.ok(findings.some((f) => f.includes(why)), `expected "${why}":\n${findings.join("\n")}`);
    });
  }
  test("the scan refuses text before the <svg> root, a second root and markup the parser drops", () => {
    for (const [text, why] of [[`hi${clean}`, "outside a <text> element"], [`${clean}${clean}`, "no single <svg> element"], [`<!DOCTYPE html>${clean}`, "markup the parser drops"],
      [clean.replace("</svg>", "<g><!DOCTYPE x></g></svg>"), "markup the parser drops"], [clean.replace("</svg>", "</p></svg>"), "markup the parser drops"],
      // an element left open has no end tag: what it holds is still checked
      [clean.replace("</svg>", "<g></bogus><!DOCTYPE x></svg>"), "markup the parser drops"], [clean.replace("</svg>", "</bogus>"), "markup inside text"],
      // markup dropped between two runs of text leaves one merged text node, its source holding the `<`
      [clean.replace("</svg>", '<text class="dg-s" x="1" y="20" font-size="14">a</bogus>b<!DOCTYPE html>c</text></svg>'), "markup inside text"],
      [clean.replace("</svg>", "<g>\n</div>\n</g></svg>"), "markup inside text"]]) {
      const findings = svgFindings(text, "x.svg");
      assert.ok(findings.some((f) => f.includes(why)), `expected "${why}":\n${findings.join("\n")}`);
    }
  });

  test("a figure named like ..answer-flow-en.svg is inside its post folder", () => {
    const figures = fixtureFigures();
    const named = (s) => s.replaceAll("notes-on-the-site-answer-flow-", "notes-on-the-site-..answer-flow-");
    writeFileSync(path.join(dir(figures), `..${DIAGRAM}`), named(readFileSync(svg(figures, DIAGRAM), "utf8")));
    edit(figuresFile(figures), "./answer-flow-en.svg", `./..${DIAGRAM}`);
    const result = astro("sync", { rounds: fixtureRounds(), api: fixtureApi({ posts: true }).dir, figures });
    assert.equal(result.status, 0, result.output);
  });

  test("refuses a round's figure whose section is no heading of its post", () => {
    const rounds = fixtureRounds();
    edit(path.join(rounds, FIRST, "figures.yaml"), "pt: O que eu medi}", "pt: O que eu não medi}");
    const result = astro("sync", { rounds, api: fixtureApi({ posts: true }).dir, figures: fixtureFigures() });
    assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
    for (const text of [`${FIRST}/figures.yaml`, "figure 1"]) assert.ok(result.output.includes(text), `the error names ${text}:\n${result.output}`);
  });

  test("a post with no figures file builds", () => {
    // the fixture corpus posts without any figures folder, and a round without its figures file: the fallback
    const rounds = fixtureRounds();
    rmSync(path.join(rounds, FIRST, "figures.yaml"));
    const result = astro("build", { rounds, api: fixtureApi({ posts: true }).dir, figures: fixtureFigures({ empty: true }) });
    assert.equal(result.status, 0, result.output);
    assert.match(page(result.out, "/blog/notes-on-the-site/"), /data-cover="default"/);
    assert.match(page(result.out, `/blog/${FIRST}/`), /data-cover="default"/);
  });
});

// zorzo-api F05-T16, AC1: a post's search title, primary term and related posts in its figures file (docs/lld.md,
// "Blog", "Figures, cover and subtitle"), one change each to the fixture post's file; the refusal names the file.
describe("a post's search texts and related posts", () => {
  const FIGURES = "notes-on-the-site/figures.yaml";
  const figuresFile = (f) => path.join(f, "notes-on-the-site", "figures.yaml");
  const SEARCH_TITLE = '  en: "A fixture post with every body construct"\n  pt: "Um post de teste com cada construção do corpo"\n';
  const SUBTITLE = '  en: "A fixture post with every body construct, for the browser tests."\n  pt: "Um post de teste com cada construção do corpo, para os testes de navegador."\n';
  const RELATED = "related: [built-one, 2026-12-04-first-round]";
  /** Syncs the fixture posts and figures after `change(figures)`: { status, output }. */
  const sync = (change) => {
    const figures = fixtureFigures();
    change(figures);
    return astro("sync", { rounds: fixtureRounds(), api: fixtureApi({ posts: true }).dir, figures });
  };
  for (const [id, change, why] of [
    ["a searchTitle over SEARCH_TITLE_MAX_CHARS", (f) => edit(figuresFile(f), 'en: "A fixture post with every body construct"', `en: "fixture post ${"x".repeat(SEARCH_TITLE_MAX_CHARS)}"`), `the searchTitle is over ${SEARCH_TITLE_MAX_CHARS} characters in en`],
    ["a searchTitle empty in one language", (f) => edit(figuresFile(f), 'pt: "Um post de teste com cada construção do corpo"', 'pt: ""'), "the searchTitle is empty or missing in pt"],
    ["a keyword without a searchTitle", (f) => edit(figuresFile(f), `searchTitle:\n${SEARCH_TITLE}`, ""), "a keyword needs a searchTitle"],
    ["a keyword without a subtitle", (f) => edit(figuresFile(f), `subtitle:\n${SUBTITLE}`, ""), "a keyword needs a subtitle"],
    ["a keyword the searchTitle lacks in one language", (f) => edit(figuresFile(f), 'pt: "Um post de teste com cada construção do corpo"', 'pt: "Um texto com cada construção do corpo"'), 'the keyword "post de teste" is not in the searchTitle in pt'],
    ["a keyword the subtitle lacks in one language", (f) => edit(figuresFile(f), 'en: "A fixture post with every body construct, for the browser tests."', 'en: "A post with every body construct, for the browser tests."'), 'the keyword "fixture post" is not in the subtitle in en'],
    ["a related that is not a list", (f) => edit(figuresFile(f), RELATED, "related: built-one"), "related is a list of 1 to"],
    ["an empty related", (f) => edit(figuresFile(f), RELATED, "related: []"), "related is a list of 1 to"],
    ["a related that names the post itself", (f) => edit(figuresFile(f), RELATED, "related: [built-one, notes-on-the-site]"), "related names the post itself"],
    ["a related that names a post twice", (f) => edit(figuresFile(f), RELATED, "related: [built-one, built-one]"), "related names a post twice"],
    ["a related that names no post", (f) => edit(figuresFile(f), RELATED, "related: [built-one, no-such-post]"), "related names no-such-post, which is neither a corpus post nor a round"],
    ["more related posts than RELATED_MAX", (f) => edit(figuresFile(f), RELATED, "related: [built-one, evaluated-one, series-one, 2026-12-04-first-round]"), `related names 4 posts, more than ${RELATED_MAX}`],
  ]) {
    test(`refuses ${id}`, () => {
      const result = sync(change);
      assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
      for (const text of [FIGURES, why]) assert.ok(result.output.includes(text), `the error names ${text}:\n${result.output}`);
    });
  }

  test("a keyword in another case and a related post of the post's own series sync", () => {
    const result = sync((f) => {
      edit(figuresFile(f), "keyword: {en: fixture post, pt: post de teste}", "keyword: {en: Fixture Post, pt: Post de Teste}");
      // a figures file with only related posts, naming the other part of its series
      mkdirSync(path.join(f, "series-one"));
      writeFileSync(path.join(f, "series-one", "figures.yaml"), "related: [series-two]\n");
    });
    assert.equal(result.status, 0, result.output);
  });
});
