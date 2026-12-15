// evals-pre-release-and-nightly-runs, "The nightly run": the two runs side by side: what each asks, on which
// version, when, and what each decides.
const L = 12, R = 204, W = 184, H = 40;
const rows = [
  [{ en: "asks", pt: "faz" }, { en: "the whole eval set", pt: "o eval set inteiro" }, { en: "a fixed subset", pt: "um subconjunto fixo" }],
  [{ en: "on", pt: "em" }, { en: "a candidate version", pt: "uma versão candidata" }, { en: "the live version", pt: "a versão no ar" }],
  [{ en: "when", pt: "quando" }, { en: "before activation", pt: "antes da ativação" }, { en: "every night", pt: "toda noite" }],
  [{ en: "decides", pt: "decide" }, { en: "activation", pt: "a ativação" }, { en: "an alert", pt: "um alerta" }],
];
const TOP = 66, STEP = 72;
export default {
  height: TOP + STEP * rows.length + 4,
  boxes: [
    { id: "pre", x: L, y: 12, w: W, h: 40, label: { en: "Pre-release", pt: "Pré-lançamento" }, sub: undefined, tone: "mint" },
    { id: "nightly", x: R, y: 12, w: W, h: 40, label: { en: "Nightly", pt: "Noturna" }, tone: "lilac" },
    ...rows.flatMap(([, pre, nightly], i) => [
      { id: `pre${i}`, x: L, y: TOP + i * STEP + 22, w: W, h: H, label: pre, tone: i === rows.length - 1 ? "mint" : "plain", glow: i === rows.length - 1 },
      { id: `nightly${i}`, x: R, y: TOP + i * STEP + 22, w: W, h: H, label: nightly, tone: i === rows.length - 1 ? "amber" : "plain", glow: i === rows.length - 1 },
    ]),
  ],
  notes: rows.map(([what], i) => ({ x: 200, y: TOP + i * STEP + 14, text: what, anchor: "middle" })),
};
