// A slug from a text (docs/lld.md, "Blog"): lowercase, accents dropped, every run of other characters a hyphen,
// none at the ends ("How this was built" → how-this-was-built, "O que eu medi" → o-que-eu-medi). A series' page folder
// and a post heading's id both take it, so neither has percent-encoding in a shared link.

export const slugOf = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
