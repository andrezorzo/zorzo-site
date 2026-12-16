// understanding-the-code-request, "Retrieval": the hybrid search and the rerank chain. pgvector's similarity and
// Postgres full-text search, fused by reciprocal rank fusion in one SQL query; then the rerank chain, each level
// standing in when the one before fails, down to the fused order, so a failed level never fails the question.
const CX = 110, CW = 180;
const FAILS = { en: "if it fails", pt: "se falhar" };
export default {
  height: 494,
  groups: [
    { x: 12, y: 62, w: 376, h: 166, label: { en: "one SQL query", pt: "uma só consulta SQL" }, labelAt: "bottom", tone: "mint" },
    { x: 12, y: 248, w: 376, h: 234, label: { en: "rerank chain", pt: "cadeia de rerank" }, tone: "lilac" },
  ],
  boxes: [
    { id: "question", x: 120, y: 10, w: 160, h: 34, label: { en: "Question", pt: "Pergunta" } },
    { id: "sim", x: 24, y: 76, w: 168, h: 46, label: { en: "Similarity", pt: "Similaridade" }, sub: { en: "pgvector", pt: "pgvector" }, tone: "mint" },
    { id: "fts", x: 208, y: 76, w: 168, h: 46, label: { en: "Full-text", pt: "Busca textual" }, sub: { en: "Postgres", pt: "Postgres" }, tone: "mint" },
    { id: "fusion", x: CX, y: 146, w: CW, h: 46, label: { en: "Fusion", pt: "Fusão" }, sub: { en: "reciprocal rank", pt: "reciprocal rank" }, tone: "mint", glow: true },
    { id: "remote", x: CX, y: 282, w: CW, h: 46, label: { en: "Remote reranker", pt: "Reranker remoto" }, sub: { en: "model gateway", pt: "model gateway" }, tone: "lilac" },
    { id: "cross", x: CX, y: 358, w: CW, h: 46, label: { en: "Cross-encoder", pt: "Cross-encoder" }, sub: { en: "local · ONNX", pt: "local · ONNX" }, tone: "lilac" },
    { id: "fused", x: CX, y: 432, w: CW, h: 36, label: { en: "Fused order", pt: "Ordem fundida" }, tone: "amber" },
  ],
  arrows: [
    { from: "question", to: "sim", fromSide: "b", toSide: "t", via: [[108, 58]] },
    { from: "question", to: "fts", fromSide: "b", toSide: "t", via: [[292, 58]] },
    { from: "sim", to: "fusion", fromSide: "b", toSide: "l", via: [[108, 169]] },
    { from: "fts", to: "fusion", fromSide: "b", toSide: "r", via: [[292, 169]] },
    { from: "fusion", to: "remote", fromSide: "b", end: [200, 282] },
    { from: "remote", to: "cross", label: FAILS, at: [210, 349] },
    { from: "cross", to: "fused", label: FAILS, at: [210, 423] },
  ],
};
