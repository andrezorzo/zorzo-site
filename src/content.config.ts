// The site's content (docs/lld.md, "Blog" and "Corpus sections"): the eval rounds' posts and results files, the
// FAQ and career narrative from zorzo-api's domain folder, the corpus posts (zorzo-api F04-T09) and their figures.
// A file that breaks a rule fails the content sync, and so the build, with an error naming it.

import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { imageMetadata } from "astro/assets/utils";
import path from "node:path";
import { isMap, isScalar, parseDocument } from "yaml";
import { otherLocale } from "./i18n/index.mjs";
import { LOCALES } from "./i18n/locale";
import { slugOf as seriesSlug } from "./lib/slug.mjs";
import { HUB_SERIES } from "./scripts/hub-series.js";
import { markdownFile } from "./lib/markdown-file.mjs";
import { COVER_MIN_HEIGHT, COVER_MIN_WIDTH, COVER_RATIO, COVER_RATIO_TOLERANCE, SUBTITLE_MAX_CHARS, svgFindings } from "./lib/figures.mjs";
import { RELATED_MAX, SEARCH_TITLE_MAX_CHARS } from "./lib/search-check.mjs";
import { pageUrl } from "./lib/site.mjs";
import { postSlugs } from "./lib/post-slugs.mjs";
import { corpusDir, corpusPostFiles, domainDir, SECTION_NAMES } from "./lib/zorzo-api.mjs";

const STAGES = ["route", "answer", "judge"] as const;
const ROUND_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POST_FILE = /^post-(en|pt)\.md$/;
const MAX_RUN_DAYS_AFTER = 1;   // a run's UTC date may be the day after the owner's local post date (UTC-3)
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
/** Whether a list of keys holds one twice. */
const hasDuplicates = (keys: string[]) => new Set(keys).size !== keys.length;
/** A file's `lang` is the language its name carries; `file` is how the error names it. */
function expectLang(file: string, lang: string | undefined, data: { lang: string }) {
  if (data.lang !== lang) throw new Error(`${file}: lang must be the file's language (${lang})`);
}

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
  // the date as written: YAML would read an unquoted one as a Date, so `checked` puts the written text in its place
  // before the schema runs (writtenDate)
  date: z.union([z.date(), z.string()]),   // a string by then; the union keeps the build's error for a missing date
  lang: z.enum(LOCALES),
  reviewed_by_owner: z.literal(true),
});

// A results file, written by zorzo-api's stage-candidate eval (docs/lld.md, "Blog"): field for field, no question
// or answer text.
const probeCall = z.strictObject({
  call: text, lang: z.enum(LOCALES), answered: z.boolean(), valid: z.boolean(),
  tokens_out: count.nullable(), seconds: z.number().nullable(),
});
// a metric's value and target print with toFixed (src/components/Results.astro), which writes a number from 1e21 up
// in exponent notation
const MAX_METRIC = 1e21;
const metricNumber = z.number().refine((x) => Math.abs(x) < MAX_METRIC, `must be under ${MAX_METRIC} in size`);
const metric = z.strictObject({
  name: text, lang: z.enum(LOCALES), value: metricNumber.nullable(), target: metricNumber.nullable(),
  passed: z.boolean().nullable(), n: count,
  // a gated rate's 95% interval (zorzo-api F05-T36), absent in a file written before it
  interval: z.strictObject({ low: metricNumber, high: metricNumber }).nullable().optional(),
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
  if (r.metrics.some((m) => m.interval && m.interval.low > m.interval.high)) {
    ctx.addIssue({ code: "custom", message: "an interval runs from its low end to its high end", path: ["metrics"] });
  }
  if (r.metrics.some((m) => m.interval && (m.value === null || m.target === null))) {
    ctx.addIssue({ code: "custom", message: "an interval goes only on a measured gated metric", path: ["metrics"] });
  }
  if (hasDuplicates(r.metrics.map((m) => `${m.name}\u0000${m.lang}`))) ctx.addIssue({ code: "custom", message: "a metric is repeated for one language", path: ["metrics"] });
});

type Loader = ReturnType<typeof glob>;
type LoadContext = Parameters<Loader["load"]>[0];

