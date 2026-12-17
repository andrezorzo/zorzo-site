// F05-T12, AC1 and AC2 step 1, on the repository's own content (no build; YAML only): each of the 20 posts has its
// cover and its subtitle, the 17 posts that had no figure have at least one, and every figure has alt text and a
// caption in both languages (docs/lld.md, "Blog", "Figures"). "The 20 posts" are the round post and the 19 corpus
// posts of kind `post` the task names (zorzo-api F05-T12 plan).
// zorzo-api F05-T16, AC1 and AC3, on the same files and the strings files: each page's search texts and primary term,
// and each post's related posts (docs/lld.md, "Routes, one language per page", "Search and previews"; "Blog").
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { SUBTITLE_MAX_CHARS } from "../../src/lib/figures.mjs";
import { RELATED_MAX, SEARCH_TITLE_MAX_CHARS } from "../../src/lib/search-check.mjs";
import { postDir } from "../../tools/post_dir.mjs";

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
// the four series' pages (their slugs from the series' English names) and the posts outside a series
const SERIES = ["how-this-was-built", "how-the-site-is-evaluated", "reading-the-dashboard", "understanding-the-code"];
const LONE_POSTS = ["how-the-site-works", ROUND];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STRINGS = Object.fromEntries(LANGS.map((lang) => [lang, JSON.parse(readFileSync(path.join(ROOT, "src", "i18n", `${lang}.json`), "utf8"))]));
const LOCALE_TAG = { en: "en", pt: "pt-BR" };

const folderOf = (base) => postDir(base);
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

/** Each indexed page's search texts in a language: { page, title, description, keyword } (title and keyword may be missing). */
function searchTexts(lang) {
  const t = STRINGS[lang];
  return [
    { page: "home", title: t.head.title, description: t.head.description, keyword: t.head.keyword },
    { page: "blog", ...t.blog.head },
    ...SERIES.map((slug) => ({ page: `series ${slug}`, ...t.blog.seriesHead?.[slug] })),
    ...POSTS.map((base) => {
      const data = figuresOf(base) ?? {};
      return { page: base, title: data.searchTitle?.[lang], description: data.subtitle?.[lang], keyword: data.keyword?.[lang] };
    }),
  ];
}
const holds = (text, term, lang) => text.toLocaleLowerCase(LOCALE_TAG[lang]).includes(term.toLocaleLowerCase(LOCALE_TAG[lang]));
const isText = (value) => typeof value === "string" && value.trim() !== "";

describe("each page has its search texts, one primary term each", () => {
  for (const lang of LANGS) {
    for (const { page, title, description, keyword } of searchTexts(lang)) {
      test(`${page} (${lang})`, () => {
        assert.ok(isText(title), `${page}: a title in ${lang}`);
        assert.ok(isText(description), `${page}: a description in ${lang}`);
        assert.ok(isText(keyword), `${page}: a primary term in ${lang}`);
        assert.ok([...title.trim()].length <= SEARCH_TITLE_MAX_CHARS, `${page}: the title "${title}" is over ${SEARCH_TITLE_MAX_CHARS} characters`);
        assert.ok([...description.trim()].length <= SUBTITLE_MAX_CHARS, `${page}: the description is over ${SUBTITLE_MAX_CHARS} characters`);
        assert.ok(holds(title, keyword, lang), `${page}: the title "${title}" holds "${keyword}"`);
        assert.ok(holds(description, keyword, lang), `${page}: the description "${description}" holds "${keyword}"`);
      });
    }
    test(`no primary term repeats across the pages (${lang})`, () => {
      const terms = searchTexts(lang).filter(({ keyword }) => isText(keyword)).map(({ page, keyword }) => [page, keyword.trim().toLocaleLowerCase(LOCALE_TAG[lang])]);
      const repeated = terms.filter(([, term], i) => terms.findIndex(([, other]) => other === term) !== i);
      assert.deepEqual(repeated, [], `repeated in ${lang}`);
    });
  }
});

describe("each post names its related posts, and none is reached only from the index", () => {
  for (const base of POSTS) {
    test(base, () => {
      const related = figuresOf(base)?.related;
      assert.ok(Array.isArray(related) && related.length >= 1 && related.length <= RELATED_MAX, `${base}: 1 to ${RELATED_MAX} related posts`);
      for (const other of related) assert.ok(POSTS.includes(other) && other !== base, `${base}: ${other} is another of the 20 posts`);
    });
  }
  for (const base of LONE_POSTS) {
    test(`${base} is named by another post`, () => {
      const naming = POSTS.filter((other) => other !== base && (figuresOf(other)?.related ?? []).includes(base));
      assert.ok(naming.length >= 1, `${base}: outside a series, it is named as related by another post`);
    });
  }
});
