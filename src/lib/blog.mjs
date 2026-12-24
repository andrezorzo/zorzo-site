// The blog as the pages read it (docs/lld.md, "Blog"): the rounds, one per round folder, with its post in each
// language and its results files; and the corpus posts (zorzo-api F04-T09), one per pair, with its series and its
// figures. The content sync has already refused anything that breaks a rule.

import { getCollection } from "astro:content";
import { localePath, strings } from "../i18n/index.mjs";
import { CARD_EAGER } from "./figures.mjs";
import { defaultOgImage, ogImageOf } from "./og-image.mjs";
import { AUTHOR, pageUrl, SITE } from "./site.mjs";
import { slugOf } from "./slug.mjs";
import { byText } from "./sort.mjs";
import { postGraph } from "./structured-data.mjs";

const folderOf = (id) => id.split("/")[0];

/** `load` made once per build and kept (its promise); under `astro dev` made on each call, so an edit shows. */
function perBuild(load) {
  let kept;
  return () => {
    if (!kept || import.meta.env.DEV) kept = load();
    return kept;
  };
}

/** A series' slug, its page's folder (/blog/series/<slug>/), from its English name by the slug rule (slug.mjs). */
export const seriesSlug = slugOf;
const newestFirst = (a, b) => byText(b, a);

/**
 * Every round, newest first: { name, date, posts: { en, pt }, results }. Rounds sort by folder name, date then slug,
 * so two rounds of one date list in reverse slug order, not by when they were published.
 */
export const rounds = perBuild(async () => {
  const [posts, results] = await Promise.all([getCollection("posts"), getCollection("results")]);
  const byName = new Map();
  for (const post of posts) {
    const name = folderOf(post.id);
    if (!byName.has(name)) byName.set(name, { name, date: post.data.date, posts: {}, results: [] });
    byName.get(name).posts[post.data.lang] = post;
  }
  for (const entry of results) byName.get(folderOf(entry.id))?.results.push(entry.data);
  return [...byName.values()].sort((a, b) => newestFirst(a.name, b.name));
});

/**
 * Every corpus post, newest `updated` first (the English file's): { slug, dates: { en, pt }, posts: { en, pt },
 * series }, `dates` each language's `updated`, where
 * `series` is null or { slug, name: { en, pt }, part, of, parts, prev, next }: `parts` the series' posts in order, prev
 * and next the neighbouring parts or null. Built once per build (perBuild); the callers only read it.
 */
export const corpusPosts = perBuild(async () => {
  const bySlug = new Map();
  for (const post of await getCollection("corpusPosts")) {
    const slug = post.id.replace(/-(en|pt)$/, "");
    if (!bySlug.has(slug)) bySlug.set(slug, { slug, posts: {}, series: null });
    bySlug.get(slug).posts[post.data.lang] = post;
  }
  const all = [...bySlug.values()];
  const series = new Map();   // the English name → the parts, in order
  for (const post of all) {
    post.dates = { en: post.posts.en.data.updated, pt: post.posts.pt.data.updated };
    const name = post.posts.en.data.series;
    if (name !== undefined) series.set(name, [...(series.get(name) ?? []), post]);
  }
  for (const parts of series.values()) {
    parts.sort((a, b) => a.posts.en.data.part - b.posts.en.data.part);
    parts.forEach((post, i) => {
      const { en, pt } = post.posts;
      post.series = { slug: seriesSlug(en.data.series), name: { en: en.data.series, pt: pt.data.series }, part: en.data.part, of: parts.length, parts, prev: parts[i - 1] ?? null, next: parts[i + 1] ?? null };
    });
  }
  return all.sort((a, b) => newestFirst(a.dates.en, b.dates.en) || newestFirst(b.slug, a.slug));
});

/**
 * A locale's blog index corpus list: single posts and series, newest `updated` in that locale first (a series placed
 * by its newest part), each { date, posts: [post] }, a series' parts in order (its name is posts[0].series.name).
 */
export async function corpusList(locale) {
  const posts = [...(await corpusPosts())].sort((a, b) => newestFirst(a.dates[locale], b.dates[locale]) || newestFirst(b.slug, a.slug));
  const items = [], seen = new Set();
  for (const post of posts) {
    if (!post.series) items.push({ date: post.dates[locale], posts: [post] });
    else if (!seen.has(post.series.parts)) {
      seen.add(post.series.parts);
      items.push({ date: post.dates[locale], posts: post.series.parts });
    }
  }
  return items;
}

