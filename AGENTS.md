# AGENTS.md

## Documents

This repo holds only the static front. The documents that define the product, the architecture and the
contract live in [zorzo-api](https://github.com/andrezorzo/zorzo-api), which is their single source:

1. `docs/product-brief.md`: what and for whom.
2. `docs/hld.md`: the system design, including the front's place in it (static site on S3 + CloudFront).
3. `docs/lld.md`: rules, values and the API contract the front consumes (SSE events, errors, health).
4. `docs/adr/`: decision records, one numbering for the whole system.
5. `docs/roadmap.md` and `docs/features/`: features, specs and tasks, front tasks included.
6. `GLOSSARY.md`: the domain vocabulary. Use its terms in code, interface text and tests.

**Where each piece of information lives**

- **What the system does** lives in zorzo-api `docs/`. This repo never repeats a rule, value or contract;
  it points to the document and section title.
- **How the front is built** lives in `docs/lld.md`; commands and code practices live in this file.
- **Planning** follows the zorzo-api `AGENTS.md`, "Planning": a front task is planned and tracked there,
  and its code lands here, in a PR that names the task (`F<NN>-T<NN>`).

## Commands

Run from the repository root. The site is built by Astro into `dist/` (`docs/lld.md`, "Stack"); the build reads
zorzo-api's domain folder from the checkout at `ZORZO_API_DIR` (default `../zorzo-api`) and records its commit.

| What | Command |
| --- | --- |
| Install | `npm ci && npx playwright install chromium` |
| Build the site | `npm run build` (into `dist/`; `ZORZO_API_DIR=DIR` for another zorzo-api checkout). A post, results file or corpus section that breaks a rule fails the build, naming the file (`docs/lld.md`, "Blog", "Corpus sections") |
| Make a zorzo-api checkout for the build | `npm run fetch-api` (a sparse clone of `main` into `.zorzo-api/`), then `ZORZO_API_DIR=.zorzo-api npm run build` |
| Serve the site locally | `npm run serve` (builds, then serves `dist/`), then open http://127.0.0.1:4173 (English) or http://127.0.0.1:4173/pt/; `/data/` and `/demo-data/` come from the repository, `/api/*` goes to the API at `API_URL` (default http://127.0.0.1:8000, zorzo-api's compose or `uv run python -m rag_api`) and `/dash/*` to the dashboard at `DASH_URL` (default http://127.0.0.1:8001, zorzo-api's compose `dashboard` service) |
| Use the API's published data instead of the demo copy | `cp -r ../zorzo-api/var/data ./data` (after an ingest with `--activate`; see zorzo-api `apps/ingest/AGENTS.md`) |
| Browser tests | `npm test` (builds the site with the fixture rounds into `dist-test/`, then serves it on port 4174, apart from `npm run serve`, and behind the edge runtime on port 4175). The two servers can run side by side, but no two builds can (`npm run build`, `npm run build:test`, `npm run test:build`, `npm test`'s first server): each rewrites the project's shared `.astro/`. CI runs them in four shards; `npx playwright test --shard=2/4` runs one locally |
| Build tests | `npm run test:build` (`astro build` / `astro sync` on the fixture rounds and the fixture zorzo-api, in temporary folders) |
| Edge tests | `npm run build:test`, then `npm run test:edge` (the fixture build in `wrangler pages dev` with `functions/`, `edge/` and `wrangler.toml`: which paths run the edge function, the static files, the 404 pages; `docs/lld.md`, "Edge function") |
| Add a blog post | a round folder in `src/content/rounds/<YYYY-MM-DD>-<slug>/` with its results files and the reviewed `post-en.md` / `post-pt.md`; or a corpus post, a reviewed `<base>-en.md` / `<base>-pt.md` pair of kind `post` in zorzo-api's corpus (no zorzo-site commit), with its images in `src/content/figures/<base>/figures.yaml` beside them; `npm run build` (`ZORZO_API_DIR=<checkout>` for an unmerged post) checks it (`docs/lld.md`, "Blog") |
| Refresh the test fixture | in zorzo-api, ingest `tests/fixtures/corpus` with `EMBEDDER=fake APP_ENV=local --activate` into an empty database and `DATA_DIR`, then copy that folder to `tests/fixtures/data/` |
| Refresh the recorded streams | with that database, run the API with `EMBEDDER=fake RERANKER=fake APP_ENV=local` (a `LIMITS_FILE` copy with a short `ping_interval` puts `: ping` comments in the streams), then `python3 tools/record_streams.py http://127.0.0.1:<port>`; the error stream stays as written |
| Rebuild the brain data | download the mesh (see `tools/build_brain.py`), then `uv run tools/build_brain.py`; to move or add only a hub (the list is in `tools/hubs.py`), `uv run tools/hubs.py`, which re-places the hubs in the committed `brain.json` with no mesh |
| Rebuild the still image | `npm run serve`, then `uv run tools/make_poster.py` |

## Code practices

- How the front is built (the Astro build, modules, the brain's data, the fallback without 3D) is in
  `docs/lld.md`; read it before changing `src/`.
- The interface gets answers only through `ask(question, {signal, token})` and its stream events (`data/api.js`); it
  never calls `fetch` for the API itself. The scene and the data never import the interface.
- Nothing loads from another origin: libraries and fonts are vendored with their license files. The one
  exception is Cloudflare Turnstile's script, which Cloudflare forbids serving from anywhere else (`docs/lld.md`, "Stack").
- Text the visitor reads exists in both languages: the page's text in `src/i18n/en.json` and `pt.json`, the
  text the scripts draw in `src/scripts/i18n.js`. Each page holds one language; every fetched or linked path is
  absolute, so a page under `/pt/` reads the same files.

## Web platform

This project's Baseline target is Baseline Widely available.

- A feature outside the target enters only as progressive enhancement, with a fallback that keeps the
  answer usable.
- The site works without WebGL: the 3D brain is an enhancement, never a requirement (F01 PRD, story S11).
- Prefer native platform features (dialog, popover, anchor positioning, View Transitions) over libraries
  when they meet the target.

## Git conventions

- **Main branch:** `main`. Never commit directly to it.
- **Work branches:** `feature/*`, `bugfix/*`, `hotfix/*` and `docs/*`, created from `main` and merged by
  pull request.
- **Commits:** conventional commits (`docs:`, `feat:`, `fix:` …), short and focused on why.
- **Review before push:** on the unreviewed diff, run `simplify`, then `code-review` at level `high`; no code
  reaches GitHub until the review comes back with nothing accepted, plus a `security-review` when the diff
  touches secrets, configuration, error handling, user input or rendering of model output. Fixes from a review
  are new code and go through the same loop. When a library or browser default affects security, check it in
  the installed source or the spec, not from memory.
- **Pull request description:** follows `.github/pull_request_template.md`. A task PR has the task title, a
  summary, the plan path in zorzo-api, a "Criteria" section with one item per `AC<n>` (the test that proves
  it, or what a human reviewer checks and where) and optional "Notes". Any other PR has "What", "Why"
  (where it came from, e.g. a review) and "Review" (the files and sections to look at).
- **Review findings:** a correctness or important finding is fixed and the fix is reviewed again, until a
  round has none. A nit is never fixed in the task and never starts another round: it is recorded in the
  zorzo-api task folder's `review-nits.md` (zorzo-site section), for a later cleanup task.
- **No `git stash`:** worktrees share one stash stack, so a stash can pop another session's work. Set work
  aside with a temporary commit.
- **No AI attribution:** no co-author trailers or "generated with" lines in commits or pull requests.
- **Merge, by risk:** merging is the owner's decision, set by the change's risk tier. The tier comes from
  what the diff touches, not from who wrote it, and a diff takes the highest tier any of its files has. An
  agent's review never counts as the owner's approval, and a refused `gh pr merge` is never worked around.
  - **Low:** only records of decisions the owner already made, and text he approved in the chat. The agent
    merges once CI passes, without asking again.
  - **Medium:** code, tests, configuration and page content, including the sections generated from the
    corpus. The agent merges only when the owner authorizes that PR or task.
  - **High:** CI workflows (`.github/`), deployment, secrets and environment wiring, and `AGENTS.md` itself.
    The owner reads the diff and authorizes that PR by name; a general "merge when CI passes" doesn't cover
    it.

## Dependencies

A new vendored library or test dependency is pinned to a release at least two weeks old, with its license
file next to it.

The `Dependency audit` workflow scans every lockfile, dev dependencies included (all of this repository's are dev
ones), on each pull request and daily on `main`, and every advisory fails it, whatever its severity. The tool, the
threshold and the schedule are in zorzo-api `docs/lld.md`, section 1, "Dependency audit". An advisory is fixed by
a bump to a release at least two weeks old; until then, or when no release fixes it, it is accepted by an entry in
`.github/osv-scanner.toml` with its `id` (aliases in a comment above), a `reason` (why, where the package runs and
what reaches it, read in the installed code, and what ends it) and an `effectiveUntil` at most 30 days ahead; on that
date the audit fails again and the entry is bumped or renewed with what was checked. For a high or critical advisory
in code that runs in production, the owner may waive the two weeks and bump at once, per advisory, in the pull
request. An entry that no longer matches is removed in the pull request that ends it. A change to the file is high
risk tier.

## Library documentation

When you need a library's documentation, use context7 for current and accurate information.

## Agent skill usage

Always load the skills the task needs. When a skill disagrees with `AGENTS.md` or the rules, `AGENTS.md`
and the rules win.

- **modern-web-guidance** (project plugin, `.claude/settings.json`): search it before writing HTML, CSS or
  browser JS, and follow the Baseline target above. Its telemetry is off (`DISABLE_TELEMETRY=1`).
- **frontend-design**: visual direction. Modern-web-guidance covers how to use the platform; this covers
  how the site looks.
