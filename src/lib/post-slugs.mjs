// The posts a figures file's `related` may name (F05-T16; docs/lld.md, "Blog", "Figures, cover and subtitle"): the
// slugs the content sync accepts, and the pruning of a file's list to the posts a build has, which the test builds
// use when they leave some posts out.

import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import { corpusDir, corpusPostFiles } from "./zorzo-api.mjs";

const CORPUS_POST = /^(.+)-(?:en|pt)\.md$/;

/** The slugs a related post may name: each corpus post's base (in `corpus`) and each round folder's name in `roundsDir`. */
export function postSlugs(roundsDir, corpus = corpusDir()) {
  const bases = corpusPostFiles(corpus).map((name) => CORPUS_POST.exec(name)?.[1]).filter(Boolean);
  const rounds = existsSync(roundsDir) ? readdirSync(roundsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
  return new Set([...bases, ...rounds]);
}

/**
 * Keeps, in the figures file `file`, only the related posts `keep(slug)` accepts, the `related` key dropped when none
 * is left, and the file removed when nothing at all is left (a post without a figures file builds; an empty one is
 * refused). The file is read as YAML, so a block or a flow list is pruned alike; a file with nothing to drop is left
 * as it is.
 */
export function keepRelated(file, keep) {
  const doc = parseDocument(readFileSync(file, "utf8"));
  const related = doc.get("related", true);
  if (!isSeq(related)) return;
  const kept = related.items.filter((item) => keep(isScalar(item) ? item.value : item));
  if (kept.length === related.items.length) return;
  if (kept.length) related.items = kept;
  else doc.delete("related");
  if (isMap(doc.contents) && doc.contents.items.length === 0) unlinkSync(file);
  else writeFileSync(file, doc.toString({ lineWidth: 0, flowCollectionPadding: false }));
}
