// The site's content (docs/lld.md, "Blog" and "Corpus sections"): the eval rounds' posts and results files, the
// FAQ and career narrative from zorzo-api's domain folder, the corpus posts (zorzo-api F04-T09) and their figures.
// A file that breaks a rule fails the content sync, and so the build, with an error naming it.

import { extractFrontmatter } from "@astrojs/markdown-remark";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isMap, isScalar, parseDocument } from "yaml";
import { localePath, otherLocale } from "./i18n/index.mjs";
import { seriesSlug } from "./lib/blog.mjs";
import { HUB_SERIES } from "./scripts/hub-series.js";
import { SITE } from "./lib/site.mjs";
import { corpusPostFiles, domainDir, SECTION_NAMES } from "./lib/zorzo-api.mjs";

const LANGS = ["en", "pt"] as const;
const STAGES = ["route", "answer", "judge"] as const;
const ROUND_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POST_FILE = /^post-(en|pt)\.md$/;
const MAX_RUN_DAYS_AFTER = 1;   // a run's UTC date may be a day past the owner's local post date (UTC-3)
const DAY_MS = 86_400_000;

/** The rounds folder: src/content/rounds, or SITE_ROUNDS (the tests build fixture rounds). */
const roundsDir = path.resolve(process.env.SITE_ROUNDS || "src/content/rounds");
/** The figures folder, one folder per corpus post: src/content/figures, or SITE_FIGURES (the tests). */
const figuresDir = path.resolve(process.env.SITE_FIGURES || "src/content/figures");

/** A real calendar date written YYYY-MM-DD. */
function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** "<round folder>/<file>", the way an error names a round's file. */
const roundFile = (filePath: string) => path.relative(roundsDir, path.resolve(filePath));
const roundOf = (filePath: string) => path.basename(path.dirname(path.resolve(filePath)));

const text = z.string().refine((s) => s.trim() !== "", "must be a non-empty text");
const count = z.number().int().nonnegative();
const isoDate = z.string().refine(isDate, "must be a YYYY-MM-DD date");

// A post's front matter: exactly these keys. Its date and lang are checked against the folder and the file name
// when the entry is read (checkPost below), since a schema sees only the data.
const postSchema = z.strictObject({
  title: text.transform((s) => s.trim()),
  // YAML reads an unquoted date as a Date: checkPost puts the date as written in its place
  date: z.union([z.date(), z.string()]),
  lang: z.enum(LANGS),
  reviewed_by_owner: z.literal(true),
});

// A results file, written by zorzo-api's stage-candidate eval (docs/lld.md, "Blog"): field for field, no question
// or answer text.
const probeCall = z.strictObject({
  call: text, lang: z.enum(LANGS), answered: z.boolean(), valid: z.boolean(),
  tokens_out: count.nullable(), seconds: z.number().nullable(),
});
const metric = z.strictObject({
  name: text, lang: z.enum(LANGS), value: z.number().nullable(), target: z.number().nullable(),
  passed: z.boolean().nullable(), n: count,
});
const failures = z.strictObject({ rate_limited: count, timeout: count, empty: count, schema_miss: count, other: count });
const resultsSchema = z.strictObject({
  round: isoDate,
  stage: z.enum(STAGES),
  candidate: text,
  commit: text,
  eval_set: z.string().regex(/^[a-z0-9_-]+@[0-9a-f]{12}$/, "must be <domain>@<12 hex>"),
  corpus_version: count,
  model_config_version: z.string().regex(/^[0-9a-f]{64}$/, "must be a 64-hex sha256"),
  probe: z.strictObject({ passed: z.boolean(), calls: z.array(probeCall) }),
  metrics: z.array(metric),
  calls: z.strictObject({ requests: count, successes: count, p50_ms: count.nullable(), p95_ms: count.nullable(), failures }),
  failed_to_measure: count,
}).superRefine((r, ctx) => {
  if (!r.probe.passed && r.metrics.length) ctx.addIssue({ code: "custom", message: "a failed probe has no metrics", path: ["metrics"] });
  if (r.metrics.some((m) => (m.target === null) !== (m.passed === null))) {
    ctx.addIssue({ code: "custom", message: "a metric has a target and a verdict, or neither", path: ["metrics"] });
  }
  const keys = r.metrics.map((m) => `${m.name}\u0000${m.lang}`);
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "a metric is repeated for one language", path: ["metrics"] });
});

