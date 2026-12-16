// reading-the-dashboard, "Where the data comes from": the API, the evals and the ingest write to Postgres, and the
// dashboard's five pages only read it; the dashboard never runs the agent.
const ROW1 = 186, ROW2 = 238, PAGE_W = 112, PAGE_H = 40;
export default {
  height: 336,
  groups: [{ x: 12, y: 172, w: 376, h: 152, label: { en: "Dashboard · reads only", pt: "Painel · só lê" }, labelAt: "bottom", tone: "mint" }],
  boxes: [
    { id: "api", x: 12, y: 12, w: 120, h: 44, label: { en: "API", pt: "API" }, tone: "lilac" },
    { id: "evals", x: 140, y: 12, w: 120, h: 44, label: { en: "Evals", pt: "Evals" }, tone: "lilac" },
    { id: "ingest", x: 268, y: 12, w: 120, h: 44, label: { en: "Ingest", pt: "Ingest" }, tone: "lilac" },
    { id: "pg", x: 12, y: 92, w: 376, h: 50, label: { en: "Postgres", pt: "Postgres" }, sub: { en: "the rows each one wrote", pt: "as linhas que cada um gravou" }, tone: "amber", glow: true },
    { id: "overview", x: 22, y: ROW1, w: PAGE_W, h: PAGE_H, label: { en: "Overview", pt: "Visão geral" }, tone: "mint" },
    { id: "trace", x: 144, y: ROW1, w: PAGE_W, h: PAGE_H, label: { en: "Trace", pt: "Trace" }, tone: "mint" },
    { id: "evalspage", x: 266, y: ROW1, w: PAGE_W, h: PAGE_H, label: { en: "Evals", pt: "Avaliações" }, tone: "mint" },
    { id: "defenses", x: 83, y: ROW2, w: PAGE_W, h: PAGE_H, label: { en: "Defenses", pt: "Defesas" }, tone: "mint" },
    { id: "sources", x: 205, y: ROW2, w: PAGE_W, h: PAGE_H, label: { en: "Sources", pt: "Fontes" }, tone: "mint" },
  ],
  arrows: [
    { from: "api", to: "pg", toSide: "t", fromSide: "b", end: [72, 92] },
    { from: "evals", to: "pg", end: [200, 92] },
    { from: "ingest", to: "pg", end: [328, 92] },
    { start: [200, 142], end: [200, 172] },
  ],
};
