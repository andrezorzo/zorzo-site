// how-the-site-works, "Stack and hosting": where each part runs. The visitor reaches Cloudflare; the API and the
// dashboard sit on one VPS behind the Tunnel; the models, the backups and the traces are outside services.
const L = 24, R = 206, BW = 170, BH = 48, VPS_BOTTOM = 346;
export default {
  height: 474,
  groups: [
    { x: 12, y: 62, w: 376, h: 98, label: { en: "Cloudflare", pt: "Cloudflare" }, labelAt: "bottom", tone: "lilac" },
    { x: 12, y: 178, w: 376, h: VPS_BOTTOM - 178, label: { en: "One VPS · docker compose", pt: "Uma VPS · docker compose" }, labelAt: "bottom", tone: "mint" },
  ],
  boxes: [
    { id: "visitor", x: 140, y: 10, w: 120, h: 36, label: { en: "Visitor", pt: "Visitante" } },
    { id: "pages", x: L, y: 74, w: 156, h: BH, label: { en: "Pages", pt: "Pages" }, sub: { en: "site · edge", pt: "site · edge" }, tone: "lilac" },
    { id: "tunnel", x: 220, y: 74, w: 156, h: BH, label: { en: "Tunnel", pt: "Tunnel" }, sub: { en: "no open port", pt: "sem porta aberta" }, tone: "lilac" },
    { id: "api", x: L, y: 190, w: BW, h: BH, label: { en: "API · agent", pt: "API · agente" }, sub: { en: "FastAPI", pt: "FastAPI" }, tone: "mint", glow: true },
    { id: "dash", x: R, y: 190, w: BW, h: BH, label: { en: "Dashboard", pt: "Painel" }, sub: { en: "Django", pt: "Django" }, tone: "mint" },
    { id: "pg", x: L, y: 254, w: BW, h: BH, label: { en: "Postgres", pt: "Postgres" }, sub: { en: "pgvector", pt: "pgvector" }, tone: "mint" },
    { id: "ollama", x: R, y: 254, w: BW, h: BH, label: { en: "Ollama", pt: "Ollama" }, sub: { en: "embeddings", pt: "embeddings" }, tone: "mint" },
    { id: "models", x: 12, y: 382, w: 120, h: 82, label: { en: "Models", pt: "Modelos" }, sub: { en: "Groq, Google, OpenRouter", pt: "Groq, Google, OpenRouter" }, tone: "amber" },
    { id: "r2", x: 140, y: 382, w: 120, h: 82, label: { en: "R2", pt: "R2" }, sub: { en: "nightly backup", pt: "backup noturno" } },
    { id: "langsmith", x: 268, y: 382, w: 120, h: 82, label: { en: "LangSmith", pt: "LangSmith" }, sub: { en: "traces", pt: "traces" } },
  ],
  arrows: [
    { from: "visitor", to: "pages", fromSide: "b", toSide: "t", via: [[109, 60]] },
    { from: "pages", to: "tunnel" },
    { from: "tunnel", to: "dash" },
    { from: "tunnel", to: "api", fromSide: "b", toSide: "t", via: [[200, 165]] },
    { start: [72, VPS_BOTTOM], to: "models", tone: "amber" },
    { start: [200, VPS_BOTTOM], to: "r2" },
    { start: [328, VPS_BOTTOM], to: "langsmith" },
  ],
};