/** Every series, by its slug: [{ slug, name: { en, pt }, parts }], `parts` its posts in order. */
export async function seriesList() {
  const bySlug = new Map();
  for (const post of await corpusPosts()) {
    if (post.series && !bySlug.has(post.series.slug)) {
      const { slug, name, parts } = post.series;
      bySlug.set(slug, { slug, name, parts });
    }
  }
  return [...bySlug.values()];
}

/** getStaticPaths for a locale's series pages, /blog/series/<slug>/. */
export async function seriesPaths(locale) {
  return (await seriesList()).map((series) => ({ params: { series: series.slug }, props: { series, locale } }));
}

/** Every figures file's data, by its folder (a round's or a corpus post's): read once, not per page. */
const figuresByFolder = perBuild(async () => {
  // whole collections, not getEntry, which warns at build for every post without a file in one of the two
  const entries = (await Promise.all([getCollection("roundFigures"), getCollection("figures")])).flat();
  return new Map(entries.map((entry) => [folderOf(entry.id), entry.data]));
});

/** Every post's entry per locale, by its slug (a round's folder name or a corpus post's base): its title's source. */
const titlesBySlug = perBuild(async () => {
  const [all, posts] = await Promise.all([rounds(), corpusPosts()]);
  return new Map([...all.map((round) => [round.name, round.posts]), ...posts.map((post) => [post.slug, post.posts])]);
});

/** A post's subtitle in a locale, from its figures file, or undefined. */
const subtitleOf = async (slug, locale) => (await figuresByFolder()).get(slug)?.subtitle?.[locale];

/**
 * What zorzo-site adds to a post (F05-T12, F05-T16) in the page's language, from its figures file, a corpus post's
 * or, when `slug` is a round, the round's: { subtitle?, searchTitle?, keyword?, related, cover?, figures },
 * `subtitle`, `searchTitle` and `keyword` the locale's texts, `related` the related posts in the file's order, each
 * { slug, title } with its title in the locale ([] without any), `cover` { image, alt } with the locale's alt,
 * `figures` in page order ([] without a file), each { image, section, alt, caption } with `image` one for both
 * languages or { en, pt } (imageFor). An SVG's image is its file's absolute path, a raster's its ImageMetadata
 * (astro:assets).
 */
export async function figuresOf(slug, locale) {
  const { subtitle, searchTitle, keyword, related = [], cover, figures = [] } = (await figuresByFolder()).get(slug) ?? {};
  // the content sync refused a related post that names no post; one missing here (a rename under astro dev) is left out
  const titles = related.length ? await titlesBySlug() : new Map();
  return {
    subtitle: subtitle?.[locale],
    searchTitle: searchTitle?.[locale],
    keyword: keyword?.[locale],
    related: related.filter((other) => titles.has(other)).map((other) => ({ slug: other, title: titles.get(other)[locale].data.title })),
    cover: cover && { image: cover.image, alt: cover.alt[locale] },
    figures,
  };
}

/**
 * A post's head texts in a locale (docs/lld.md, "Blog", "Output"): its `<title>`, the figures file's search title or
 * "<title> · <author>", and its description, the subtitle or its title.
 */
export const postHead = (title, { searchTitle, subtitle }) => ({ title: searchTitle ?? `${title} · ${AUTHOR}`, description: subtitle ?? title });

/**
 * What a post page heads with and shows from its figures file (F05-T12, F05-T16), in a locale: figuresOf's parts,
 * `head` its head texts (postHead), `ogImage` its own cover or else the default social card, and `jsonLd` its graph
 * (postGraph, its image the og:image's absolute URL). `title` is the title its h1 shows; `dateModified`,
 * `datePublished` and `series` go to postGraph.
 */
export async function postPage(locale, { slug, title, dateModified, datePublished, series }) {
  const own = await figuresOf(slug, locale);
  const ogImage = (await ogImageOf(own.cover)) ?? (await defaultOgImage(locale));
  const head = postHead(title, own);
  const jsonLd = postGraph(locale, {
    slug, headline: title, description: head.description, image: new URL(ogImage.url, SITE).href, dateModified, datePublished, series,
  });
  return { ...own, head, ogImage, jsonLd };
}

/** A post's series line in a locale ("{series} · part {n} of {m}"), `name` the series' name or a placeholder to keep. */
export const seriesText = (locale, name, part, of) => strings[locale].blog.series.replace("{series}", name).replace("{n}", String(part)).replace("{m}", String(of));

/**
 * What a post's card shows (F05-T29, docs/lld.md, "Blog", "Output") in a locale, for a corpus post or a round:
 * { href, title, date: { datetime, text }, summary?, series?, cover?: { image } }. `summary` is the subtitle, `date`
 * the hero's text ("Updated {date}" for a corpus post, the bare date for a round), `series` a corpus post's series
 * line (seriesText) and `cover` its own cover (the card's alt text is empty, so the cover's is left out).
 */
