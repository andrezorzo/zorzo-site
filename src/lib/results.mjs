// A round's measurements as its post draws them, from its results files (never from the post's text): the provenance
// line, then per stage, in the order route, answer, judge, one table per metric (a row per candidate that has it, a
// column per language) and each candidate's runs list (docs/lld.md, "Blog").
// Numbers are rounded to three decimals with the language's decimal mark; a value that misses a different target
// gets more digits, up to six, until the two don't print the same.

import { byText } from "./sort.mjs";

// the stages and failure kinds `rag_core.evals.stage` defines (zorzo-api); a build test holds them to the fixtures
export const STAGES = ["route", "answer", "judge"];
export const FAILURE_KINDS = ["rate_limited", "timeout", "empty", "schema_miss", "other"];
const DECIMALS = 3;
const MAX_DECIMALS = 6;
const HASH_SHOWN = 12;
const DASH = "—";
const LATENCY_LABEL = "p50 / p95 ms";


/**
 * x rounded to d decimals, an exact tie to the even digit, as Python's format does: it kept the pages the deleted
 * generator (tools/build_posts.py) wrote. Once those pages need not stay byte for byte, toFixed alone can replace it,
 * moving a tie up. The content sync keeps |x| under 1e21, where toFixed writes plain digits.
 */
function fixed(x, d) {
  const exact = Math.abs(x).toFixed(100);
  const [int, frac] = exact.split(".");
  if (/^50*$/.test(frac.slice(d))) {
    let n = BigInt(int + frac.slice(0, d));
    if (n % 2n === 1n) n += 1n;
    const s = n.toString().padStart(d + 1, "0");
    const out = d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s;
    return (x < 0 && n !== 0n ? "-" : "") + out;
  }
  return x.toFixed(d);
}
/** A float rounded with no trailing zeros, in the language's decimal mark; null is a dash. */
function float(t, value, d = DECIMALS) {
  if (value === null) return DASH;
  const s = fixed(value, d).replace(/0+$/, "").replace(/\.$/, "");
  return s.replace(".", t.decimal);
}
const count = (value) => (value === null ? DASH : String(value));

function metricCell(t, m) {
  if (!m) return DASH;
  const { value, target } = m;
  let d = DECIMALS;
  // a value, or an interval end the verdict may read, that misses its target never prints as the target, up to
  // MAX_DECIMALS (0.9996 against 1 is not "1 · target 1")
  const near = [value, m.interval?.low ?? null, m.interval?.high ?? null].filter((x) => x !== null && x !== target);
  const looksLikeTarget = () => near.some((x) => float(t, x, d) === float(t, target, d));
  while (target !== null && d < MAX_DECIMALS && looksLikeTarget()) d += 1;
  const parts = [value === null ? t.notMeasured : float(t, value, d)];
  if (m.interval) parts.push(`${t.interval} ${float(t, m.interval.low, d)}–${float(t, m.interval.high, d)}`);
  if (target === null) parts.push(t.reported);
  else parts.push(`${t.target} ${float(t, target, d)}`, m.passed ? t.passed : t.failed);
  return parts.join(" · ");
}
const failuresCell = (t, f) => FAILURE_KINDS.filter((k) => f[k]).map((k) => `${t.kinds[k]} ${f[k]}`).join(", ") || t.none;
const short = (value) => value.slice(0, HASH_SHOWN);

/** A candidate's runs list: the calls first, then the run's date, commit and config, together and in that order. */
const runFields = (t, row) => [
  [t.probe, row.probe.passed ? t.passed : t.failed],
  [t.requests, `${count(row.calls.requests)} (${count(row.calls.successes)} ok)`],
  [LATENCY_LABEL, `${count(row.calls.p50_ms)} / ${count(row.calls.p95_ms)}`],
  [t.failures, failuresCell(t, row.calls.failures)],
  [t.unmeasured, count(row.failed_to_measure)],
  [t.run, row.round],
  [t.commit, short(row.commit)],
  [t.config, short(row.model_config_version)],
];

/** A row's metric `name` in `lang`, or undefined. */
const metricOf = (row, name, lang) => row.metrics.find((m) => m.name === name && m.lang === lang);
/** Whether a row has the metric `name` in any language. */
const hasMetric = (row, name) => row.metrics.some((m) => m.name === name);

/** One stage's candidates (sorted by name) as its metric tables and its runs lists. */
function stageView(t, stage, rows) {
  const names = [], langs = [];
  for (const row of rows) for (const m of row.metrics) {
    if (!names.includes(m.name)) names.push(m.name);
    if (!langs.includes(m.lang)) langs.push(m.lang);
  }
  const metrics = names.map((name) => ({
    name,
    rows: rows.filter((row) => hasMetric(row, name)).map((row) => ({
      candidate: row.candidate,
      cells: langs.map((lang) => metricCell(t, metricOf(row, name, lang))),
    })),
  }));
  return { stage, langs, metrics, runs: rows.map((row) => ({ candidate: row.candidate, fields: runFields(t, row) })) };
}

/**
 * A round's results files as its measurements section, in the strings of the page's language (`t`, the locale's
 * `blog` strings): { provenance, stages: [{ stage, langs, metrics: [{ name, rows: [{ candidate, cells }] }],
 * runs: [{ candidate, fields: [label, text][] }] }] }.
 */
export function resultsView(results, t) {
  const distinct = (key) => [...new Set(results.map((r) => String(r[key])))].sort(byText).join(", ");
  const provenance = t.provenance.replace("{eval_set}", distinct("eval_set")).replace("{corpus}", distinct("corpus_version"));
  const stages = STAGES
    .map((stage) => stageView(t, stage, results.filter((r) => r.stage === stage).sort((a, b) => byText(a.candidate, b.candidate))))
    .filter(({ runs }) => runs.length);
  return { provenance, stages };
}