type Loader = ReturnType<typeof glob>;
type LoadContext = Parameters<Loader["load"]>[0];

/**
 * The glob loader, with `check` run on every entry it reads (with its file path, which a schema doesn't see, and
 * its data as written, before the schema's transforms; what it returns, if anything, replaces the entry's data)
 * and `after` once all are in the store: what fails there fails the sync like a schema error.
 */
function checked(inner: Loader, check: (filePath: string, data: any, raw: any) => any, after?: (ctx: LoadContext) => void): Loader {
  return {
    ...inner,
    load: async (ctx) => {
      await inner.load({
        ...ctx,
        parseData: async (entry) => {
          const data = await ctx.parseData(entry);
          return check(entry.filePath ?? "", data, entry.data) ?? data;
        },
      });
      after?.(ctx);
    },
  };
}

function checkRoundName(filePath: string) {
  const name = roundOf(filePath), match = ROUND_NAME.exec(name);
  if (!match || !isDate(match[1])) throw new Error(`${name}: a round folder is named <YYYY-MM-DD>-<slug>, with a real date`);
  return match[1];
}

/**
 * The post's `date` as written, quotes stripped: the front matter is YAML (`---`), read with Astro's extractor and
 * YAML options, and `date` is its own plain or quoted scalar (no alias, no key from a `<<` merge). YAML would read
 * an unquoted timestamp or an impossible date (2026-11-34) as a Date, so the written text is what's checked.
 */
