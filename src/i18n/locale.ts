// The site's languages, as the components and pages type them: English at the root, Portuguese under /pt/.
export const LOCALES = ["en", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
