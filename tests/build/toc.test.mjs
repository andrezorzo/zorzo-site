// F05-T11, AC1: a post page's heading ids and its contents (docs/lld.md, "Blog"): each prose h2 gets an id made from
// its text by the series slug's rule, unique on the page, and the contents list the h2s that have text.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { test } from "node:test";
import { slugOf } from "../../src/lib/slug.mjs";
import { withHeadingIds } from "../../src/lib/toc.mjs";

/** The rendered HTML of a post with these h2 texts (one paragraph after each) and its heading list, as Astro gives it. */
function post(...texts) {
  return {
    html: texts.map((text) => `<h2>${text}</h2>\n<p>Some prose.</p>`).join("\n"),
    headings: texts.map((text) => ({ depth: 2, slug: "ignored", text })),
  };
}
const ids = (html) => [...html.matchAll(/<h2 id="([^"]*)">/g)].map(([, id]) => id);

test("a slug is lowercase, without accents, a hyphen for every run of other characters", () => {
  assert.equal(slugOf("How this was built"), "how-this-was-built");
  assert.equal(slugOf("O que eu medi"), "o-que-eu-medi");
  assert.equal(slugOf("  Ação & Reação: o portão! "), "acao-reacao-o-portao");
  assert.equal(slugOf("Step 2 — the gate"), "step-2-the-gate");
});

test("each h2 gets the slug of its text, in order, and the contents list them", () => {
  const { html, headings } = post("The gate", "O que eu medi");
  const result = withHeadingIds(html, headings, "notes-en.md");
  assert.deepEqual(ids(result.html), ["the-gate", "o-que-eu-medi"]);
  assert.deepEqual(result.toc, [{ id: "the-gate", text: "The gate" }, { id: "o-que-eu-medi", text: "O que eu medi" }]);
  assert.ok(result.html.includes("<p>Some prose.</p>"), "the prose stays as it was");
});

test("a text with no letter or digit gets section", () => {
  const { html, headings } = post("— · —", "!!!");
  const result = withHeadingIds(html, headings, "notes-en.md");
  assert.deepEqual(ids(result.html), ["section", "section-2"]);
  assert.deepEqual(result.toc.map(({ text }) => text), ["— · —", "!!!"]);
});

test("a taken id gets the first free -2, -3 …, the page's own ids counting as taken", () => {
  const { html, headings } = post("The gate", "The gate", "The gate 2", "Results", "Series nav", "The gate");
  const result = withHeadingIds(html, headings, "notes-en.md");
  assert.deepEqual(ids(result.html), ["the-gate", "the-gate-2", "the-gate-2-2", "results-2", "series-nav-2", "the-gate-3"]);
});

test("a heading with no text gets its id but no contents entry", () => {
  const { html, headings } = post("The gate", "   ", "The answer");
  const result = withHeadingIds(html, headings, "notes-en.md");
  assert.deepEqual(ids(result.html), ["the-gate", "section", "the-answer"]);
  assert.deepEqual(result.toc.map(({ id }) => id), ["the-gate", "the-answer"]);
});

test("deeper headings get no id and no contents entry", () => {
  const html = "<h2>The gate</h2>\n<h3>A detail</h3>\n<h2>The answer</h2>";
  const headings = [{ depth: 2, slug: "x", text: "The gate" }, { depth: 3, slug: "y", text: "A detail" }, { depth: 2, slug: "z", text: "The answer" }];
  const result = withHeadingIds(html, headings, "notes-en.md");
  assert.equal(result.html, '<h2 id="the-gate">The gate</h2>\n<h3>A detail</h3>\n<h2 id="the-answer">The answer</h2>');
  assert.deepEqual(result.toc.map(({ text }) => text), ["The gate", "The answer"]);
});

test("an h2 count that differs from the heading list stops the build, naming the file", () => {
  const { html, headings } = post("The gate", "The answer");
  assert.throws(() => withHeadingIds(html, headings.slice(0, 1), "notes-on-the-site-en.md"), /notes-on-the-site-en\.md/);
});
