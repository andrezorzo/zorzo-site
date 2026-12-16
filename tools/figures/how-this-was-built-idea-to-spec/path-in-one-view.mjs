// how-this-was-built-idea-to-spec, "The path in one view": the series' map. The project's documents, then per feature
// a PRD, a spec and its tasks, then per task a plan, code, the review loop, a pull request and the merge; each part of
// the series marked where it starts.
const W3 = 108, X3 = [24, 146, 268];
const part = (n) => ({ en: `part ${n}`, pt: `parte ${n}` });
export default {
  height: 438,
  groups: [
    { x: 12, y: 10, w: 376, h: 96, label: { en: "The project", pt: "O projeto" }, labelAt: "bottom", tone: "lilac" },
    { x: 12, y: 128, w: 376, h: 96, label: { en: "Per feature", pt: "Por funcionalidade" }, labelAt: "bottom", tone: "lilac" },
    { x: 12, y: 246, w: 376, h: 180, label: { en: "Per task", pt: "Por tarefa" }, labelAt: "bottom", tone: "mint" },
  ],
  boxes: [
    { id: "brief", x: 24, y: 22, w: 170, h: 48, label: { en: "Product brief", pt: "Product brief" }, sub: part(1), tone: "amber" },
    { id: "arch", x: 206, y: 22, w: 170, h: 48, label: { en: "HLD · LLD · ADRs", pt: "HLD · LLD · ADRs" } },
    { id: "prd", x: X3[0], y: 140, w: W3, h: 48, label: { en: "PRD", pt: "PRD" } },
    { id: "spec", x: X3[1], y: 140, w: W3, h: 48, label: { en: "Spec", pt: "Spec" } },
    { id: "tasks", x: X3[2], y: 140, w: W3, h: 48, label: { en: "Tasks", pt: "Tarefas" }, sub: part(2), tone: "amber" },
    { id: "plan", x: X3[0], y: 258, w: W3, h: 48, label: { en: "Plan", pt: "Plano" }, tone: "mint" },
    { id: "code", x: X3[1], y: 258, w: W3, h: 48, label: { en: "Code", pt: "Código" }, sub: part(3), tone: "amber" },
    { id: "review", x: X3[2], y: 258, w: W3, h: 48, label: { en: "Review loop", pt: "Ciclo de revisão" }, tone: "mint" },
    { id: "pr", x: 50, y: 330, w: 140, h: 62, label: { en: "Pull request", pt: "Pull request" }, tone: "mint" },
    { id: "merge", x: 210, y: 330, w: 140, h: 62, label: { en: "Merge", pt: "Merge" }, sub: { en: "by risk tier", pt: "por faixa de risco" }, tone: "mint" },
  ],
  arrows: [
    { from: "brief", to: "arch" },
    { from: "arch", to: "prd", fromSide: "b", toSide: "t", via: [[200, 112], [78, 126]] },
    { from: "prd", to: "spec" },
    { from: "spec", to: "tasks" },
    { from: "tasks", to: "plan", fromSide: "b", toSide: "t", via: [[200, 230], [78, 244]] },
    { from: "plan", to: "code" },
    { from: "code", to: "review" },
    { from: "review", to: "pr", fromSide: "b", toSide: "t", via: [[200, 314], [120, 320]] },
    { from: "pr", to: "merge" },
  ],
};
