// how-this-was-built-tasks-and-plans, "Tasks: to-tasks": a task is a tracer bullet, a narrow but complete slice
// through every layer, from the schema to the interface and the tests, beside the rest of each layer.
const layers = [
  ["schema", { en: "Schema", pt: "Schema" }],
  ["api", { en: "API", pt: "API" }],
  ["ui", { en: "Interface", pt: "Interface" }],
  ["tests", { en: "Tests", pt: "Testes" }],
];
const TOP = 16, STEP = 62, H = 44;
const rest = { en: "…", pt: "…" };
export default {
  height: 326,
  boxes: layers.flatMap(([id, label], i) => [
    { id: `${id}-a`, x: 24, y: TOP + i * STEP, w: 90, h: H, label: rest },
    { id, x: 130, y: TOP + i * STEP, w: 140, h: H, label, tone: "amber", glow: true },
    { id: `${id}-b`, x: 286, y: TOP + i * STEP, w: 90, h: H, label: rest },
  ]),
  arrows: layers.slice(1).map(([id], i) => ({ from: layers[i][0], to: id, tone: "amber" })),
  notes: [
    { x: 200, y: 278, width: 360, anchor: "middle", tone: "amber",
      text: { en: "One task: a narrow slice through every layer, checked on its own.", pt: "Uma tarefa: uma fatia estreita por todas as camadas, conferida sozinha." } },
  ],
};
