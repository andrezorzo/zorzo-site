// A link stays a link only when it is http or https to one of the domain's link_hosts or a subdomain of one
// (zorzo-api LLD "FAQ and career narrative on the site", the rule of rag_core's guard). Any other link keeps
// only its text in a section and refuses a post. A bare URL or email in the text stays text, as it always did:
// only a written link ([text](url), <url>, or a reference) is a link.

import { fileName, filterTree, modeOf } from "./allowlist.mjs";

/** http or https to a link host or a subdomain of one. */
export function allowedLink(href, linkHosts) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return false;   // relative, or not a URL
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return !!host && linkHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

export default function links({ linkHosts = [], sectionFiles } = {}) {
  const hosts = linkHosts.map((h) => h.toLowerCase());
  return (tree, file) => {
    const post = modeOf(file, sectionFiles) === "post";
    const source = String(file.value ?? "");
    const definitions = new Map();
    filterTree(tree, (node) => {
      if (node.type !== "definition") return undefined;
      if (!definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
      return [];
    });
    filterTree(tree, (node) => {
      if (node.type !== "link" && node.type !== "linkReference") return undefined;
      const start = node.position?.start.offset;
      // a GFM autolink literal (www.…, an email) starts with neither "[" nor "<": it is text
      if (node.type === "link" && start !== undefined && source[start] !== "[" && source[start] !== "<") return node.children;
      const url = node.type === "link" ? node.url : definitions.get(node.identifier);
      if (url !== undefined && allowedLink(url, hosts)) {
        Object.assign(node, { type: "link", url, title: null });   // in place: a reference becomes a plain link
        delete node.identifier; delete node.label; delete node.referenceType;
        return undefined;
      }
      if (post) throw new Error(`${fileName(file)}: a link must point to one of the domain's link_hosts (line ${node.position?.start.line ?? "?"})`);
      return node.children;
    });
  };
}
