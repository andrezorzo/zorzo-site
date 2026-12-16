// The fixture post's still diagram, for "The answer": passages, claims, the cited answer.
export default {
  height: 150,
  boxes: [
    { id: "passages", x: 16, y: 40, w: 110, h: 50, label: { en: "Passages", pt: "Trechos" }, tone: "mint" },
    { id: "claims", x: 145, y: 40, w: 110, h: 50, label: { en: "Claims", pt: "Claims" }, tone: "lilac" },
    { id: "answer", x: 274, y: 40, w: 110, h: 50, label: { en: "Answer", pt: "Resposta" }, tone: "amber", glow: true },
  ],
  arrows: [{ from: "passages", to: "claims" }, { from: "claims", to: "answer" }],
  notes: [{ x: 200, y: 124, text: { en: "each claim cites a passage", pt: "cada claim cita um trecho" }, anchor: "middle" }],
};
