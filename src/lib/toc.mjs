// A post page's heading ids and its contents (docs/lld.md, "Blog", "Contents"): each prose h2 gets the slug of its
// text (slug.mjs), unique on the page, and the contents list the h2s that have text, in page order.

import { slugOf } from "./slug.mjs";

/** The ids a post page writes itself: the results section's h2 and the series links. */
export const PAGE_IDS = ["results", "series-nav"];
const FALLBACK_ID = "section";
const H2_OPEN = /<h2(?=[\s>])/g;

/**
 * The post's HTML (its heading ids already dropped, rendered.mjs) with an id on each <h2>, and its contents:
 * { html, toc: [{ id, text }] }. `headings` is the entry's rendered heading list ({ depth, text }), whose depth-2
 * items are the <h2>s in order; a count that differs stops the build, naming `file`.
 */
export function withHeadingIds(html, headings, file) {
  const h2s = headings.filter(({ depth }) => depth === 2);
  const count = html.match(H2_OPEN)?.length ?? 0;
  if (count !== h2s.length) throw new Error(`${file}: ${count} h2 headings rendered, ${h2s.length} in the heading list`);
  const taken = new Set(PAGE_IDS);
  const entries = h2s.map(({ text }) => {
    const base = slugOf(text) || FALLBACK_ID;
    let id = base;
    for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
    taken.add(id);
    return { id, text: text.trim() };
  });
  let i = 0;
  return {
    html: html.replace(H2_OPEN, () => `<h2 id="${entries[i++].id}"`),
    toc: entries.filter(({ text }) => text),
  };
}
