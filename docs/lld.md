# LLD — zorzo.dev.br (zorzo-site)

2026-12-26 · André de Castro Zorzo · Status: draft

Scope: how the static front is built and how it renders, including the 3D brain. What the system does, the
API contract and how the front behaves against the API live in zorzo-api: `docs/lld.md`, section "8. Client",
"Front against the API", and section "5. Interfaces" ("Stream events", "Published data").

Status labels used below: **existing**, **planned**, **to detail**.

**Where each fact lives**

| Fact | Owner |
| --- | --- |
| Product, architecture, API contract, front behavior | zorzo-api `docs/` |
| Stream contract | zorzo-api `contracts/sse-v1.schema.json` |
| Published data (manifest, corpus, examples) | zorzo-api `docs/lld.md`, "Published data" |
| Rendering, modules, the brain's data | This document |
| Commands and code practices | `AGENTS.md` |

## 1. Stack

| Choice | Why |
| --- | --- |
| Astro 7.4.13, static output only (no server adapter), from npm | The pages, the blog and the corpus sections become static files in `dist/` (zorzo-api ADR 0021): content collections whose schemas refuse a bad post, our Markdown rules as remark plugins, one layout per page kind in both languages, and the ES modules bundled into hashed files. `build.format: "directory"` and `trailingSlash: "always"`, so each page is a folder's `index.html` at a slash URL; `site: https://zorzo.dev.br` for the absolute `hreflang` alternates |
| One page file per locale, no Astro i18n routing | English at `/`, Portuguese under `/pt/`, one language per page (zorzo-api LLD "Interface language"): each page under `src/pages/pt/` is its English page's twin, and `localePath` in `src/i18n/index.mjs` gives a page's path per locale. Astro's i18n config wrote nothing in this static output, so it is left out: the layout writes the alternates, and the root's script does the redirect (section 2) |
| `@astrojs/markdown-remark` 7.3.10 (`markdown.processor: unified(...)`) | Astro's default Markdown processor runs no remark plugin; this one runs ours (`src/markdown/`). GFM on for tables, smart punctuation and syntax highlighting off, so the text stays as written |
| `@astrojs/sitemap` 3.7.7 (MIT), through npm, at build (planned, F05-T16) | The sitemap (section 2, "Search and previews"): it lists the built pages with Astro's routes, drops the 404 pages, follows `trailingSlash` and the directory format, and with its own `i18n` option (`en` → `en`, `pt` → `pt-BR`; not Astro's i18n routing) writes each page's `xhtml:link` alternates. It names its files `sitemap-index.xml` and `sitemap-0.xml` |
| `@astrojs/rss` 4.0.20 (MIT), through npm, at build (planned, F05-T16) | The two feeds (section 2, "Search and previews"): RSS 2.0, escaped by its XML builder |
| `yaml` 2.9.1 | Reads `link_hosts` from zorzo-api's `domain.yaml` and each corpus file's `kind` at build (Astro's own YAML parser is not public API) |
| parse5 8.1.1 (MIT), through npm, dev only (already in the lockfile through Astro) | The figure SVG rules' scan (section 7, "Figures"): it parses each SVG with the HTML parser's algorithm, as the page reads it inlined, and serializes the checked tree the page inlines; a regex scan of tags kept missing markup the parser reads otherwise |
| roughjs 4.6.6 (MIT), through npm, dev only | The diagrams' hand-drawn strokes (section 7, "Figures"), at authoring time: `tools/draw_figures.mjs` uses its generator (no DOM) and commits the SVG, so nothing of it reaches the page |
| Astro's image service (`astro:assets`, the default `sharp` service; `sharp` 0.35.6 is in the lockfile as Astro's optional dependency) | A post's covers, its og:image and its raster figures (section 7), and `tools/import_cover.mjs`'s crop. A corpus post's figures (section 7): `<Image>` writes the file under a hashed name with its `width` and `height`, so nothing is copied or measured by hand |
| Three.js 0.170.0, vendored in `src/vendor/three/` (license in `public/assets/vendor/three/`) | The brain, bundled with the modules. Served from this site (zorzo-api ADR 0003, single origin): no request to a CDN on page load |
| JetBrains Mono 400, 500 and 600 (latin, latin-ext), vendored in `public/assets/fonts/` | The only typeface. From `@fontsource/jetbrains-mono` 5.3.0, OFL-1.1. The 600 face draws a blog page's title, `h2`s and bar logo (section 7); a face downloads only on a page that draws text in it, so the home page never loads it, and the preload stays the 400 face. No 700: the mock's bold is drawn in 600 |
| Playwright and `node:test`, through npm, for tests only | Browser tests against the built site with recorded data and no backend (zorzo-api spec F01, seam 2); build tests that run `astro build` and `astro sync` on fixture content |
| wrangler 4.171.0, through npm, for tests only | `wrangler pages dev`, Pages' local runtime, runs the edge function and applies `_routes.json` as production does, so the edge tests check the routing without a deploy (section 9). It pins workerd 1.20261201.1 and brings `ws` 8.23.1, the first release outside the audit's advisory GHSA-37g9-w4hg-h9qr. `wrangler.toml`'s `compatibility_date` stays `2026-11-23` (the date of the previous workerd), so the production function's runtime doesn't change; only the local runtime of the edge tests moves to the new workerd |
| Dependency audit (F05-T22) | The `Dependency audit` workflow (`.github/workflows/dependency-audit.yml`) and its accepted list (`.github/osv-scanner.toml`) are the same as zorzo-api's: the tool, the threshold and the verdicts on the alternatives are in zorzo-api `docs/lld.md`, section 1, "Dependency audit"; the schedule and what fails the run, in its section 7, "Background processes". How an advisory is accepted: this repository's `AGENTS.md`, "Dependencies" |
| Cloudflare Turnstile, loaded from `challenges.cloudflare.com` | The bot check every question carries (zorzo-api LLD "Security"). Cloudflare forbids serving the script from anywhere else, so it is the one exception below |

The page loads nothing from another origin except Turnstile's script, and that only on the first interaction with
the question box: a visitor who only browses never contacts Cloudflare. The GitHub repository list in the
content section is static. Astro adds no other load (its dev toolbar is off and dev-only; view transitions and
prefetch are not used). Every fetched or linked path is absolute (`/assets/data/brain.json`, `/data/manifest.json`,
`/blog/`), so a page under `/pt/` reads the same files.

**zorzo-api at build.** `ZORZO_API_DIR` (default `../zorzo-api`, beside this repository) names a zorzo-api
checkout; the build reads only `domains/zorzo/src/domain_zorzo/` (`domain.yaml`'s `link_hosts`, and `corpus/` for
the FAQ, the narrative and the corpus posts, section 7) and stops, naming the path, when it is missing (`src/lib/zorzo-api.mjs`). Every page
records the checkout's commit in `<meta name="zorzo-api-commit">`: `git rev-parse HEAD`, with `-dirty` appended
when `git status --porcelain` lists anything in the domain folder; a folder that is not the top of a git checkout (a plain folder inside another repository included) stops the
build. `npm run fetch-api` (`tools/fetch-zorzo-api.sh`) makes a depth-1, blob-filtered, sparse clone of the public
repository at `main` into `.zorzo-api/` (git-ignored), holding only the domain folder, for CI and the deploy.

## 2. Modules

Situation: existing (built by Astro since F05-T01; the home page below the hero since F05-T06).

```
astro.config.mjs     site, directory output, trailing slashes, the Markdown processor and our plugins
src/
  content.config.ts  the collections: posts, results, sections, corpusPosts, figures, roundFigures, and the checks
                     that need a file's path
  markdown/          remark plugins: allowlist.mjs, links.mjs, headings.mjs (section 6 and 7), disclosure.mjs
                     (section 6)
  lib/               zorzo-api.mjs (checkout, corpus folder, link_hosts, commit, section files, corpus post files),
                     blog.mjs (rounds and corpus posts for the pages, their series, the series' slugs, and figures),
                     slug.mjs (`slugOf`, the slug rule a series' folder and a post heading's id share), toc.mjs
                     (`withHeadingIds`: a post's h2 ids and its contents, section 7),
                     results.mjs (`resultsView`: a round's results files as its measurements, section 7; the
                     stages, failure kinds and number formatting), sort.mjs (`byText`, the code-unit comparator),
                     markdown-file.mjs (a Markdown file's front matter and body, for the checks), rendered.mjs (an
                     entry's HTML without heading ids), site.mjs (the site's origin, author and profiles: `PROFILES`,
                     the LinkedIn and GitHub links the home page and a post's byline share), not-found.mjs
                     (moves the Portuguese 404 page to pt/404.html), structured-data.mjs (each page's JSON-LD, section
                     2, "Search and previews"), search-check.mjs (the build's check of every page's search tags, the
                     sitemap and the crawl files, and its values), figures.mjs (the covers' and figures' values,
                     `svgFindings`, the SVG rules' scan, and `inlineSvg`, section 7), og-image.mjs (a cover as the
                     page's og:image, or the default social card)
  assets/            author-photo.jpeg (the author's photo, through astro:assets; its terms in LICENSE, section 8),
                     cover-default.svg (the blog's default cover art, section 7), og-default.png (the default social
                     card, section 2, "Search and previews"; CC BY-SA 4.0 in LICENSE, section 8)
  i18n/              en.json, pt.json: the page text at build; index.mjs: each page's path per locale; locale.ts:
                     LOCALES and the Locale type taken from it
  layouts/Base.astro head (the root's redirect when asked, fonts, alternates, the commit), the body's class a page
                     passes (`bodyClass`: `post-page` on a post page), the script that saves the switch's choice
  components/        HomePage, BlogIndex, BlogPage (a round or a corpus post), BlogPost, Results (a round's
                     measurements), CorpusPost, PostHero (a post's hero band and its cover), PostProse (the prose with each
                     section's figures), PostFigure (one figure in its card), FigureMotion (the motion script, on a
                     page with a moving figure), PostAuthor (the author's photo, name
                     and role in the hero), PostBody (the contents and the article column), PostByline (the end of a
                     post: the author's name and profile links), PostToc (the contents, wide and compact, each a TocList: the contents' list), SeriesLine (a post's series line), SeriesNav
                     (its previous and next links), PostRelated (a post's related posts), SeriesPage, BlogShell (a blog page's frame, its footer optional),
                     PostCard (a post's card), ListHero (the index's and a series page's
                     hero band), PathHeading (a ~/andre/ heading), CorpusSection, LangSwitch, BlogBar, RootRedirect
  pages/             index.astro, blog/index.astro, blog/[slug].astro, blog/series/[series].astro, 404.astro,
                     and the same under pt/: each
                     a page kind in one locale; rss.xml.js (and pt/rss.xml.js), robots.txt.js, llms.txt.js: the
                     crawl files (section 2, "Search and previews")
  styles/styles.css  the site's styles, bundled
  scripts/           the browser modules, bundled into /_astro/ with hashed names:
    main.js          boot: intro, the parts, the career strip and the entrance of the sections below the hero,
                     published data, then the brain when it can run
    i18n.js          the text the scripts draw (PT, EN), in the page's language
    hub-series.js    the slugs of the series the `built` and `evaluated` hubs open (plain data, also read by the build)
    text.js          question and chunk words (search and token flight share the split)
    util.js          $, accent-free lowercase, seeded random numbers, clamp, siteLink (a source's link)
    scene/           the brain: layout.js (where chunks sit), shaders.js, scene.js (render, picking, impulses)
    ui/              intro.js, hubs.js (labels and cards: a hub's, and a chunk's with its relation to the
                     answer), ask.js (box, examples, steps, token flight, answer panel, the reply's chunks), health.js (online, degraded, offline), turnstile.js (the bot-check token),
                     disclose.js (parts that open and close), reveal.js (sections coming in on scroll),
                     career.js (the career strip pointing to its cards)
    data/            published.js (manifest → corpus, examples; entity links), api.js (the API client)
    figure-motion.js a post's moving figures: played once in view, the replay button (section 7)
public/              copied as is: fonts, poster, brain and entity data with their licenses, the résumé, the
                     Three.js license, _routes.json (section 9)
functions/           Pages Functions: one catch-all entry per edge prefix (section 9)
edge/                the edge function's logic, imported by functions/
wrangler.toml        the Function's runtime config (section 9)
tools/               dev tools; among them draw_figures.mjs (the diagrams from the specs in figures/<base>/) and
                     import_cover.mjs (a generated cover into its post's folder), section 7; make_og_card.mjs (the default social
                     card, section 2) with og-card/ (the card's brain capture and capture_brain.py, which makes it)
```

