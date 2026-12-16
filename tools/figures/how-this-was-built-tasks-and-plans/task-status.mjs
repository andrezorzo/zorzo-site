// how-this-was-built-tasks-and-plans, "Status": a task's states. To do, in progress with its plan commit, done with
// the pull request that delivers it; a task André drops is cancelled, with a cancelled.md giving why.
export default {
  height: 300,
  boxes: [
    { id: "todo", x: 24, y: 16, w: 180, h: 44, label: { en: "To do", pt: "A fazer" }, tone: "lilac" },
    { id: "doing", x: 24, y: 120, w: 180, h: 44, label: { en: "In progress", pt: "Em andamento" }, tone: "mint" },
    { id: "done", x: 24, y: 224, w: 180, h: 44, label: { en: "Done", pt: "Concluída" }, tone: "mint", glow: true },
    { id: "cancelled", x: 248, y: 112, w: 136, h: 60, label: { en: "Cancelled", pt: "Cancelada" }, sub: { en: "cancelled.md", pt: "cancelled.md" } },
  ],
  arrows: [
    { from: "todo", to: "doing", label: { en: "plan commit", pt: "plan commit" }, at: [122, 96], tone: "amber" },
    { from: "doing", to: "done", label: { en: "pull request", pt: "pull request" }, at: [122, 200], tone: "amber" },
    { from: "todo", to: "cancelled", fromSide: "r", toSide: "t", via: [[316, 38]], dashed: true },
    { from: "doing", to: "cancelled", fromSide: "r", toSide: "l", dashed: true },
  ],
};
