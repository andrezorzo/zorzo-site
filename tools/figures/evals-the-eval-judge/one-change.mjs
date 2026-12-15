// evals-the-eval-judge, "One change at a time": what changed (the eval judge, the models) against what activation
// decides. A new judge and new models together are refused; a new judge alone needs its agreement with André.
const C1 = 120, C2 = 258, CW = 130, R1 = 44, R2 = 120, H = 64;
export default {
  height: 272,
  boxes: [
    { id: "ss", x: C1, y: R1, w: CW, h: H, label: { en: "the run decides", pt: "a rodada decide" }, tone: "mint" },
    { id: "sn", x: C2, y: R1, w: CW, h: H, label: { en: "the run decides", pt: "a rodada decide" }, tone: "mint" },
    { id: "ns", x: C1, y: R2, w: CW, h: H, label: { en: "only if it agrees with André", pt: "só se concorda com André" }, tone: "lilac" },
    { id: "nn", x: C2, y: R2, w: CW, h: H, label: { en: "refused", pt: "recusada" }, tone: "amber", glow: true },
  ],
  notes: [
    { x: C1 + CW / 2, y: 30, text: { en: "Same models", pt: "Mesmos modelos" }, anchor: "middle" },
    { x: C2 + CW / 2, y: 30, text: { en: "New models", pt: "Modelos novos" }, anchor: "middle" },
    { x: 12, y: R1 + 37, text: { en: "Same judge", pt: "Mesmo juiz" } },
    { x: 12, y: R2 + 37, text: { en: "New judge", pt: "Juiz novo" } },
    { x: 200, y: 216, width: 376, text: { en: "Both at once: a better score couldn't tell a better model from a softer ruler", pt: "Os dois juntos: uma nota melhor não diria se o modelo melhorou ou se a régua ficou mais branda" }, anchor: "middle" },
  ],
};