/** A date key of the front matter, read as written, and how an error names the file. */
type Written = { key: string; file: (filePath: string) => string };

/**
 * The glob loader, with `written.key`, when the front matter has it, replaced by its text as written (writtenDate)
 * before the schema runs; `check` run on every entry it reads (with its file path, which a schema doesn't see, and
 * its data as written, before the schema's transforms; what it returns, if anything, replaces the entry's data);
 * `before`, when given, on each entry as written, before the schema (so its own messages come first); and `after` once
 * all are in the store: what fails there fails the sync like a schema error.
 *
 * It wraps the loader through its `load(ctx)` and the context's `parseData({ id, data, filePath })`, as the glob
 * loader calls them (astro/dist/content/loaders/glob.js): an Astro upgrade that changes either needs this read again.
 */
function checked(
  inner: Loader,
  check: (filePath: string, data: any, raw: any) => any,
  { after, written, before }: { after?: (ctx: LoadContext) => void; written?: Written; before?: (filePath: string, raw: any) => Promise<void> | void } = {},
): Loader {
  return {
    ...inner,
    load: async (ctx) => {
      await inner.load({
        ...ctx,
        parseData: async (entry) => {
          const filePath = entry.filePath ?? "";
          await before?.(filePath, entry.data);
          const asWritten = written && entry.data[written.key] !== undefined
            ? { ...entry.data, [written.key]: writtenDate(filePath, written.key, written.file(filePath)) }
            : entry.data;
          const data = await ctx.parseData({ ...entry, data: asWritten });
          return check(filePath, data, entry.data) ?? data;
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
 * A date key (a post's `date`, a corpus post's `updated`) as written, quotes stripped: the front matter is YAML
 * (`---`), read with Astro's extractor and YAML options, and the key is its own plain or quoted scalar (no alias, no
 * key from a `<<` merge). YAML would read an unquoted timestamp or an impossible date (2026-11-34) as a Date, so the
 * written text is what's checked.
 */
function writtenDate(filePath: string, key: string, file: string) {
  const { front, yaml } = markdownFile(filePath);
  if (!yaml) throw new Error(`${file}: the front matter must be YAML, between --- lines`);
  // the options of Astro's own front matter reader (@astrojs/internal-helpers, yaml.js, `parseYaml`), so the key is
  // found as the loader read it; an Astro upgrade that changes them needs these changed too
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
  expectLang(file, POST_FILE.exec(path.basename(filePath))?.[1], data);
  if (!isDate(data.date)) throw new Error(`${file}: date must be a real date written YYYY-MM-DD`);
  if (data.date !== date) throw new Error(`${file}: date must be the folder's date (${date})`);
  // a figure in the round's figures file names its section by one of these, as a corpus post's does (F05-T12)
  return { ...data, sections: headingsOf(markdownFile(filePath).body) };
}

function checkResults(filePath: string, data: z.infer<typeof resultsSchema>) {
  const date = checkRoundName(filePath);
  // `round` is the UTC date of the file's run; a round's runs may span earlier days, and the folder's date is the
  // owner's local date (UTC-3), so any run on the next UTC day is accepted, not only one late in his evening.
  const latest = addDays(date, MAX_RUN_DAYS_AFTER);
  if (data.round > latest) throw new Error(`${roundFile(filePath)}: round must be a date at most ${MAX_RUN_DAYS_AFTER} day after the folder's date (${date})`);
}

/** Each round folder as a whole: a real name, both posts, at least one results file, one file per stage and candidate. */
function checkRounds(ctx: LoadContext) {
  const folders = existsSync(roundsDir) ? readdirSync(roundsDir, { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
  const results = [...ctx.store.values()];
  for (const { name } of folders) {
    checkRoundName(path.join(roundsDir, name, "_"));
    const files = readdirSync(path.join(roundsDir, name));
    for (const lang of LOCALES) if (!files.includes(`post-${lang}.md`)) throw new Error(`${name}: the round has no post-${lang}.md`);
    const mine = results.filter((e) => e.filePath && roundOf(e.filePath) === name);
    if (!mine.length) throw new Error(`${name}: the round has no results file`);
    if (hasDuplicates(mine.map((e) => `${(e.data as any).stage}\u0000${(e.data as any).candidate}`))) throw new Error(`${name}: two results files have the same stage and candidate`);
  }
}

const idOf = ({ entry }: { entry: string }) => entry.replace(/\.(md|json)$/, "");

const posts = defineCollection({
  loader: checked(glob({ pattern: "*/post-{en,pt}.md", base: roundsDir, generateId: idOf }), checkPost, { written: { key: "date", file: roundFile } }),
  schema: postSchema,
});

const results = defineCollection({
  loader: checked(glob({ pattern: "*/*.json", base: roundsDir, generateId: idOf }), checkResults, { after: checkRounds }),
  schema: resultsSchema,
});

// The FAQ and the narrative: the ingest gate is the authority on their front matter, so only the review flag and
// the language are checked here (zorzo-api LLD "FAQ and career narrative on the site").
const SECTION_FILE = new RegExp(`(?:${SECTION_NAMES.join("|")})-(en|pt)\\.md$`);
const sections = defineCollection({
  loader: checked(
    glob({ pattern: `corpus/{${SECTION_NAMES.join(",")}}-{en,pt}.md`, base: domainDir(), generateId: idOf }),
    (filePath, data) => expectLang(path.basename(filePath), SECTION_FILE.exec(filePath)?.[1], data),
    { after: (ctx) => {
      for (const name of SECTION_NAMES) {
        for (const lang of LOCALES) {
          if (!ctx.store.get(`corpus/${name}-${lang}`)) throw new Error(`${name}-${lang}.md: the file is missing from ${corpusDir()}`);
        }
      }
    } },
  ),
  schema: z.looseObject({ reviewed_by_owner: z.literal(true), lang: z.enum(LOCALES) }),
});

// The corpus posts: zorzo-api's corpus files of kind `post` (corpusPostFiles), each a blog page in its language. The
// ingest gate stays the authority on their front matter; what the blog needs is checked here (zorzo-api LLD
// "Published data", "Corpus posts on the blog"; docs/lld.md, "Blog"), and the ingest's other keys pass.
const CORPUS_POST = /^(.+)-(en|pt)\.md$/;
const SERIES_FOLDER = "series";   // /blog/series/<slug>/ holds the series pages
const postUrl = (base: string, lang: string) => pageUrl(lang, `/blog/${base}/`);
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
  lang: z.enum(LOCALES),
  reviewed_by_owner: z.literal(true),
  // the date as written, which `checked` puts in place of YAML's reading before the schema runs (writtenDate)
  updated: z.string(),
  source_url: z.string(),
  series: text.transform((s) => s.trim()).optional(),
  part: z.number().int().min(1).optional(),
}).superRefine((d, ctx) => {
  // the ingest gate holds the same pairing and `part >= 1` (zorzo-api LLD "Corpus posts on the blog"); a post that
  // passes one passes the other
  if ((d.series === undefined) !== (d.part === undefined)) {
    ctx.addIssue({ code: "custom", message: "series and part go together: both or neither", path: [d.series === undefined ? "series" : "part"] });
  }
});

function checkCorpusPost(filePath: string, data: z.infer<typeof corpusPostSchema>) {
  const file = path.basename(filePath);
  const [, base, lang] = CORPUS_POST.exec(file)!;
  expectLang(file, lang, data);
  if (data.doc_key !== `${base}-${lang}`) throw new Error(`${file}: doc_key must be the file's name (${base}-${lang})`);
  if (!isDate(data.updated)) throw new Error(`${file}: updated must be a real date written YYYY-MM-DD`);
  if (data.source_url !== postUrl(base, lang)) throw new Error(`${file}: source_url must be the post's page, ${postUrl(base, lang)}`);
  const { body } = markdownFile(filePath);
  if (headingsOf(body, 6).includes(data.title)) throw new Error(`${file}: a heading repeats the title; the page writes the title, and the post's sections start at #`);
  // the page writes each figure after the section of this heading, the i-th `#` being the i-th <h2>
  return { ...data, sections: headingsOf(body) };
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
  // a series' page is /blog/series/<slug>/, the slug from its English name: two names can't make one slug (the error
  // names the first file of each)
  const bySlug = new Map<string, [string, string]>();   // slug → the first [file, English name] seen
  for (const [id, data] of all) {
    if (data.lang !== "en" || data.series === undefined) continue;
    const slug = seriesSlug(data.series), file = `${id}.md`;
    if (slug === "") throw new Error(`${file}: the series "${data.series}" makes no slug; its English name needs a letter or a digit (a-z, 0-9)`);
    const first = bySlug.get(slug);
    if (!first) bySlug.set(slug, [file, data.series]);
    else if (first[1] !== data.series) throw new Error(`${[first[0], file].sort().join(", ")}: the series "${first[1]}" and "${data.series}" make one slug, ${slug}`);
  }
  // the brain's built and evaluated hubs open these series' pages: a renamed series would leave their cards at a 404
  // (a corpus with no post builds as an empty blog, the hub links left out)
  for (const [hub, slug] of all.size ? Object.entries(HUB_SERIES) : []) {
    if (!bySlug.has(slug)) throw new Error(`the brain hub series ${slug} (the ${hub} hub's card, src/scripts/hub-series.js) is not among the corpus's series`);
  }
  for (const lang of LOCALES) {
    const series = new Map<string, [string, any][]>();
    for (const [id, data] of all) {
      if (data.lang === lang && data.series !== undefined) series.set(data.series, [...(series.get(data.series) ?? []), [id, data]]);
    }
    for (const [name, members] of series) {
      const sorted = members.sort((a, b) => a[1].part - b[1].part);
      sorted.forEach(([id, data], i) => {
        if (data.part !== i + 1) throw new Error(`${id}.md: the parts of the series "${name}" must be 1 to ${sorted.length}, each once (part ${data.part})`);
      });
      const twinName = all.get(twinId(sorted[0][0]))?.series;
      if (sorted.some(([id]) => all.get(twinId(id))?.series !== twinName)) {
        throw new Error(`${sorted.map(([id]) => `${id}.md`).join(", ")}: the twins of one series must share one series name in ${otherLocale(lang)}`);
      }
    }
  }
}

const corpusPosts = defineCollection({
  loader: checked(glob({ pattern: corpusPostFiles(), base: corpusDir(), generateId: idOf }), checkCorpusPost, {
    after: checkCorpusPosts,
    written: { key: "updated", file: (filePath) => path.basename(filePath) },
  }),
  schema: corpusPostSchema,
});

// A post's cover, subtitle and figures (F05-T12; docs/lld.md, "Blog", "Figures"): a corpus post's in
// src/content/figures/<base>/figures.yaml, a round's in its round folder's figures.yaml, the images beside the file.
// Each figure closes the section it names in each language; the cover is the hero's art and the page's og:image. Its
// search title, primary term and related posts (F05-T16) are what search results and the post's links show.
const perLang = z.strictObject({ en: text, pt: text });
// the allowed extensions, each with the format imageMetadata reads for it: a file whose bytes aren't of its name's
// type is refused. The patterns below are built from its keys; a cover is none of NOT_COVER.
const FORMAT_OF: Record<string, string> = { png: "png", jpg: "jpg", jpeg: "jpg", webp: "webp", avif: "avif", svg: "svg" };
const NOT_COVER = ["avif", "svg"];
const EXTENSIONS = Object.keys(FORMAT_OF);
const extensionPattern = (extensions: string[]) => new RegExp(`\\.(${extensions.join("|")})$`, "i");
const IMAGE = extensionPattern(EXTENSIONS);
const SVG = extensionPattern(["svg"]);
const RASTER = extensionPattern(EXTENSIONS.filter((ext) => ext !== "svg"));
const COVER_RASTER = extensionPattern(EXTENSIONS.filter((ext) => !NOT_COVER.includes(ext)));
const sameFormat = (format: string) => (format === "jpeg" ? "jpg" : format);

/**
 * Whether `where` lies inside the folder of the figures file `filePath`: no `../` out of it, no absolute path, no
 * symbolic link to a file outside (both sides compared as real paths); a name such as `..note-en.svg` is inside.
 */
function insideFolder(filePath: string, where: string) {
  // a missing file (refused next, as no file) is read beside its folder's real path
  const real = (p: string): string => (existsSync(p) ? realpathSync(p) : path.join(real(path.dirname(p)), path.basename(p)));
  const relative = path.relative(real(path.dirname(filePath)), real(where));
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/**
 * One image as written in a figures file (`written`, relative to it), checked before the schema: a file of an
 * allowed type beside the file, its bytes of that type; an SVG under the SVG rules (svgFindings) with the id prefix
 * `<folder>-<name>-` (`<name>` the file's name without `-en` / `-pt`); a cover a PNG, JPEG or WebP (never an SVG: a
 * cover is the page's og:image, which the build makes from a raster), at least COVER_MIN_WIDTH × COVER_MIN_HEIGHT and
 * 16:9 within COVER_RATIO_TOLERANCE. `what` names it in an error ("figure 2's image").
 */
async function checkImage(file: string, filePath: string, written: unknown, what: string, { cover = false } = {}) {
  const name = String(written);
  const where = path.resolve(path.dirname(filePath), name);
  if (!insideFolder(filePath, where)) throw new Error(`${file}: ${what} ${name} is outside its post folder`);
  if (cover && SVG.test(name)) throw new Error(`${file}: ${what} ${name} is an SVG; a cover is a PNG, JPEG or WebP`);
  const allowed = cover ? COVER_RASTER : IMAGE;
  const kinds = cover ? "PNG, JPEG or WebP" : "PNG, JPEG, WebP, AVIF or SVG";
  if (typeof written !== "string" || name.includes("://") || !allowed.test(name) || !existsSync(where)) {
    throw new Error(`${file}: ${what} ${name} is no ${kinds} file beside it`);
  }
  const bytes = readFileSync(where);
  let meta;
  try {
    meta = await imageMetadata(bytes, name);
  } catch {
    throw new Error(`${file}: ${what} ${name} is no ${kinds} file beside it`);
  }
  const ext = path.extname(name).slice(1).toLowerCase();
  if (sameFormat(meta.format) !== FORMAT_OF[ext]) throw new Error(`${file}: ${what} ${name} is a ${meta.format} file, not of its name's type`);
  if (SVG.test(name)) {
    const folder = path.basename(path.dirname(filePath)), stem = path.basename(name, path.extname(name)).replace(/-(en|pt)$/, "");
    const findings = svgFindings(bytes.toString("utf8"), `${file}: ${what} ${name}`, { prefix: `${folder}-${stem}-` });
    if (findings.length) throw new Error(findings.join("\n"));
  } else if (cover) {
    if (meta.width < COVER_MIN_WIDTH || meta.height < COVER_MIN_HEIGHT) {
      throw new Error(`${file}: ${what} ${name} is ${meta.width} × ${meta.height}, under ${COVER_MIN_WIDTH} × ${COVER_MIN_HEIGHT}`);
    }
    if (Math.abs(meta.width / meta.height / COVER_RATIO - 1) > COVER_RATIO_TOLERANCE) {
      throw new Error(`${file}: ${what} ${name} is ${meta.width} × ${meta.height}, off 16:9 by more than ${COVER_RATIO_TOLERANCE * 100} %`);
    }
  }
}

/** Each language's value of a per-language pair, non-empty: `what` names it in an error. */
function checkPerLang(file: string, value: any, what: string, max?: number) {
  for (const lang of LOCALES) {
    const s = value?.[lang];
    if (typeof s !== "string" || s.trim() === "") throw new Error(`${file}: ${what} is empty or missing in ${lang}`);
    if (max !== undefined && [...s.trim()].length > max) throw new Error(`${file}: ${what} is over ${max} characters in ${lang}`);
  }
}

const FIGURES_KEYS = ["subtitle", "cover", "figures", "searchTitle", "keyword", "related"];
const LOCALE_TAG = { en: "en", pt: "pt-BR" } as const;
/** Whether `text` contains `term`, compared after toLocaleLowerCase in the text's language, accents as written. */
const holds = (text: string, term: string, lang: "en" | "pt") => text.toLocaleLowerCase(LOCALE_TAG[lang]).includes(term.trim().toLocaleLowerCase(LOCALE_TAG[lang]));

/**
 * A figures file's search keys (F05-T16; docs/lld.md, "Blog", "Figures, cover and subtitle"): `searchTitle` non-empty
 * and at most SEARCH_TITLE_MAX_CHARS in each language; `keyword` only with `searchTitle` and `subtitle`, each holding
 * it in its language; `related` a list of 1 to RELATED_MAX slugs of other posts, each once (a post of its own series
 * included). `slug` is the post the file belongs to.
 */
function searchChecks(file: string, raw: any, slug: string): (() => unknown)[] {
  const checks: (() => unknown)[] = [];
  if (raw.searchTitle !== undefined) checks.push(() => checkPerLang(file, raw.searchTitle, "the searchTitle", SEARCH_TITLE_MAX_CHARS));
  if (raw.keyword !== undefined) {
    checks.push(() => {
      checkPerLang(file, raw.keyword, "the keyword");
      for (const key of ["searchTitle", "subtitle"]) {
        if (raw[key] === undefined) throw new Error(`${file}: a keyword needs a ${key}, which holds it`);
        for (const lang of LOCALES) {
          if (typeof raw[key]?.[lang] === "string" && !holds(raw[key][lang], raw.keyword[lang], lang)) {
            throw new Error(`${file}: the keyword "${raw.keyword[lang]}" is not in the ${key} in ${lang}`);
          }
        }
      }
    });
  }
  if (raw.related !== undefined) {
    checks.push(() => {
      const related = raw.related;
      if (!Array.isArray(related) || !related.length || related.some((s) => typeof s !== "string")) {
        throw new Error(`${file}: related is a list of 1 to ${RELATED_MAX} post slugs (a post with none leaves the key out)`);
      }
      if (related.length > RELATED_MAX) throw new Error(`${file}: related names ${related.length} posts, more than ${RELATED_MAX}`);
      if (related.includes(slug)) throw new Error(`${file}: related names the post itself, ${slug}`);
      if (hasDuplicates(related)) throw new Error(`${file}: related names a post twice`);
      const slugs = postSlugs(roundsDir);
      const unknown = related.filter((s: string) => !slugs.has(s));
      if (unknown.length) throw new Error(`${file}: related names ${unknown.join(", ")}, which is neither a corpus post nor a round`);
    });
  }
  return checks;
}

/** A figures file as written, before the schema, so each error names the file and the figure's number. */
function checkFiguresFile(fileOf: (filePath: string) => string) {
  return async (filePath: string, raw: any) => {
    const file = fileOf(filePath);
    if (!raw || typeof raw !== "object" || !FIGURES_KEYS.some((key) => raw[key] !== undefined)) {
      throw new Error(`${file}: a figures file holds a subtitle, a cover, figures, a searchTitle, a keyword or related posts`);
    }
    // the checks, in the file's order, run side by side; the first that fails in that order is the one reported
    const checks: (() => unknown)[] = [];
    const refuse = (message: string) => () => { throw new Error(message); };
    if (raw.subtitle !== undefined) checks.push(() => checkPerLang(file, raw.subtitle, "the subtitle", SUBTITLE_MAX_CHARS));
    if (raw.cover !== undefined) {
      checks.push(() => checkPerLang(file, raw.cover?.alt, "the cover's alt text"));
      checks.push(() => checkImage(file, filePath, raw.cover?.image, "the cover's image", { cover: true }));
    }
    if (raw.figures !== undefined) {
      if (!Array.isArray(raw.figures) || !raw.figures.length) checks.push(refuse(`${file}: figures is a list of at least one figure`));
      else for (const [i, figure] of raw.figures.entries()) {
        const what = `figure ${i + 1}`;
        checks.push(() => checkPerLang(file, figure?.alt, `${what}'s alt text`));
        checks.push(() => checkPerLang(file, figure?.caption, `${what}'s caption`));
        const image = figure?.image;
        if (image && typeof image === "object") {
          for (const lang of LOCALES) {
            checks.push(image[lang] === undefined
              ? refuse(`${file}: ${what}'s image has no ${lang} file; a per-language image names both`)
              : () => checkImage(file, filePath, image[lang], `${what}'s ${lang} image`));
          }
        } else checks.push(() => checkImage(file, filePath, image, `${what}'s image`));
      }
    }
    checks.push(...searchChecks(file, raw, path.basename(path.dirname(filePath))));
    const results = await Promise.allSettled(checks.map(async (check) => check()));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) throw failed.reason;
  };
}

/** An SVG's path is kept, resolved, for the page to read and inline; a raster goes through image() (astro:assets). */
const svgPath = z.string().regex(SVG);
/** The SVG paths of a parsed figures file's figures resolved against its folder. */
function resolveSvgs(filePath: string, data: any) {
  const dir = path.dirname(filePath);
  const resolve = (image: any): any => {
    if (typeof image !== "string") return image && typeof image === "object" ? { en: resolve(image.en), pt: resolve(image.pt) } : image;
    const where = path.resolve(dir, image);
    // checkImage refused it first; kept here too, as the page reads and inlines this path
    if (!insideFolder(filePath, where)) throw new Error(`${filePath}: the image ${image} is outside its post folder`);
    return SVG.test(image) && !RASTER.test(image) ? where : image;
  };
  return {
    ...data,
    ...(data.figures && { figures: data.figures.map((f: any) => ({ ...f, image: resolve(f.image) })) }),
  };
}

const figuresSchema = ({ image }: { image: () => z.ZodTypeAny }) => {
  const one = () => z.union([svgPath, image()]);
  return z.strictObject({
    subtitle: perLang.optional(),
    searchTitle: perLang.optional(),
    keyword: perLang.optional(),
    related: z.array(text).min(1).max(RELATED_MAX).optional(),
    // a cover is a raster (checkImage refuses an SVG one) and an <img>, never inlined
    cover: z.strictObject({ image: image(), alt: perLang }).optional(),
    figures: z.array(z.strictObject({
      image: z.union([one(), z.strictObject({ en: one(), pt: one() })]),
      section: perLang, alt: perLang, caption: perLang,
    })).min(1).optional(),
  });
};

/** Each figure's section is a top-level heading of its post in each language: `headings(entry, lang)` reads them. */
function checkSections(ctx: LoadContext, headings: (id: string, lang: string) => string[] | null) {
  for (const entry of ctx.store.values()) {
    for (const lang of LOCALES) {
      const own = headings(entry.id, lang);
      if (own === null) continue;
      ((entry.data as any).figures ?? []).forEach((figure: any, i: number) => {
        if (!own.includes(figure.section[lang])) {
          throw new Error(`${entry.id}: figure ${i + 1}'s section "${figure.section[lang]}" is no top-level heading of the post in ${lang}`);
        }
      });
    }
  }
}

/** Each corpus figures file against the corpus posts: its folder names a post, and each section is a heading of it. */
function checkFigures(ctx: LoadContext) {
  const corpus = corpusDir();
  const posts = new Set(corpusPostFiles());
  for (const entry of ctx.store.values()) {
    const base = path.dirname(entry.id);
    for (const lang of LOCALES) {
      if (!posts.has(`${base}-${lang}.md`)) throw new Error(`${entry.id}: the folder names no corpus post (${base}-${lang}.md)`);
    }
  }
  checkSections(ctx, (id, lang) => headingsOf(markdownFile(path.join(corpus, `${path.dirname(id)}-${lang}.md`)).body));
}

const figuresId = ({ entry }: { entry: string }) => entry;
const figures = defineCollection({
  loader: checked(glob({ pattern: "*/figures.yaml", base: figuresDir, generateId: figuresId }), resolveSvgs, {
    before: checkFiguresFile((filePath) => path.relative(figuresDir, filePath)),
    after: checkFigures,
  }),
  schema: figuresSchema,
});

// A round's figures file sits in its round folder, whose post-<lang>.md the content sync already requires.
const roundFigures = defineCollection({
  loader: checked(glob({ pattern: "*/figures.yaml", base: roundsDir, generateId: figuresId }), resolveSvgs, {
    before: checkFiguresFile(roundFile),
    // a round missing a post is refused by the results' check (checkRounds), naming it
    after: (ctx) => checkSections(ctx, (id, lang) => {
      const post = path.join(roundsDir, path.dirname(id), `post-${lang}.md`);
      return existsSync(post) ? headingsOf(markdownFile(post).body) : null;
    }),
  }),
  schema: figuresSchema,
});

export const collections = { posts, results, sections, corpusPosts, figures, roundFigures };