**Routes, one language per page.** `/`, `/blog/`, `/blog/<slug>/` in English and `/pt/`, `/pt/blog/`,
`/pt/blog/<slug>/` in Portuguese; `<slug>` is a round folder's name (date and slug) or a corpus post's base
(section 7), so a post's URL never changes with its title. Each page has `lang` `en` or `pt-BR`, only that language's text, and
`<link rel="alternate" hreflang>` to itself, to the other language and `x-default` to the English URL, all absolute. The two 404 pages (below) are the exception: they carry
`<meta name="robots" content="noindex">` and no `og:url` and no alternates (`noindex` on `Base.astro`).
The page text comes from `src/i18n/<locale>.json`; the text the scripts draw comes from `i18n.js`, which reads the
page's `lang` once: nothing is redrawn in place, since switching loads the other page.

- **The switch** (`LangSwitch.astro`): PT · EN, the current language marked with `aria-current`, the other a plain
  `<a href hreflang>` to the same page in that language, so it works without JavaScript. A small inline script
  on every page (`Base.astro`) saves the language a switch leads to in `localStorage["lang"]`. The conversation id
  stays in `sessionStorage` across pages (zorzo-api ADR 0021, cost accepted).
- **The dashboard link** (home page only, `HomePage.astro`): "dashboard" or "painel" (`hero.dashboard`), to
  `/dash/?lang=<en|pt>`, beside the switch in the top-right corner (`.corner` holds both), static HTML, so it
  works without JavaScript and stays in view while an answer is open (zorzo-api LLD "Interface language").
- **The root's script** (`RootRedirect.astro`, inline in `/`'s head before any paint): `?lang=pt` → `/pt/` and
  `?lang=en` → stay, neither saved; else a saved `pt` → `/pt/`; else, with no saved choice, a browser whose first
  `navigator.languages` entry starts with `pt` → `/pt/`. The hash goes along and `location.replace` keeps Back
  working. `/pt/` never redirects. The `?lang=` branch keeps the corpus's `source_url`s
  (`https://zorzo.dev.br/?lang=pt#faq`) working.

**Search and previews** (Situation: planned, F05-T16). What each page tells search engines, social previews and AI
answer engines; which texts are corpus text is in zorzo-api's LLD, "Corpus posts on the blog", "Search and
previews". "Indexed pages" are every page but the two 404 pages.

- **Head** (`Base.astro`): an indexed page has `<link rel="canonical">` to its own absolute slash URL, the same
  string as its `og:url` and its sitemap `loc` (a query string or the `*.pages.dev` alias serves the same file and
  names the clean URL); `og:site_name` (`AUTHOR`), `og:locale` (`en_US` / `pt_BR`) and `og:locale:alternate`; a
  `<link rel="alternate" type="application/rss+xml">` to its language's feed; one JSON-LD script (below). Every page,
  the 404 pages included, has `twitter:card` `summary_large_image`, `twitter:image:alt`, and an `og:image`: a post's
  own cover (section 7, "Social preview"), else the **default social card**, `src/assets/og-default.png` (1200 × 630:
  "André de Castro Zorzo" and "zorzo.dev.br" in JetBrains Mono 600 on the dark left side, over the home page's
  backdrop gradient; on the right, a lossless capture of the brain (`tools/og-card/brain.png`, not the lossy
  `/assets/poster.webp`, which looks blurred at this size) fading into the background, and the brain's credit in a bottom corner in a
  muted blue, no other text, one image for both languages; CC BY-SA 4.0, section 8; made once by
  `tools/make_og_card.mjs`, Playwright screenshotting an HTML card),
  made into a JPEG by `getImage` as a cover's (`OG_IMAGE`, at most `OG_IMAGE_MAX_BYTES`), alt text `head.ogImageAlt`.
  The 404 pages have no canonical, feed link or JSON-LD.
