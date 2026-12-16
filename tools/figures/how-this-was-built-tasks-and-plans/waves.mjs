// how-this-was-built-tasks-and-plans, "A wave in parallel": the blockers group the tasks into waves; the tasks of a
// wave are planned together, each in its own git worktree; a decision two of them would take moves to an earlier task
// that blocks both.
const wave = (n, y, h) => ({ x: 12, y, w: 376, h, label: { en: `Wave ${n}`, pt: `Onda ${n}` }, tone: "lilac" });
const worktree = { en: "own worktree", pt: "worktree próprio" };
export default {
  height: 398,
  groups: [wave(1, 10, 82), wave(2, 120, 92), wave(3, 240, 82)],
  boxes: [
    { id: "a", x: 120, y: 22, w: 160, h: 58, label: { en: "Task A", pt: "Tarefa A" }, sub: { en: "owns the decision", pt: "dona da decisão" }, tone: "amber", glow: true },
    { id: "b", x: 88, y: 134, w: 140, h: 66, label: { en: "Task B", pt: "Tarefa B" }, sub: worktree, tone: "mint" },
    { id: "c", x: 238, y: 134, w: 140, h: 66, label: { en: "Task C", pt: "Tarefa C" }, sub: worktree, tone: "mint" },
    { id: "d", x: 120, y: 252, w: 160, h: 58, label: { en: "Task D", pt: "Tarefa D" }, tone: "mint" },
  ],
  arrows: [
    { from: "a", to: "b" },
    { from: "a", to: "c", fromSide: "b", toSide: "t" },
    { from: "b", to: "d" },
    { from: "c", to: "d", fromSide: "b", toSide: "t" },
  ],
  notes: [
    { x: 200, y: 350, width: 370, anchor: "middle",
      text: { en: "An arrow blocks; the tasks of a wave start together.", pt: "Uma seta bloqueia; as tarefas de uma onda começam juntas." } },
  ],
};
