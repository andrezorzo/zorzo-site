// how-the-site-works, "When things fail": the ladder of fallbacks, each step down when the one above can't serve.
const steps = [
  ["model", { en: "Next model in the chain", pt: "Próximo modelo da cadeia" }, { en: "a failed one is skipped", pt: "o que falhou é pulado" }, "mint"],
  ["breaker", { en: "Circuit breaker", pt: "Circuit breaker" }, { en: "keeps it out a while", pt: "o deixa de fora um tempo" }, "mint"],
  ["search", { en: "Search-only mode", pt: "Modo só busca" }, { en: "sources and a notice", pt: "fontes e um aviso" }, "lilac"],
  ["static", { en: "Static page", pt: "Página estática" }, { en: "loads, says it's down", pt: "carrega e avisa" }, "amber"],
];
const why = [
  { en: "fails or out of quota", pt: "falha ou sem cota" },
  { en: "no model or budget left", pt: "sem modelo ou orçamento" },
  { en: "backend down", pt: "backend fora do ar" },
];
const X = 24, W = 230, H = 52, TOP = 14, STEP = 84;
export default {
  height: TOP * 2 + STEP * (steps.length - 1) + H,
  boxes: steps.map(([id, label, sub, tone], i) => ({ id, x: X + i * 40, y: TOP + i * STEP, w: W, h: H, label, sub, tone, glow: tone === "amber" })),
  // straight down where a box and the next overlap, the reason beside each step
  arrows: steps.slice(1).map(([id], i) => {
    const x = X + i * 40 + 60, top = TOP + i * STEP + H;
    return { from: steps[i][0], to: id, start: [x, top], end: [x, top + STEP - H], label: why[i], at: [x + 10, top + 21] };
  }),
};
