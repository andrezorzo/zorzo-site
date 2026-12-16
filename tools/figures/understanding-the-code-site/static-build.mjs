// understanding-the-code-site, "A static build": two sources, zorzo-api's domain folder (read from a checkout, never a
// copy) and zorzo-site's own code, into one Astro build that writes each page once per language for Cloudflare
// Pages; a corpus change merged in zorzo-api starts the build (the deploy hook, dashed).
export default {
  height: 360,
  boxes: [
    { id: "api", x: 12, y: 12, w: 180, h: 64, label: { en: "zorzo-api", pt: "zorzo-api" }, sub: { en: "domain folder", pt: "pasta do domínio" }, tone: "lilac" },
    { id: "site", x: 208, y: 12, w: 180, h: 64, label: { en: "zorzo-site", pt: "zorzo-site" }, sub: { en: "pages · components · i18n", pt: "páginas · componentes · i18n" }, tone: "mint" },
    { id: "build", x: 110, y: 130, w: 180, h: 46, label: { en: "Astro build", pt: "Build do Astro" }, sub: { en: "static", pt: "estático" }, tone: "mint", glow: true },
    { id: "en", x: 24, y: 220, w: 164, h: 46, label: { en: "English", pt: "Inglês" }, sub: { en: "at the root", pt: "na raiz" } },
    { id: "pt", x: 212, y: 220, w: 164, h: 46, label: { en: "Portuguese", pt: "Português" }, sub: { en: "under /pt/", pt: "sob /pt/" } },
    { id: "pages", x: 110, y: 304, w: 180, h: 40, label: { en: "Cloudflare Pages", pt: "Cloudflare Pages" }, tone: "lilac" },
  ],
  arrows: [
    { start: [150, 76], to: "build", toSide: "t", end: [170, 130] },
    { start: [250, 76], to: "build", end: [230, 130] },
    { start: [36, 76], end: [110, 153], via: [[36, 153]], dashed: true, tone: "amber" },
    { from: "build", to: "en", fromSide: "b", toSide: "t" },
    { from: "build", to: "pt", fromSide: "b", toSide: "t" },
    { from: "en", to: "pages", fromSide: "b", toSide: "l", via: [[106, 324]] },
    { from: "pt", to: "pages", fromSide: "b", toSide: "r", via: [[294, 324]] },
  ],
  notes: [{ x: 46, y: 100, width: 84, text: { en: "deploy hook", pt: "dispara o build" }, tone: "amber" }],
};
