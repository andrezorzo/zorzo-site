// how-this-was-built-idea-to-spec, "The project documents": the six documents in docs/ and the rule that keeps them
// consistent: a fact has one owner, and every other document points to it (the dashed arrows).
const L = 24, LW = 220;
const pointsTo = { dashed: true, tone: "lilac" };
export default {
  height: 420,
  boxes: [
    { id: "brief", x: L, y: 16, w: LW, h: 56, label: { en: "Product brief", pt: "Product brief" }, sub: { en: "what, for whom", pt: "o quê, para quem" }, tone: "mint" },
    { id: "hld", x: L, y: 104, w: LW, h: 56, label: { en: "HLD", pt: "HLD" }, sub: { en: "the parts and why", pt: "as partes e o porquê" }, tone: "mint" },
    { id: "lld", x: L, y: 192, w: LW, h: 56, label: { en: "LLD", pt: "LLD" }, sub: { en: "how each part works", pt: "como cada parte opera" }, tone: "mint" },
    { id: "adr", x: 264, y: 136, w: 124, h: 76, label: { en: "ADRs", pt: "ADRs" }, sub: { en: "one decision each", pt: "uma decisão cada" }, tone: "lilac" },
    { id: "roadmap", x: L, y: 284, w: 170, h: 56, label: { en: "Roadmap", pt: "Roadmap" }, sub: { en: "features, status", pt: "funcionalidades" }, tone: "lilac" },
    { id: "glossary", x: 206, y: 284, w: 182, h: 56, label: { en: "Glossary", pt: "Glossário" }, sub: { en: "the domain's words", pt: "palavras do domínio" }, tone: "lilac" },
  ],
  arrows: [
    { from: "hld", to: "brief", ...pointsTo },
    { from: "lld", to: "hld", ...pointsTo },
    { from: "hld", to: "adr", fromSide: "r", toSide: "l", ...pointsTo },
    { from: "lld", to: "adr", fromSide: "r", toSide: "l", ...pointsTo },
  ],
  notes: [
    { x: 200, y: 372, width: 370, anchor: "middle", tone: "amber",
      text: { en: "One owner per fact: the others point to it.", pt: "Cada fato tem um dono: os outros apontam para ele." } },
  ],
};
