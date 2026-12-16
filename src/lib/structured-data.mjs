// Each indexed page's structured data (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"):
// one JSON-LD graph per page, {"@context": "https://schema.org", "@graph": [...]}, every URL absolute on SITE and a
// page's own node's url its canonical. The person is one entity across both languages, written in full on the home
// pages and referenced elsewhere by its @id.

import { localePath, strings } from "../i18n/index.mjs";
import { seriesHead } from "./blog.mjs";
import { AUTHOR, PROFILES, SITE } from "./site.mjs";

const CONTEXT = "https://schema.org";
const HOME = `${SITE}/`;
export const PERSON_ID = `${SITE}/#person`;
const WEBSITE_ID = `${SITE}/#website`;
const HOST = new URL(SITE).host;
const ALTERNATE_NAME = "André Zorzo";

/** A page's absolute URL in a locale, from its English path ("/blog/"). */
export const pageUrl = (locale, path) => `${SITE}${localePath(locale, path)}`;
/** The language a page declares: en / pt-BR. */
const languageOf = (locale) => strings[locale].lang;

/** The person, by reference: its @id with its name and URL. */
export const person = () => ({ "@type": "Person", "@id": PERSON_ID, name: AUTHOR, url: HOME });

/** The graph of a home page: the WebSite and the ProfilePage whose main entity is the person, in full. */
export function homeGraph(locale, { photo }) {
  const t = strings[locale].head;
  return [
    { "@type": "WebSite", "@id": WEBSITE_ID, name: AUTHOR, alternateName: HOST, url: HOME, inLanguage: [strings.en.lang, strings.pt.lang] },
    {
      "@type": "ProfilePage",
      url: pageUrl(locale, "/"),
      inLanguage: languageOf(locale),
      mainEntity: {
        ...person(),
        alternateName: ALTERNATE_NAME,
        image: new URL(photo, SITE).href,
        jobTitle: t.jobTitle,
        description: t.description,
        knowsAbout: t.knowsAbout,
        sameAs: Object.values(PROFILES),
      },
    },
  ];
}

/**
 * A BreadcrumbList from the home page and the blog index down `trail`, [{ name, path }] (English paths), the last
 * the page itself.
 */
export function breadcrumbs(locale, trail) {
  const crumbs = strings[locale].blog.crumbs;
  const all = [{ name: crumbs.home, path: "/" }, { name: crumbs.blog, path: "/blog/" }, ...trail];
  return {
    "@type": "BreadcrumbList",
    itemListElement: all.map(({ name, path }, i) => ({ "@type": "ListItem", position: i + 1, name, item: pageUrl(locale, path) })),
  };
}

/** The graph of the blog index: the Blog, its name and description the page's head texts. */
export function blogGraph(locale) {
  const { title: name, description } = strings[locale].blog.head;
  return [
    { "@type": "Blog", url: pageUrl(locale, "/blog/"), name, description, inLanguage: languageOf(locale), author: person() },
    breadcrumbs(locale, []),
  ];
}

/** The graph of a series page: the series with its parts in order, its description the page's (seriesHead). */
export function seriesGraph(locale, series) {
  const path = `/blog/series/${series.slug}/`, name = series.name[locale];
  const { description } = seriesHead(locale, series);
  return [
    {
      "@type": "CreativeWorkSeries",
      url: pageUrl(locale, path),
      name,
      description,
      inLanguage: languageOf(locale),
      author: person(),
      hasPart: series.parts.map((post) => ({ "@type": "BlogPosting", url: pageUrl(locale, `/blog/${post.slug}/`), headline: post.posts[locale].data.title })),
    },
    breadcrumbs(locale, [{ name, path }]),
  ];
}

/**
 * The graph of a post: its BlogPosting and its breadcrumbs. `headline` is the title its h1 shows, `image` its og:image
 * URL, `dateModified` its `updated` (or a round's date), `datePublished` a round's date only (a corpus post's only
 * date is `updated`), `series` its series ({ slug, name }) or null.
 */
export function postGraph(locale, { slug, headline, description, image, dateModified, datePublished, series }) {
  const path = `/blog/${slug}/`, url = pageUrl(locale, path);
  const seriesPath = series && `/blog/series/${series.slug}/`;
  return [
    {
      "@type": "BlogPosting",
      url,
      mainEntityOfPage: url,
      headline,
      description,
      image,
      inLanguage: languageOf(locale),
      dateModified,
      ...(datePublished && { datePublished }),
      author: person(),
      isPartOf: series
        ? { "@type": "CreativeWorkSeries", name: series.name[locale], url: pageUrl(locale, seriesPath) }
        : { "@type": "Blog", url: pageUrl(locale, "/blog/") },
    },
    breadcrumbs(locale, [...(series ? [{ name: series.name[locale], path: seriesPath }] : []), { name: headline, path }]),
  ];
}

/**
 * A graph as the text of a `<script type="application/ld+json">`: every `<` written as the escape \u003c, and U+2028 /
 * U+2029 escaped, so no text in it can end the element or break a reader.
 */
export function jsonLdText(graph) {
  return JSON.stringify({ "@context": CONTEXT, "@graph": graph })
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
