// Headings move down under the page's own: `#` becomes h2 in a post (under its h1) and h3 in a section (under
// the section's h2), capped at h6.

import { modeOf } from "./allowlist.mjs";

export const SHIFT = { post: 1, section: 2 };
const MAX_DEPTH = 6;

export default function headings({ sectionFiles } = {}) {
  return (tree, file) => {
    const shift = SHIFT[modeOf(file, sectionFiles)];
    const visit = (node) => {
      if (node.type === "heading") node.depth = Math.min(node.depth + shift, MAX_DEPTH);
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
