// The site's origin: Astro's `site` (absolute hreflang alternates) and a corpus post's `source_url`.
export const SITE = "https://zorzo.dev.br";
// The site's author: the home page's name, the blog's bylines and page titles.
export const AUTHOR = "André de Castro Zorzo";
// The author's profiles: the home page's links and a blog post's byline (F05-T15).
export const PROFILES = {
  linkedin: "https://www.linkedin.com/in/andrezorzo",
  github: "https://github.com/andrezorzo",
};
// The feeds' title (F05-T16): each feed's own and the pages' feed link's.
export const FEED_TITLE = `${AUTHOR} · Blog`;

/**
 * The URL path of a page (its path in English, e.g. "/blog/") in a locale: English at the root, Portuguese under /pt/
 * (zorzo-api ADR 0021). Here, not in src/i18n, so a Node script can import it without the strings files.
 */
export const localePath = (locale, path) => (locale === "en" ? path : `/pt${path}`);

/** A page's absolute URL in a locale, from its English path ("/blog/"): its canonical, as every head and file names it. */
export const pageUrl = (locale, path) => `${SITE}${localePath(locale, path)}`;
