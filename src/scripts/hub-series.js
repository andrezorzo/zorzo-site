// The series the brain's `built` and `evaluated` hubs open, by slug (/blog/series/<slug>/): read by the hub cards
// (i18n.js), by the hub list without 3D (HomePage.astro) and by the content sync, which fails the build when either
// is not among the corpus's series (docs/lld.md, "Blog"). Plain data, so the build and the browser both import it.

export const HUB_SERIES = { built: "how-this-was-built", evaluated: "how-the-site-is-evaluated" };
