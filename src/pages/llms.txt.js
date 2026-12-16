// /llms.txt (F05-T16; docs/lld.md, "Routes, one language per page", "Search and previews"): the site's map for AI
// answer engines in the llmstxt.org form, both languages in one file, each line in one: the summary, the home pages,
// the résumé, the profiles and the repositories, every post of each language (`- [title](url): description`, a
// series' parts together in order, lone posts after) and the series pages. Plain text: a bracket in a title is
// escaped, and every text is one line.
import { strings } from "../i18n/index.mjs";
import { feedPosts, seriesHead, seriesList } from "../lib/blog.mjs";
import { AUTHOR, pageUrl, PROFILES, SITE } from "../lib/site.mjs";

const LOCALES = Object.keys(strings);   // en, pt: the strings files' order
const RESUME = `${SITE}/andre-zorzo-resume.pdf`;
const REPOSITORIES = ["https://github.com/andrezorzo/zorzo-api", "https://github.com/andrezorzo/zorzo-site"];
const POSTS_HEADING = { en: "## Posts", pt: "## Posts em português" };

const oneLine = (text) => String(text).replace(/\s+/g, " ").trim();
const escaped = (title) => oneLine(title).replace(/[[\]]/g, (c) => `\\${c}`);
const entry = (title, url, description) => `- [${escaped(title)}](${url})${description ? `: ${oneLine(description)}` : ""}`;

/** A locale's posts as entries: each series' parts together, in part order, placed by its newest part; lone posts after. */
async function postLines(locale) {
  const posts = await feedPosts(locale);
  const bySeries = new Map();
  for (const post of posts.filter((p) => p.series)) bySeries.set(post.series.slug, [...(bySeries.get(post.series.slug) ?? []), post]);
  const inSeries = [...bySeries.values()].flatMap((parts) => parts.sort((a, b) => a.series.part - b.series.part));
  return [...inSeries, ...posts.filter((p) => !p.series)].map((post) => entry(post.title, post.url, post.description));
}

export async function GET() {
  const series = await seriesList();
  const lines = [
    `# ${AUTHOR}`,
    "",
    `> ${oneLine(strings.en.llms.summary)}`,
    "",
    "## About",
    "",
    ...LOCALES.map((locale) => entry(`${AUTHOR} (${strings[locale].name})`, pageUrl(locale, "/"), strings[locale].head.description)),
    entry(`${AUTHOR}: ${strings.en.hero.resume}`, RESUME),
    entry("LinkedIn", PROFILES.linkedin),
    entry("GitHub", PROFILES.github),
    ...REPOSITORIES.map((url) => entry(new URL(url).pathname.slice(1), url)),
  ];
  for (const locale of LOCALES) lines.push("", POSTS_HEADING[locale], "", ...(await postLines(locale)));
  lines.push("", "## Series", "");
  for (const locale of LOCALES) {
    for (const one of series) lines.push(entry(one.name[locale], pageUrl(locale, `/blog/series/${one.slug}/`), seriesHead(locale, one).description));
  }
  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
