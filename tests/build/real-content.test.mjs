// F05-T12, AC1 and AC2 step 1, on the repository's own content (no build; YAML only): each of the 20 posts has its
// cover and its subtitle, the 17 posts that had no figure have at least one, and every figure has alt text and a
// caption in both languages (docs/lld.md, "Blog", "Figures"). "The 20 posts" are the round post and the 19 corpus
// posts of kind `post` the task names (zorzo-api F05-T12 plan).
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { parse } from "yaml";
import { ROOT } from "./helpers.mjs";

const ROUND = "2026-12-07-free-models-round-1";
const HAD_FIGURES = ["dashboard-overview-activity", "dashboard-overview-status", "dashboard-trace-and-sources"];
const CORPUS_POSTS = [
  "how-the-site-works", "how-this-was-built-idea-to-spec", "how-this-was-built-tasks-and-plans",
  "how-this-was-built-code-to-merge", "understanding-the-code-request", "understanding-the-code-backend",
  "understanding-the-code-site", "reading-the-dashboard", ...HAD_FIGURES, "dashboard-defenses", "evals-the-eval-set",
  "evals-layers-and-metrics", "evals-the-eval-judge", "evals-the-activation-gate", "evals-pre-release-and-nightly-runs",
  "evals-reading-the-evals-page", "evals-model-rounds",
];
const POSTS = [...CORPUS_POSTS, ROUND];
const LANGS = ["en", "pt"];

const folderOf = (base) => (base === ROUND ? path.join(ROOT, "src", "content", "rounds", base) : path.join(ROOT, "src", "content", "figures", base));
/** A post's figures file, read as YAML, or null when it has none. */
function figuresOf(base) {
  const file = path.join(folderOf(base), "figures.yaml");
  return existsSync(file) ? parse(readFileSync(file, "utf8")) : null;
}
const filled = (pair) => LANGS.every((lang) => typeof pair?.[lang] === "string" && pair[lang].trim() !== "");
/** The image files a figure's `image` names: one, or one per language. */
const imagesOf = (image) => (image && typeof image === "object" ? LANGS.map((lang) => image[lang]) : [image]);

test("the list holds the 20 posts", () => {
  assert.equal(POSTS.length, 20);
  assert.equal(new Set(POSTS).size, 20);
});

describe("each of the 20 posts has its cover and subtitle", () => {
  for (const base of POSTS) {
    test(base, () => {
      const data = figuresOf(base);
      assert.ok(data, `${base} has a figures file`);
      assert.ok(filled(data.subtitle), `${base}: a subtitle in both languages`);
      assert.ok(data.cover, `${base}: a cover`);
      assert.ok(filled(data.cover.alt), `${base}: the cover's alt text in both languages`);
      assert.ok(existsSync(path.join(folderOf(base), String(data.cover.image))), `${base}: the cover's image ${data.cover.image} is present`);
    });
  }
});

describe("the 17 posts have figures, each with alt text and a caption", () => {
  for (const base of POSTS) {
    test(base, () => {
      const data = figuresOf(base);
      const figures = data?.figures ?? [];
      if (!HAD_FIGURES.includes(base)) assert.ok(figures.length >= 1, `${base}: at least one figure`);
      figures.forEach((figure, i) => {
        assert.ok(filled(figure.alt), `${base}: figure ${i + 1}'s alt text in both languages`);
        assert.ok(filled(figure.caption), `${base}: figure ${i + 1}'s caption in both languages`);
        for (const image of imagesOf(figure.image)) assert.ok(existsSync(path.join(folderOf(base), String(image))), `${base}: figure ${i + 1}'s ${image} is present`);
      });
    });
  }
});
