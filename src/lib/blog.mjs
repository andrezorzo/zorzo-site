// The blog's rounds as the pages read them (docs/lld.md, "Blog"): one per round folder, with its post in each
// language and its results files. The content sync has already refused any round that breaks a rule.

import { getCollection } from "astro:content";

const folderOf = (id) => id.split("/")[0];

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
  return [...byName.values()].sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
}

/** getStaticPaths for a locale's post pages: /blog/<round>/. */
export async function roundPaths(locale) {
  return (await rounds()).map((round) => ({ params: { round: round.name }, props: { round, locale } }));
}
