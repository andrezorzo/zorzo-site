// understanding-the-code-backend, "Tools": the tool step's own loop (run_tool_step). Each turn the model picks the
// calls through the gateway's structured output, ToolRegistry checks and runs them, and their passages join the
// ones assess, answer and verify read; a run makes at most three tool calls.
const X = 32, W = 248;
export default {
  height: 420,
  groups: [{ x: 12, y: 12, w: 376, h: 316, label: { en: "at most three tool calls", pt: "no máximo três chamadas" }, labelAt: "bottom", tone: "lilac" }],
  boxes: [
    { id: "model", x: X, y: 24, w: W, h: 46, label: { en: "Model", pt: "Modelo" }, sub: { en: "picks the calls", pt: "escolhe as chamadas" }, tone: "lilac" },
    { id: "registry", x: X, y: 94, w: W, h: 64, label: { en: "ToolRegistry", pt: "ToolRegistry" }, sub: { en: "checks arguments · reuses a repeat · timeout", pt: "confere argumentos · reaproveita · timeout" }, tone: "mint", glow: true },
    { id: "tool", x: X, y: 182, w: W, h: 46, label: { en: "Read-only tool", pt: "Ferramenta" }, sub: { en: "the domain's", pt: "só de leitura, do domínio" }, tone: "mint" },
    { id: "passages", x: X, y: 252, w: W, h: 36, label: { en: "Passages", pt: "Trechos" }, tone: "mint" },
    { id: "next", x: X, y: 360, w: W, h: 46, label: { en: "assess · answer · verify", pt: "assess · answer · verify" }, tone: "amber" },
  ],
  arrows: [
    { from: "model", to: "registry" },
    { from: "registry", to: "tool" },
    { from: "tool", to: "passages" },
    { from: "passages", to: "model", fromSide: "r", toSide: "r", via: [[370, 160]], label: { en: "next turn", pt: "próxima volta" }, at: [360, 175], anchor: "end" },
    { start: [250, 288], end: [250, 360], tone: "amber" },
  ],
};
