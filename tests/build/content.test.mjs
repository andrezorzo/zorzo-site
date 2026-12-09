// F05-T01, AC2: the build refuses a round, a post or a corpus section that breaks a rule, exiting non-zero with
// an error that names the file (docs/lld.md, "Blog" and "Corpus sections"). Each case changes one thing in a
// copy of the fixture rounds or of the fixture zorzo-api; the refusals all happen in the content sync, so they
// run `astro sync`, and the cases that must build run `astro build`.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { copyFileSync, cpSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { astro, cells, cleanUp, DOMAIN, edit, editResults, FIRST, fixtureApi, fixtureRounds, page, ROOT, tempDir } from "./helpers.mjs";

after(cleanUp);

let api;
before(() => { api = fixtureApi(); });

/** Syncs a copy of the fixture rounds after `change(roundsDir)`, and expects a refusal naming `name`. */
function refuses(change, name) {
  const rounds = fixtureRounds();
  change(rounds);
  const result = astro("sync", { rounds, api: api.dir });
  assert.notEqual(result.status, 0, `expected a refusal:\n${result.output}`);
  assert.ok(result.output.includes(name), `the error names ${name}:\n${result.output}`);
}

/** Syncs a copy of the fixture rounds after `change(roundsDir)`, and expects it to pass. */
function accepts(change) {
  const rounds = fixtureRounds();
  change(rounds);
  const result = astro("sync", { rounds, api: api.dir });
  assert.equal(result.status, 0, result.output);
}

const post = (rounds, lang) => path.join(rounds, FIRST, `post-${lang}.md`);
const results = (rounds) => path.join(rounds, FIRST, "route-flash-lite.json");

describe("a post", () => {
  for (const [id, flag] of [["false", "reviewed_by_owner: false\n"], ["missing", ""]]) {
    test(`refuses a text with reviewed_by_owner ${id}`, () => {
      refuses((r) => edit(post(r, "pt"), "reviewed_by_owner: true\n", flag), "post-pt.md");
    });
  }

  for (const [id, lang, old, now] of [
    ["a wrong lang", "en", "lang: en", "lang: pt"],
    ["a missing lang", "en", "lang: en\n", ""],
    ["a wrong date", "en", "date: 2026-12-04", "date: 2026-12-05"],
    // YAML rolls 2026-11-34 over to the folder's date, 2026-12-04: the date as written is what counts
    ["an impossible date", "en", "date: 2026-12-04", "date: 2026-11-34"],
    ["a timestamp date", "en", "date: 2026-12-04", "date: 2026-12-04T10:00:00Z"],
    ["a space-separated timestamp date", "en", "date: 2026-12-04", "date: 2026-12-04 09:00:00"],
    ["a date from a merge key", "en", "date: 2026-12-04", "<<: {date: 2026-12-04}"],
    ["a missing date", "en", "date: 2026-12-04\n", ""],
    ["a missing title", "pt", "title: Qual modelo roteia as perguntas\n", ""],
    ["an empty title", "pt", "title: Qual modelo roteia as perguntas", "title: \"  \""],
    ["an extra key", "pt", "lang: pt\n", "lang: pt\nauthor: someone\n"],
  ]) {
    test(`refuses a front matter with ${id}`, () => refuses((r) => edit(post(r, lang), old, now), `post-${lang}.md`));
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
    refuses((r) => writeFileSync(post(r, "en"), '+++\ntitle = "Which model routes the questions"\ndate = 2026-12-04\nlang = "en"\nreviewed_by_owner = true\n+++\nText.\n'), "post-en.md");
  });

  test("refuses raw HTML in a text", () => {
    refuses((r) => edit(post(r, "en"), "## The chosen order", "<script>alert(1)</script>\n\n## The chosen order"), "post-en.md");
  });

  test("refuses inline raw HTML in a text", () => {
    refuses((r) => edit(post(r, "pt"), "O estágio **route**", "O estágio <b>route</b>"), "post-pt.md");
  });

  test("refuses a link to a host outside link_hosts", () => {
    refuses((r) => edit(post(r, "en"), "(https://github.com/andrezorzo/zorzo-api)", "(https://evil.example/x)"), "post-en.md");
  });

  test("refuses a link that isn't http or https", () => {
    refuses((r) => edit(post(r, "en"), "(https://github.com/andrezorzo/zorzo-api)", "(javascript:alert(1))"), "post-en.md");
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
    refuses((r) => writeFileSync(results(r), "{not json"), "route-flash-lite.json");
  });

  for (const [id, change] of [
    ["missing-field", drop("failed_to_measure")],
    ["unknown-field", set("question", "what is it?")],
    ["wrong-type", set("candidate", 5)],
    ["unknown-stage", set("stage", "rerank")],
    ["round-two-days-after-the-post", set("round", "2026-12-06")],
    ["round-not-a-date", set("round", "2026-12-4")],
    ["round-impossible-date", set("round", "2026-02-30")],
    ["eval-set-not-a-version", set("eval_set", "9f2c".repeat(16))],
    ["config-not-a-sha256", set("model_config_version", "abc1234")],
    ["latency-not-an-int", set("calls", "p50_ms", 800.5)],
    ["bool-as-int", set("corpus_version", true)],
    ["bool-as-float", set("probe", "calls", 0, "seconds", true)],
    ["unknown-failure", set("calls", "failures", "unknown", 1)],
    ["negative-count", set("calls", "requests", -1)],
    ["metric-missing-n", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true }])],
    ["metric-unknown-lang", set("metrics", [{ name: "abstention", lang: "de", value: 0.9, target: 0.9, passed: true, n: 1 }])],
    ["verdict-without-target", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: null, passed: true, n: 1 }])],
    ["target-without-verdict", set("metrics", [{ name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: null, n: 1 }])],
    ["metric-repeated-for-a-language", set("metrics", [
      { name: "abstention", lang: "en", value: 0.9, target: 0.9, passed: true, n: 1 },
      { name: "abstention", lang: "en", value: 0.8, target: 0.9, passed: false, n: 1 },
    ])],
    ["failed-probe-with-metrics", set("probe", "passed", false)],
    ["probe-call-with-text", set("probe", "calls", [{ call: "route", lang: "en", answered: true, valid: true, tokens_out: 1, seconds: 0.1, answer: "the text" }])],
  ]) {
    test(`refuses an invalid results file: ${id}`, () => refuses((r) => editResults(results(r), change), "route-flash-lite.json"));
  }

  test("refuses two results files with the same stage and candidate", () => {
    refuses((r) => copyFileSync(results(r), path.join(r, FIRST, "route-flash-lite-again.json")), FIRST);
  });
});

