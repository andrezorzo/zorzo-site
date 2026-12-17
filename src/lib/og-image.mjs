// A page's social preview (F05-T12, F05-T16; docs/lld.md, "Blog", "Output", and "Routes, one language per page",
// "Search and previews"): a post's own raster cover, or for every other page the site's default social card, as a
// 1200 × 630 JPEG, the size Open Graph consumers crop to without letterboxing (a cover is never an SVG: the figures
// schema refuses one).

import { getImage } from "astro:assets";
import defaultCard from "../assets/og-default.png";
import { strings } from "../i18n/index.mjs";
import { OG_IMAGE } from "./figures.mjs";

// an imported image → its og:image; made once per build for both languages, on each call in dev. The key is the image
// itself, never its `src`: reading an imported image's `src` marks it referenced, and the build then ships the original
// too. A source that arrives as another object only misses the memo, never gets another image's card
const images = new Map();

/** An image (an imported image's metadata) as the og:image: { url, width, height, type, alt }. */
async function ogImage(src, alt) {
  const { width, height, quality, format, type } = OG_IMAGE;
  if (!images.has(src) || import.meta.env.DEV) {
    images.set(src, getImage({ src, width, height, fit: "cover", position: "center", format, quality }));
  }
  const image = await images.get(src);
  return { url: image.src, width, height, type, alt };
}

/** The og:image of a cover { image, alt }, alt in the page's language, or undefined without one. */
export async function ogImageOf(cover) {
  return cover ? ogImage(cover.image, cover.alt) : undefined;
}

const defaultCards = new Map();   // locale → its default card; made once per build, on each call in dev

/** The default social card (src/assets/og-default.png, one image for both languages), its alt text in `locale`. */
export function defaultOgImage(locale) {
  if (!defaultCards.has(locale) || import.meta.env.DEV) defaultCards.set(locale, ogImage(defaultCard, strings[locale].head.ogImageAlt));
  return defaultCards.get(locale);
}
