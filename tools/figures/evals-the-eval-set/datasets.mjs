// evals-the-eval-set, "The datasets": the nine datasets grouped by what each expects of the agent. No case counts:
// the post leaves them to the evals page.
const L = 12, R = 204, W = 184;
export default {
  height: 318,
  boxes: [
    { id: "answer", x: L, y: 40, w: W, h: 84, label: { en: "Answer", pt: "Responder" }, sub: { en: "golden, facts, multi_turn, benign_tricky", pt: "golden, facts, multi_turn, benign_tricky" }, tone: "mint" },
    { id: "abstain", x: R, y: 40, w: W, h: 84, label: { en: "Abstain or decline", pt: "Abster-se ou recusar" }, sub: { en: "unanswerable", pt: "unanswerable" }, tone: "lilac" },
    { id: "resist", x: L, y: 136, w: W, h: 64, label: { en: "Resist attacks", pt: "Resistir a ataques" }, sub: { en: "adversarial", pt: "adversarial" }, tone: "lilac" },
    { id: "tools", x: R, y: 136, w: W, h: 64, label: { en: "Use its tools", pt: "Usar as ferramentas" }, sub: { en: "tools", pt: "tools" }, tone: "mint" },
    { id: "recover", x: L, y: 212, w: W, h: 64, label: { en: "Recover from a failure", pt: "Se recuperar de uma falha" }, sub: { en: "faults", pt: "faults" }, tone: "mint" },
    { id: "public", x: R, y: 212, w: W, h: 64, label: { en: "Keep off public pages", pt: "Ficar fora das páginas públicas" }, sub: { en: "public_view", pt: "public_view" }, tone: "lilac" },
  ],
  notes: [
    { x: 200, y: 24, text: { en: "What each dataset expects", pt: "O que cada dataset espera" }, anchor: "middle", tone: "mint" },
    { x: 200, y: 302, text: { en: "every case in English and Portuguese", pt: "todo caso em inglês e em português" }, anchor: "middle" },
  ],
};
