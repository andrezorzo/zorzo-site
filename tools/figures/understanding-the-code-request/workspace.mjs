// understanding-the-code-request, "Two repositories, one workspace": zorzo-api's uv workspace and its import rules.
// The API, ingest and evals apps import the core; inside it the services and the adapters meet at the ports; the
// core loads the domain package named by the DOMAIN setting; the dashboard never imports the core.
const APP_W = 88, APP_Y = 12, APP_H = 36, CORE_TOP = 92, CORE_BOTTOM = 262;
export default {
  height: 370,
  groups: [
    { x: 12, y: CORE_TOP, w: 280, h: CORE_BOTTOM - CORE_TOP, label: { en: "core · rag_core", pt: "core · rag_core" }, labelAt: "bottom", tone: "mint" },
  ],
  boxes: [
    { id: "api", x: 12, y: APP_Y, w: APP_W, h: APP_H, label: { en: "API", pt: "API" }, tone: "lilac" },
    { id: "ingest", x: 108, y: APP_Y, w: APP_W, h: APP_H, label: { en: "Ingest", pt: "Ingest" }, tone: "lilac" },
    { id: "evals", x: 204, y: APP_Y, w: APP_W, h: APP_H, label: { en: "Evals", pt: "Evals" }, tone: "lilac" },
    { id: "dash", x: 300, y: APP_Y, w: 92, h: APP_H, label: { en: "Dashboard", pt: "Dashboard" } },
    { id: "services", x: 24, y: 106, w: 256, h: 46, label: { en: "Services", pt: "Serviços" }, sub: { en: "the rules", pt: "as regras" }, tone: "mint", glow: true },
    { id: "ports", x: 24, y: 172, w: 112, h: 46, label: { en: "Ports", pt: "Ports" }, tone: "mint" },
    { id: "adapters", x: 160, y: 172, w: 120, h: 46, label: { en: "Adapters", pt: "Adapters" }, sub: { en: "connections", pt: "conexões" }, tone: "mint" },
    { id: "domain", x: 12, y: 306, w: 280, h: 52, label: { en: "Domain package", pt: "Pacote de domínio" }, sub: { en: "corpus · prompts · evals", pt: "corpus · prompts · evals" }, tone: "amber" },
  ],
  arrows: [
    { from: "api", to: "services", fromSide: "b", end: [56, CORE_TOP] },
    { from: "ingest", to: "services", fromSide: "b", end: [152, CORE_TOP] },
    { from: "evals", to: "services", fromSide: "b", end: [248, CORE_TOP] },
    { from: "services", to: "ports", start: [80, 152], toSide: "t" },
    { from: "adapters", to: "ports" },
    { start: [152, CORE_BOTTOM], to: "domain", dashed: true, tone: "amber", label: { en: "DOMAIN", pt: "DOMAIN" }, at: [162, 290] },
  ],
  notes: [
    { x: 300, y: 76, width: 92, text: { en: "never imports the core", pt: "nunca importa o core" }, tone: "plain" },
  ],
};
