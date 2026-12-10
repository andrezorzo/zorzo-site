// The home page's sections open and close in place (docs/lld.md, "Corpus sections"; zorzo-api LLD "FAQ and career
// narrative on the site"): the FAQ drops its title, which the section's own heading names, and each question with
// the blocks under it becomes a <details> whose summary is the question; the narrative keeps its title and first
// paragraph, and the rest goes into one <details class="read-more">. Runs after allowlist.mjs, links.mjs and
// headings.mjs, on section files only, and adds only these elements as tree nodes around their filtered output.

import path from "node:path";
import { strings } from "../i18n/index.mjs";
import { fileName, modeOf } from "./allowlist.mjs";
import { SHIFT } from "./headings.mjs";

const TITLE = 1 + SHIFT.section;      // a `#` heading, after the shift
const QUESTION = 2 + SHIFT.section;   // a `##` heading, after the shift

/** An element node: remark-rehype writes a node of an unknown type as the element its data names. */
const element = (tagName, children, className) => ({
  type: "disclosure",
  data: { hName: tagName, hProperties: className ? { className: [className] } : {} },
  children,
});
const label = (className, value) => element("span", [{ type: "text", value }], className);
const isTitle = (node) => node?.type === "heading" && node.depth === TITLE;

/** The FAQ: no title; each question heading and the blocks up to the next heading of its level or above, in a part. */
function faq(children) {
  const out = [];
  let part = null;
  for (const node of isTitle(children[0]) ? children.slice(1) : children) {
    if (node.type === "heading" && node.depth <= QUESTION) {
      part = node.depth === QUESTION ? element("details", [element("summary", [node])]) : null;
      out.push(part ?? node);
    } else if (part) {
      part.children.push(node);
    } else {
      out.push(node);
    }
  }
  return out;
}

/** The narrative: everything after its first paragraph in one "read more" part, its label per state. A link
 * definition renders nothing, so it alone never makes a part. */
function narrative(children, t) {
  const first = children.findIndex((node) => node.type === "paragraph");
  if (first < 0 || children.slice(first + 1).every((node) => node.type === "definition")) return children;
  const summary = element("summary", [label("when-closed", t.readMore), label("when-open", t.readLess)]);
  return [...children.slice(0, first + 1), element("details", [summary, ...children.slice(first + 1)], "read-more")];
}

export default function disclosure({ sectionFiles } = {}) {
  return (tree, file) => {
    if (modeOf(file, sectionFiles) !== "section") return;
    const name = path.basename(String(file.path)).replace(/-[a-z]+\.md$/, "");   // faq-en.md → faq
    const lang = file.data?.astro?.frontmatter?.lang;
    if (name === "faq") tree.children = faq(tree.children);
    else if (name === "narrative") {
      if (!Object.hasOwn(strings, lang)) throw new Error(`${fileName(file)}: lang must be one of ${Object.keys(strings).join(", ")}`);
      tree.children = narrative(tree.children, strings[lang].narrative);
    }
  };
}
