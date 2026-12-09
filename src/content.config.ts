// The site's content (docs/lld.md, "Blog" and "Corpus sections"): the eval rounds' posts and results files, and
// the FAQ and career narrative from zorzo-api's domain folder. A file that breaks a rule fails the content sync,
// and so the build, with an error naming it.

import { extractFrontmatter } from "@astrojs/markdown-remark";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isMap, isScalar, parseDocument } from "yaml";
import { domainDir } from "./lib/zorzo-api.mjs";

const LANGS = ["en", "pt"] as const;
const STAGES = ["route", "answer", "judge"] as const;
const ROUND_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POST_FILE = /^post-(en|pt)\.md$/;
const MAX_RUN_DAYS_AFTER = 1;   // a run's UTC date may be a day past the owner's local post date (UTC-3)
const DAY_MS = 86_400_000;

/** The rounds folder: src/content/rounds, or SITE_ROUNDS (the tests build fixture rounds). */
const roundsDir = path.resolve(process.env.SITE_ROUNDS || "src/content/rounds");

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
 * The glob loader, with `check` run on every entry it reads (with its file path, which a schema doesn't see; what
 * it returns, if anything, replaces the entry's data) and `after` once all are in the store: what fails there
 * fails the sync like a schema error.
 */
function checked(inner: Loader, check: (filePath: string, data: any) => any, after?: (ctx: LoadContext) => void): Loader {
  return {
    ...inner,
    load: async (ctx) => {
      await inner.load({
        ...ctx,
        parseData: async (entry) => {
          const data = await ctx.parseData(entry);
          return check(entry.filePath ?? "", data) ?? data;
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
function writtenDate(filePath: string, file: string) {
  const source = readFileSync(filePath, "utf8");
  const front = extractFrontmatter(source);
  const start = front === undefined ? -1 : source.indexOf(front);
  if (start < 3 || source.slice(start - 3, start) !== "---") throw new Error(`${file}: the front matter must be YAML, between --- lines`);
  const contents = parseDocument(front!, { customTags: ["timestamp"], merge: true, schema: "core" }).contents;
  const pair = isMap(contents) ? contents.items.find((p) => isScalar(p.key) && p.key.value === "date") : undefined;
  const node = pair?.value;
  if (!isScalar(node) || !node.range) throw new Error(`${file}: date must be written as YYYY-MM-DD, as its own value`);
  if (node.type === "QUOTE_DOUBLE" || node.type === "QUOTE_SINGLE") return String(node.value);
  if (node.type === "PLAIN") return front!.slice(node.range[0], node.range[1]);
  throw new Error(`${file}: date must be written as YYYY-MM-DD, as its own value`);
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
const SECTION_FILE = /(?:faq|narrative)-(en|pt)\.md$/;
const sections = defineCollection({
  loader: checked(
    glob({ pattern: "corpus/{faq,narrative}-{en,pt}.md", base: domainDir(), generateId: idOf }),
    (filePath, data) => {
      const lang = SECTION_FILE.exec(filePath)?.[1];
      if (data.lang !== lang) throw new Error(`${path.basename(filePath)}: lang must be the file's language (${lang})`);
    },
    (ctx) => {
      for (const name of ["faq", "narrative"]) {
        for (const lang of LANGS) {
          if (!ctx.store.get(`corpus/${name}-${lang}`)) throw new Error(`${name}-${lang}.md: the file is missing from ${path.join(domainDir(), "corpus")}`);
        }
      }
    },
  ),
  schema: z.looseObject({ reviewed_by_owner: z.literal(true), lang: z.enum(LANGS) }),
});

export const collections = { posts, results, sections };
