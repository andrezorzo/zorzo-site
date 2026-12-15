// evals-model-rounds, "How a round runs", and the round post 2026-12-07-free-models-round-1, "What I measured" (one
// spec, two posts): a free candidate passes the probe, then runs alone in its step while the other steps keep the
// production chain, and its run writes a results file.
export default {
  posts: ["evals-model-rounds", "2026-12-07-free-models-round-1"],
  height: 380,
  groups: [{ x: 12, y: 160, w: 376, h: 112, label: { en: "other steps: the production chain", pt: "outras etapas: a cadeia de produção" }, labelAt: "bottom", tone: "lilac" }],
  boxes: [
    { id: "candidate", x: 70, y: 12, w: 260, h: 40, label: { en: "A free candidate", pt: "Um candidato gratuito" }, tone: "lilac" },
    { id: "probe", x: 70, y: 78, w: 260, h: 54, label: { en: "Probe", pt: "Sonda" }, sub: { en: "every call, EN and PT", pt: "toda chamada, EN e PT" }, tone: "lilac" },
    { id: "run", x: 24, y: 172, w: 352, h: 56, label: { en: "Runs alone in its step", pt: "Roda sozinho na sua etapa" }, sub: { en: "no paid model behind it", pt: "sem modelo pago atrás" }, tone: "mint", glow: true },
    { id: "results", x: 24, y: 304, w: 352, h: 64, label: { en: "Results file", pt: "Arquivo de resultados" }, sub: { en: "no question or answer text", pt: "sem texto de pergunta ou resposta" }, tone: "amber" },
  ],
  arrows: [
    { from: "candidate", to: "probe" },
    { from: "probe", to: "run" },
    { start: [200, 272], to: "results" },
  ],
};