/** A Markdown file read once per build: its text, its front matter (as Astro extracts it) and its body. */
const files = new Map<string, { source: string; front: string | undefined; start: number; body: string }>();
function fileOf(filePath: string) {
  let read = files.get(filePath);
  if (!read) {
    const source = readFileSync(filePath, "utf8");
    const front = extractFrontmatter(source);
    const start = front === undefined ? -1 : source.indexOf(front);
    const body = source.replace(/^\uFEFF?\s*---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    read = { source, front, start, body };
    files.set(filePath, read);
  }
  return read;
}

function writtenDate(filePath: string, file: string, key = "date") {
  const { source, front, start } = fileOf(filePath);
  if (start < 3 || source.slice(start - 3, start) !== "---") throw new Error(`${file}: the front matter must be YAML, between --- lines`);
  const contents = parseDocument(front!, { customTags: ["timestamp"], merge: true, schema: "core" }).contents;
  const pair = isMap(contents) ? contents.items.find((p) => isScalar(p.key) && p.key.value === key) : undefined;
  const node = pair?.value;
  if (!isScalar(node) || !node.range) throw new Error(`${file}: ${key} must be written as YYYY-MM-DD, as its own value`);
  if (node.type === "QUOTE_DOUBLE" || node.type === "QUOTE_SINGLE") return String(node.value);
  if (node.type === "PLAIN") return front!.slice(node.range[0], node.range[1]);
  throw new Error(`${file}: ${key} must be written as YYYY-MM-DD, as its own value`);
}

function checkPost(filePath: string, data: z.infer<typeof postSchema>) {
  const date = checkRoundName(filePath), file = roundFile(filePath);
  const lang = POST_FILE.exec(path.basename(filePath))?.[1];
  if (data.lang !== lang) throw new Error(`${file}: lang must be the file's language (${lang})`);
  const written = writtenDate(filePath, file);
  if (!isDate(written)) throw new Error(`${file}: date must be a real date written YYYY-MM-DD`);
  if (written !== date) throw new Error(`${file}: date must be the folder's date (${date})`);
  return { ...data, date: written };
}

function checkResults(filePath: string, data: z.infer<typeof resultsSchema>) {
  const date = checkRoundName(filePath);
  // `round` is the UTC date of the file's run; a round's runs may span earlier days, and the folder's date is the
  // owner's local date, so a run late in his evening carries the next UTC day.
  if (data.round > addDays(date, MAX_RUN_DAYS_AFTER)) {
    throw new Error(`${roundFile(filePath)}: round must be a date at most ${MAX_RUN_DAYS_AFTER} day after the folder's date (${date})`);
  }
}

/** Each round folder as a whole: a real name, both posts, at least one results file, one file per stage and candidate. */
function checkRounds(ctx: LoadContext) {
  const folders = existsSync(roundsDir) ? readdirSync(roundsDir, { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
  const results = [...ctx.store.values()];
  for (const { name } of folders) {
    checkRoundName(path.join(roundsDir, name, "_"));
    const files = readdirSync(path.join(roundsDir, name));
    for (const lang of LANGS) if (!files.includes(`post-${lang}.md`)) throw new Error(`${name}: the round has no post-${lang}.md`);
    const mine = results.filter((e) => e.filePath && roundOf(e.filePath) === name);
    if (!mine.length) throw new Error(`${name}: the round has no results file`);
    const keys = mine.map((e) => `${(e.data as any).stage}\u0000${(e.data as any).candidate}`);
    if (new Set(keys).size !== keys.length) throw new Error(`${name}: two results files have the same stage and candidate`);
  }
}

const idOf = ({ entry }: { entry: string }) => entry.replace(/\.(md|json)$/, "");

const posts = defineCollection({
  loader: checked(glob({ pattern: "*/post-{en,pt}.md", base: roundsDir, generateId: idOf }), checkPost),
  schema: postSchema,
});

const results = defineCollection({
  loader: checked(glob({ pattern: "*/*.json", base: roundsDir, generateId: idOf }), checkResults, checkRounds),
  schema: resultsSchema,
});

// The FAQ and the narrative: the ingest gate is the authority on their front matter, so only the review flag and
// the language are checked here (zorzo-api LLD "FAQ and career narrative on the site").
const SECTION_FILE = new RegExp(`(?:${SECTION_NAMES.join("|")})-(en|pt)\\.md$`);
const sections = defineCollection({
  loader: checked(
    glob({ pattern: `corpus/{${SECTION_NAMES.join(",")}}-{en,pt}.md`, base: domainDir(), generateId: idOf }),
    (filePath, data) => {
      const lang = SECTION_FILE.exec(filePath)?.[1];
      if (data.lang !== lang) throw new Error(`${path.basename(filePath)}: lang must be the file's language (${lang})`);
    },
    (ctx) => {
      for (const name of SECTION_NAMES) {
        for (const lang of LANGS) {
          if (!ctx.store.get(`corpus/${name}-${lang}`)) throw new Error(`${name}-${lang}.md: the file is missing from ${path.join(domainDir(), "corpus")}`);
        }
      }
    },
  ),
  schema: z.looseObject({ reviewed_by_owner: z.literal(true), lang: z.enum(LANGS) }),
});

// The corpus posts: zorzo-api's corpus files of kind `post` (corpusPostFiles), each a blog page in its language. The
// ingest gate stays the authority on their front matter; what the blog needs is checked here (zorzo-api LLD
// "Published data", "Corpus posts on the blog"; docs/lld.md, "Blog"), and the ingest's other keys pass.
const CORPUS_POST = /^(.+)-(en|pt)\.md$/;
const SERIES_FOLDER = "series";   // /blog/series/<slug>/ holds the series pages
const pageUrl = (base: string, lang: string) => `${SITE}${localePath(lang, `/blog/${base}/`)}`;
/** The id of a corpus post's other language: notes-en ↔ notes-pt. */
const twinId = (id: string) => id.replace(/-(en|pt)$/, (_, lang) => `-${otherLocale(lang)}`);

/**
 * The text of each heading of a Markdown body down to `maxDepth` (1: the `#` headings, a corpus post's sections),
 * outside code fences, as the page shows it: inline code, emphasis and link markup dropped. A figure names its
 * section by this text, and the page takes a post's sections in this order.
 */
function headingsOf(body: string, maxDepth = 1) {
  const headings: string[] = [];
  let fence: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker && (fence === null || (marker[0] === fence[0] && marker.length >= fence.length))) {
      fence = fence === null ? marker : null;
      continue;
    }
    if (fence !== null) continue;
    const heading = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (heading && heading[1].length <= maxDepth) headings.push(plainHeading(heading[2]));
  }
  return headings;
}

/** A heading's Markdown as text: link and image markup, code spans and emphasis markers dropped, the words kept. */
const plainHeading = (text: string) => text
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/`([^`]*)`/g, "$1")
  .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
  .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, "$1")
  .replace(/(^|[^\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "$1$2")
  .trim();

const corpusPostSchema = z.looseObject({
  doc_key: text,
  title: text.transform((s) => s.trim()),
  kind: z.literal("post"),
  lang: z.enum(LANGS),
  reviewed_by_owner: z.literal(true),
  // YAML reads an unquoted date as a Date: checkCorpusPost puts the date as written in its place
  updated: z.union([z.date(), z.string()]),
  source_url: z.string(),
  series: text.transform((s) => s.trim()).optional(),
  part: z.number().int().min(1).optional(),
}).superRefine((d, ctx) => {
  if ((d.series === undefined) !== (d.part === undefined)) {
    ctx.addIssue({ code: "custom", message: "series and part go together: both or neither", path: [d.series === undefined ? "series" : "part"] });
  }
});

function checkCorpusPost(filePath: string, data: z.infer<typeof corpusPostSchema>) {
  const file = path.basename(filePath);
  const [, base, lang] = CORPUS_POST.exec(file)!;
  if (data.lang !== lang) throw new Error(`${file}: lang must be the file's language (${lang})`);
  if (data.doc_key !== `${base}-${lang}`) throw new Error(`${file}: doc_key must be the file's name (${base}-${lang})`);
  const updated = writtenDate(filePath, file, "updated");
  if (!isDate(updated)) throw new Error(`${file}: updated must be a real date written YYYY-MM-DD`);
  if (data.source_url !== pageUrl(base, lang)) throw new Error(`${file}: source_url must be the post's page, ${pageUrl(base, lang)}`);
  const { body } = fileOf(filePath);
  if (headingsOf(body, 6).includes(data.title)) throw new Error(`${file}: a heading repeats the title; the page writes the title, and the post's sections start at #`);
  // the page writes each figure after the section of this heading, the i-th `#` being the i-th <h2>
  return { ...data, updated, sections: headingsOf(body) };
}

