# LLD — zorzo.dev.br (zorzo-site)

2026-12-06 · André de Castro Zorzo · Status: draft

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
| Static HTML, CSS and ES modules, no build step and no framework | One page; a bundler would add a toolchain with nothing to bundle. The files are served as they are (S3 in production, `python3 -m http.server` locally) |
| Three.js 0.170.0, vendored in `assets/vendor/three/` | The brain. Served from this site (zorzo-api ADR 0003, single origin): no request to a CDN on page load |
| JetBrains Mono 400 and 500 (latin, latin-ext), vendored in `assets/fonts/` | The only typeface. From `@fontsource/jetbrains-mono` 5.3.0, OFL-1.1 |
| Playwright, through npm, for tests only | Browser tests against recorded data, with no backend (zorzo-api spec F01, seam 2) |
| markdown-it-py 4.3.0 and PyYAML 6.0.3, in `tools/build_sections.py` only | The FAQ and narrative sections, generated from the corpus Markdown (section 6). Pinned in the script's header (PEP 723, run with `uv run`), never loaded by the page |
| Cloudflare Turnstile, loaded from `challenges.cloudflare.com` | The bot check every question carries (zorzo-api LLD "Security"). Cloudflare forbids serving the script from anywhere else, so it is the one exception below |

The page loads nothing from another origin except Turnstile's script, and that only on the first interaction with
the question box: a visitor who only browses never contacts Cloudflare. The GitHub repository list in the
content section is static.

## 2. Modules

Situation: existing.

```
assets/js/
  main.js        boot: language, intro, published data, then the brain when it can run
  i18n.js        interface text (PT, EN) and the current language
  text.js        question and chunk words (search and token flight share the split)
  util.js        $, accent-free lowercase, seeded random numbers
  scene/         the brain: layout.js (where chunks sit), shaders.js, scene.js (render, picking, impulses)
  ui/            intro.js, hubs.js (labels and cards), ask.js (box, examples, steps, token flight, answer
                 panel), health.js (online, degraded, offline), turnstile.js (the bot-check token)
  data/          published.js (manifest → corpus, examples; entity links), api.js (the API client)
```

**Dependencies between modules**

```mermaid
flowchart LR
    main -- "boots" --> ui
    main -- "creates" --> scene
    main -- "loads" --> data
    ui -- "drives: fire, impulse, hold, setAnswering" --> scene
    ui -- "asks: ask(question, {signal, token}), health()" --> data
```

Allowed imports only; shared helpers (`util.js`, `text.js`, `i18n.js`) are left out.

- The interface may import the scene and the data; the scene and the data never import the interface, and the
  scene never imports the data. The scene receives the chunks and the entities as arguments.
- The interface works when the scene is absent (`scene` is `null`): every brain effect is skipped and the rest
  stays the same (section 4).
- Answers reach the interface only as stream events from `ask(question, {signal, token})`, an async iterator
  in `data/api.js`.

**The API client.** How the page behaves against the API (health, conversation id, reactions) is in zorzo-api
LLD "Front against the API"; how this code does it:

- Same origin: the paths are `/api/v1/ask` and `/api/healthz`, with no base URL setting (zorzo-api ADR 0003).
- `ask()` sends `POST /api/v1/ask` with `fetch` and reads the body with its own SSE reader: `event:` and
  `data:` lines up to a blank line, `\r\n` or `\n` endings, `: ping` comments skipped, a frame split across
  network chunks reassembled. No library: the format is a few lines.
  Each frame becomes `{kind, ...data}`.
- `ask()` throws `AskError` with a kind the interface turns into a message: the gate's refusals, `invalid`
  (`422`, shown under the box), `bot` (`403`) and `limited` (`429`, with `Retry-After` in seconds, shown as a
  wait in words); `offline` (`502`, `503`, `504` or
  no network; it also sets the page offline), `dropped` (the stream ended before `done`), `failed` (any other status,
  a frame that isn't JSON, or an `error` event, with the trace id of the `done` after it, which the
  interface links). An abort (a new question) throws the browser's `AbortError`, which the interface ignores.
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