export async function cardOf(locale, post) {
  const isRound = post.name !== undefined;
  const slug = isRound ? post.name : post.slug;
  const entry = post.posts[locale];
  const day = isRound ? post.date : post.dates[locale];
  const { subtitle, cover } = (await figuresByFolder()).get(slug) ?? {};
  return {
    href: localePath(locale, `/blog/${slug}/`),
    title: entry.data.title,
    date: { datetime: day, text: isRound ? day : strings[locale].blog.updated.replace("{date}", day) },
    summary: subtitle?.[locale],
    series: post.series ? seriesText(locale, post.series.name[locale], post.series.part, post.series.of) : undefined,
    cover: cover && { image: cover.image },
  };
}

/** The cards of posts in page order (cardOf's), each with `eager`: whether its image loads at once, the first CARD_EAGER. */
export async function cardList(locale, posts) {
  return (await Promise.all(posts.map((post) => cardOf(locale, post)))).map((card, i) => ({ ...card, eager: i < CARD_EAGER }));
}

/**
 * The blog index's cards in a locale (F05-T29): `posts` the corpus list as blocks, in order, a series one block of its
 * cards ({ series: { slug, name }, cards }), consecutive posts outside one sharing a block ({ cards }); `rounds` the
 * rounds' cards, newest first. `eager` counts the cards in page order across both.
 */
export async function indexCards(locale) {
  const [all, items] = await Promise.all([rounds(), corpusList(locale)]);
  const groups = [];
  for (const { posts } of items) {
    const series = posts[0].series;
    if (series) groups.push({ series: { slug: series.slug, name: series.name[locale] }, posts });
    else if (groups.length && !groups[groups.length - 1].series) groups[groups.length - 1].posts.push(...posts);
    else groups.push({ posts: [...posts] });
  }
  const cards = await cardList(locale, [...groups.flatMap((group) => group.posts), ...all]);
  let next = 0;
  const posts = groups.map(({ series, posts }) => ({ series, cards: cards.slice(next, (next += posts.length)) }));
  return { posts, rounds: cards.slice(next) };
}

/**
 * A series page's head texts in a locale: its entry in `blog.seriesHead`, or for a series with none (a new series
 * in the corpus) "<name> · Blog · <author>" and `blog.seriesFallback`, so a new series builds.
 */
export function seriesHead(locale, series) {
  const t = strings[locale].blog, name = series.name[locale];
  return t.seriesHead?.[series.slug] ?? { title: `${name} · Blog · ${AUTHOR}`, description: t.seriesFallback.replace("{series}", name).replace("{n}", String(series.parts.length)) };
}

/**
 * Every post of a locale, the rounds and the corpus posts, newest first by its date (`updated`, or the round's date,
 * at 00:00 UTC): [{ slug, title, url, date, description, series }], `url` absolute, `description` its summary (the
 * subtitle) or its title, `series` null or { slug, name, part } in the locale. Read by the feeds and llms.txt.
 */
export async function feedPosts(locale) {
  const [all, posts] = await Promise.all([rounds(), corpusPosts()]);
  const entries = [
    ...all.map((round) => ({ slug: round.name, title: round.posts[locale].data.title, day: round.date, series: null })),
    ...posts.map((post) => ({
      slug: post.slug, title: post.posts[locale].data.title, day: post.dates[locale],
      series: post.series && { slug: post.series.slug, name: post.series.name[locale], part: post.series.part },
    })),
  ];
  const items = await Promise.all(entries.map(async ({ slug, title, day, series }) => ({
    slug, title, series,
    url: pageUrl(locale, `/blog/${slug}/`),
    date: new Date(`${day}T00:00:00Z`),
    description: (await subtitleOf(slug, locale)) ?? title,
  })));
  return items.sort((a, b) => b.date - a.date || byText(a.slug, b.slug));
}

/** An image of a figures file in a language: the file itself, or its `locale` file when it has one per language. */
export const imageFor = (image, locale) => (image && typeof image === "object" && "en" in image && "pt" in image ? image[locale] : image);

/**
 * getStaticPaths for a locale's blog pages, /blog/<slug>/: the rounds and the corpus posts. Their slugs never
 * clash: the content sync refuses a corpus post named like a round folder.
 */
export async function blogPaths(locale) {
  const [all, posts] = await Promise.all([rounds(), corpusPosts()]);
  return [
    ...all.map((round) => ({ params: { slug: round.name }, props: { round, locale } })),
    ...posts.map((post) => ({ params: { slug: post.slug }, props: { post, locale } })),
  ];
}
