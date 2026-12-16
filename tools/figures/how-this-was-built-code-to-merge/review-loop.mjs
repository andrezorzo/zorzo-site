// how-this-was-built-code-to-merge, "The review loop": simplify, code-review at high and, when the diff needs it, the
// security review, in order; an accepted finding is fixed and the fix, new code, goes round again; a nit goes to
// review-nits.md instead; only a round with nothing accepted lets the code reach GitHub.
const L = 24, LW = 200, R = 248, RW = 140;
export default {
  height: 410,
  boxes: [
    { id: "simplify", x: L, y: 16, w: LW, h: 48, label: { en: "simplify", pt: "simplify" }, tone: "mint" },
    { id: "review", x: L, y: 92, w: LW, h: 48, label: { en: "code-review", pt: "code-review" }, sub: { en: "at high", pt: "no nível high" }, tone: "mint" },
    { id: "security", x: L, y: 168, w: LW, h: 64, label: { en: "security-review", pt: "security-review" }, sub: { en: "when the diff needs it", pt: "quando o diff pede" }, tone: "mint" },
    { id: "clean", x: L, y: 262, w: LW, h: 56, label: { en: "Clean round", pt: "Rodada limpa" }, sub: { en: "nothing accepted", pt: "nada aceito" }, tone: "amber", glow: true },
    { id: "push", x: L, y: 350, w: LW, h: 44, label: { en: "GitHub", pt: "GitHub" } },
    { id: "fix", x: R, y: 118, w: RW, h: 62, label: { en: "Fix", pt: "Correção" }, sub: { en: "new code", pt: "código novo" }, tone: "lilac" },
    { id: "nits", x: R, y: 250, w: RW, h: 62, label: { en: "Nit", pt: "Detalhe menor" }, sub: { en: "review-nits.md", pt: "review-nits.md" } },
  ],
  arrows: [
    { from: "simplify", to: "review", tone: "mint" },
    { from: "review", to: "security", tone: "mint" },
    { from: "security", to: "clean", tone: "mint" },
    { from: "clean", to: "push", tone: "amber" },
    { from: "review", to: "fix", fromSide: "r", toSide: "l" },
    { from: "security", to: "fix", fromSide: "r", toSide: "l" },
    { from: "security", to: "nits", fromSide: "r", toSide: "l", dashed: true },
    { from: "fix", to: "simplify", fromSide: "t", toSide: "r", via: [[318, 60], [290, 40]] },
  ],
};