- **Head texts:** the home page's `<title>`, description and primary term are `head.title`, `head.description`,
  `head.keyword` (`og:title` and `og:description` stay `head.ogTitle`, `head.ogDescription`); the blog index's
  `blog.head`; a series page's `blog.seriesHead.<slug>`, and for a series with no entry today's title (`<name> · Blog
  · André de Castro Zorzo`) with `blog.seriesFallback` as its description, so a new series builds; a post's,
  section 7, "Output". The primary term is data only, never written into the page; the page's title and description
  contain it (compared after `toLocaleLowerCase` in the page's language, accents as written).
- **Structured data** (`src/lib/structured-data.mjs`): one `<script type="application/ld+json">` per indexed page,
  `{"@context": "https://schema.org", "@graph": […]}`, serialized with every `<` as `<` and U+2028/U+2029
  escaped, so no text can end the element. Every URL is absolute on `SITE`; a page's own node's `url` is its
  canonical. The person is `@id` `https://zorzo.dev.br/#person`, written in full on the home pages and referenced
  elsewhere with `name` and `url`. Per page kind (read from the path):
  - home (`/`, `/pt/`): `WebSite` (`@id` `https://zorzo.dev.br/#website`, `name` `AUTHOR`, `alternateName`
    `zorzo.dev.br`, `url`, `inLanguage` `["en", "pt-BR"]`) and `ProfilePage` (`url`, `inLanguage`, `mainEntity` the
    `Person`: `name`, `alternateName` "André Zorzo", `url` the site's root, `image` the author photo's 80 px file,
    `jobTitle` `head.jobTitle`, `description` `head.description`, `knowsAbout` `head.knowsAbout`, `sameAs` the
    `PROFILES` URLs);
  - blog index: `Blog` (`url`, `name`, `description`, `inLanguage`, `author`) and a `BreadcrumbList`;
  - series page: `CreativeWorkSeries` (`url`, `name`, `description`, `inLanguage`, `author`, `hasPart`: each part
    `{"@type": "BlogPosting", url, headline}` in order) and a `BreadcrumbList`;
  - post: `BlogPosting` (`url`, `mainEntityOfPage`, `headline` the `h1`'s title, `description`, `image` the page's
    `og:image`, `inLanguage` `en` / `pt-BR`, `dateModified` (`updated`, or a round's date), `author`, `isPartOf` its
    series (`CreativeWorkSeries`, `name`, `url`) or the `Blog`; a round also `datePublished`, its date; a corpus post
    none, its only date being `updated`) and a `BreadcrumbList`.

  Breadcrumbs (JSON-LD only, nothing drawn): home ("Home" / "Início", `blog.crumbs`) → "Blog" → the series, for a
  series page or a post in one → the post; positions from 1, each `item` absolute, the last the page's own.
- **Sitemap** (`@astrojs/sitemap`, section 1): `sitemap-index.xml` naming `sitemap-0.xml`, which lists every indexed
  page in both languages, each with its `en` and `pt-BR` alternates; a filter keeps only slash URLs (no endpoint); no
  `lastmod`, `changefreq` or `priority`.
- **`robots.txt`** (`src/pages/robots.txt.js`): `User-agent: *`, `Disallow: /api/`, `Disallow: /dash/`, `Disallow:
  /data/`, and `Sitemap:` the index on `SITE`. Every crawler, the AI answer engines' included, may read the pages;
  `/dash/` is the backend's (each crawl a request to the VPS) and holds visitors' expiring traces.
- **Feeds** (`src/pages/rss.xml.js`, `src/pages/pt/rss.xml.js`, `@astrojs/rss`): RSS 2.0 per language, at `/rss.xml`
  and `/pt/rss.xml`: channel title "André de Castro Zorzo · Blog", description `blog.head.description`, link the
  language's blog index, `<language>` `en` / `pt-BR`, an `atom:link rel="self"`; one item per post of the language
  (`feedPosts(locale)`, `src/lib/blog.mjs`), newest first by `updated` or the round's date (00:00 UTC): `title`,
  `link` and `guid` (the page, a permalink), `pubDate`, `description` (the post's summary, else its title),
  `category` (its series' name, when in one). No full text. An empty blog makes a feed with no item.
- **`llms.txt`** (`src/pages/llms.txt.js`): one file in the llmstxt.org form, both languages, each line in one:
  `# André de Castro Zorzo`, a `>` line (`llms.summary`), `## About` (the two home pages, the résumé, the profiles,
  the two repositories), `## Posts` (each English post `- [title](url): description`, by series in part order, lone
  posts after), `## Posts em português` (the same), `## Series` (each series page in both languages). A `[` or `]`
  in a title is written `\[` / `\]`; each entry is one line. No `llms-full.txt`.
- **The build's check** (`src/lib/search-check.mjs`): an integration after the sitemap's runs `checkSite(dir)` on the
  output at `astro:build:done` and fails the build, listing each finding by file and rule, when an indexed page
  lacks exactly one canonical equal to its `og:url` and own URL; lacks exactly one JSON-LD script that parses, with
  `@context` `https://schema.org` and its kind's `@graph` types and properties (above); has an empty `<title>` or
  description, or one another page of its language has; is missing from the sitemap or has other alternates there
  than its `hreflang` ones; when any page lacks `twitter:card` or an `og:image` whose file is in `dist`; when the
  sitemap lists a URL that is no indexed page; when a 404 page has a canonical, JSON-LD or a sitemap entry; or when
  `robots.txt`, a feed or `llms.txt` is missing. It runs on every build: the tests', CI's and Pages'. The lengths and
  terms of the texts are checked where the texts live (section 7, "Figures, cover and subtitle"; the content tests,
  section 5), so a new corpus post never fails Pages' build for its wording.

**Dependencies between modules**

```mermaid
flowchart LR
    main -- "boots" --> ui
    main -- "creates" --> scene
    main -- "loads" --> data
    ui -- "drives: fire, impulse, hold, clearHeld, setAnswering" --> scene
    ui -- "asks: ask(question, {signal, token}), health()" --> data
```

Allowed imports only; shared helpers (`util.js`, `text.js`, `i18n.js`) are left out.

- The interface may import the scene and the data; the scene and the data never import the interface, and the
  scene never imports the data. The scene receives the chunks and the entities as arguments.
- The interface works when the scene is absent (`scene` is `null`): every brain effect is skipped and the rest
  stays the same (section 4).
- Answers reach the interface only as stream events from `ask(question, {signal, token})`, an async iterator
  in `data/api.js`.
- **Test view:** with `?debug` (the switch of the fps line) the scene sets `window.__brain`, frozen: `held()` →
  `{cited, retrieved}` chunk ids, and `point(id)` → `{x, y, front, glow, color}` in page coordinates (`front`:
  a tap can pick it). Only the browser tests read it (`brain-answer.spec.ts`).

**The API client.** How the page behaves against the API (health, conversation id, reactions) is in zorzo-api
LLD "Front against the API"; how this code does it:

- Same origin: the paths are `/api/v1/ask` and `/api/healthz`, with no base URL setting (zorzo-api ADR 0003).
- `ask()` sends `POST /api/v1/ask` with `fetch` and reads the body with its own SSE reader: `event:` and
  `data:` lines up to a blank line, `\r\n` or `\n` endings, `: ping` comments skipped, a frame split across
  network chunks reassembled. No library: the format is a few lines.
  Each frame becomes `{kind, ...data}`.
- `ask()` throws `AskError` with a kind the interface turns into a message: the gate's refusals, `invalid`
  (`422`, shown under the box), `bot` (`403`) and `limited` (`429`, with `Retry-After` in seconds, shown as a
  wait in words); `offline` (a status in `OFFLINE_STATUS`, `502`, `503`, `504`, `524` and `530`, the list and who
  answers each in zorzo-api LLD "Front against the API", or no network; it also sets the page offline), `dropped` (the stream ended before `done`), `failed` (any other status,
  a frame that isn't JSON, or an `error` event, with the trace id of the `done` after it, which the
  interface links). An abort (a stop) throws the browser's `AbortError`, which the interface ignores.
- `ui/health.js` starts on boot, before the data loads; the box subscribes to its state.
- **Bot check:** `ui/turnstile.js` renders Cloudflare's invisible widget in `execute` mode on the first focus,
  key or pointer press on the box or the examples, and fetches a token ahead. Each question takes the token,
  which resets the widget and fetches the next one at once. A `403` gets one more try with a new token; no
  token (script blocked, widget error or timeout) sends nothing and shows the bot-check message. On a local
  host the widget uses Cloudflare's invisible always-pass test key (the same host check that picks
  `demo-data/`); the production site key comes with the deploy, and until then production has no token and the
  gate refuses every question.
- The conversation id is a UUID from `crypto.randomUUID()`, created on the first question and kept in
  `sessionStorage` under `conversation`, with the time of the last question sent under `conversation-asked`;
  with storage blocked or full, both live for the page view. Each question first compares that time with
  `SESSION_TTL` (a constant in `data/api.js`): past it, the question goes with a new id, and the panel opens
  with the "new conversation" notice above the answer. The "new conversation" button in the panel's header
  makes a new id, stops the question in flight, and clears and closes the panel, with no notice.
- Health is checked on load; while offline, again every `HEALTH_POLL_INTERVAL` and when the tab
  regains focus or becomes visible. There is no polling while online.
- A question's outcome is fresher than a health check already in flight. A question that finds the API
  unreachable sets offline at once; one that gets a stream while offline asks for a check (the API answers,
  maybe in search-only mode), and so does one while degraded. Checks never overlap: one requested during
  another runs after it, and when a question's outcome came during a check, that check's result is dropped,
  so the state never goes back to an older one. A health request that hangs past 10 s counts as offline.
- A hit whose chunk isn't in the loaded corpus (a version activated after the page loaded) shows as a
  passage by the title the stream sends, with no text, link or brain point.

**The box while a question runs** (F05-T37). One question at a time (zorzo-api LLD "Front against the API",
"Asking"); how the box does it:

- From the question's start (before the bot-check token) until it ends, the box is busy: the form has
  `aria-busy="true"` and `is-busy`, the field is `readOnly` (not `disabled`: it keeps its text, its focus and a
  phone's keyboard), the send button is `disabled`, and the stage has `is-asking`, which dims the example buttons
  (under the box and in the panel) and the suggestion and marks them `aria-disabled="true"`. A submit, an example
  or a suggestion while busy is ignored.
- The working sign sits on the box, where the visitor just typed: the button's `↵` gives way to a spinning mint
  ring, its accessible name becomes `hero.answering` ("Answering…" / "Respondendo…"), and the box's border turns
  mint and breathes (1.6 s). With `prefers-reduced-motion` the ring and the border stay still. The steps panel
  keeps its place and look.
- The box is free again when the panel has rendered the reply (straight after the stream when a draft opened the
  panel, otherwise after the token flight lands), on an `invalid` with its message under the box, and on every
  stop: the steps panel's ×, the answer panel's close and "New conversation", which abort the stream. Offline
  keeps the field and the button disabled whatever the busy state.

**Answer panel.** What each event does is in zorzo-api's LLD, "Front against the API"; how it is drawn:

- **One body under a fixed header** (F05-T10). The header (the question, "New conversation" and ×) doesn't
  scroll; everything under it is one body (`.ans-body`, `#ansBody`): the text, the notes, the sources, the
  contact options and the trace link. The panel is a flex column with its `max-height` on desktop and its
  `top`/`bottom` on a phone; the body is `flex: 1 1 auto; min-height: 0; overflow-y: auto;
  overscroll-behavior: contain`, so the panel never grows past its box (never over the question box), and the
  sources list has no scroll of its own, so it is as tall as its items and never collapses under a long text.
  The question in the header is clamped to two lines (`-webkit-line-clamp`, with `line-clamp`), its whole text
  in the header's `title`. Opening the panel for a question and drawing the checked answer each put the body
  back at its top; while the draft streams the body doesn't follow its end. A citation opens its item, then
  scrolls it into the body's view (`block: "nearest"`), so its whole passage shows; the body moves away from the
  mark. A source's hover line follows the scroll and isn't drawn while the item is out of the body's box.
  `scrollbar-gutter` (Baseline 2024) isn't used: the scrollbar is thin.

- The first `token` opens the panel at once (no token flight), marked "checking against sources" in a note
  under the text; each token is appended as plain text.
- At the end of the stream the draft and its note are cleared, whatever the outcome, and the checked answer
  is drawn in place: one span per claim, each with citation buttons numbered by first use across the claims
  that stay; an `unsupported` claim is struck through with "removed: not supported by the sources" and no
  citations, and adds no number; the `gap` claim is a plain note on its own line.
- Under the claims, the cited sources only, in citation order; a citation opens its source's item (the
  whole passage, its title and link from `corpus.json`), closing any other, and fires its brain point. The
  link is `siteLink(source_url)` (`util.js`): only `http` and `https` (else no link, as for a URL that doesn't
  parse); a page of the site's own domain (the host of `SITE`, `src/lib/site.mjs`, with its port) opens on the
  serving origin, `location.origin` + path + query + fragment, concatenated, never resolved, and a path that starts
  with `//` stays as written; any other host as written. The link's text is the URL it opens (zorzo-api LLD
  "Published data", "Links to the site's own pages").
- A claim's tool sources (`tool_sources`, zorzo-api F04-T04) share the citation numbers with the chunks, by
  first use; within a claim its chunks come first, then its tool sources, since the event carries them as two
  arrays. A tool source's item is "[n] <the tool's fixed label>" ("Projects list") and, when its URL is `http`
  or `https`, the URL as a link in a new tab (`rel="noopener"`), the rule of a chunk's link; it has no text to
  open and no brain point, so its item is a `div`, not a control, and the only keyboard stop in it is the link. A reused answer draws its tool sources the same way, since nothing is looked up.
- Each `tool` event is one line of the steps list: drawn on `start` as "<label>…", completed in place by the
  end with the same `i` as "<label> · <status>" (the time, "reused" for a cached result, "nothing found",
  "unavailable", "refused"), and marked "cut" when the stream ends with it still open. The label is a fixed
  catalog text per tool from `i18n.js`, filled only with the document's title from `corpus.json`
  (`get_document`), a kind name from the catalog (`search_corpus`) or nothing; an unknown tool shows its
  registry name and an unknown document or kind shows as sent, never model text. Refused and unavailable lines
  take the `warn` class. Tool lines, like every other steps-list line, keep the language they were drawn in.
- A reused answer (`done.cached`) is the same claims with a "reused answer" note under the text, and the steps
  list adds "reused a verified answer to the same question" (the `cache` stage prints like any stage). Its
  stream has no `retrieval`, so a citation's passage and title come from `corpus.json` by chunk id; a chunk
  the page's corpus doesn't have shows by the title in the stream, which a cached stream doesn't carry.
- An abstention shows "not in my sources" and the closest passages; a decline, its message. Both, like every
  other reply, end with the contact options of `done` (the `.ans-contact` list), with no separate `#contact`
  note; a `done` with no options gets one link to the page's `#contact` section in that list instead.
  `done.notice: no_context` replaces the abstention with its message and the example questions;
  `done.notice: other_language` adds its line as a note right above the answer text.
- A block shows its layer and reason in warn style, then one note, "See the defenses page · A mistake? Get in
  touch:", with the contact options of `done` right under it; the defenses link is `/dash/defenses?lang=<en|pt>`
  in the page's language, like the trace link (zorzo-api F04-T08).
- A drafted answer whose `done` says `answered` with no claim is drawn as a failure: the "something went
  wrong" message in warn style, the trace link from `done.trace_id`, and no contact options. A `done` with
  `notice: no_context` is not: it shows its message and the example questions, as above.
- Every reply whose `done` names a trace ends with the link to it, `/dash/t/<id>?lang=<en|pt>` in the page's
  language (a failure puts it under its reason).
- Every text from the stream goes into the page as text nodes (`textContent`, `append`), never as HTML.

**Below the hero.** The hero's navigation (`nav.sections`) has one link per section (career, projects, FAQ,
contact) to its id; each `.block` has a negative `scroll-margin-top` that cancels its top padding, so a link puts
the section's heading 24 px from the top of the screen; a last section shorter than the screen (contact) can't
scroll that far, and its link lands with the page scrolled to its end and the heading in view. Section text has no reading measure: it runs to the
1120 px column's edge, which the career strip spans. Sections keep their own height (no fold to the screen's).
Projects is a list of native `<details>`, the name, line and language in the summary, the longer text and the
public links inside; the FAQ and the narrative get theirs from the build (section 6). The career section opens
with the lede, the remote-work line (`.lede-sub`) and, right under it, the hiring line (`p.hire`, F05-T21): the
availability first, in `<b>` (`career.available`), then the time zone, the English level and the hiring model
(`career.hire`), from the strings file. In the contact section, the one paragraph (`contact.body`) is followed by
the two offers (`ul.offers`, one `<li>` each, its title in `<b>`: `contact.offers.long`, `contact.offers.short`),
then the links.

- **Parts** (`ui/disclose.js`, `initDisclose(root)`): a click on a part's summary (Enter and Space click it too) is
  taken over: the part's height and its content's opacity animate with the Web Animations API over 240 ms, and
  `open` is set at the end of a close (at the start of an open, to measure it); a click during an animation turns
  it around from where it is. A click on a link inside a summary is left alone, so the link navigates. With
  reduced motion, or without JavaScript, the native toggle stays. Find-in-page opens a part natively.
- **Entrance** (`ui/reveal.js`, `initReveal(blocks)`): without reduced motion it sets `reveal` on `<html>` and
  watches each `.block` with an `IntersectionObserver`; a block gets `is-in` the first time 15% of it is visible
  (or, for a block too tall for that, a part as tall as 15% of the screen), and its children fade in from 24 px
  lower over 500 ms. The children move, not the block, so a link scrolls to where the heading rests. The hiding
  rule applies only under `html.reveal` and not in print, so a page without JavaScript, a printed page, or one
  where the module never ran shows every section.
