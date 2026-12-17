// A post page's heading ids and its contents (docs/lld.md, "Blog", "Contents"): each prose h2 gets the slug of its
// text (slug.mjs), unique on the page, and the contents list the h2s that have text, in page order.

import { slugOf } from "./slug.mjs";

/** The ids a post page writes itself: the results section's h2, the series links and the related posts' h2. */
export const RESULTS_ID = "results";
export const SERIES_NAV_ID = "series-nav";
export const RELATED_ID = "related";
export const PAGE_IDS = [RESULTS_ID, SERIES_NAV_ID, RELATED_ID];
const FALLBACK_ID = "section";
/** An <h2> opening tag, with or without attributes (the split of a corpus post's sections uses it too). */
export const H2_OPEN = /<h2(?=[\s>])/g;

/**
 * The post's HTML (its heading ids already dropped, rendered.mjs) with an id on each <h2>, and its contents:
 * { html, toc: [{ id, text }] }. `headings` is the entry's rendered heading list ({ depth, text }), whose depth-2
 * items are the <h2>s in order; a count that differs stops the build, naming `file`.
 */
export function withHeadingIds(html, headings, file) {
  const h2s = headings.filter(({ depth }) => depth === 2);
  const taken = new Set(PAGE_IDS);
  const entries = h2s.map(({ text }) => {
    const base = slugOf(text) || FALLBACK_ID;
    let id = base;
    for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
    taken.add(id);
    return { id, text: text.trim() };
  });
  let count = 0;
  const withIds = html.replace(H2_OPEN, () => `<h2 id="${entries[count++]?.id}"`);
  if (count !== entries.length) throw new Error(`${file}: ${count} h2 headings rendered, ${entries.length} in the heading list`);
  return { html: withIds, toc: entries.filter(({ text }) => text) };
}
