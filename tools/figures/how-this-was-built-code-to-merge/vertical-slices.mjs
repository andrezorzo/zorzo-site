// how-this-was-built-code-to-merge, "Test first: tdd": horizontal slicing (all the tests first, all the code after,
// one of the skill's anti-patterns) beside its loop, one slice at a time (a test, then the code that passes it).
const TEST = { en: "Test", pt: "Teste" }, CODE = { en: "Code", pt: "Código" };
const ROWS = [20, 82, 144];
export default {
  height: 262,
  groups: [
    { x: 12, y: 8, w: 180, h: 192, tone: "plain" },
    { x: 208, y: 8, w: 180, h: 192, tone: "mint" },
  ],
  boxes: [
    { id: "tests", x: 26, y: 24, w: 152, h: 56, label: { en: "All the tests", pt: "Todos os testes" } },
    { id: "code", x: 26, y: 126, w: 152, h: 56, label: { en: "All the code", pt: "Todo o código" } },
    ...ROWS.flatMap((y, i) => [
      { id: `t${i}`, x: 220, y, w: 70, h: 44, label: TEST, tone: "lilac" },
      { id: `c${i}`, x: 306, y, w: 70, h: 44, label: CODE, tone: "mint" },
    ]),
  ],
  arrows: [
    { from: "tests", to: "code", tone: "plain" },
    ...ROWS.map((_, i) => ({ from: `t${i}`, to: `c${i}`, tone: "mint" })),
  ],
  notes: [
    { x: 102, y: 226, width: 170, anchor: "middle", text: { en: "horizontal slicing", pt: "fatiamento horizontal" } },
    { x: 298, y: 226, width: 170, anchor: "middle", tone: "mint", text: { en: "one slice at a time", pt: "uma fatia por vez" } },
  ],
};