- **Career strip** (`ui/career.js`, `initCareer(root)`): each `.seg` and its `.roles li` share a `data-role`
  (`government`, `instrodi`, `alert`, `aleo`, `titan`). A pointer over the strip picks the stretch whose span holds
  its x, or the nearest one in a gap, so the short stretches can be hit; the stretch and its card get `is-lit`, and
  the pop-up (`.strip-tip`, inside the strip, so aria-hidden with it) reads the card's name and period joined by
  " · ", placed above the stretch's center (below the strip, class `below`, when the room above the strip on screen
  is less than the pop-up's height, checked again on each scroll while it shows) and clamped to the strip's box. A
  mouse or pen shows it on `pointermove` and clears it on `pointerleave`; a pen `pointerdown` shows it too and keeps
  it through that pen's `pointerleave` as it lifts, until a tap elsewhere or, for a pen that hovers, a `pointermove`
  or `pointerleave` without contact (`buttons & 1` is 0) more than 4 px from where it lifted (`pointerup`), after
  which hover rules apply; a touch `pointerdown` shows it, a second tap on the same stretch or one outside the strip
  closes it, and the page never scrolls to the card. A change of the layout's width (`clientWidth`) closes it; a
  change of height alone (a phone's address bar) or a pinch zoom doesn't. A card under the pointer or with focus
  lights its stretch; the module gives each card `tabindex="0"`. Transitions take 150 ms, none with reduced motion;
  without JavaScript the pop-up never shows and the cards aren't focusable. No stretch or card is marked current:
  the strip ends where the last contract ended, and its end label is that year, as the other labels are
  (F05-T21). A role's part-time phase that overlaps another role's stretch is drawn as a lead-in (`.seg-part`, the
  role's `data-role`, not a `.seg`): a thin dashed line under the overlapped stretch, up to the role's own
  stretch; the pointer never picks it (the pick reads only `.seg[data-role]`, so the stretch above it keeps its
  hits), and it lights with its role (`titan`: its part-time contract from March 2024, under `aleo`).
- All three start in `main.js` before the published data and the brain, so none waits for them.

**Example questions.** A list under the question box, in the page's language, hidden while an answer is
open; clicking one asks it. While offline every example list is hidden, the answer panel's too. The box, the
intro and the hub links sit above the list by its measured height (`--ex`), which stays reserved while an
answer is open, so nothing moves when one opens. Narrower than 17:20, or under 520 px tall, the list shows
three examples, so the free-tier notice doesn't push the box onto the intro.

**Free-tier notice.** A short paragraph between the box's notices and the example questions, always shown and
linked to the input with `aria-describedby`, and the full text, with the providers named, in the footer
(zorzo-api LLD "Front against the API"). Without JavaScript it is hidden with the box.

## 3. Brain data

Situation: existing.

`public/assets/data/brain.json` (served at `/assets/data/brain.json`) holds what comes from the mesh; the corpus is placed in the browser, so a new corpus
version reaches the brain with no front build (zorzo-api ADR 0010).

- **brain.json:** `dust` (7,000 surface points, denser on the gyri crests) with `bright` (convexity, 0–1);
  `pools`, per region, crest points in farthest-point order; `hubs`, seven fixed points for the navigation
  cards (`resume`, `projects`, `how`, `blog`, `contact`, and `built` and `evaluated` on the back half, brain
  `x > 0`, for two blog series). Coordinates are packed as integers over `q`. Built by `tools/build_brain.py` from
  the source mesh.
- **Hubs:** the list, each hub's region and the point where its search starts, and the snap to the nearest surface
  point (pushed out ×1.03, 4 decimals) live in `tools/hubs.py`, which `build_brain.py` imports. `uv run
  tools/hubs.py` re-places the hubs in the committed `brain.json` against its own `dust`, with no mesh, and leaves
  `dust`, `bright` and `pools` as they are; a hub snapped to the 3-decimal `dust` differs from one snapped to the
  mesh's points by under 0.001 brain units. A hub's card text is in `src/scripts/i18n.js`; an optional `label`
  (shorter than the card's `title`, e.g. the series name for `built` and `evaluated`) is what its point's label
  shows, so the seven labels don't overlap at 390 × 844 or 1440 × 900.
- **Region of a chunk,** from its document kind:

  | Kind | Region |
  | --- | --- |
  | `resume`, `narrative`, `faq` | frontal |
  | `project_doc`, `repo` | temporal |
  | `site_doc` | parietal |
  | `post` | occipital |

- **Position:** a region's k chunks take its first k pool points, which are evenly spread because of the
  farthest-point order. Chunks and points are matched in angular order (chunks by the direction of `p`,
  points around their centre), so chunks close in embedding space sit close on the surface. More chunks than
  pool points reuse the pool, slightly further out.
- **Axons:** each chunk links to its 2 nearest neighbours by `p`, drawn as curves bending toward the centre.
  An impulse travels them breadth first.
- **Entities:** `public/assets/data/entities.json` (names and types: companies, technologies, concepts, projects) is
  front data. Each entity links to the chunks whose heading or text names it (whole words, ignoring case and
  accents) and sits inside the brain near them. They light up when a question names them and in the "graph"
  step.
- **Effects** (all kept from the prototype): dust with gyri brightness and the circuit-board back half; chunk
  points; entity points; axons; hubs with labels and cards; idle sparks; impulse waves on a tap and on a
  question; drag, tilt and idle sway; tokens flying from the box to the chunks; citation lines from a passage
  to its chunk; the background glow following the brain.
- **What stays lit after a reply** (F05-T10). `ask.js` computes the reply's chunks once, when it draws the reply:
  `cited` (chunk → citation number, the chunks the published claims cite, in citation order; a chunk only a
  removed claim cites is not cited) and `retrieved` (the hits with a brain point that aren't cited; every hit in
  an abstention or a search-only reply). It calls `scene.hold({cited, retrieved})`, which replaces what stays lit:
  a cited point at full glow (`GLOW_CITED`) tinted amber (its colour attribute set to `CITED_COLOR`, deeper than
  `--amber` because the shader mixes a hot point toward white, so it is drawn as the citation marks' amber); a
  retrieved point at a soft glow (`GLOW_RETRIEVED`) in its region's colour; every other chunk at rest
  (`GLOW_REST`). A cached answer holds its cited chunks only (no retrieval); a failure holds nothing; a block, a
  decline, the contact reply and `no_context` hold what they found. Closing the panel and "New conversation" clear it
  at once; a new question clears it, with the reply's relations, only once the API takes the question (its stream
  starts, or it fails with anything but a 422): a refused question (422) leaves the panel, the lit chunks and the
  cards as they were, since the panel still shows that reply (owner's decision, 2026-12-14). The wave on a
  reply's arrival starts from the first cited chunk, else the first retrieved. Hover brightens a point and,
  leaving it, puts it back to its own state. The constants are in `scene.js`.
- **The wave never holds.** `impulse(start, depth)` flashes its start and the neighbours it reaches as it passes
  (the flash and the axon trail fade) and never changes what stays lit: a token's landing, a source's click and a
  tap leave the reply's lit set as it was.
- **Chunk card.** A tap on a chunk's point (`pick`, front side only) opens the card the hubs use (`#card`):
  "<title> › <last heading>", the chunk's text cut at the last space before `CARD_EXCERPT_CHARS` (160, in
  `hubs.js`) with "…", one line on how it relates to the reply on screen ("Cited in this answer as [n]", "Found
  for this question, not cited in the answer", "Not part of this answer"; none with no reply or after a
  failure), and the source's link (`siteLink`, in a new tab). `startAsk` returns `{ relation(k), onChange(fn) }`;
  `main.js` starts the hubs after it and passes them, so the scene still imports neither. A chunk never opens on
  hover (hundreds of points under a moving pointer would flicker cards); a hub still does. A card closes on a
  tap on empty space (hub cards too), on a tap on another point (which replaces it), when the pointer leaves the
  point-to-card corridor, when the reply's chunks change (chunk cards) and when the brain fails. It is placed by
  the hub card's rules; on desktop with the answer open its left edge stays right of the panel; it draws above
  the panel (`z-index` 7), so on a phone it may cover the panel until closed.
- **Budget:** 3 draw calls, attributes updated on events only, three quality tiers that drop dust when the
  frame rate falls, drawing paused when the hero is off screen or the tab hidden.

## 4. Without 3D

Situation: existing.

- The brain runs only when WebGL is available and the visitor has not asked for reduced motion. Otherwise the
  still image (`/assets/poster.webp`, made by `tools/make_poster.py`) stays, the hub links show as plain links
  (the résumé, LinkedIn, GitHub, the blog, `/blog/how-the-site-works/`, the link of the brain's "How this site
  works" card, and the pages of the two series the `built` and `evaluated` cards open, named by the series in the
  page's language), and the question box, the steps panel and the answer panel work the same (F01 PRD, story S11).
- Any brain failure (a lost WebGL context, a shader the GPU can't compile, an exception in the frame loop)
  stops the loop, hides the canvas and tells the interface, which continues on the path without 3D.
- If the module never runs (blocked script, old browser), an inline script shows the still image and the plain
  links after 6 s, and the typed line shows whole, in the page's language (its `data-text`).

## 5. Development data and tests

Situation: existing.

- **Production:** the front reads `/data/manifest.json` and the folder it names, published by the ingest to the
  data bucket and served by the edge function (section 9 "Edge function", "Data route").
  Without it (before the first publish, or a failed request) the corpus is empty: the brain has no chunk
  points and every question finds no sources, but the page works. `data/` and `demo-data/` are not part of the
  build.
- **Locally:** `npm run serve` builds the site into `dist/`, then `tools/serve.py` serves it (`--root DIR` for
  another build), maps `/data/` and `/demo-data/` to the repository's folders, and forwards `/api/*` to the API
  (`API_URL`, by default `http://127.0.0.1:8000`), streaming the response, and `/dash/*` to the dashboard
  (`DASH_URL`, by default `http://127.0.0.1:8001`, zorzo-api's compose `dashboard` service; `GET`, `HEAD` and
  `POST`, the bare `/dash` too), so the page and the trace link have one origin as in production. One normalized
  path decides both the route and the file: a dot segment under `/data/` is a 404, and `/dash/../api/…` reaches
  the API. A repository file is sent with `X-Content-Type-Options: nosniff`, typed by the name asked for. Without the API the page is offline; the brain still draws.
  `data/` is a copy of the API's `DATA_DIR` (git-ignored). When its manifest is missing (404), and only on a local
  host, the front reads `demo-data/`: the prototype's corpus (127 chunks of the résumé, the Prosa README, the
  GitHub profile and the first site spec) converted to the published format by `tools/convert_mock_corpus.py`,
  so the brain looks as it does today until the real corpus exists. `demo-data/` is never deployed.
- **Two builds in the tests.** The build tests (`tests/build/`, `node:test`, `npm run test:build`) run `astro
  build` and `astro sync` into temporary folders, each run with its own content cache (`ASTRO_CACHE_DIR`), with `SITE_ROUNDS` pointing at a copy of `tests/fixtures/rounds/`
  and `ZORZO_API_DIR` at a copy of `tests/fixtures/zorzo-api/` made into a git repository at the start, so the
  commit can be read, and `SITE_FIGURES` at an empty folder unless a test copies `tests/fixtures/figures/` (the
  figures file of `notes-on-the-site`, with a cover, a subtitle, a PNG figure, a diagram pair and the moving diagram
  pair, the diagrams drawn from `tests/fixtures/figure-specs/`, the moving one a copy of the real "path of a
  question"; F05-T12). The fixture round `2026-12-04-first-round` has a figures file (a subtitle and one PNG
  figure; from F05-T16 also a search title, a primary term and `2026-12-18-second-round` as related, a round naming only
  a round, since the rounds build without the corpus posts; the fixture post's file names `built-one` and the first
  round), `2026-12-18-second-round` none (the default art). The corpus post fixtures (`tests/fixtures/corpus-posts/`: a
  post pair, a series of two pairs and a `site_doc` pair) are copied into the checkout only by the tests that ask
  for them (`fixtureApi({ posts })`), so the other tests build without them: `site.test.mjs` checks the pages, the alternates, the sections, the measurements and the Markdown
  rules; `content.test.mjs` changes one thing per case and expects the refusal naming the file;
  `results.test.mjs` checks `resultsView`'s grouping on results written in the test;
  `search.test.mjs` (planned, F05-T16) checks the search tags, the structured data, the sitemap, `robots.txt`, the
  feeds, `llms.txt` and the related posts on the fixture site, and `checkSite`'s findings on a copy of its output
  with a canonical, a JSON-LD script or a sitemap entry removed. The fixture round
  `2026-12-18-second-round` holds, besides its judge file, the nine route results files of the real round
  `2026-12-07-free-models-round-1`, as the eval wrote them but for `eval_set`, set to the fixture's, so its post
  keeps one provenance line: the widest stage a real round has had (nine candidates, four with eight metrics in two
  languages), the longest name and the longest failures cell (F05-T13). The browser tests
  run against a build made with the fixture rounds (`npm run build:test`, into `dist-test/`, the sections and the
  corpus posts from the checkout at `ZORZO_API_DIR`), which `playwright.config.ts` builds and serves first, so a
  real round never breaks them. `tools/build-test.mjs` makes that build: it copies the checkout's domain folder and
  the figures (`src/content/figures`, or `SITE_FIGURES`) into a temporary folder in `.test-tmp/`, adds the fixture
  post `notes-on-the-site` (both languages) and its figures folder, builds from the copy with the checkout's own
  commit (`ZORZO_API_COMMIT`, which `apiCommit` records as given only for a checkout inside `.test-tmp/test-build-*`, so
  a value set anywhere else never replaces the git reading) and removes the copy; it stops, naming the file,
  when the checkout or the figures already hold that name, so a real post is never replaced (F05-T11, owner
  2026-12-14). The checkout is never written; CI also runs `npm run build` on the real rounds and zorzo-api `main` (`npm run fetch-api`), so the real site
  must build.
- **Browser tests:** Playwright answers `/data/` requests with `tests/fixtures/data/`, the published data of
  zorzo-api's fixture corpus produced by the real ingest with the fake embedder, and `/api/` requests by
  interception: health as each test needs it, Turnstile's script by a stub that hands out a new token after each
  reset (`tests/e2e/outside.mjs`, which `fixtures.ts` and `tools/capture_figures.mjs` share), and the question with a stream from `tests/fixtures/streams/`. Those are recorded from the
  real API in search-only mode over the same database (`tools/record_streams.py`), byte for byte, so the hit ids
  match the fixture corpus; `error.sse` is written by hand, since the API sends `error` only on a bug, and so are
  `answer.sse`, `abstained.sse`, `declined.sse`, `contact.sse` (with its `contact_options` tool events),
  `tools.sse`, `tool-failures.sse` and `long-answer.sse` (five claims, about 400 words, for the panel's layout), which need models, with ids from the same fixture corpus. Every event of
  every stream validates against the copy of zorzo-api's `contracts/sse-v1.schema.json` next to them
  (`streams.spec.ts`, with Ajv). `language.spec.ts` covers the switch and the root's redirect, `origins.spec.ts`
  the single origin and the recorded commit.

## 6. Corpus sections

Situation: existing (F02-T02; built by Astro since F05-T01; in parts since F05-T06).

The FAQ (`#faq`, its own section between "projects" and "contact") and the career narrative (`#narrative`,
inside `#career`, after the roles list) are built from zorzo-api's corpus files at each site build, in the
page's language. The rules the build keeps (review flag, escaped text and allowed tags, links only to the
domain's `link_hosts`, the recorded commit, the `?lang=` anchors) are in zorzo-api `docs/lld.md`, "Published
data", "FAQ and career narrative on the site". How it does it:

- **Input:** the `sections` collection (`src/content.config.ts`) globs `corpus/{faq,narrative}-{en,pt}.md` in the
  domain folder of the checkout at `ZORZO_API_DIR` (section 1). Its schema checks only that `reviewed_by_owner`
  is `true` and `lang` is one of `en` and `pt`, letting the ingest's other keys through; a loader step checks
  that `lang` is the file's language and that all four files exist. The ingest gate stays the authority on
  everything else. A refused or missing file fails the content sync, and so the build, naming the file.
- **Output:** `CorpusSection.astro` writes `<div class="doc" lang="en">` (or `pt-BR`) with the rendered
  Markdown. Headings shift down two levels (`#` becomes `h3`, capped at `h6`). The Markdown pipeline gives
  headings ids; they are dropped, so no id inside the generated text can clash with the page's own.
- **Parts** (`disclosure.mjs`, after the other three plugins, on the section files only): the FAQ's title (its
  `#` heading) is dropped, since `#faq`'s own heading names it, and each question (`##`) with the blocks under it,
  up to the next heading of its level or above, becomes `<details><summary><h4>question</h4></summary>…</details>`.
  The narrative keeps its title and first paragraph, and everything after them goes into one
  `<details class="read-more">`, whose summary holds "Read more" and "Read less" ("Ler mais", "Ler menos", from
  `src/i18n/<locale>.json` by the file's `lang`), the styles showing one per state. The plugin adds only these
  elements, as tree nodes around the filtered output, so the escape, allowlist and link rules hold inside them.
  They open and close in the page (section 2, "Below the hero").
- **Filter** (`src/markdown/`, run by the content sync on every Markdown file, the mode read from the file's
  path: the four FAQ and narrative files, `sectionFiles()`, are sections, any other file a post, a corpus post
  included, so a file the build doesn't expect gets the stricter rules): `allowlist.mjs` keeps headings,
  paragraphs, lists, `strong`, `em`, tables and links, with no attributes but a checked `href` and an ordered
  list's `start` when it is not 1; a post also keeps inline code (`<code>`), code blocks (`<pre><code>`, their
  language and meta cleared, so no highlighting and no `class`) and block quotes (the callout, section 7), while a
  section keeps them as text, as below; an image keeps its alt text, code its content as a paragraph, a blockquote its
  inner blocks, GFM's strikethrough its text with its tildes, task boxes and footnotes their text, and a rule is dropped; raw HTML stays
  text, escaped when written. `links.mjs` keeps a link only when it is `http`/`https` to a `link_hosts` entry or a
  subdomain of one, and otherwise keeps its text; a bare URL or email in the text (a GFM autolink literal) stays
  text. `headings.mjs` does the shift.
- **Styles:** `.doc` and `.narrative` in `src/styles/styles.css`, with no reading measure on the home page; the
  table's cells wrap, so it fits a 360 px screen.

## 7. Blog

Situation: existing (F02-T14; built by Astro since F05-T01; corpus posts since zorzo-api F04-T09). Why the blog
exists and what a round measures are in zorzo-api's F02-T14 plan
(`docs/features/02-transparency/tasks/14-model-eval-per-stage/plan.md`); the rules a corpus post keeps, whatever
this code, are in zorzo-api `docs/lld.md`, "Published data", "Corpus posts on the blog".

- **Input:** one folder per round, `src/content/rounds/<YYYY-MM-DD>-<slug>/` (lowercase letters, digits and
  hyphens in the slug; a real date), or the folder `SITE_ROUNDS` names (the tests). It holds one or more results
  files (`*.json`, one per stage and candidate, written by zorzo-api's stage-candidate eval; no question or answer
  text) and `post-en.md` / `post-pt.md`. The `posts` and `results` collections glob them; `link_hosts` comes from
  the zorzo-api checkout (section 1).
- **Corpus posts:** the files of kind `post` in the domain's `corpus/` folder, selected by their front matter
  (`corpusPostFiles()`, never by name), as the `corpusPosts` collection. Each is an `en`/`pt` pair `<base>-<lang>`;
  `<base>` is the page's slug. Its loose schema checks `doc_key`, `title`, `kind: post`, `lang`,
  `reviewed_by_owner: true`, `updated`, `source_url`, and `series` with `part` (both or neither, `part` from 1),
  letting the ingest's other keys through. Claude drafts a post from the HLD, the LLD and the code; André reviews
  it in zorzo-api, where its text lives: zorzo-site keeps no copy.
- **Who writes the text:** Claude drafts `post-en.md` and `post-pt.md` from the results; André reviews them and
  sets `reviewed_by_owner: true`. The numbers are never in the text: the tables come from the results files.
- **Refusals:** the content sync fails, and so the build, with an error naming the file, when a text's front
  matter is not exactly `title` (non-empty), `date` (the folder's date, written `YYYY-MM-DD` in a YAML front
  matter, quoted or not, as its own value: a timestamp, an alias, a key from a `<<` merge or an impossible date
  such as 2026-11-34, which YAML would roll over, is refused; a `+++` TOML front matter too), `lang` (the file's language) and
  `reviewed_by_owner: true`; when a text has raw HTML or a link to a host outside `link_hosts` (or not
  `http`/`https`), since a post is text the owner reviews in this repository and a silent change would hide the
  mistake; when a results file is not JSON or does not match its strict schema (zod, `astro/zod`) field for field:
  the fields, their types and the rules between them are zorzo-api's results file (zorzo-api LLD "6.12 Eval
  run", "Stage-candidate run"), with no unknown or missing field; besides, a `round` later than the day after the
  folder's date and a metric value or target of 1e21 or more in size are refused; when two files of a round have the same stage and candidate; when
  a round has no results file or misses a post; when a folder name is not `<YYYY-MM-DD>-<slug>`. The schema sees
  only the data, so the checks against the file and folder names, and those across a round's files, run in a
  loader step around the glob loader (`checked` in `src/content.config.ts`).
- **Corpus post refusals:** the same sync fails, naming the file, when a corpus post lacks
  `reviewed_by_owner: true`; has a `lang` or `doc_key` other than its file's; lacks a `title`, or an `updated`
  date written `YYYY-MM-DD` (read as written, like a round's `date`); has a `source_url` other than
  `https://zorzo.dev.br/blog/<base>/` (`en`) or `https://zorzo.dev.br/pt/blog/<base>/` (`pt`); has a heading that
  repeats its title; has raw HTML or a link outside `link_hosts` (the post rules); lacks its other language, or
  its twin isn't of kind `post`; takes a round folder's name as its base (both are named); is named `series`, the
  folder of the series pages; or breaks a series rule:
  the two files of a pair have different parts, the parts of one series in one language aren't 1 to n each once,
  or one series' twins carry two series names, or two series' English names make one slug (a file of each is
  named), or a series' English name has no letter or digit and so makes no slug (the file and the name are named).
  When the corpus has posts, it also fails, naming the slug as a brain hub series, when either series of
  `src/scripts/hub-series.js` (the `built` and `evaluated` hubs) is not among the corpus's series, so a renamed
  series never leaves a card at a 404; a corpus with no post builds, an empty blog.
  A corpus post's file is named `<base>-<lang>.md`, its `doc_key`;
  another name stops the build. A result's `tokens_out` and `seconds`,
  `value`, `target` and `passed` (`target` and `passed` null for a reported metric) and `p50_ms` / `p95_ms` may be
  null. A file's `round` is the UTC date of its run: a round's runs may span several days, and the folder's date is
  the post's date, in the owner's local time (Brazil, UTC-3), so a run in his evening can carry the next UTC day;
  the one day of slack accepts any run on that next UTC day. JSON itself doesn't tell `1` from `1.0`, so a whole number is accepted
  where a float goes, and a repeated key keeps its last value.
- **Output:** `/blog/` and `/pt/blog/`, the posts newest first (rounds by folder name, so two rounds of one date
  list in reverse slug order), or "First post coming soon" / "Primeiro post em
  breve" when there is no round; `/blog/<round>/` and `/pt/blog/<round>/`, one page per round and language. Each
  post page (F05-T11, the owner's mock in the site's palette) has the bar (the way back and the switch), the hero
  (`PostHero.astro`, `header.post-hero`: the cover art, F05-T12, below; the kind pill, the index's group name in the page's language, "Model
  rounds" / "Rodadas de modelos" or "How it works" / "Como funciona"; the date line; the title as `h1`; on a corpus
  post in a series, the series line; then the author, F05-T15: `PostAuthor.astro`, `.post-author`, his photo
  round at 2.5rem, his name as text and the role line of the page's language, `blog.author.role`), the contents (below), the prose (the Markdown through the post rules: `#`
  becomes `h2`, the pipeline's heading ids dropped and each `h2` given the page's own, below) and the measurements (`Results.astro`, drawing `resultsView` of `src/lib/results.mjs`; F05-T13): the provenance
  line, then per stage in the order route, answer, judge (a stage with no candidate is not drawn), under its `h3`
  "Stage: <stage>" / "Estágio: <stage>":
  - **Metrics** ("Metrics" / "Métricas", an `h4`, left out with its tables when no candidate of the stage has a
    metric): one `table.results` per metric, its `<caption>` the metric's name as the results file writes it (not
    translated), its head "Candidate" / "Candidato" and one column per language, headed by the language's code; one
    row per candidate that has the metric in at least one language (`th scope="row"`, sorted by name), each cell
    the value, target and verdict, "reported" or "not measured · target …", and a dash for a language the candidate
    has no entry for. A candidate with no metric is in no table: its runs list says why. The metrics take the order
    first seen over the stage's candidates by name, each file's metrics in file order; the languages, first seen over
    the same walk, so a third language adds a column with no code change.
  - **Runs** ("Runs" / "Execuções", an `h4`): `ul.runs`, one item per candidate of the stage, sorted by name: its
    name, then a `<dl>` of eight pairs, each a `<div>` with its `<dt>` and `<dd>`: probe verdict, requests and
    successes, p50 / p95 ms, failures by kind, failed-to-measure cases, run date (UTC), and the commit and the
    models config it ran on (each cut to 12 characters). The run's date, commit and config stay together and in
    that order, last; nothing is deduplicated, so a commit every candidate shares is still shown per candidate.

  The measurements' `h2` has the id `results`. A corpus post's page, `/blog/<base>/` and
  `/pt/blog/<base>/` (`CorpusPost.astro`), has the bar, the hero with "Updated {date}" / "Atualizado em {date}" from
  `updated` and the series line when it has a series, the contents, the prose from the corpus file through the post
  rules, with its figures, and then the series links; no measurements.

  **Title, description and related posts** (planned, F05-T16): a post's `<title>` and `og:title` are its figures
  file's `searchTitle` in the page's language, else `<title> · André de Castro Zorzo` as before; its description and
  `og:description` are its `subtitle`, the summary under its title, else its title. After the series links (or the
  measurements, on a round), `PostRelated.astro` writes `nav.post-related`: an `h2` "Related posts" / "Posts
  relacionados" (`blog.related`; no contents entry, its id in `PAGE_IDS`), and a list linking each related post, in
  the file's order, by its title in the page's language; a post without `related` writes none. The byline follows.

  **The end of a post** (F05-T15): `PostBody.astro` writes `PostByline.astro` last in the article column
  (`.post-main`), after the measurements or the series links, so it starts at the prose's left edge at every
  width: `footer.post-byline` with the author's name, a link to the home page of the page's language, then
  `ul.post-profiles`, the LinkedIn and GitHub links (`PROFILES`, `src/lib/site.mjs`, the home page's), each an
  inline stroke SVG icon (`aria-hidden="true"`, `focusable="false"`, no icon library) named by its `aria-label` in
  the page's language ("LinkedIn profile" / "Perfil no LinkedIn", "GitHub profile" / "Perfil no GitHub",
  `blog.author`). A post page has no blog footer (`BlogShell`'s `footer={false}`), so one name ends the post; the
  index and the series pages keep the footer, its link home at the gutter, where their content starts.

  **The cover** (F05-T12): `.post-cover` (`data-cover="own"` or `"default"`) holds the post's own cover, or the
  blog's default art (`src/assets/cover-default.svg`: the covers' room, glows and ribbons with no screen; alt text
  `blog.cover.defaultAlt`), as an `<img>` through `astro:assets`: a raster at `COVER_WIDTHS` (those over the source
  dropped), `sizes` `COVER_SIZES`, quality `COVER_QUALITY`, WebP, `priority` (`loading="eager"`,
  `fetchpriority="high"`); an SVG passed through as one file. From 64rem it is a layer behind the hero's text,
  `object-fit: cover`, `object-position: right center`, under a scrim from the left (`--band` at 0.92, 0.8 at
  35 %, 0.55 at 48 %, transparent at 65 %), the band at least `clamp(24rem, 30vw, 34rem)` tall and its text box at
  most 36rem wide, starting at the page's gutter, with the bar's logo, over the art's empty dark left side, not at
  the article's column (owner, 2026-12-15); below 64rem a full-width 16:9 block at the top of the hero, the text below it. After the title,
  `p.post-subtitle` holds the subtitle in the page's language when the post has one. The image holds no text: the
  pill, the title and the subtitle are the page's.

  **The cards** (F05-T29): the index and the series pages show each post as a card (`PostCard.astro`, one
  `li.post-card` with `data-cover="own"` or `"default"`): its cover, or the default art, at 16:9 and decorative
  (`alt=""`: the title names the card, and the cover's alt text stays on the post's hero), then the date with the
  hero's text, the title as the card's only link (its `::after` covers the card), the subtitle when the post has one
  (`p.post-card-summary`) and the series line as plain text when it is in a series. A cover is an `<img>` through
  `astro:assets` at `CARD_WIDTHS` (those over the source dropped), `sizes` `CARD_SIZES`, quality `COVER_QUALITY`,
  WebP, `decoding="async"`; the default art is passed through as one file. The first `CARD_EAGER` cards in page
  order are `loading="eager"`, the rest `lazy`, none `fetchpriority="high"`. `cardOf(locale, post)` in
  `src/lib/blog.mjs` builds a card's data for a corpus post or a round, so both pages build a card one way.

  **Social preview:** a post with its own cover has `og:image` (`OG_IMAGE`: the cover cut to 1200 × 630 by
  `getImage`, `fit: "cover"`, JPEG at quality 80, at most `OG_IMAGE_MAX_BYTES`), absolute on the site's origin,
  with `og:image:width`, `og:image:height`, `og:image:type` and `og:image:alt` (the cover's alt text in the page's
  language), through `Base.astro`'s `ogImage`. A page without its own cover has no `og:image`. Alteration planned (F05-T16):
  every other page, a post without a cover included, takes the default social card (section 2, "Search and
  previews").

  **The author's photo:** `src/assets/author-photo.jpeg` (400 × 400) through `astro:assets` `<Image>` at
  `width={40} height={40}` with `densities={[1, 2]}` and `loading="eager"` (the hero is above the fold): the build
  writes 40 px and 80 px WebP files under `/_astro/` (about 0.5 KB and 1.2 KB) and never sends the source; WebP
  only, since AVIF was larger at this size. Its alt text is `blog.author.photo` ("Photo of André de Castro Zorzo" /
  "Foto de André de Castro Zorzo"). A photo that fails to load keeps its 40 px box and its alt text.
- **Contents and heading ids** (`src/lib/toc.mjs`, `withHeadingIds`): each prose `h2` gets an id, in order: the
  slug of its text by the series slug's rule (`slugOf`, `src/lib/slug.mjs`: "O que eu medi" → `o-que-eu-medi`, so
  a shared link has no percent-encoding); `section` for a text with no letter or digit; and an id already taken
  on the page gets `-2`, `-3` …, the first free one, the page's own ids (`PAGE_IDS`: `results`, `series-nav`) and
  the ids given before it counting as taken. The texts come from the entry's rendered heading list
  (`entry.rendered.metadata.headings` at depth 2); the build fails, naming the file, when that list and the
  rendered `<h2>` tags differ in count. The contents (`PostToc.astro`) list the page's `h2`s in order, each a link
  to `#<id>`: the post's and, on a round post, "Measurements" / "Medições" last; an `h2` whose text is empty gets
  its id but no entry, deeper headings neither, and with fewer than two entries the page writes no contents. From
  64rem they are a sticky column (`nav.post-toc`, "In this post" / "Neste post", a numbered list); below, a closed
  `<details class="post-toc-compact">` right after the hero, not sticky; the stylesheet shows one, the other is
  `display: none`. No script: links to fragments, a native `<details>`, CSS `position: sticky`, no scroll-spy. A
  renamed heading changes its anchor, and an old link opens the top of the post (no redirect for fragments). Every string from a results file is escaped; numbers are rounded to three decimals
  (an exact tie to the even digit), with the language's decimal mark, and a value that misses a different target
  gets more digits (up to six) until the two don't print the same. The provenance line above the tables shows the eval set's
  version and the corpus version, each once per post; no line lists the commits or the configs together. The results files are not deployed: the
  tables are built from them.
- **Series:** the posts with one `series` in a language, in `part` order. Each page shows "{series} · part {n} of
  {m}" / "{series} · parte {n} de {m}" in its hero (`SeriesLine.astro`) and links the previous and next part
  ("Previous" / "Anterior", "Next" / "Próximo", `rel="prev"` / `rel="next"`, `SeriesNav.astro`, `nav#series-nav`)
  after the prose, above a rule, in its own language; a post outside a series shows neither. In the series line only `{series}` is a link, to the series page; the key's text stays as written.
- **Series pages:** `/blog/series/<slug>/` and `/pt/blog/series/<slug>/` (`SeriesPage.astro`, from
  `getStaticPaths` over `seriesList()` in `src/lib/blog.mjs`), one per series, so a new `series` in the corpus gets
  its page with no code change. The slug (`seriesSlug`) comes from the English name: lowercase, accents dropped,
  every run of other characters a hyphen, none at the ends ("How this was built" → `how-this-was-built`). The page
  has the bar, a hero (`header.post-hero.list-hero`: the pill "Series" / "Série", `blog.seriesKind`; the series
  name as `h1`; its description as `p.post-subtitle`: `seriesHead(locale, series).description`, or
  `blog.seriesFallback` for a series without an entry), the first part's cover as the hero's art (`.post-cover`
  as on a post page, `alt=""`, `loading="eager"`, `fetchpriority="high"`; the default art when that part has no
  cover), and its parts in order as cards (`ol.post-cards`, `h2` titles; "The cards" above); title
  `<series> · Blog · André de Castro Zorzo`, description the series name. There
  is no index of all series: the blog index lists them. Alteration planned (F05-T16): its title, description and
  JSON-LD follow section 2, "Search and previews".
- **Figures, cover and subtitle** (F05-T12; zorzo-api LLD "Corpus posts on the blog", "Covers and figures"): a
  corpus post's `src/content/figures/<base>/figures.yaml` (or the folder `SITE_FIGURES` names, for the tests), as the
  `figures` collection, and a round's `src/content/rounds/<round>/figures.yaml`, as the `roundFigures` collection,
  the images beside the file. One file holds everything zorzo-site adds to a post, all keys optional but at least
  one present:
  - `subtitle` (`{en, pt}`): one sentence per language, at most `SUBTITLE_MAX_CHARS` characters; not corpus text.
  - `cover`: `image` (PNG, JPEG or WebP beside the file; `tools/import_cover.mjs` writes `cover.webp`) and
    `alt` (`{en, pt}`). A cover is at least `COVER_MIN_WIDTH` × `COVER_MIN_HEIGHT` and 16:9 within
    `COVER_RATIO_TOLERANCE`. An SVG cover is refused, naming the file: the cover is the page's og:image, which
    `getImage` makes from a raster (the covers are generated art, owner, F05-T12).
  - `searchTitle` (`{en, pt}`, planned, F05-T16): the post's `<title>`, `og:title` and `twitter` title as written,
    at most `SEARCH_TITLE_MAX_CHARS` characters; not corpus text.
  - `keyword` (`{en, pt}`, planned, F05-T16): the post's primary term; it needs `searchTitle` and `subtitle`, and
    each contains it in its language (compared after `toLocaleLowerCase`, accents as written). Never written into
    the page.
  - `related` (planned, F05-T16): a list of 1 to `RELATED_MAX` slugs, each a corpus post's base or a round folder's
    name, other than the post itself, each once (a post with none leaves the key out); a post of its own series is
    allowed.
  - `figures`: a list, in page order, of `image` (one file for both languages, or `{en, pt}`, one per language:
    PNG, JPEG, WebP, AVIF or SVG), `section`, `alt` and `caption` (each `{en, pt}`, non-empty; the caption is
    required since F05-T12).

  **Refusals:** the sync fails, naming the figures file and, for a figure, its number, when a key above is empty
  or missing in a language, an image is missing, not of its name's type or of another type, a per-language image
  lacks a language, a section is no top-level heading of the post in a language (a round's: of its
  `post-<lang>.md`), a corpus figures folder names no corpus post, an image path resolves outside its post folder
  (`../`, absolute, or a symbolic link to a file outside: both sides compared as real paths; a name such as
  `..note-en.svg` is inside), a `searchTitle` is empty or over its limit in a language, a `keyword` lacks `searchTitle` or `subtitle` or is
  not in both in a language, a `related` breaks its rule above (a slug that names no post included, so renaming a
  post in the corpus needs the figures files that name it to follow), or the file has none of the keys. An SVG figure is parsed as the page reads it
  inlined, in a `<div>` in the body (parse5, `svgFindings`, `src/lib/figures.mjs`), and refused for any parse error
  (a duplicate attribute, a misplaced comment end…), markup the parser drops without a word (a doctype, an end tag
  with nothing to close), anything at the top but one `<svg>` root and white space, an element in the HTML
  namespace (markup that breaks out of the SVG, or an HTML child of `<title>` / `<desc>`), and any element or
  attribute outside the allow-list of what `tools/draw_figures.mjs` writes (`ELEMENTS`: `svg`, `defs`,
  `linearGradient`, `stop`, `filter`, `feGaussianBlur`, `rect`, `g`, `path`, `text`, `circle`, `animateMotion`,
  `animate`, each with its own attributes; so no `<script>`, `<style>`, `<a>`, `<image>`, `on…`, `style`,
  `xml:base` or `xlink:href`), naming it; an allowed attribute's value must have the form the generator writes
  (numbers, path data, `dg`/`dg-*` classes, `fill` `none`, `freeze` or `url(#…)`). Also refused: a comment (`<?`
  and `<!` markup read as one included), a `<` in a text node's source (the generator writes it as `&lt;`, so it is a
  CDATA section, or markup the parser dropped between two runs of text and merged them over), text outside a `<text>`
  element, an `href` or `url(` that
  isn't a fragment of its own ids. It is also refused for an id without the prefix
  `<folder>-<name>-` (`<name>` the file's name without `-en` / `-pt`), no `viewBox` or one wider than
  `DIAGRAM_MAX_WIDTH`, a `font-size` under `DIAGRAM_MIN_FONT`, an animation (`animate`, `animateMotion`,
  `animateTransform`, `animateColor`, `set`, any case) other than `animateMotion` that names no `attributeName` or one that isn't `opacity` (the only one
  `tools/draw_figures.mjs` animates; SMIL could otherwise rewrite an `href` or an `on…`), whose `begin` isn't exactly
  `indefinite` (a syncbase begin, `<id>.begin` / `<id>.end` with an offset or not, included), has no positive `dur` (with none, or a zero one, it never ends), has a `repeatDur` or an `end` (the active duration counted is `dur` ×
  `repeatCount`), a `repeatCount` that is `indefinite` or no finite positive number, ends after
  `MOTION_MAX_SECONDS`, or a file over
  `FIGURE_SVG_MAX_BYTES`. A post or round with no figures file builds: no cover of its own, no subtitle, no figure.
  The corpus file holds no image (the ingest refuses one, zorzo-api LLD "6.1 Corpus version").

  **On the page:** `PostProse.astro` splits the post's HTML before each `h2` (the post rules leave no raw HTML, so
  only a heading starts one) and writes each figure (`PostFigure.astro`) at the end of the section whose heading
  text it names in that language, in its card (`.figure-card`) with its `figcaption` below. A raster figure is
  `astro:assets` `<Image>` at `FIGURE_WIDTHS` (those over the source dropped), `sizes` `FIGURE_SIZES`, quality
  `FIGURE_QUALITY`, WebP, `loading="lazy"`, `decoding="async"`. An SVG figure is inlined (`inlineSvg`): the tree the scan checked (refused again if it breaks a rule), serialized
  by parse5, so the page holds exactly what was checked; its labels
  are text in the site's font, the stylesheet's `.dg-*` classes colour it, and its root gets `role="img"` and
  `aria-label` from the alt text. Every figure is at most 30rem wide, centred in the article column.

  **The moving figure** ("The path of a question"): its SMIL animations all begin `indefinite`, so the SVG is its
  still, the whole diagram lit, until `src/scripts/figure-motion.js` (bundled only on a page with a moving figure,
  through `FigureMotion.astro`) starts them: unless `prefers-reduced-motion: reduce`, once, when half the figure is
  in view (`IntersectionObserver`), calling `beginElement()` on each, then it shows the figure's "Play again" /
  "Reproduzir de novo" button (`blog.figure.replay`), which plays it again. One pass ends within
  `MOTION_MAX_SECONDS` on that still (`fill="freeze"`). Without JavaScript or with reduced motion nothing moves
  and the button stays hidden. Never a syncbase begin (`<id>.begin`), which the sync refuses: Chromium reads the
  first `-` of an id there as an offset, and every id carries the hyphenated prefix.

  **Diagrams** are drawn by `tools/draw_figures.mjs` from the specs in `tools/figures/<base>/<name>.mjs` (boxes,
  arrows, groups, notes, labels `{en, pt}`; one spec may serve two posts through `posts`), into `<name>-en.svg` /
  `<name>-pt.svg` in the post's folder: rough.js strokes from its generator, seeded from the spec's name, at one
  decimal, so a redraw is byte-identical; labels in JetBrains Mono at `DIAGRAM_MIN_FONT`, wrapped by the generator
  at the font's fixed advance and refused when a word or the lines don't fit their box. A committed diagram is
  never edited by hand: `tests/build/diagrams.test.mjs` redraws each spec and compares.

  **Covers** arrive as the owner's generated images in `covers-inbox/` (git-ignored), named `<base>.<ext>`;
  `node tools/import_cover.mjs` crops each to 16:9 around its centre, resizes it down to at most 1920 × 1080 (never
  up; refusing a crop under 1344 × 756) and writes `cover.webp` at quality 90, lowered in steps of 5 until it is at
  most 600 KB, into the post's folder; its alt text is written in the figures file by hand.

  **Values** (`src/lib/figures.mjs`): `COVER_MAX_BYTES` 256,000; `FIGURE_MAX_BYTES` 153,600; `OG_IMAGE_MAX_BYTES`
  307,200; `COVER_SVG_MAX_BYTES` 81,920; `FIGURE_SVG_MAX_BYTES` 40,960; `SUBTITLE_MAX_CHARS` 160;
  `DIAGRAM_MAX_WIDTH` 400; `DIAGRAM_MIN_FONT` 14; `MOTION_MAX_SECONDS` 5; `COVER_MIN_WIDTH` × `COVER_MIN_HEIGHT`
  1344 × 756; `COVER_RATIO_TOLERANCE` 1 %; `COVER_WIDTHS` 640, 960, 1280, 1344, 1920; `FIGURE_WIDTHS` 480, 720,
  960, 1440; `COVER_QUALITY` 80; `FIGURE_QUALITY` 85; `CARD_WIDTHS` 480, 720, 960; `CARD_SIZES`
  `(min-width: 64rem) 22.5rem, (min-width: 40rem) 50vw, 100vw`; `CARD_MAX_BYTES` 49,152; `CARD_EAGER` 3. In `src/lib/search-check.mjs` (planned, F05-T16):
  `SEARCH_TITLE_MAX_CHARS` 60 (a result's title is cut by width, about 600 px, near 60 characters); `RELATED_MAX` 3. The sync can't weigh an encoded file; the browser tests do.
- **Index:** a head band across the window (`header.list-hero`, the post hero's band without art) with the `h1` and
  the blurb; then the corpus posts as cards under "How it works" / "Como funciona", newest `updated` first, a series
  as a group (`section.series-group`: its name, `a.series-name`, a link to its series page, over its cards in part
  order), placed by its newest part, consecutive posts outside a series sharing one `ol.post-cards`; then the rounds
  as cards under "Model rounds" / "Rodadas de modelos", newest first. "First post coming soon" shows only with
  neither posts nor rounds, and then no card.
- **The build is the check:** a changed round, post or corpus post changes its pages at the next build; there is
  no committed copy to compare. A merged corpus change starts a site build through zorzo-api's deploy hook
  (zorzo-api LLD "Published data").
- **Hub:** the brain's `blog` hub card and the hub list without 3D link to the blog index of the page's language;
  the `built` and `evaluated` cards ("Blog · How this was built", "Blog · How the site is evaluated") and two links
  of the hub list, after "How this site works", link to those series' pages in the page's language. Their slugs
  have one source, `src/scripts/hub-series.js`, read by the cards (`i18n.js`), the hub list (`HomePage.astro`) and
  the content sync, which refuses a corpus with posts but without either series; so the hub list has both links
  whenever the corpus has posts, and none when it has no post (the blog index then says the first post is coming).
- **Styles:** `.post-cover`, `.post-subtitle`, `.figure-svg`, the diagrams' `.dg-*` classes and `.figure-replay`
  (F05-T12; above), `.blog`, `.blog-bar`, `.post`, `.post-results`, `.results`, `.runs`, `.list-hero`,
  `.post-cards`, `.post-card*`, `.series-group` (F05-T29: the cards on glass, with the opaque `--surface` fallback,
  and the index and series pages take the ambient layer through `bodyClass="post-page"`; a card's grid is
  `repeat(auto-fill, minmax(min(100%, 18rem), 1fr))`, gap 1.5rem), `.series`, `.series-nav`, `.post figure` (fits 360 px), and the author's
  `.post-author`, `.post-avatar`, `.post-author-name`, `.post-author-role`, `.post-byline` and `.post-profiles`, and
  `.post-related` (F05-T16, in the series links' style, a `--rule` line above) in `src/styles/styles.css`. Nothing in the
  measurements scrolls sideways and there is no scroll box (F05-T13): a metric table is `width: 100%` with
  `table-layout: fixed`, the candidate column about a third of it and the language columns sharing the rest, every
  cell wrapping (`overflow-wrap: anywhere`), so a long name or cell wraps inside its column, whatever the number of
  candidates; the caption on top, left-aligned, in `--mint-hi`. The runs list has no bullets and a `--rule` line
  under each item; its `<dl>` pairs flow on a line and wrap between pairs (`display: flex; flex-wrap: wrap`), each
  `<dt>` in `--muted` beside its `<dd>`. The measurements are not on glass. A post's Markdown table (`.doc table`)
  is `width: 100%` with wrapping cells, no scroll box either. The post design (F05-T11; the values are
  in zorzo-api's F05-T11 plan, "What the page takes from the mock"): the tokens `--band`, `--band-line`,
  `--surface`, `--surface-line`, `--pill`, `--pill-line`, `--pill-mint`, `--pill-mint-line`, `--glass`,
  `--glass-hi`; sizes in `rem`. The bar (`.blog-bar`, every blog page) and the hero (`.post-hero`) are bands
  across the window (negative margins on `.content`'s `--gutter`); from 64rem `.post-grid` holds the contents
  column (up to 16.375rem) and the article column (up to 44rem, the reading measure: 1rem text, line height
  1.65), and the hero's text sits at the gutter over its cover (F05-T12; section 7, "Output"); below 64rem, one column, still at most 44rem wide, so between
  a phone and 64rem the prose keeps the measure instead of the gutter's whole width (owner, 2026-12-14; F05-T11's
  plan had the gutter's width). The article ends with 10rem of room, so a link to the last section can bring its
  heading to the top. In the article: `h2` with its `## `
  marker in mint (`::before`, alt text empty), inline code in mint, code blocks that wrap instead of scrolling, the
  block quote as a callout with a 3 px lilac left border. Glass, as zorzo-api's dashboard panels without the beam:
  a fixed ambient glow layer behind a post page (`body::before`), and the contents column, the callout, the code
  block and the figure card blurring it (`backdrop-filter`, the hero pill lighter); without `backdrop-filter`
  support or under `prefers-reduced-transparency: reduce`, the opaque `--surface`. The prose never sits on glass.
  The author (F05-T15), not on glass: in the hero a flex row centered, 1.125rem gap, 1.5rem above; the photo
  `flex: none`, 2.5rem square, `border-radius: 50%`, `object-fit: cover`; the name 0.875rem, 600, `--mint-hi`; the
  role 0.78rem, line height 1.5, `--muted`, wrapping between words, so it never scrolls sideways on a phone. The
  byline is a wrapping flex row, centered, gaps 0.5rem × 1rem, 3rem above, 1.5rem padding over a `--rule` line (the
  series links' rule), in `--muted` at 13px as the blog footer; each profile link `inline-flex` with 0.375rem
  padding (a 2rem target), `--muted`, `--mint` on hover and focus, the amber `:focus-visible` outline, no motion;
  the icons 1.25rem, on a 24-unit `viewBox`, `fill: none`, `stroke: currentColor`, stroke width 1.5, round caps and
  joins.
- **Tests:** `tests/build/` (section 5), with the corpus post and figures fixtures, `tests/build/toc.test.mjs` (the
  id rules), `tests/build/results.test.mjs` (`resultsView`'s rules), `tests/e2e/results.spec.ts` (each round post's
  measurements inside the article column at 1440 and 360 px, in each language, with no scroll box), and
  `tests/e2e/blog.spec.ts` (every post page the index links has no sideways scroll at 360 px),
  `tests/e2e/blog-cards.spec.ts` (F05-T29: the cards of the indexes and the series pages, their grid, images and
  loading) and
  `tests/e2e/blog-post.spec.ts` (the post design), `tests/e2e/post-byline.spec.ts` (F05-T15: every post the
  indexes link, in each language, at 1440 and 360 px, names its author in its hero and at its end, in the article
  column, with both profile links; its photo comes from `/_astro/` as 1x and 2x WebP of at most 4 KB each, never
  wider than twice the drawn size), it and `blog.spec.ts` reaching every post through `indexedPostPaths`
  (`tests/e2e/fixtures.ts`, the links of the built indexes, read once per worker), against the
  browser tests' build, which adds the fixture post `notes-on-the-site` and its figure to the checkout's corpus
  (section 5, "Two builds in the tests"). F05-T12: `tests/build/content.test.mjs` ("a post's figures", one case per
  refusal, and "a post with no figures file builds"), `tests/build/site.test.mjs` (the figures in their sections,
  the inline SVG and its label, a round's figure, the cover as og:image), `tests/build/diagrams.test.mjs` (each
  committed diagram is its spec drawn, keeps the SVG rules, and re-parses from `inlineSvg` as the tree checked), `tests/build/real-content.test.mjs` (the 20 posts' covers and subtitles,
  and every post's figures with alt text and captions, on the repository's YAML), `tests/e2e/post-cover.spec.ts`
  (every post opens with its cover and its text over it, at 1440 × 900 and 390 × 844; the default art) and
  `tests/e2e/figures.spec.ts` (the moving figure plays once in view and stays still under reduced motion or
  without JavaScript; every cover and figure image from `/_astro/`, WebP or SVG, within its byte limit and at most
  twice its drawn width at 1440 × 900 and 390 × 844 at scale 2; the cover eager and high-priority, the figures
  lazy, none requested before the scroll when farther than Chromium's widest lazy-load distance, 3,000 px, below
  the window). F05-T16 (planned): `tests/build/search.test.mjs` (section 5), `content.test.mjs` ("a post's search
  texts and related posts", one case per refusal), and `real-content.test.mjs` (each of the 20 posts has its search
  title, primary term, summary and 1 to `RELATED_MAX` related posts, each post outside a series is named by another;
  the home, blog and four series texts exist in both languages within `SEARCH_TITLE_MAX_CHARS` and
  `SUBTITLE_MAX_CHARS` and contain their term; no primary term repeats within a language).

## 8. Assets and licenses

- The repository is MIT. `assets/data/brain.json` is CC BY-SA 4.0, derived from "Brain Model" by Nevit
  Dilmen (NIH 3D, 3DPX-003455); the credit shows next to the brain and in `public/assets/data/LICENSE`.
- `src/assets/author-photo.jpeg`, the author's photo, is not under the repository's MIT license: all rights
  reserved by its owner, André de Castro Zorzo, as `src/assets/LICENSE` beside it says (F05-T15). The site draws it
  only as the post's avatar.
- The fonts are OFL-1.1 (`public/assets/fonts/LICENSE`); Three.js is MIT (`public/assets/vendor/three/LICENSE`).
- The source mesh (43 MB) is not committed: `tools/build_brain.py` says where to download it.
- The posts' covers (the owner's generated art), the default cover art and the figures are under the repository's
  license.
- `src/assets/og-default.png`, the default social card (F05-T16), shows a capture of the brain
  (`tools/og-card/brain.png`), a render of the CC BY-SA mesh, so it is CC BY-SA 4.0 like `brain.json`: it carries the same credit as the page ("3D brain: Nevit Dilmen,
  NIH 3D · CC BY-SA 4.0") in a corner of the image, and `src/assets/LICENSE` says so beside it (owner's decision,
  2026-12-16). `@astrojs/sitemap` and `@astrojs/rss`
  (MIT) run at build only; nothing of them reaches the page. rough.js (MIT) is a dev dependency only: the committed diagrams hold its strokes as plain paths.

## 9. Edge function

Situation: existing (F05-T02; backend routes F05-T03; data route F05-T04). What the edge answers is zorzo-api's:
`docs/lld.md`, section 3 "Security" (edge access), section "Errors" for the body and section 5 "Published data"
("Serving `/data/*`"). This section is how this repository builds and tests it.

**Structure.**

- `functions/api/[[path]].js`, `functions/dash/[[path]].js` and `functions/data/[[path]].js` are one-line
  entries, each exporting `onRequest` from a module in `edge/`. Pages routes each prefix and everything under it
  to its file.
- The logic lives in `edge/`, outside `functions/`, so the tests and later tasks import it without Pages taking
  it for a route; the Functions bundle follows the imports.
- Situation: existing. `api` and `dash` export `backend` from `edge/backend.js` (below, "Backend routes").
- Situation: existing. `data` exports `data` from `edge/data.js` (below, "Data route").
- `edge/unwired.js` answers `503`, `Content-Type: application/json`, the "Errors" body with code `unavailable`
  and `trace_id` null, and `Cache-Control: no-store`; `edge/backend.js` returns it off its host or without the
  Access token, and the front reads it as offline. Every module builds the "Errors" body with
  `error(status, code, message)` from `edge/error.js`.
- There is no `functions/_middleware.js`. A rule for every Function route goes there.

**Backend routes** (`edge/backend.js`, `backend(context) → Promise<Response>`). What is forwarded, refused and
cached is zorzo-api `docs/lld.md`, section 3 "Security" (edge access) and section 8 "Dashboard pages"; how the
module does it, in order:

1. The host rule: a host other than `SITE_HOST`, or an empty `BACKEND_ORIGIN`, `ACCESS_CLIENT_ID` or
   `ACCESS_CLIENT_SECRET`, returns `unwired()`, and nothing is sent.
2. The URL: `BACKEND_ORIGIN` plus the request's path; the query whole on `/api/*`, only `lang` then `window`
   (`DASHBOARD_PARAMS`) on `/dash/*`. That URL is also the cache key.
3. A `GET` under `/dash/` returns a hit of `caches.default` as stored; a cache that throws counts as a miss.
4. A method other than `GET` and `HEAD` has its body read whole, up to `MAX_BODY_BYTES`, a named constant at the
   top of the module that names its zorzo-api copy: a `Content-Length` over it is refused before reading, and the
   reader counts the chunks and stops at the first one that passes it, so a chunked body is refused too.
5. The headers are built from nothing: `FORWARDED_HEADERS`, the Access token, and `Visitor-IP` from
   `CF-Connecting-IP` when the request has it.
6. Plain `fetch` with `redirect: "manual"` and the request's `signal`; a throw answers `502` with the "Errors"
   body.
7. The answer: the upstream's status and body, the body piped by the runtime, so a stream costs no CPU time of
   the function's, and its headers without any `Set-Cookie`. Cloudflare Access may answer the service token with
   `CF_Authorization`, a bearer token for the Tunnel's hostname that a visitor must never get, and the public
   backend sets no cookie of its own. This departs from the zorzo-api F05-T03 plan's step 8 ("status and headers
   unchanged"), by the owner's decision of 2026-12-23.
8. A `GET` under `/dash/` whose answer has `public` and a `max-age` above zero is put in the cache through
   `context.waitUntil`, from a clone of the answer; a put that fails is dropped, and the answer goes out
   unchanged. An answer that is per-visitor is never stored, even then: `private`, `no-store` or `no-cache` in its
   `Cache-Control` (`PER_VISITOR_DIRECTIVES`), or a `Vary` on anything but `Accept-Encoding`. With its
   `Set-Cookie` gone (step 7), these are what still mark it.

**Data route** (`edge/data.js`, `data(context) → Promise<Response>`). The keys, answers and headers are zorzo-api
`docs/lld.md`, section 5 "Published data" ("Serving `/data/*`"); the bucket is bound as `DATA` (`wrangler.toml`,
below). How the module does it, in order:

1. A method other than `GET` and `HEAD` answers `405` with `Allow: GET, HEAD`, on any path under `/data`.
2. The key is the path after `/data/`, matched as the URL holds it (percent-encoded, case kept) against
   `manifest.json` and `HASHED_KEY` (64 lowercase hex, `/`, a `[a-z0-9_-]+.json` name). Anything else, bare
   `/data` and `/data/` included, answers `404` before any bucket call, so a probe or a traversal costs no R2
   read.
3. `HEAD` calls `DATA.head(key)`; `GET` calls `DATA.get(key)`, with `onlyIf` holding only the request's
   `If-None-Match`, and only when it is well formed (`*` or a list of entity tags with only spaces and tabs
   around the commas, `IF_NONE_MATCH`), so R2 checks it. Every other conditional header, and a malformed
   `If-None-Match` (on which R2 may throw), is ignored: it never turns a `GET` into a `304` or a `503`. A call that
   throws, or a missing binding, answers `503`; no object answers `404`.
4. The headers: the object's stored HTTP metadata (`writeHttpMetadata`, its `Content-Type`), `ETag` from
   `httpEtag`, `X-Content-Type-Options: nosniff`, and `Cache-Control` by key, `MANIFEST_CACHE` on the manifest and
   `HASHED_CACHE` on a folder's file.
5. `HEAD` answers `200` with those headers and no body. A `GET` whose object came back without a body (the
   precondition failed) answers `304` with the same headers; otherwise `200` with the object's body, streamed.

No edge cache: the hashed files are cached by the browser (zorzo-api F05-T04 plan, "`/data/*` in the edge
function").

No library: Hono's proxy helper forwards every header unless told otherwise and has no body cap or cache
(zorzo-api F05-T03 plan, "Libraries before our code").

**`_routes.json`** (`public/_routes.json`, so it lands at the root of `dist/`):
`{"version":1,"include":["/api/*","/dash/*","/data/*"],"exclude":[]}`.

- A rule `/api/*` matches `/api`, `/api/` and everything below, and not `/apix`. A path it doesn't match goes
  to the static files without running any Function code.
- It is written by hand, so it is the reviewed list: a new file under `functions/` never widens what invokes
  the Function. A new prefix is a change to this file and to the edge tests' list.

**Static paths and 404.** Every other path is a file of `dist/` (the crawl files `robots.txt`, `sitemap-index.xml`,
`sitemap-0.xml`, `rss.xml`, `pt/rss.xml` and `llms.txt` included, F05-T16), the slash redirect of a folder's `index.html`
(`/blog` → `/blog/`), or `404` with the nearest `404.html` up the tree: `src/pages/404.astro` builds `404.html`
(English) and `src/pages/pt/404.astro` builds `pt/404.html` (Portuguese), each with the layout, a line and a link
home (strings `notFound` in `src/i18n/<locale>.json`). Both are `noindex`, with no `og:url` or alternates, which a page that stands for no URL of either language
cannot have. Without a top-level `404.html` Pages would answer any
unknown path with `/index.html` and `200`. Astro writes the Portuguese page to `pt/404/index.html`, so the
integration in `src/lib/not-found.mjs` moves it to `pt/404.html` after the build, and fails the build when it is
missing.

**`wrangler.toml`** at the root owns the Function's runtime config, in production and in the local runtime alike,
so the tests run with production's settings: `name = "zorzo-site"`, `pages_build_output_dir = "dist"`,
`compatibility_date = "2026-11-23"`. With `pages_build_output_dir` set, the file is the source of truth for the
fields it holds, which the dashboard then only shows. Its `[vars]` hold `SITE_HOST` and `BACKEND_ORIGIN` (values
in zorzo-api `docs/lld.md`, section 9 "Values and configuration"); `ACCESS_CLIENT_ID` and `ACCESS_CLIENT_SECRET` are the Pages project's
production secrets, never in the file (zorzo-api F05-T03). Its `[[r2_buckets]]` binds `DATA` to the bucket
`zorzo-data`, at the top level, so previews serve the same public data (zorzo-api F05-T04). `.node-version` (`24`, the CI's Node) sets the Node of the
Pages build.

**The test seam** (`tests/edge/runtime.mjs`, `startEdge({ site = "dist-test", args = [], port })`):

- copies `functions/`, `edge/` and `wrangler.toml` into a temporary project under `.test-tmp/` (so an npm
  import from `edge/` resolves to this repository's `node_modules/`), and links its `dist` to the built site;
- adds a probe `functions/_middleware.js` that sets `X-Test-Function: 1` on every answer that ran Function
  code, then chains the real middleware's `onRequest`, if one exists. A static path never carries the header, so
  the tests tell "no Function code ran" from "a Function passed the request through", with no test hook in the
  code that ships;
- starts `wrangler pages dev` with no directory (it reads `pages_build_output_dir`), on `port` or a free
  `127.0.0.1` port, with `WRANGLER_SEND_METRICS=false`, plus `args` (later tasks pass their vars, `--r2`,
  `--persist-to`). A `--binding NAME=VALUE` wins over the same name in `[vars]`, so a test sets
  `SITE_HOST=127.0.0.1` and its own `BACKEND_ORIGIN` and Access token;
- resolves to `{ url, stop }` once the runtime answers; `stop()` ends the runtime's process group and removes the
  project.

`tests/edge/routes.test.mjs` (`npm run test:edge`, needs `dist-test/` from `npm run build:test`) requests each
prefix (bare included) and each kind of static path, and checks the status, the headers, the probe and the
body (a static answer is byte for byte the built file). Its `503` on `/api` and `/dash` comes from the host rule,
since `127.0.0.1` isn't the file's `SITE_HOST`. `tests/edge/backend.test.mjs` runs the backend routes against
`tests/edge/upstream.mjs`, a fake upstream on `127.0.0.1` that records each request whole and answers what the test
scripts, a stream included; the last test stops it, so its closed port stands for a Tunnel that can't be reached.
`tests/edge/data.test.mjs` runs the data route against a local bucket: `tests/edge/r2.mjs` writes objects with
`wrangler r2 object put --local --persist-to DIR` (`seedBucket`; `seedDemoData` puts `demo-data/`'s files under
their hash, then its manifest with `path` set to `data/<hash>/`, as the ingest publishes it), and the runtime gets
the same `--persist-to DIR`, whose `v3/` root both commands share. A bucket error can't be made in the runtime, so
its case calls `edge/data.js` with a stub binding. `tests/edge/serve.mjs` seeds that copy of `demo-data/` into a
temporary folder and serves the same runtime on port 4175 for Playwright's `edge` project, which runs only
`tests/e2e/edge-*.spec.ts`, with nothing intercepted.

**Deploy.** Pages builds the site from this repository with `npm run fetch-api && ZORZO_API_DIR=.zorzo-api npm run
build` and serves `dist/`, with the edge function above. The Pages project and its records are in zorzo-api
F05-T02 (`infra/terraform/` and the task's folder). The modules are bundled into hashed file names, so a visitor
never mixes old and new modules; the results files are not deployed.

## 10. Open questions

None.
