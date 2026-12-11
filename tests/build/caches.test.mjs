// The content checks' file caches (src/lib/markdown-file.mjs, src/lib/zorzo-api.mjs `corpusPostFiles`) read a file
// again once its modification time changes, so `astro dev` checks an edited post against its new text.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { markdownFile } from "../../src/lib/markdown-file.mjs";
import { corpusPostFiles } from "../../src/lib/zorzo-api.mjs";
import { cleanUp, DOMAIN, fixtureApi, tempDir } from "./helpers.mjs";

after(() => cleanUp());

/** Writes `text` to `file` with a modification time `seconds` after the epoch, so each write is a new time. */
function write(file, text, seconds) {
  writeFileSync(file, text);
  utimesSync(file, seconds, seconds);
}

test("a Markdown file is read again after it changes", () => {
  const file = path.join(tempDir("markdown"), "post.md");
  write(file, "---\ntitle: one\n---\n# First\n", 1_000);
  assert.equal(markdownFile(file).body, "# First\n");
  write(file, "+++\ntitle = 'two'\n+++\n# Second\n", 2_000);
  const read = markdownFile(file);
  assert.equal(read.yaml, false);
  assert.match(read.front, /two/);
});

test("the corpus posts are listed again after a file's kind changes", () => {
  const previous = process.env.ZORZO_API_DIR;
  const { dir } = fixtureApi({ posts: ["notes-on-the-site"] });
  process.env.ZORZO_API_DIR = dir;
  try {
    const corpus = path.join(dir, DOMAIN, "corpus");
    assert.ok(corpusPostFiles().includes("notes-on-the-site-en.md"));
    const notes = path.join(corpus, "notes-on-the-site-en.md");
    write(notes, "---\nkind: faq\n---\n", 3_000);
    assert.ok(!corpusPostFiles().includes("notes-on-the-site-en.md"));
  } finally {
    if (previous === undefined) delete process.env.ZORZO_API_DIR;
    else process.env.ZORZO_API_DIR = previous;
  }
});
