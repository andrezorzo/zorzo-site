// how-the-site-works, "Defenses and cost": the layers in the order a question meets them, none depending on the
// code being secret; a block is counted before any model call.
const layers = [
  [{ en: "Edge", pt: "Borda" }, { en: "WAF · Tunnel · Turnstile", pt: "WAF · Tunnel · Turnstile" }],
  [{ en: "Input checks", pt: "Checagens de entrada" }, { en: "size · rate limits", pt: "tamanho · limites de taxa" }],
  [{ en: "Injection classifier", pt: "Classificador de injeção" }, { en: "before any model call", pt: "antes de chamar modelo" }],
  [{ en: "Passages as data", pt: "Trechos como dados" }, { en: "marked, never obeyed", pt: "marcados, nunca obedecidos" }],
  [{ en: "Read-only tools", pt: "Ferramentas só leitura" }, { en: "nothing to write", pt: "nada para escrever" }],
  [{ en: "Output checks", pt: "Checagens de saída" }, { en: "links · canary", pt: "links · canário" }],
  [{ en: "Grounding", pt: "Fundamentação" }, { en: "every claim cited", pt: "cada afirmação citada" }],
];
const TOP = 46, STEP = 56, H = 46;
export default {
  height: TOP + STEP * layers.length + 8,
  boxes: [
    { id: "question", x: 140, y: 8, w: 120, h: 30, label: { en: "Question", pt: "Pergunta" } },
    ...layers.map(([label, sub], i) => ({ id: `l${i}`, x: 40 + i * 8, y: TOP + i * STEP, w: 320 - i * 16, h: H, label, sub, tone: i % 2 ? "lilac" : "mint" })),
  ],
  arrows: [{ from: "question", to: "l0" }],
};
