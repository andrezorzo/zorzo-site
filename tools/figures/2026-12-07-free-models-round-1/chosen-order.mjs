// 2026-12-07-free-models-round-1, "The chosen order": each step's chain in order, its models tinted by provider
// (Groq mint, Google lilac) and each ending in the paid model on OpenRouter (amber). Names only, no number: the
// measurements' tables carry every number.
const STEPS = {
  route: ["gpt-oss-20b", "gpt-oss-120b", "qwen3.8-27b", "gemini-3.5-flash-lite"],
  answer: ["gpt-oss-120b", "gpt-oss-20b", "gemini-3.1-flash-lite", "qwen3.8-27b"],
  judge: ["gpt-oss-120b", "gemini-3.1-flash-lite", "gpt-oss-20b", "qwen3.8-27b"],
};
const PAID = "gpt-oss-120b";
const X0 = 10, COL = 130, W = 120, TOP = 36, STEP = 66, H = 48;
// a name too long for a chip breaks after its first hyphen group (the generator wraps only at spaces)
const chip = (name) => (name.startsWith("gemini-") ? name.replace(/^(gemini-[\d.]+-)/, "$1\n") : name);
const tone = (name) => (name.startsWith("gemini-") ? "lilac" : "mint");

export default {
  height: TOP + STEP * 5 + 30,
  boxes: Object.entries(STEPS).flatMap(([step, models], c) => [
    ...models.map((name, i) => ({ id: `${step}${i}`, x: X0 + c * COL, y: TOP + i * STEP, w: W, h: H, label: { en: chip(name), pt: chip(name) }, tone: tone(name) })),
    { id: `${step}paid`, x: X0 + c * COL, y: TOP + 4 * STEP, w: W, h: H, label: { en: PAID, pt: PAID }, sub: { en: "paid", pt: "pago" }, tone: "amber", glow: true },
  ]),
  arrows: Object.keys(STEPS).flatMap((step) => [0, 1, 2, 3].map((i) => ({ from: `${step}${i}`, to: i === 3 ? `${step}paid` : `${step}${i + 1}` }))),
  notes: [
    ...Object.keys(STEPS).map((step, c) => ({ x: X0 + c * COL + W / 2, y: 22, text: { en: step, pt: step }, anchor: "middle", tone: "mint" })),
    { x: 12, y: TOP + STEP * 5 + 18, text: { en: "Groq", pt: "Groq" }, tone: "mint" },
    { x: 110, y: TOP + STEP * 5 + 18, text: { en: "Google", pt: "Google" } },
    { x: 390, y: TOP + STEP * 5 + 18, text: { en: "paid · OpenRouter", pt: "pago · OpenRouter" }, anchor: "end", tone: "amber" },
  ],
};
