// The blog as the pages read it (docs/lld.md, "Blog"): the rounds, one per round folder, with its post in each
// language and its results files; and the corpus posts (zorzo-api F04-T09), one per pair, with its series and its
// figures. The content sync has already refused anything that breaks a rule.

import { getCollection } from "astro:content";
import { slugOf } from "./slug.mjs";
import { byText } from "./sort.mjs";

const folderOf = (id) => id.split("/")[0];

/** A series' slug, its page's folder (/blog/series/<slug>/), from its English name by the slug rule (slug.mjs). */
export const seriesSlug = slugOf;
const newestFirst = (a, b) => byText(b, a);

/**
 * Every round, newest first: { name, date, posts: { en, pt }, results }. Rounds sort by folder name, date then slug,
 * so two rounds of one date list in reverse slug order, not by when they were published.
 */
export async function rounds() {
  const [posts, results] = await Promise.all([getCollection("posts"), getCollection("results")]);
  const byName = new Map();
  for (const post of posts) {
    const name = folderOf(post.id);
    if (!byName.has(name)) byName.set(name, { name, date: post.data.date, posts: {}, results: [] });
    byName.get(name).posts[post.data.lang] = post;
  }
  for (const entry of results) byName.get(folderOf(entry.id))?.results.push(entry.data);
  return [...byName.values()].sort((a, b) => newestFirst(a.name, b.name));
}

/**
 * Every corpus post, newest `updated` first (the English file's): { slug, dates: { en, pt }, posts: { en, pt },
 * series }, `dates` each language's `updated`, where
 * `series` is null or { slug, name: { en, pt }, part, of, parts, prev, next }: `parts` the series' posts in order, prev
 * and next the neighbouring parts or null. Built from the collection on each call, so an edit under `astro dev` shows.
 */
export async function corpusPosts() {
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
}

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

let figuresFiles;   // folder → figures file data, from both collections; built once per build, on each call in dev

/** Every figures file's data, by its folder (a round's or a corpus post's): read once, not per page. */
async function figuresByFolder() {
  if (figuresFiles && !import.meta.env.DEV) return figuresFiles;
  // whole collections, not getEntry, which warns at build for every post without a file in one of the two
  const entries = (await Promise.all([getCollection("roundFigures"), getCollection("figures")])).flat();
  figuresFiles = new Map(entries.map((entry) => [folderOf(entry.id), entry.data]));
  return figuresFiles;
}

/**
 * What zorzo-site adds to a post (F05-T12) in the page's language, from its figures file, a corpus post's or, when
 * `slug` is a round, the round's: { subtitle?, cover?, figures }, `subtitle` the locale's text, `cover` { image, alt }
 * with the locale's alt, `figures` in page order ([] without a file), each { image, section, alt, caption } with
 * `image` one for both languages or { en, pt } (imageFor). An SVG's image is its file's absolute path, a raster's its
 * ImageMetadata (astro:assets).
 */
export async function figuresOf(slug, locale) {
  const { subtitle, cover, figures = [] } = (await figuresByFolder()).get(slug) ?? {};
  return { subtitle: subtitle?.[locale], cover: cover && { image: cover.image, alt: cover.alt[locale] }, figures };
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
