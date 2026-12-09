// The blog as the pages read it (docs/lld.md, "Blog"): the rounds, one per round folder, with its post in each
// language and its results files; and the corpus posts (zorzo-api F04-T09), one per pair, with its series and its
// figures. The content sync has already refused anything that breaks a rule.

import { getCollection, getEntry } from "astro:content";

const folderOf = (id) => id.split("/")[0];
const newestFirst = (a, b) => (a < b ? 1 : a > b ? -1 : 0);

/** Every round, newest first: { name, date, posts: { en, pt }, results }. */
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
 * Every corpus post, newest `updated` first (the English file's): { slug, date, posts: { en, pt }, series }, where
 * `series` is null or { name: { en, pt }, part, of, prev, next }, prev and next being null or the neighbouring part's
 * { slug, title: { en, pt } }.
 */
export async function corpusPosts() {
  const bySlug = new Map();
  for (const post of await getCollection("corpusPosts")) {
    const slug = post.id.replace(/-(en|pt)$/, "");
    if (!bySlug.has(slug)) bySlug.set(slug, { slug, posts: {} });
    bySlug.get(slug).posts[post.data.lang] = post;
  }
  const all = [...bySlug.values()];
  for (const post of all) {
    const { en, pt } = post.posts;
    post.date = en.data.updated;
    post.series = null;
    if (en.data.series === undefined) continue;
    const parts = all.filter((p) => p.posts.en.data.series === en.data.series).sort((a, b) => a.posts.en.data.part - b.posts.en.data.part);
    const i = parts.indexOf(post);
    const link = (p) => (p ? { slug: p.slug, title: { en: p.posts.en.data.title, pt: p.posts.pt.data.title } } : null);
    post.series = {
      name: { en: en.data.series, pt: pt.data.series },
      part: en.data.part,
      of: parts.length,
      prev: link(parts[i - 1]),
      next: link(parts[i + 1]),
    };
  }
  return all.sort((a, b) => newestFirst(a.date, b.date) || newestFirst(b.slug, a.slug));
}

/**
 * The blog index's corpus list: single posts and series (newest first, a series placed by its newest part), each
 * { date, posts: [post] } with a series' parts in order and its `series` set.
 */
export async function corpusList() {
  const posts = await corpusPosts(), items = [], seen = new Set();
  for (const post of posts) {
    if (!post.series) items.push({ date: post.date, series: null, posts: [post] });
    else if (!seen.has(post.series.name.en)) {
      seen.add(post.series.name.en);
      const parts = posts.filter((p) => p.series?.name.en === post.series.name.en).sort((a, b) => a.series.part - b.series.part);
      items.push({ date: post.date, series: post.series.name, posts: parts });
    }
  }
  return items;
}

/** A corpus post's figures, in page order: [{ image, section: { en, pt }, alt: { en, pt }, caption? }]. */
export async function figuresOf(slug) {
  return (await getEntry("figures", `${slug}/figures.yaml`))?.data.figures ?? [];
}

/** getStaticPaths for a locale's blog pages, /blog/<slug>/: the rounds and the corpus posts, whose slugs never clash. */
export async function blogPaths(locale) {
  const [all, posts] = await Promise.all([rounds(), corpusPosts()]);
  const paths = [
    ...all.map((round) => ({ params: { slug: round.name }, props: { round, locale } })),
    ...posts.map((post) => ({ params: { slug: post.slug }, props: { post, locale } })),
  ];
  const slugs = paths.map((p) => p.params.slug);
  const clash = slugs.find((slug, i) => slugs.indexOf(slug) !== i);
  if (clash) throw new Error(`blog: a corpus post and a round are both named ${clash}`);
  return paths;
}
