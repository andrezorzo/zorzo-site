// understanding-the-code-request, "The model gateway": how ModelGateway walks a stage's chain. A free entry cooling
// down is skipped, the next free one is called, the paid entry only if its estimate fits what the budget has left
// (reserved before the call, settled after), and an exhausted chain ends in a search-only answer.
const X = 24, W = 220, NX = 258, NW = 118;
export default {
  height: 402,
  groups: [{ x: 12, y: 12, w: 376, h: 290, label: { en: "a stage's chain", pt: "a cadeia de um estágio" }, tone: "lilac" }],
  boxes: [
    { id: "cooling", x: X, y: 44, w: W, h: 46, label: { en: "Free entry", pt: "Entrada gratuita" }, sub: { en: "cooling down", pt: "em cooldown" } },
    { id: "free", x: X, y: 124, w: W, h: 46, label: { en: "Free entry", pt: "Entrada gratuita" }, sub: { en: "called", pt: "chamada" }, tone: "mint" },
    { id: "paid", x: X, y: 210, w: W, h: 58, label: { en: "Paid entry", pt: "Entrada paga" }, sub: { en: "if the estimate fits", pt: "se a estimativa couber" }, tone: "lilac" },
    { id: "searchonly", x: X, y: 340, w: W, h: 50, label: { en: "Search-only answer", pt: "Resposta só de busca" }, tone: "amber", glow: true },
  ],
  arrows: [
    { from: "cooling", to: "free", dashed: true, label: { en: "skipped", pt: "pulada" }, at: [144, 112] },
    { from: "free", to: "paid", label: { en: "fails", pt: "falha" }, at: [144, 194] },
    { from: "paid", to: "searchonly", tone: "amber", label: { en: "chain exhausted", pt: "cadeia esgotada" }, at: [144, 322] },
  ],
  notes: [
    { x: NX, y: 226, width: NW, text: { en: "budget reserved before the call, settled after", pt: "orçamento reservado antes da chamada, acertado depois" } },
  ],
};
