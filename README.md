# zorzo-site

Static front of [zorzo.dev.br](https://zorzo.dev.br), the professional site of André de Castro Zorzo, where
visitors question an AI agent about his work and watch each answer being produced: a 3D brain whose points of
light are the corpus passages, lighting up as the agent reads them.

The site is built by [Astro](https://astro.build) and served by Cloudflare Pages, in English at `/` and Portuguese
at `/pt/`. The backend, the API contract and the system-wide design docs live in
[zorzo-api](https://github.com/andrezorzo/zorzo-api), whose roadmap holds the features and their status.

## Layout

| Folder | What it holds |
| --- | --- |
| `src/` | The Astro site: pages, layouts, components, the content collections (blog, FAQ and narrative sections), the Markdown plugins, the client scripts and the vendored Three.js |
| `functions/`, `edge/` | The Pages edge function for `/api`, `/dash` and `/data` |
| `public/` | Static files served as they are |
| `tests/` | Build tests, edge tests and Playwright browser tests |
| `tools/` | Scripts: fetching zorzo-api for the build, the brain data, the still image, the local server |

The build reads zorzo-api's domain folder (corpus posts, the FAQ and narrative, link hosts) from a checkout at
`ZORZO_API_DIR`, so a reviewed post merged in zorzo-api reaches the blog with no commit here.

## Run it locally

You need Node (see `.node-version`). With zorzo-api cloned beside this repository, `npm run serve` builds and
serves the site (or `npm run fetch-api`, then `ZORZO_API_DIR=.zorzo-api npm run serve`); the commands and tests are in [AGENTS.md](AGENTS.md). Questions need the API running from
zorzo-api (its README, "Run it locally").

## Deploys

Cloudflare Pages builds this repository; zorzo-api's Terraform owns the project's settings (its
`infra/terraform/pages.tf`).

- A merge to `main` deploys to [zorzo.dev.br](https://zorzo.dev.br).
- Every pull request gets a preview deployment, whose URL Pages comments on the pull request. Previews have no
  backend, so the chat shows its offline state.
- A merge in zorzo-api that touches its domain folder triggers a new build of `main` through a deploy hook, so
  the published posts and pages follow the domain files with no commit here.

## Docs

- [LLD](docs/lld.md): how the front works inside.
- [AGENTS.md](AGENTS.md): commands and conventions for agents and contributors.

## License

[MIT](LICENSE)
