// how-the-site-works, "The path of a question": the request's six stops in a column, a dot travelling them and
// each lighting in its turn (the one animated figure; owner, 2026-12-14).
const X = 50, W = 300, H = 50, TOP = 20, STEP = 76;
const stops = [
  ["question", { en: "Question", pt: "Pergunta" }, { en: "normalized · capped", pt: "normalizada · limitada" }, "plain"],
  ["gate", { en: "Gate", pt: "Portão" }, { en: "Turnstile · limits · budget", pt: "Turnstile · limites · orçamento" }, "lilac"],
  ["agent", { en: "Agent", pt: "Agente" }, { en: "guard · route · cache", pt: "guarda · rota · cache" }, "mint"],
  ["search", { en: "Search", pt: "Busca" }, { en: "hybrid · rerank · tools", pt: "híbrida · rerank · ferramentas" }, "mint"],
  ["model", { en: "Model", pt: "Modelo" }, { en: "claims, each with its sources", pt: "afirmações, cada uma com fontes" }, "lilac"],
  ["answer", { en: "Cited answer", pt: "Resposta citada" }, { en: "verified · streamed", pt: "verificada · em streaming" }, "amber"],
];

export default {
  height: TOP * 2 + STEP * (stops.length - 1) + H,
  boxes: stops.map(([id, label, sub, tone], i) => ({ id, x: X, y: TOP + i * STEP, w: W, h: H, label, sub, tone, glow: id === "answer" })),
  arrows: stops.slice(1).map(([id], i) => ({ from: stops[i][0], to: id })),
  motion: { order: stops.map(([id]) => id), seconds: 4.2 },
};
