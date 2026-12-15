// A post's social preview (F05-T12; docs/lld.md, "Blog", "Output"): its own raster cover as a 1200 × 630 JPEG, the
// size Open Graph consumers crop to without letterboxing. A post without its own raster cover gets none here.

import { getImage } from "astro:assets";
import { OG_IMAGE } from "./figures.mjs";

/** The og:image of a cover with its alt text in the page's language: { url, width, height, type, alt }, or undefined. */
export async function ogImageOf(cover, alt) {
  if (!cover || cover.image.format === "svg") return undefined;
  const { width, height, quality, format, type } = OG_IMAGE;
  const image = await getImage({ src: cover.image, width, height, fit: "cover", position: "center", format, quality });
  return { url: image.src, width, height, type, alt };
}
