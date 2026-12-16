// understanding-the-code-request, "The agent graph": the bounded LangGraph state machine. Its steps in order (the
// tool step only when the intent declares tools), the two capped loops (reformulate back to retrieve, repair back to
// answer) and the exits that end a run early. Step names stay as the code names them, in both languages.
const MX = 140, MW = 120, H = 32, STEP = 42, RX = 282, RW = 114;
const row = (i) => 12 + i * STEP;
const main = [
  ["guard", "guard", "guard", "mint"], ["route", "route", "route", "mint"], ["cache", "cache", "cache", "mint"],
  ["retrieve", "retrieve", "retrieve", "mint"], ["tools", "tools", "ferramentas", "lilac"], ["assess", "assess", "assess", "mint"],
  ["answer", "answer", "answer", "mint"], ["verify", "verify", "verify", "mint"],
];
const exits = [
  ["abstain", { en: "abstain", pt: "abstenção" }, 86, 30], ["decline", { en: "decline", pt: "recusa" }, 124, 30],
  ["contact", { en: "contact", pt: "contato" }, 162, 30], ["searchonly", { en: "search only", pt: "só busca" }, 200, 44],
];
export default {
  height: 384,
  groups: [{ x: 8, y: 54, w: 116, h: 202, label: { en: "exits", pt: "saídas" }, tone: "amber" }],
  boxes: [
    ...main.map(([id, en, pt, tone], i) => ({ id, x: MX, y: row(i), w: MW, h: H, label: { en, pt }, tone, glow: id === "verify" })),
    { id: "reformulate", x: RX, y: row(4), w: RW, h: H, label: { en: "reformulate", pt: "reformulate" }, tone: "lilac" },
    { id: "repair", x: RX, y: 316, w: RW, h: H, label: { en: "repair", pt: "repair" }, tone: "lilac" },
    ...exits.map(([id, label, y, h]) => ({ id, x: 14, y, w: 104, h, label, tone: "amber" })),
  ],
  arrows: [
    ...main.slice(1).map(([id], i) => ({ from: main[i][0], to: id, tone: "mint" })),
    { from: "assess", to: "reformulate", fromSide: "r", toSide: "b", via: [[330, 236]] },
    { from: "reformulate", to: "retrieve", fromSide: "t", toSide: "r", via: [[330, 158]] },
    { from: "verify", to: "repair", fromSide: "r", toSide: "l" },
    { from: "repair", to: "answer", fromSide: "t", toSide: "r", via: [[336, 282]] },
    { start: [MX, 196], end: [124, 196], tone: "amber", dashed: true },
  ],
  notes: [{ x: 396, y: 374, text: { en: "lilac: optional steps", pt: "lilás: etapas opcionais" }, anchor: "end", tone: "plain" }],
};
