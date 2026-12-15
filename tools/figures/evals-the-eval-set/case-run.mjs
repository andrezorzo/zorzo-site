// evals-the-eval-set, "How a case runs": the live path beside the eval path. Both run the same agent graph and
// services; the eval leaves out the gate and the answer cache, and its trace is built in memory, checked and never
// written.
const L = 16, R = 208, W = 176, ARROW_X = 344;
export default {
  height: 384,
  boxes: [
    { id: "question", x: L, y: 40, w: W, h: 50, label: { en: "Question", pt: "Pergunta" }, sub: { en: "a visitor's", pt: "de um visitante" }, tone: "lilac" },
    { id: "case", x: R, y: 40, w: W, h: 50, label: { en: "Case", pt: "Caso" }, sub: { en: "new conversation", pt: "conversa nova" }, tone: "mint" },
    { id: "gate", x: L, y: 108, w: W, h: 50, label: { en: "Gate", pt: "Gate" }, sub: { en: "Turnstile · limits", pt: "Turnstile · limites" }, tone: "lilac" },
    { id: "cache", x: L, y: 172, w: W, h: 40, label: { en: "Answer cache", pt: "Answer cache" }, tone: "lilac" },
    { id: "graph", x: L, y: 234, w: 368, h: 52, label: { en: "Same agent graph", pt: "Mesmo grafo do agente" }, sub: { en: "same services, same deadline", pt: "mesmos serviços, mesmo prazo" }, tone: "mint", glow: true },
    { id: "stored", x: L, y: 310, w: W, h: 62, label: { en: "Trace stored", pt: "Trace guardado" }, tone: "lilac" },
    { id: "memory", x: R, y: 310, w: W, h: 62, label: { en: "Trace in memory", pt: "Trace em memória" }, sub: { en: "checked, never written", pt: "conferido, nunca gravado" }, tone: "amber" },
  ],
  arrows: [
    { from: "question", to: "gate" },
    { from: "gate", to: "cache" },
    { from: "cache", to: "graph", end: [104, 234] },
    { start: [ARROW_X, 90], end: [ARROW_X, 234] },
    { start: [104, 286], to: "stored" },
    { start: [296, 286], to: "memory" },
  ],
  notes: [
    { x: 104, y: 24, text: { en: "Live", pt: "No ar" }, anchor: "middle" },
    { x: 296, y: 24, text: { en: "Eval", pt: "Eval" }, anchor: "middle", tone: "mint" },
    { x: 216, y: 138, text: { en: "no gate", pt: "sem gate" } },
    { x: 216, y: 196, text: { en: "no cache", pt: "sem cache" } },
  ],
};