**Answer panel.** What each event does is in zorzo-api's LLD, "Front against the API"; how it is drawn:

- The first `token` opens the panel at once (no token flight), marked "checking against sources" in a note
  under the text; each token is appended as plain text.
- At the end of the stream the draft and its note are cleared, whatever the outcome, and the checked answer
  is drawn in place: one span per claim, each with citation buttons numbered by first use across the claims
  that stay; an `unsupported` claim is struck through with "removed: not supported by the sources" and no
  citations, and adds no number; the `gap` claim is a plain note on its own line.
- Under the claims, the cited sources only, in citation order; a citation opens its source's item (the
  whole passage, its title and link from `corpus.json`), closing any other, and fires its brain point.
- A claim's tool sources (`tool_sources`, zorzo-api F04-T04) share the citation numbers with the chunks, by
  first use; within a claim its chunks come first, then its tool sources, since the event carries them as two
  arrays. A tool source's item is "[n] <the tool's fixed label>" ("Projects list") and, when its URL is `http`
  or `https`, the URL as a link in a new tab (`rel="noopener"`), the rule of a chunk's link; it has no text to
  open and no brain point. A reused answer draws its tool sources the same way, since nothing is looked up.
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
  note. `done.notice: no_context` replaces the abstention with its message and the example questions;
  `done.notice: other_language` adds its line as a note right above the answer text.
- A block shows its layer and reason in warn style, then one note, "See the defenses page · A mistake? Get in
  touch:", with the contact options of `done` right under it; the defenses link is `/dash/defenses?lang=<en|pt>`
  in the interface language, and a language switch rewrites it, like the trace link (zorzo-api F04-T08).
- A drafted answer whose `done` says `answered` with no claim is drawn as a failure: the "something went
  wrong" message in warn style, the trace link from `done.trace_id`, and no contact options.
- Every reply whose `done` names a trace ends with the link to it, `/dash/t/<id>?lang=<en|pt>` in the interface
  language (a failure puts it under its reason); a language switch rewrites the link.
- Every text from the stream goes into the page as text nodes (`textContent`, `append`), never as HTML.

**Example questions.** A list under the question box, in the interface language, hidden while an answer is
open; clicking one asks it. While offline every example list is hidden, the answer panel's too. The box, the
intro and the hub links sit above the list by its measured height (`--ex`), which stays reserved while an
answer is open, so nothing moves when one opens. Narrower than 17:20, or under 520 px tall, the list shows
three examples, so the free-tier notice doesn't push the box onto the intro.

**Free-tier notice.** A short paragraph between the box's notices and the example questions, always shown and
linked to the input with `aria-describedby`, and the full text, with the providers named, in the footer
(zorzo-api LLD "Front against the API"). Without JavaScript it is hidden with the box.

## 3. Brain data

Situation: existing.

`assets/data/brain.json` holds what comes from the mesh; the corpus is placed in the browser, so a new corpus
version reaches the brain with no front build (zorzo-api ADR 0010).

- **brain.json:** `dust` (7,000 surface points, denser on the gyri crests) with `bright` (convexity, 0–1);
  `pools`, per region, crest points in farthest-point order; `hubs`, five fixed points for the navigation
  cards. Coordinates are packed as integers over `q`. Built by `tools/build_brain.py` from the source mesh.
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
- **Entities:** `assets/data/entities.json` (names and types: companies, technologies, concepts, projects) is
  front data. Each entity links to the chunks whose heading or text names it (whole words, ignoring case and
  accents) and sits inside the brain near them. They light up when a question names them and in the "graph"
  step.
- **Effects** (all kept from the prototype): dust with gyri brightness and the circuit-board back half; chunk
  points; entity points; axons; hubs with labels and cards; idle sparks; impulse waves on click and on a
  question; drag, tilt and idle sway; tokens flying from the box to the chunks; citation lines from a passage
  to its chunk; the background glow following the brain.
- **Budget:** 3 draw calls, attributes updated on events only, three quality tiers that drop dust when the
  frame rate falls, drawing paused when the hero is off screen or the tab hidden.