describe("a round", () => {
  test("refuses a round with no results file", () => {
    refuses((r) => { for (const f of ["route-flash-lite.json", "route-tiny.json", "answer-llama.json"]) rmSync(path.join(r, FIRST, f)); }, FIRST);
  });

  test("refuses a round missing a post", () => refuses((r) => rmSync(post(r, "pt")), FIRST));

  for (const name of ["first-round", "2026-12-04_first", "2026-13-04-first-round", "2026-12-04-First"]) {
    test(`refuses a folder named ${name}`, () => refuses((r) => renameSync(path.join(r, FIRST), path.join(r, name)), name));
  }

  test("a run a day past the post builds", () => {
    // the folder's date is the owner's local date (UTC-3): a run at 21:30 there is already the next day in UTC
    const rounds = fixtureRounds([FIRST]);
    editResults(results(rounds), (d) => { d.round = "2026-12-05"; });
    const result = astro("build", { rounds, api: api.dir });
    assert.equal(result.status, 0, result.output);
    assert.ok(cells(page(result.out, `/blog/${FIRST}/`)).includes("2026-12-05"));
  });

  test("runs on earlier days build and show each run date", () => {
    const rounds = fixtureRounds([FIRST]);
    editResults(results(rounds), (d) => { d.round = "2026-11-30"; });
    editResults(path.join(rounds, FIRST, "answer-llama.json"), (d) => { d.round = "2026-12-02"; });
    const result = astro("build", { rounds, api: api.dir });
    assert.equal(result.status, 0, result.output);
    const all = cells(page(result.out, `/blog/${FIRST}/`));
    assert.ok(all.includes("2026-11-30") && all.includes("2026-12-02"));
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
