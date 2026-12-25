// F05-T13, AC2: how a round's results files become its measurements section (docs/lld.md, "Blog"): per stage, one
// table per metric (a row per candidate that has it, a column per language) and a runs list per candidate.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { test } from "node:test";
import { resultsView } from "../../src/lib/results.mjs";
import { STRINGS } from "./helpers.mjs";

const en = STRINGS.en.blog, pt = STRINGS.pt.blog;

const NO_FAILURES = { rate_limited: 0, timeout: 0, empty: 0, schema_miss: 0, other: 0 };

/** A results file with these fields over a passing default. */
function file({ stage = "route", candidate, metrics = [], ...rest }) {
  return {
    round: "2026-12-02", stage, candidate, commit: "abc1234def5678", eval_set: "zorzo@3f2a9c1b7d04", corpus_version: 2,
    model_config_version: "aaaa000000010000000000000000", probe: { passed: true, calls: [] }, metrics,
    calls: { requests: 10, successes: 9, p50_ms: 800, p95_ms: 2100, failures: NO_FAILURES }, failed_to_measure: 0,
    ...rest,
  };
}
const metric = (name, lang, value, target = 0.9) => ({ name, lang, value, target, passed: target === null ? null : value !== null && value >= target, n: 20 });

test("resultsView groups the results by stage and metric", () => {
  const view = resultsView([
    file({ stage: "judge", candidate: "j/one", metrics: [metric("agreement", "en", 0.88, 0.8)] }),
    file({ candidate: "z/last", metrics: [metric("route_accuracy", "pt", 0.7, null), metric("abstention", "en", 0.95)] }),
    file({ candidate: "a/first", metrics: [metric("abstention", "pt", 0.85), metric("abstention", "en", null)] }),
    file({ candidate: "m/none", probe: { passed: false, calls: [] }, metrics: [] }),
  ], en);
  // stages in the order route, answer, judge; a stage with no candidate (answer) is not there
  assert.deepEqual(view.stages.map((s) => s.stage), ["route", "judge"]);
  const [route, judge] = view.stages;
  // languages and metrics first seen over the candidates by name, each file's metrics in file order
  assert.deepEqual(route.langs, ["pt", "en"]);
  assert.deepEqual(route.metrics.map((m) => m.name), ["abstention", "route_accuracy"]);
  // a row per candidate that has the metric, by name; a missing language is a dash; m/none is in no table
  assert.deepEqual(route.metrics[0].rows, [
    { candidate: "a/first", cells: ["0.85 · target 0.9 · failed", "not measured · target 0.9 · failed"] },
    { candidate: "z/last", cells: ["—", "0.95 · target 0.9 · passed"] },
  ]);
  assert.deepEqual(route.metrics[1].rows, [{ candidate: "z/last", cells: ["0.7 · reported", "—"] }]);
  // every candidate of the stage has its runs, by name
  assert.deepEqual(route.runs.map((r) => r.candidate), ["a/first", "m/none", "z/last"]);
  assert.deepEqual(judge.langs, ["en"]);
  assert.deepEqual(judge.metrics, [{ name: "agreement", rows: [{ candidate: "j/one", cells: ["0.88 · target 0.8 · passed"] }] }]);
});

test("a stage where no candidate has a metric has no table but keeps its runs", () => {
  const view = resultsView([file({ candidate: "x/a", probe: { passed: false, calls: [] } }), file({ candidate: "x/b" })], en);
  assert.equal(view.stages.length, 1);
  assert.deepEqual(view.stages[0].metrics, []);
  assert.deepEqual(view.stages[0].langs, []);
  assert.deepEqual(view.stages[0].runs.map((r) => r.candidate), ["x/a", "x/b"]);
});

test("a third language adds a column", () => {
  const view = resultsView([file({ candidate: "x/a", metrics: [metric("abstention", "en", 0.95), metric("abstention", "es", 0.91)] })], en);
  assert.deepEqual(view.stages[0].langs, ["en", "es"]);
  assert.deepEqual(view.stages[0].metrics[0].rows[0].cells, ["0.95 · target 0.9 · passed", "0.91 · target 0.9 · passed"]);
});