## 4. Without 3D

Situation: existing.

- The brain runs only when WebGL is available and the visitor has not asked for reduced motion. Otherwise the
  still image (`assets/poster.webp`, made by `tools/make_poster.py`) stays, the hub links show as plain links,
  and the question box, the steps panel and the answer panel work the same (F01 PRD, story S11).
- Any brain failure (a lost WebGL context, a shader the GPU can't compile, an exception in the frame loop)
  stops the loop, hides the canvas and tells the interface, which continues on the path without 3D.
- If the module never runs (blocked script, old browser), an inline script shows the still image and the plain
  links after 6 s, with their text in the visitor's language.

## 5. Development data and tests

Situation: existing.

- **Production:** the front reads `data/manifest.json` and the folder it names, published by the ingest.
  Without it (before the first publish, or a failed request) the corpus is empty: the brain has no chunk
  points and every question finds no sources, but the page works.
- **Locally:** `tools/serve.py` serves the repository and forwards `/api/*` to the API (`API_URL`, by default
  `http://127.0.0.1:8000`), streaming the response, and `/dash/*` to the dashboard (`DASH_URL`, by default
  `http://127.0.0.1:8001`, zorzo-api's compose `dashboard` service), so the page and the trace link have one
  origin as in production. Without the API the page is offline; the brain still draws. `data/` is a copy of the API's `DATA_DIR` (git-ignored). When its manifest is missing (404),
  and only on a local host,
  the front reads `demo-data/`: the prototype's corpus (127 chunks of the résumé, the Prosa README, the
  GitHub profile and the first site spec) converted to the published format by
  `tools/convert_mock_corpus.py`, so the brain looks as it does today until the real corpus exists.
  `demo-data/` is never deployed.
- **Tests:** Playwright serves the repository and answers `data/` requests with `tests/fixtures/data/`, the
  published data of zorzo-api's fixture corpus produced by the real ingest with the fake embedder, and
  `/api/` requests by interception: health as each test needs it, Turnstile's script by a stub that hands out a
  new token after each reset (`fixtures.ts`), and the question with a stream from
  `tests/fixtures/streams/`. Those are recorded from the real API in search-only mode over the same database
  (`tools/record_streams.py`), byte for byte, so the hit ids match the fixture corpus; `error.sse` is
  written by hand, since the API sends `error` only on a bug, and so are `answer.sse`, `abstained.sse`,
  `declined.sse`, `contact.sse` (with its `contact_options` tool events), `tools.sse` and `tool-failures.sse`,
  which need models, with ids from the same fixture corpus. Every event of every stream validates against
  the copy of zorzo-api's `contracts/sse-v1.schema.json` next to them (`streams.spec.ts`, with Ajv).

## 6. Corpus sections

Situation: existing (F02-T02).

The FAQ (`#faq`, its own section between "projects" and "contact") and the career narrative (`#narrative`,
inside `#career`, after the roles list) are generated from zorzo-api's corpus files by
`tools/build_sections.py`, run by hand and committed, so the site keeps its no-build rule. The rules the tool
keeps (review flag, escaped text and allowed tags, links only to the domain's `link_hosts`, the check against
zorzo-api's `main`, the `?lang=` anchors) are in zorzo-api `docs/lld.md`, "Published data", "FAQ and career
narrative on the site". How it does it:

- **Input:** `--domain DIR` (default `../zorzo-api/domains/zorzo/src/domain_zorzo`): `domain.yaml`
  (`link_hosts` only) and `corpus/faq-<lang>.md`, `corpus/narrative-<lang>.md` for `en` and `pt`. The front
  matter is split as the ingest splits it, and the tool checks only that `reviewed_by_owner` is `true` and
  `lang` is the file's language; the ingest gate stays the authority on everything else. A missing, unreadable
  or refused file stops the run before the page is written (exit 2), with an error naming the file and the rule.
- **Output:** between `<!-- corpus:faq -->` and `<!-- /corpus:faq -->` (and the same for `narrative`), a
  comment saying the block is generated, then `<div class="doc en" lang="en">` and
  `<div class="doc pt" lang="pt-BR">`, which the page's `html[data-lang]` rule shows or hides (with JavaScript
  off both show, like the rest of the content). Headings shift down two levels (`#` becomes `h3`, capped at
  `h6`). No ids inside the generated HTML, so the two languages never repeat one.
- **Filter:** markdown-it-py with the `commonmark` preset, `html` off and the `table` rule on, so raw HTML stays
  text and is escaped. Before rendering, the tool walks the token stream and keeps only headings, paragraphs,
  lists, `strong`, `em`, tables and links, with no attributes but a checked `href` and an ordered list's `start` when it is a non-negative integer other than 1; an image keeps its alt
  text, code its content as a paragraph, a blockquote its inner blocks, and a rule is dropped. A link stays
  only when it is `http`/`https` to a `link_hosts` entry or a subdomain of one.
- **Check:** `--check` exits 1 and names the stale sections (`faq`, `narrative`) when the page differs from
  what the corpus gives, without writing. Exit codes: 0 written or up to date, 1 stale, 2 refused input,
  missing markers, or a page that can't be read or written. The page is read and written byte for byte (no line ending
  is translated), through a temporary file in its folder, synced and renamed, so a failed write leaves the old
  page; a link is followed to the real file, and a page that isn't writable is refused. The rewrite keeps the
  file's mode, not its ownership or extended attributes. It runs in `.github/workflows/corpus-sections.yml` (pull requests, pushes to `main`, daily
  and by hand), with the tool's tests, against a sparse checkout of zorzo-api's `main`.
