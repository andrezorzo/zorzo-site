// evals-pre-release-and-nightly-runs, "The alert": a nightly run that misses a target or leaks opens the alert, the
// next passing nightly run closes it, and a run that failed only on cases it couldn't measure touches neither.
const TOP = 70, H = 72;
export default {
  height: 300,
  boxes: [
    { id: "closed", x: 12, y: TOP, w: 112, h: H, label: { en: "No alert", pt: "Sem alerta" }, tone: "mint" },
    { id: "open", x: 276, y: TOP, w: 112, h: H, label: { en: "Alert open", pt: "Alerta aberto" }, sub: { en: "Telegram", pt: "Telegram" }, tone: "amber", glow: true },
    { id: "unmeasured", x: 50, y: 212, w: 300, h: 56, label: { en: "Only unmeasured cases", pt: "Só casos não medidos" }, sub: { en: "opens nothing, closes nothing", pt: "não abre nem fecha nada" } },
  ],
  arrows: [
    { start: [124, 92], end: [276, 92], tone: "amber" },
    { start: [276, 120], end: [124, 120], tone: "mint" },
  ],
  notes: [
    { x: 200, y: 36, width: 148, text: { en: "a nightly run misses a target or leaks", pt: "uma noturna perde uma meta ou vaza" }, anchor: "middle", tone: "amber" },
    { x: 200, y: 160, width: 148, text: { en: "the next nightly run passes", pt: "a próxima noturna é aprovada" }, anchor: "middle", tone: "mint" },
  ],
};