test("each candidate's runs list holds its eight labelled values, the run's date, commit and config last", () => {
  const failures = { ...NO_FAILURES, rate_limited: 3, timeout: 1 };
  const results = [
    file({ candidate: "x/a", calls: { requests: 120, successes: 115, p50_ms: 800, p95_ms: 2100, failures }, failed_to_measure: 3 }),
    file({ candidate: "x/b", probe: { passed: false, calls: [] }, calls: { requests: 2, successes: 0, p50_ms: null, p95_ms: null, failures: NO_FAILURES } }),
  ];
  assert.deepEqual(resultsView(results, en).stages[0].runs, [
    { candidate: "x/a", fields: [
      ["Probe", "passed"], ["Requests", "120 (115 ok)"], ["p50 / p95 ms", "800 / 2100"], ["Failures", "rate limited 3, timeout 1"],
      ["Failed to measure", "3"], ["Run date (UTC)", "2026-12-02"], ["Commit", "abc1234def56"], ["Models config", "aaaa00000001"],
    ] },
    { candidate: "x/b", fields: [
      ["Probe", "failed"], ["Requests", "2 (0 ok)"], ["p50 / p95 ms", "— / —"], ["Failures", "none"],
      ["Failed to measure", "0"], ["Run date (UTC)", "2026-12-02"], ["Commit", "abc1234def56"], ["Models config", "aaaa00000001"],
    ] },
  ]);
  assert.deepEqual(resultsView(results, pt).stages[0].runs[0].fields.map(([label]) => label), [
    "Sonda", "Requisições", "p50 / p95 ms", "Falhas", "Sem medida", "Data da execução (UTC)", "Commit", "Configuração de modelos",
  ]);
});

test("the provenance line lists each eval set and corpus version once", () => {
  const view = resultsView([
    file({ candidate: "x/a" }), file({ candidate: "x/b", eval_set: "zorzo@000000000000" }), file({ stage: "judge", candidate: "x/c" }),
  ], en);
  assert.equal(view.provenance, "Measured on eval set zorzo@000000000000, zorzo@3f2a9c1b7d04 · corpus version 2.");
});

test("the values are written in the page's language", () => {
  const view = resultsView([file({ candidate: "x/a", metrics: [metric("abstention", "en", 0.95)] })], pt);
  assert.deepEqual(view.stages[0].metrics[0].rows[0].cells, ["0,95 · meta 0,9 · passou"]);
});

// zorzo-api F05-T36: every gated rate's 95% interval sits beside its value, so the noise shows (only faithfulness's
// verdict reads it, from 30 answers: zorzo-api LLD 6.12 "Pass"); a file written before it shows the value alone.
test("a metric's interval shows beside its value, in the language's decimal mark", () => {
  const interval = { low: 0.7123, high: 0.9409 };
  const withInterval = { ...metric("faithfulness", "en", 0.85), passed: true, interval };
  const rows = (t) => resultsView([file({ stage: "answer", candidate: "a/one", metrics: [withInterval, metric("faithfulness", "pt", 0.95)] })], t)
    .stages[0].metrics[0].rows[0].cells;
  assert.deepEqual(rows(en), ["0.85 · 95% interval 0.712–0.941 · target 0.9 · passed", "0.95 · target 0.9 · passed"]);
  assert.deepEqual(rows(pt)[0], "0,85 · intervalo de 95% 0,712–0,941 · meta 0,9 · passou");
});

test("an interval end that misses the target never prints as the target", () => {
  const m = { ...metric("faithfulness", "en", 0.8), interval: { low: 0.62, high: 0.8996 } };
  const [cell] = resultsView([file({ stage: "answer", candidate: "a/one", metrics: [m] })], en).stages[0].metrics[0].rows[0].cells;
  assert.equal(cell, "0.8 · 95% interval 0.62–0.8996 · target 0.9 · failed");
});
