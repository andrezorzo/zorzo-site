// evals-layers-and-metrics, "Three layers": the layer each metric belongs to over the question's path, and the
// reading rule: generation drops while retrieval holds, the model; retrieval drops too, the search.
const ROW = 40, LAYER = 116;
export default {
  height: 318,
  boxes: [
    { id: "search", x: 16, y: ROW, w: 110, h: 44, label: { en: "Search", pt: "Busca" }, tone: "lilac" },
    { id: "answer", x: 145, y: ROW, w: 110, h: 44, label: { en: "Answer", pt: "Resposta" }, tone: "lilac" },
    { id: "outcome", x: 274, y: ROW, w: 110, h: 44, label: { en: "Outcome", pt: "Desfecho" }, tone: "lilac" },
    { id: "retrieval", x: 16, y: LAYER, w: 110, h: 50, label: { en: "retrieval", pt: "retrieval" }, sub: { en: "search only", pt: "só a busca" }, tone: "mint" },
    { id: "generation", x: 145, y: LAYER, w: 110, h: 50, label: { en: "generation", pt: "generation" }, sub: { en: "the answer", pt: "a resposta" }, tone: "mint" },
    { id: "e2e", x: 16, y: 196, w: 368, h: 50, label: { en: "end_to_end", pt: "end_to_end" }, sub: { en: "what the visitor gets", pt: "o que o visitante recebe" }, tone: "mint" },
  ],
  arrows: [
    { from: "search", to: "answer" },
    { from: "answer", to: "outcome" },
    { from: "search", to: "retrieval", dashed: true, tone: "mint" },
    { from: "answer", to: "generation", dashed: true, tone: "mint" },
    { start: [329, 84], end: [329, 196], dashed: true, tone: "mint" },
  ],
  notes: [
    { x: 16, y: 24, text: { en: "A question's path", pt: "O caminho de uma pergunta" } },
    { x: 200, y: 276, text: { en: "generation drops, retrieval holds: the model", pt: "generation cai, retrieval se mantém: o modelo" }, anchor: "middle", tone: "amber" },
    { x: 200, y: 300, text: { en: "retrieval drops too: the search", pt: "retrieval cai junto: a busca" }, anchor: "middle" },
  ],
};
