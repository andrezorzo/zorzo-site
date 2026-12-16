// evals-the-eval-judge, "Two models that judge": the answer's judge inside the agent, on every answer before the
// visitor sees it; the eval judge only in eval runs, part of the ruler, never touching a visitor's answer.
const ROW1 = 26, ROW2 = 172, H = 64;
export default {
  height: 304,
  groups: [
    { x: 12, y: 12, w: 376, h: 124, label: { en: "Every answer · part of the agent", pt: "Toda resposta · parte do agente" }, labelAt: "bottom", tone: "lilac" },
    { x: 12, y: 158, w: 376, h: 124, label: { en: "Eval runs only · part of the ruler", pt: "Só nas evals · parte da régua" }, labelAt: "bottom", tone: "mint" },
  ],
  boxes: [
    { id: "answer", x: 24, y: ROW1, w: 96, h: H, label: { en: "Answer", pt: "Resposta" }, tone: "lilac" },
    { id: "judge", x: 142, y: ROW1, w: 112, h: H, label: { en: "Answer's judge", pt: "Juiz da resposta" }, tone: "lilac", glow: true },
    { id: "visitor", x: 276, y: ROW1, w: 100, h: H, label: { en: "Visitor", pt: "Visitante" } },
    { id: "case", x: 24, y: ROW2, w: 96, h: H, label: { en: "A case's answer", pt: "Resposta de um caso" }, tone: "mint" },
    { id: "eval", x: 142, y: ROW2, w: 112, h: H, label: { en: "Eval judge", pt: "Juiz das evals" }, tone: "amber", glow: true },
    { id: "scores", x: 276, y: ROW2, w: 100, h: H, label: { en: "Run's scores", pt: "Notas da rodada" }, tone: "mint" },
  ],
  arrows: [
    { from: "answer", to: "judge" },
    { from: "judge", to: "visitor" },
    { from: "case", to: "eval" },
    { from: "eval", to: "scores" },
  ],
};
