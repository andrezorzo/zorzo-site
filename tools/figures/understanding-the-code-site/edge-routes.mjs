// understanding-the-code-site, "The edge": one origin on Cloudflare Pages. _routes.json lists the prefixes that run
// code (/api/, /dash/, /data/), each a one-line entry in functions/ importing its logic from edge/, which answers
// 503 (unwired) until the backend is wired behind the Tunnel; every other path is a static file and runs nothing.
const L = 16, R = 204, W = 180;
export default {
  height: 420,
  boxes: [
    { id: "request", x: 100, y: 12, w: 200, h: 46, label: { en: "Request", pt: "Requisição" }, sub: { en: "one origin", pt: "uma só origem" } },
    { id: "routes", x: 100, y: 84, w: 200, h: 64, label: { en: "_routes.json", pt: "_routes.json" }, sub: { en: "the prefixes that run code", pt: "os prefixos que rodam código" }, tone: "lilac", glow: true },
    { id: "code", x: L, y: 188, w: W, h: 36, label: { en: "/api/ /dash/ /data/", pt: "/api/ /dash/ /data/" }, tone: "mint" },
    { id: "function", x: L, y: 256, w: W, h: 46, label: { en: "Function", pt: "Função" }, sub: { en: "functions/ → edge/", pt: "functions/ → edge/" }, tone: "mint" },
    { id: "unwired", x: L, y: 334, w: W, h: 64, label: { en: "503 · unwired", pt: "503 · unwired" }, sub: { en: "until the backend is wired", pt: "até o backend ser ligado" }, tone: "amber" },
    { id: "other", x: R, y: 188, w: W, h: 36, label: { en: "any other path", pt: "outro caminho" } },
    { id: "static", x: R, y: 256, w: W, h: 46, label: { en: "Static file", pt: "Arquivo estático" }, sub: { en: "runs nothing", pt: "não roda nada" } },
  ],
  arrows: [
    { from: "request", to: "routes" },
    { from: "routes", to: "code", fromSide: "b", toSide: "t", via: [[106, 166]], tone: "mint" },
    { from: "routes", to: "other", fromSide: "b", toSide: "t", via: [[294, 166]] },
    { from: "code", to: "function", tone: "mint" },
    { from: "function", to: "unwired", tone: "amber" },
    { from: "other", to: "static" },
  ],
};