- **Styles:** `.doc` and `.narrative` in `assets/styles.css`; the table's cells wrap, so it fits a 360 px
  screen.
- **Shared code:** the front matter split and review check, the Markdown filter, the `link_hosts` reader and
  the byte-for-byte page read and atomic write live in `tools/docgen.py`, which `tools/build_posts.py`
  ("Blog") imports too. It is not run by itself: each tool's uv script metadata pins the libraries, and Python
  finds the sibling module because a script's folder comes first on its path.

## 7. Blog

Situation: existing (F02-T14). Why the blog exists and what a round measures are in zorzo-api's F02-T14 plan
(`docs/features/02-transparency/tasks/14-model-eval-per-stage/plan.md`).

The blog's pages are generated by `tools/build_posts.py`, run by hand and committed, so the site keeps its
no-build rule. It uses the same filter as "Corpus sections" (`tools/docgen.py`).

- **Input:** one folder per round, `blog/rounds/<YYYY-MM-DD>-<slug>/` (lowercase letters, digits and hyphens
  in the slug; a real date). It holds one or more results files (`*.json`, one per stage and candidate,
  written by zorzo-api's stage-candidate eval; no question or answer text) and `post-en.md` / `post-pt.md`.
  `--domain DIR` (default `../zorzo-api/domains/zorzo/src/domain_zorzo`) gives the `link_hosts` of
  `domain.yaml`.
- **Who writes the text:** Claude drafts `post-en.md` and `post-pt.md` from the results; André reviews them and
  sets `reviewed_by_owner: true`. The numbers are never in the text: the tables come from the results files.
- **Refusals:** the run stops before any page is written (exit 2), with an error naming the file and the rule,
  never a value, when a text's front matter is not exactly `title` (non-empty), `date` (the folder's date),
  `lang` (the file's language) and `reviewed_by_owner: true`; when a results file is not JSON or does not match
  its schema field for field (an unknown or missing field, a wrong type, a `bool` where a number goes, a negative
  count, a `stage` other than `route`, `answer` or `judge`, an `eval_set` that is not `<domain>@<12 hex>` (the
  eval set's version), a `model_config_version` that is not a 64-hex sha256, a `round` that is not a
  `YYYY-MM-DD` date at most one day after the folder's date, metrics
  after a failed probe, a metric with a target and no verdict or the reverse, a metric repeated for one
  language); when two files of a round have the same stage and candidate; when a round has no results file or
  a folder name is not `<YYYY-MM-DD>-<slug>`. A result's `tokens_out` and `seconds` (a probe call), `value`,
  `target` and `passed` (a metric, `target` and `passed` null for a reported metric) and `p50_ms` / `p95_ms`
  may be null; `value` and `target` are floats, `p50_ms` and `p95_ms` ints. A file's `round` is the UTC date of
  its run: a round's runs may span several days, and the folder's date is the post's date, in the owner's local
  time (Brazil, UTC-3), so a run late in his evening carries the next UTC day, which the one day of slack allows.
- **Output:** `blog/<YYYY-MM-DD>-<slug>.html`, one flat page per round (the edge needs no directory index),
  and `blog/index.html`, the posts newest first, or "First post coming soon" / "Primeiro post em breve" when
  there is no round. Both languages are on one page, `<article class="post en" lang="en">` and
  `<article class="post pt" lang="pt-BR">`, shown by the site's `html[data-lang]` rule; the head is the site's
  (language before first paint, vendored fonts, no module) and a small inline script runs the PT · EN switch,
  saving the choice in `localStorage` like the main page. With JavaScript off both languages show and the switch
  hides. Each article has the date, the title, the prose (the Markdown through the filter, `#` becoming `h2`)
  and, per stage in the order route, answer, judge, a table with one row per candidate (sorted by name): run
  date, probe verdict, each metric per language (value, target and verdict, or "reported"), requests and successes,
  p50 / p95 ms, failures by kind and failed-to-measure cases. Every string from a results file is escaped;
  numbers are rounded to three decimals, with the language's decimal mark, and a value that misses a different
  target gets more digits (up to six) until the two don't print the same. The provenance line shows the eval
  set's version in full and the commit and models config cut to 12 characters.
- **Byte stability:** a round's page depends only on its own folder and the link hosts: no build time, no
  "latest" link, sorted inputs. Adding a round rewrites only the index and writes the new page; a page whose
  text is unchanged is not touched.
- **Check:** `--check` exits 1 and names each stale page, each missing one and each round page with no round
  folder, without writing; a build names those orphan pages on stderr and leaves them for a hand removal. Writes
  are atomic (`tools/docgen.py`). It runs in
  `.github/workflows/corpus-sections.yml`, after the sections check, with the same sparse checkout of
  zorzo-api's domain folder for the link hosts.
- **Hub:** the brain's `blog` hub card and the hub list without 3D link to `blog/index.html`.
- **Styles:** `.blog`, `.blog-bar`, `.post`, `.post-results`, `.table-scroll`, `.results` and `.post-list` in
  `assets/styles.css`. A table's cells don't wrap (the candidate's name does), so a wide table scrolls inside
  its `.table-scroll` box and the page has no sideways scroll at 360 px.
- **Tests:** `tests/tools/test_build_posts.py` runs the tool on the fixture rounds in `tests/fixtures/posts/`,
  whose output is committed in `tests/fixtures/posts/expected/`; `tests/e2e/blog.spec.ts` serves those
  expected pages in place of `blog/*.html`, so no fake post enters the real `blog/`.

## 8. Assets and licenses

- The repository is MIT. `assets/data/brain.json` is CC BY-SA 4.0, derived from "Brain Model" by Nevit
  Dilmen (NIH 3D, 3DPX-003455); the credit shows next to the brain and in `assets/data/LICENSE`.
- The fonts are OFL-1.1 (`assets/fonts/LICENSE`); Three.js is MIT (`assets/vendor/three/LICENSE`).
- The source mesh (43 MB) is not committed: `tools/build_brain.py` says where to download it.

## 9. Open questions

- Deploy (S3 sync excluding `demo-data/`, `tests/`, `tools/`, `node_modules/`, and the `index.html`
  invalidation) is planned with the deploy feature. The modules have no version in their names, so the deploy
  must keep a visitor from mixing old and new modules (no-cache on `assets/js/`, or versioned paths): a
  decision for that feature.
- The same feature decides whether the deploy skips `blog/rounds/` (the blog's inputs; the results files can be
  published as they are) and invalidates `blog/index.html` when a post is added.
