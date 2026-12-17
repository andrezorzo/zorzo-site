// The page text at build, one strings file per locale (docs/lld.md, "Modules"), and each page's URL per locale:
// English at the root, Portuguese under /pt/ (zorzo-api ADR 0021).

import en from "./en.json";
import pt from "./pt.json";

export const strings = { en, pt };

/** The URL path of a page (its path in English, e.g. "/blog/") in a locale (src/lib/site.mjs). */
export { localePath } from "../lib/site.mjs";

/** The other locale: where the switch leads. */
export const otherLocale = (locale) => (locale === "en" ? "pt" : "en");