/** The posts as a whole: each with its twin, no base named like a round, and the series rules. */
function checkCorpusPosts(ctx: LoadContext) {
  const all = new Map([...ctx.store.values()].map((e) => [e.id, e.data as any]));
  const rounds = existsSync(roundsDir) ? readdirSync(roundsDir) : [];
  for (const [id, data] of all) {
    const base = CORPUS_POST.exec(`${id}.md`)![1], twin = all.get(twinId(id));
    if (!twin) throw new Error(`${id}.md: a corpus post needs its other language, ${twinId(id)}.md, also of kind post`);
    if (rounds.includes(base)) throw new Error(`${id}.md and the round ${path.join(roundsDir, base)}: a corpus post can't take a round's name`);
    if (base === SERIES_FOLDER) throw new Error(`${id}.md: a corpus post can't be named ${SERIES_FOLDER}, the folder of the series pages (/blog/${SERIES_FOLDER}/)`);
    if (twin.part !== data.part) throw new Error(`${id}.md: part must be the same as ${twinId(id)}.md's`);
  }
  // a series' page is /blog/series/<slug>/, the slug from its English name: two names can't make one slug
  const bySlug = new Map<string, [string, string][]>();   // slug → [file, English name]
  for (const [id, data] of all) {
    if (data.lang !== "en" || data.series === undefined) continue;
    const slug = seriesSlug(data.series);
    if (slug === "") throw new Error(`${id}.md: the series "${data.series}" makes no slug; its English name needs a letter or a digit (a-z, 0-9)`);
    bySlug.set(slug, [...(bySlug.get(slug) ?? []), [`${id}.md`, data.series]]);
  }
  for (const [slug, members] of bySlug) {
    const names = new Set(members.map(([, name]) => name));
    if (names.size > 1) {
      throw new Error(`${members.map(([file]) => file).sort().join(", ")}: the series ${[...names].map((n) => `"${n}"`).join(" and ")} make one slug, ${slug}`);
    }
  }
  // the brain's built and evaluated hubs open these series' pages: a renamed series would leave their cards at a 404
  // (a corpus with no post builds as an empty blog, the hub links left out)
  for (const [hub, slug] of all.size ? Object.entries(HUB_SERIES) : []) {
    if (!bySlug.has(slug)) throw new Error(`the brain hub series ${slug} (the ${hub} hub's card, src/scripts/hub-series.js) is not among the corpus's series`);
  }
  for (const lang of LANGS) {
    const series = new Map<string, [string, any][]>();
    for (const [id, data] of all) {
      if (data.lang === lang && data.series !== undefined) series.set(data.series, [...(series.get(data.series) ?? []), [id, data]]);
    }
    for (const [name, members] of series) {
      const sorted = members.sort((a, b) => a[1].part - b[1].part);
      sorted.forEach(([id, data], i) => {
        if (data.part !== i + 1) throw new Error(`${id}.md: the parts of the series "${name}" must be 1 to ${sorted.length}, each once (part ${data.part})`);
      });
      const twinNames = new Set(sorted.map(([id]) => all.get(twinId(id))?.series));
      if (twinNames.size !== 1) {
        throw new Error(`${sorted.map(([id]) => `${id}.md`).join(", ")}: the twins of one series must share one series name in ${otherLocale(lang)}`);
      }
    }
  }
}

