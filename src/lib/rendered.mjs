// A Markdown entry's HTML as the pages write it (a round's post, a corpus post, a corpus section): the ids the
// Markdown pipeline gives headings dropped, so none clashes with the page's own ids (#faq, #narrative).

const HEADING_ID = /(<h[1-6]\b[^>]*?)\s+id="[^"]*"/g;

/** The entry's rendered HTML without heading ids; an entry the content sync didn't render stops the build. */
export function renderedHtml(entry, name = `${entry?.id}.md`) {
  if (!entry?.rendered) throw new Error(`${name}: not rendered`);
  return entry.rendered.html.replace(HEADING_ID, "$1");
}
