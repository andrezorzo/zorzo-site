// The English feed, /rss.xml (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"): RSS 2.0,
// one item per post of the language, newest first, each its page as link and guid, its date, its summary (or its
// title) and its series as category; no full text, the page is the reading place. `feed(locale)` serves /pt/rss.xml.
import rss from "@astrojs/rss";
import { localePath, strings } from "../i18n/index.mjs";
import { feedPosts } from "../lib/blog.mjs";
import { AUTHOR, SITE } from "../lib/site.mjs";

const ATOM = "http://www.w3.org/2005/Atom";

/** The GET endpoint of a locale's feed. */
export const feed = (locale) => async () => {
  const self = `${SITE}${localePath(locale, "/rss.xml")}`;
  const posts = await feedPosts(locale);
  return rss({
    title: `${AUTHOR} · Blog`,
    description: strings[locale].blog.head.description,
    site: `${SITE}${localePath(locale, "/blog/")}`,
    xmlns: { atom: ATOM },
    customData: `<language>${strings[locale].lang}</language><atom:link href="${self}" rel="self" type="application/rss+xml"/>`,
    items: posts.map((post) => ({
      title: post.title,
      link: post.url,
      pubDate: post.date,
      description: post.description,
      ...(post.series && { categories: [post.series.name] }),
    })),
  });
};

export const GET = feed("en");
