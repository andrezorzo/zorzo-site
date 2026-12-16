// understanding-the-code-backend, "Ingest": run_ingest's pipeline, from the corpus folder to a published version.
// The gate checks the whole folder before anything is embedded; each document is split, embedded and written as a
// candidate; activation needs a passing eval run (in production); the publisher writes the front's data.
const X = 50, W = 300;
const steps = [
  ["folder", { en: "Corpus folder", pt: "Pasta do corpus" }, null, 36, "plain"],
  ["gate", { en: "Gate", pt: "Gate" }, { en: "front matter · owner's review · no image · no secret", pt: "front matter · revisão do dono · sem imagem · sem segredo" }, 64, "lilac"],
  ["split", { en: "Split", pt: "Divisão" }, { en: "by headings and size", pt: "por títulos e tamanho" }, 46, "mint"],
  ["embed", { en: "Embed", pt: "Embedding" }, null, 36, "mint"],
  ["candidate", { en: "Candidate", pt: "Candidato" }, { en: "a new corpus version", pt: "uma versão nova do corpus" }, 46, "mint"],
  ["activation", { en: "Activation", pt: "Ativação" }, { en: "needs a passing eval run", pt: "exige uma execução de evals aprovada" }, 64, "amber"],
  ["publish", { en: "Publisher", pt: "Publisher" }, { en: "brain and corpus data, then the manifest", pt: "dados do cérebro e do corpus, depois o manifesto" }, 64, "lilac"],
];
const GAP = 24;
let y = 12;
const boxes = steps.map(([id, label, sub, h, tone]) => {
  const box = { id, x: X, y, w: W, h, label, ...(sub && { sub }), tone, glow: id === "activation" };
  y += h + GAP;
  return box;
});
export default {
  height: y - GAP + 12,
  boxes,
  arrows: steps.slice(1).map(([id], i) => ({ from: steps[i][0], to: id, tone: id === "activation" ? "amber" : undefined })),
};
