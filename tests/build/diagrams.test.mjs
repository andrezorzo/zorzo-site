// F05-T12, AC2 step 3: each committed diagram is its spec drawn. tools/draw_figures.mjs draws every spec in
// tools/figures/ (and the fixture's in tests/fixtures/figure-specs/) in memory, and each output must equal the
// committed SVG byte for byte, in both languages: a hand edit of an SVG, or a spec changed without a redraw, fails.
//
// Run with: npm run test:build

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { inlineSvg, svgFindings, svgTree } from "../../src/lib/figures.mjs";
import { drawFigure, figureFile, figureTargets, LANGS } from "../../tools/draw_figures.mjs";
import { ROOT } from "./helpers.mjs";

test("each committed diagram is its spec drawn", async () => {
  const targets = await figureTargets();
  assert.ok(targets.some((t) => t.name === "path-of-a-question" && t.base === "notes-on-the-site"), "the fixture's moving diagram is among them");
  for (const target of targets) {
    for (const lang of LANGS) {
      const file = figureFile(target, lang), where = path.relative(ROOT, file);
      assert.ok(existsSync(file), `${where} is committed (node tools/draw_figures.mjs ${target.name})`);
      assert.equal(readFileSync(file, "utf8"), drawFigure(target.spec, { ...target, lang }), `${where} is its spec drawn (node tools/draw_figures.mjs ${target.name})`);
    }
  }
});

// the page inlines the tree the scan checked, serialized: parsed again where the page puts it, it is the same tree,
// with the root's role and aria-label added
test("each committed diagram keeps the SVG rules and inlines as the tree it was checked as", async () => {
  const alt = `an alt with "quotes" & <brackets>`;
  for (const target of await figureTargets()) {
    for (const lang of LANGS) {
      const file = figureFile(target, lang), where = path.relative(ROOT, file), text = readFileSync(file, "utf8");
      assert.deepEqual(svgFindings(text, where, { prefix: `${target.base}-${target.name}-` }), []);
      const [root] = svgTree(text).filter((n) => n.tag);
      root.attrs.unshift([null, "role", "img"], [null, "aria-label", alt]);
      assert.deepEqual(svgTree(inlineSvg(text, { alt })), [root], `${where} re-parses as the tree it was checked as`);
    }
  }
});
