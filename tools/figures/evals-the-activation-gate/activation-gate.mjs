// evals-the-activation-gate, "Activation": a candidate goes live only through its own pre-release run, which must
// meet every condition; activation is one transaction, then the ingest publishes the brain's data. Any other run
// refuses the activation and the version stays a candidate.
const X = 12, W = 260;
export default {
  height: 452,
  boxes: [
    { id: "candidate", x: X, y: 12, w: W, h: 50, label: { en: "Candidate", pt: "Candidata" }, sub: { en: "stored, never served", pt: "guardada, nunca servida" }, tone: "lilac" },
    { id: "run", x: X, y: 86, w: W, h: 140, label: { en: "Its pre-release run", pt: "Sua rodada de pré-lançamento" },
      sub: { en: "passes\nof this same version\nmade in production\nwith the live models config\nwith the repo's eval set\nits latest stored run", pt: "aprovada\ndesta mesma versão\nfeita em produção\ncom os modelos que vão ao ar\ncom o eval set do repositório\na última rodada guardada" }, tone: "mint" },
    { id: "activation", x: X, y: 250, w: W, h: 50, label: { en: "Activation", pt: "Ativação" }, sub: { en: "one transaction", pt: "uma transação" }, tone: "mint", glow: true },
    { id: "live", x: X, y: 322, w: W, h: 50, label: { en: "Live version", pt: "Versão no ar" }, sub: { en: "exactly one", pt: "exatamente uma" }, tone: "mint" },
    { id: "publish", x: X, y: 394, w: W, h: 50, label: { en: "Publish to R2", pt: "Publica no R2" }, sub: { en: "the brain's data", pt: "os dados do cérebro" }, tone: "lilac" },
    { id: "refused", x: 288, y: 250, w: 100, h: 80, label: { en: "Refused", pt: "Recusada" }, sub: { en: "stays a candidate", pt: "segue candidata" }, tone: "amber", glow: true },
  ],
  arrows: [
    { from: "candidate", to: "run" },
    { from: "run", to: "activation" },
    { from: "activation", to: "live" },
    { from: "live", to: "publish" },
    { from: "run", to: "refused", fromSide: "r", toSide: "t", via: [[338, 170]], tone: "amber", dashed: true },
  ],
  notes: [{ x: 338, y: 104, width: 100, text: { en: "any other run", pt: "qualquer outra rodada" }, anchor: "middle", tone: "amber" }],
};
