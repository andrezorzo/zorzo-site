// The constructs a post or a section keeps (zorzo-api LLD "FAQ and career narrative on the site"; docs/lld.md,
// "Blog"): headings, paragraphs, lists, tables, strong, em and links, with no attribute but a link's checked href
// (links.mjs) and an ordered list's start; a post also keeps inline code, code blocks (no language, so no class) and
// block quotes (F05-T11). Any other construct keeps only its text: an image its alt text, code
// its content as a paragraph, a blockquote its blocks, a strikethrough its text with its tildes; a rule goes. Raw HTML is text in a section and refuses a
// post, whose text the owner reviews in this repository.

const PHRASING_PARENTS = new Set(["paragraph", "heading", "tableCell", "emphasis", "strong", "delete", "link", "linkReference"]);
const KEPT = new Set([
  "root", "paragraph", "heading", "list", "listItem", "table", "tableRow", "tableCell",
  "text", "emphasis", "strong", "link", "linkReference", "definition",
]);

/**
 * "post" or "section", from the file the plugin is running on: the four FAQ and narrative files are sections, any
 * other file is a post (a round's text, a corpus post), so a file the build doesn't expect gets the stricter rules.
 */
export function modeOf(file, sectionFiles = []) {
  return sectionFiles.includes(String(file.path ?? "")) ? "section" : "post";
}

/** A section file's name without its language, `<name>-<lang>.md` (faq-en.md → faq). */
export const sectionName = (file) => String(file.path ?? "").split("/").pop().replace(/-[a-z]+\.md$/, "");

/** The file's name as the build's error shows it. */
export const fileName = (file) => String(file.path ?? "unknown").split("/").slice(-2).join("/");

const text = (value) => ({ type: "text", value });
const paragraph = (value) => ({ type: "paragraph", children: [text(value)] });
const altText = (node) => node.alt ?? "";

/**
 * Replaces each child of `node` by what `fn` returns for it (undefined keeps it), depth first; what a
 * replacement holds goes through `fn` too.
 */
export function filterTree(node, fn) {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => apply(child, node, fn));
}
function apply(node, parent, fn) {
  const replaced = fn(node, parent);
  if (replaced === undefined) {
    filterTree(node, fn);
    return [node];
  }
  return replaced.flatMap((n) => (n === node ? [n] : apply(n, parent, fn)));
}

export default function allowlist({ sectionFiles } = {}) {
  return (tree, file) => {
    const post = modeOf(file, sectionFiles) === "post";
    filterTree(tree, (node, parent) => {
      const inline = PHRASING_PARENTS.has(parent.type);
      switch (node.type) {
        case "html":
          if (post) throw new Error(`${fileName(file)}: raw HTML is not allowed in a post (line ${node.position?.start.line ?? "?"})`);
          return [inline ? text(node.value) : paragraph(node.value)];   // escaped when written, like any text
        case "code":
          if (!post) return [paragraph(node.value)];
          node.lang = null;   // no highlighting and no language class
          node.meta = null;
          return undefined;
        case "inlineCode":
          return post ? undefined : [text(node.value)];
        case "image":
        case "imageReference":
          return [text(altText(node))];
        case "break":
          return [text("\n")];
        case "thematicBreak":
          return [];
        case "blockquote":
          return post ? undefined : node.children;
        case "delete": {   // strikethrough keeps its text as written, tildes included
          const start = node.position?.start.offset;
          const marker = start !== undefined && String(file.value ?? "").startsWith("~~", start) ? "~~" : "~";
          return [text(marker), ...node.children, text(marker)];
        }
        case "footnoteReference":
          return [text(`[^${node.label ?? node.identifier}]`)];
        case "footnoteDefinition":
          return [paragraph(`[^${node.label ?? node.identifier}]:`), ...node.children];
        case "listItem":
          if (typeof node.checked === "boolean") {   // a task list item: its box is text, not an input
            const box = text(node.checked ? "[x] " : "[ ] ");
            const first = node.children[0];
            if (first?.type === "paragraph") first.children.unshift(box);
            else node.children.unshift(paragraph(box.value));
            node.checked = null;
          }
          return undefined;
        case "table":
          node.align = undefined;   // no align attribute on the cells
          return undefined;
        case "heading":
        case "list":
          return undefined;
        default:
          if (KEPT.has(node.type)) return undefined;
          if (node.children) return node.children;
          return typeof node.value === "string" ? [text(node.value)] : [];
      }
    });
  };
}