const corpusPosts = defineCollection({
  loader: checked(glob({ pattern: corpusPostFiles(), base: path.join(domainDir(), "corpus"), generateId: idOf }), checkCorpusPost, checkCorpusPosts),
  schema: corpusPostSchema,
});

// A corpus post's figures: src/content/figures/<base>/figures.yaml, its images beside it, read by Astro's image
// pipeline (astro:assets). Each figure closes the section it names in each language (docs/lld.md, "Blog").
const perLang = z.strictObject({ en: text, pt: text });

/** Each figures file against the corpus posts: its folder names a post, and each section is a heading of it. */
function checkFigures(ctx: LoadContext) {
  const corpus = path.join(domainDir(), "corpus");
  const posts = new Set(corpusPostFiles());
  for (const entry of ctx.store.values()) {
    const file = entry.id, base = path.dirname(entry.id);
    for (const lang of LANGS) {
      if (!posts.has(`${base}-${lang}.md`)) throw new Error(`${file}: the folder names no corpus post (${base}-${lang}.md)`);
      const headings = headingsOf(fileOf(path.join(corpus, `${base}-${lang}.md`)).body);
      (entry.data as any).figures.forEach((figure: any, i: number) => {
        if (!headings.includes(figure.section[lang])) {
          throw new Error(`${file}: figure ${i + 1}'s section "${figure.section[lang]}" is no top-level heading of ${base}-${lang}.md`);
        }
      });
    }
  }
}

const IMAGE_FILE = /\.(png|jpe?g|webp|avif|svg)$/i;

/**
 * Each figure's image, as written in the file, is a file of an image type beside it: `astro sync` leaves image()
 * paths to the build without opening them, so a missing file would otherwise pass the sync.
 */
function checkFigureImages(filePath: string, _data: unknown, raw: any) {
  const file = path.relative(figuresDir, filePath);
  raw.figures.forEach((figure: any, i: number) => {
    const written = String(figure.image);
    const where = path.resolve(path.dirname(filePath), written);
    if (written.includes("://") || !IMAGE_FILE.test(written) || !existsSync(where)) {
      throw new Error(`${file}: figure ${i + 1}'s image ${written} is no PNG, JPEG, WebP, AVIF or SVG file beside it`);
    }
  });
}

const figures = defineCollection({
  loader: checked(glob({ pattern: "*/figures.yaml", base: figuresDir, generateId: ({ entry }) => entry }), checkFigureImages, checkFigures),
  schema: ({ image }) => z.strictObject({
    figures: z.array(z.strictObject({ image: image(), section: perLang, alt: perLang, caption: perLang.optional() })).min(1),
  }),
});

export const collections = { posts, results, sections, corpusPosts, figures };
