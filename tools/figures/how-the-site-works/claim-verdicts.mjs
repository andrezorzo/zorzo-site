// how-the-site-works, "Claims and the judge": the judge labels each claim; unsupported ones are removed; when none
// survives, one repair, then the abstention with sources and André's contact.
export default {
  height: 448,
  boxes: [
    { id: "claims", x: 130, y: 12, w: 140, h: 36, label: { en: "Claims", pt: "Afirmações" } },
    { id: "judge", x: 95, y: 74, w: 210, h: 50, label: { en: "Judge", pt: "Juiz" }, sub: { en: "labels each claim", pt: "rotula cada afirmação" }, tone: "lilac" },
    { id: "supported", x: 12, y: 156, w: 120, h: 66, label: { en: "Supported", pt: "Sustentada" }, sub: { en: "kept", pt: "mantida" }, tone: "mint" },
    { id: "partial", x: 140, y: 156, w: 120, h: 66, label: { en: "Partially supported", pt: "Parcialmente sustentada" }, sub: { en: "kept", pt: "mantida" }, tone: "mint" },
    { id: "unsupported", x: 268, y: 156, w: 120, h: 66, label: { en: "Unsupported", pt: "Não sustentada" }, sub: { en: "removed", pt: "removida" }, tone: "lilac" },
    { id: "answer", x: 12, y: 268, w: 248, h: 50, label: { en: "Answer", pt: "Resposta" }, sub: { en: "with the claims kept", pt: "com as afirmações mantidas" }, tone: "mint", glow: true },
    { id: "repair", x: 268, y: 268, w: 120, h: 66, label: { en: "Repair once", pt: "Um reparo" }, sub: { en: "if none is left", pt: "se nenhuma resta" }, tone: "lilac" },
    { id: "abstain", x: 268, y: 370, w: 120, h: 68, label: { en: "Abstain", pt: "Abstenção" }, sub: { en: "sources · contact", pt: "fontes · contato" }, tone: "amber" },
  ],
  arrows: [
    { from: "claims", to: "judge" },
    { from: "judge", to: "supported", fromSide: "b", toSide: "t", via: [[150, 140]] },
    { from: "judge", to: "partial", fromSide: "b", toSide: "t" },
    { from: "judge", to: "unsupported", fromSide: "b", toSide: "t", via: [[260, 140]] },
    { from: "supported", to: "answer", fromSide: "b", toSide: "t", end: [72, 268] },
    { from: "partial", to: "answer", fromSide: "b", toSide: "t", end: [200, 268] },
    { from: "unsupported", to: "repair" },
    { from: "repair", to: "abstain", label: { en: "still none", pt: "ainda nenhuma" }, at: [318, 358], anchor: "end", tone: "amber" },
    { from: "repair", to: "answer", fromSide: "l", toSide: "r", dashed: true },
  ],
};
