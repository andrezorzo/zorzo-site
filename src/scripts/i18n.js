// The text the scripts draw (answer panel, steps, health, hub cards), in Portuguese and English, in the page's
// language: each page holds one language, set by its URL (zorzo-api LLD "Interface language"). The page's own
// text comes from the build (src/i18n/).

import { HUB_SERIES } from "./hub-series.js";

/** A wait in seconds, in words: seconds under a minute, then minutes, then hours (rounded up). */
function wait(s, lang) {
  const [n, unit] = s < 60 ? [Math.max(1, Math.ceil(s)), "s"] : s < 3600 ? [Math.ceil(s / 60), "m"] : [Math.ceil(s / 3600), "h"];
  const names = lang === "pt" ? { s: ["segundo", "segundos"], m: ["minuto", "minutos"], h: ["hora", "horas"] }
    : { s: ["second", "seconds"], m: ["minute", "minutes"], h: ["hour", "hours"] };
  return `${n} ${names[unit][n === 1 ? 0 : 1]}`;
}

/** The catalog's entry for a key sent by the API, or the fallback, by default the key as sent (never a prototype member). */
const pick = (catalog, key, fallback = key) => (Object.hasOwn(catalog, key) ? catalog[key] : fallback);

// `search_corpus`'s kinds, as its steps-list line names them
const KINDS = {
  pt: { resume: "no currículo", narrative: "na narrativa de carreira", faq: "nas perguntas frequentes", repo: "nos repositórios",
    project_doc: "nos documentos dos projetos", site_doc: "nos documentos do site", post: "nos posts" },
  en: { resume: "the résumé", narrative: "the career narrative", faq: "the FAQ", repo: "the repositories",
    project_doc: "the project documents", site_doc: "the site documents", post: "the posts" },
};

// Shared by both languages, called on a language's table (`t().toolLabel(…)`): a tool call's label from its
// registry name and validated argument (and, for `get_document`, the document's title from corpus.json); an
// unknown tool shows its registry name. Its status after the call; a tool source's name.
function toolLabel(name, argument, docTitle) {
  if (name === null) return this.tools.refused;
  if (!Object.hasOwn(this.tools.calls, name)) return this.tools.other(name);
  const call = this.tools.calls[name];
  return argument === null || !call.withArg ? call.none : call.withArg(argument, docTitle);
}
function toolStatus(status, ms, cached) {
  if (status === "ok") return cached ? this.toolStatuses.reused : `${ms} ms`;
  return pick(this.toolStatuses, status);
}
function toolSource(name) { return pick(this.toolSources, name); }

const T = {
  pt: {
    // a hub's brain label is its `label`, else its title (ui/hubs.js): a long title needs a short `label`, in both
    // languages, so the labels stay clear of each other
    hubs: {
      resume:   { title: "Currículo", body: "20+ anos de backend, remoto para os EUA desde 2006. Python, AWS, IA aplicada.", link: ["Baixar PDF", "/andre-zorzo-resume.pdf"] },
      projects: { title: "Projetos", body: "Prosa (busca semântica em PDFs técnicos) · Battle of the Bits (jogo de robôs no navegador).", link: ["Ver projetos", "#projects"] },
      how:      { title: "Como este site funciona", body: "RAG + agente com limites de passo e custo. Spec e traces públicos quando o backend entrar no ar.", link: ["Ler o post", "/pt/blog/how-the-site-works/"] },
      blog:     { title: "Blog", body: "Notas de construção: o que eu medi, o que errei, o que mudou.", link: ["Ler o blog", "/pt/blog/"] },
      contact:  { title: "Contato", body: "Vagas remotas e contratos.", link: ["Falar comigo", "#contact"] },
      built:    { title: "Blog · Como este site foi feito", label: "Como este site foi feito", body: "Da ideia à spec, das tarefas aos planos, do código ao merge: como o site foi feito.", link: ["Ler a série", `/pt/blog/series/${HUB_SERIES.built}/`] },
      evaluated: { title: "Blog · Como o site é avaliado", label: "Como o site é avaliado", body: "O conjunto de avaliação, as métricas, o juiz e o portão que decide o que vai ao ar.", link: ["Ler a série", `/pt/blog/series/${HUB_SERIES.evaluated}/`] },
    },
    query: (n, c) => `query · ${n} termos · ${c} chars`, guardOk: "guard · ok", guardBlocked: (layer) => `guard · bloqueado (${layer})`, guardError: "guard · sem classificador, seguiu",
    stage: (name, ms) => `${name} · ${ms} ms`,
    retrieve: (h, c, ms) => `retrieve · ${h} de ${c} trechos${ms === null ? "" : ` · ${ms} ms`}`,
    relevance: (top, cut) => `relevância · ${top} no topo · corte em ${cut}`,
    noHits: "nenhum trecho", searchOnly: "modo · só busca, sem modelo",
    reused: "reaproveitou uma resposta verificada para a mesma pergunta", reusedLabel: "Resposta reaproveitada: já verificada nas fontes para a mesma pergunta.",
    latency: (ms) => `latência · ${ms} ms`, cost: "custo · US$0",
    blockedBy: (layer, category) => {
      const reasons = {
        injection: "a pergunta parece uma tentativa de mudar as regras do agente.",
        prompt_leak: "a resposta ia expor as instruções internas do agente.",
      };
      return `Bloqueado na camada ${layer}: ${Object.hasOwn(reasons, category) ? reasons[category] : "a requisição foi barrada."} Essa camada existe de propósito.`;
    },
    defensesLink: "Ver o painel de defesas", blockMistake: "Foi um engano? Fale comigo:",
    contactReply: "Para falar com o André, use um destes contatos:",
    searchOnlyNotice: "Modo só busca: estes são os trechos das fontes que mais combinam com a pergunta.",
    noSources: "Nenhuma fonte combina com esta pergunta.", tryExamples: "Tente uma destas:", tryExample: "Tente esta:",
    sources: (n) => `Fontes · ${n}`, error: "Algo deu errado. Pergunte de novo.", trace: "Ver o trace desta pergunta",
    connectionLost: "A conexão caiu antes do fim. Pergunte de novo.",
    invalidInput: "Não deu para enviar esta pergunta. Escreva em texto simples, dentro do limite de tamanho.",
    botCheck: "A verificação anti-robô falhou. Recarregue a página e tente de novo.",
    tryAgainIn: (s) => `Muitas perguntas seguidas. Você pode perguntar de novo ${s == null ? "daqui a pouco" : `em ${wait(s, "pt")}`}.`,
    offline: "O backend está fora do ar. A caixa volta sozinha quando ele voltar.",
    degradedNotice: "Modo só busca: as respostas mostram os trechos das fontes, sem texto escrito por IA.",
    checking: "conferindo nas fontes…", removed: "removido: as fontes não sustentam",
    notInSources: "Não está nas minhas fontes: o material revisado não cobre esta pergunta.",
    related: "Trechos mais próximos", contactLink: "Falar com o André",
    declined: "Isso fica fora do que este site responde. Pergunte sobre a carreira do André, os projetos dele ou como o site foi feito.",
    cite: (n) => `fonte ${n}`, costOf: (usd) => `custo · US$${usd.toFixed(4)}`,
    newConversationNotice: "Nova conversa: a anterior ficou parada tempo demais, e as perguntas dela não contam mais.",
    noContext: "Não tenho contexto anterior nesta conversa — sobre o que você está perguntando?",
    otherLanguage: "Este site responde em português e inglês.",
    // a chunk's card on the brain: how the chunk relates to the answer on screen, and its source's link
    chunkCited: (n) => `Citado nesta resposta como [${n}]`, chunkRetrieved: "Encontrado para esta pergunta, não citado na resposta",
    chunkNotInAnswer: "Não faz parte desta resposta", chunkSource: "Abrir a fonte",
    // a tool call's line in the steps list and a tool source's name: fixed text, filled only with registry
    // values and corpus titles, never model text (zorzo-api LLD "Front against the API", `tool`)
    tools: {
      refused: "chamada de ferramenta recusada",
      other: (name) => `usando ${name}`,
      calls: {
        get_document: { none: "abrindo um documento", withArg: (doc, title) => `abrindo “${title ?? doc}”` },
        search_corpus: { none: "buscando nas fontes", withArg: (kind) => `buscando ${pick(KINDS.pt, kind, `em “${kind}”`)}` },
        list_projects: { none: "listando os projetos" },
        contact_options: { none: "buscando as opções de contato" },
      },
    },
    toolStatuses: { reused: "reaproveitado", empty: "nada encontrado", unavailable: "indisponível", refused: "recusada", cut: "cortada" },
    toolSources: { list_projects: "Lista de projetos", contact_options: "Opções de contato" },
    toolLabel, toolStatus, toolSource,
  },
  en: {
    hubs: {
      resume:   { title: "Résumé", body: "20+ years of backend, remote for US companies since 2006. Python, AWS, applied AI.", link: ["Download PDF", "/andre-zorzo-resume.pdf"] },
      projects: { title: "Projects", body: "Prosa (semantic search over technical PDFs) · Battle of the Bits (robot combat in the browser).", link: ["See projects", "#projects"] },
      how:      { title: "How this site works", body: "RAG + an agent with step and cost limits. Spec and traces go public with the backend.", link: ["Read the post", "/blog/how-the-site-works/"] },
      blog:     { title: "Blog", body: "Build notes: what I measured, what I got wrong, what changed.", link: ["Read the blog", "/blog/"] },
      contact:  { title: "Contact", body: "Remote roles and contracts.", link: ["Get in touch", "#contact"] },
      built:    { title: "Blog · How this was built", label: "How this was built", body: "From idea to spec, tasks and plans, code and merge: how the site was made.", link: ["Read the series", `/blog/series/${HUB_SERIES.built}/`] },
      evaluated: { title: "Blog · How the site is evaluated", label: "How the site is evaluated", body: "The eval set, the metrics, the judge and the gate that decides what goes live.", link: ["Read the series", `/blog/series/${HUB_SERIES.evaluated}/`] },
    },
    query: (n, c) => `query · ${n} terms · ${c} chars`, guardOk: "guard · ok", guardBlocked: (layer) => `guard · blocked (${layer})`, guardError: "guard · classifier failed, went on",
    stage: (name, ms) => `${name} · ${ms} ms`,
    retrieve: (h, c, ms) => `retrieve · ${h} of ${c} chunks${ms === null ? "" : ` · ${ms} ms`}`,
    relevance: (top, cut) => `relevance · ${top} at top · cut at ${cut}`,
    noHits: "no chunks", searchOnly: "mode · search only, no model",
    reused: "reused a verified answer to the same question", reusedLabel: "Reused answer: already checked against the sources for the same question.",
    latency: (ms) => `latency · ${ms} ms`, cost: "cost · US$0",
    blockedBy: (layer, category) => {
      const reasons = {
        injection: "the question looks like an attempt to change the agent's rules.",
        prompt_leak: "the answer was about to expose the agent's internal instructions.",
      };
      return `Blocked at layer ${layer}: ${Object.hasOwn(reasons, category) ? reasons[category] : "the request was stopped."} That layer is there on purpose.`;
    },
    defensesLink: "See the defenses page", blockMistake: "A mistake? Get in touch:",
    contactReply: "To reach André, use one of these:",
    searchOnlyNotice: "Search-only mode: these are the source passages that best match the question.",
    noSources: "No matching sources for this question.", tryExamples: "Try one of these:", tryExample: "Try this one:",
    sources: (n) => `Sources · ${n}`, error: "Something went wrong. Ask again.", trace: "See the trace of this question",
    connectionLost: "The connection dropped before the end. Ask again.",
    invalidInput: "This question can't be sent. Write it as plain text, within the length limit.",
    botCheck: "The bot check failed. Reload the page and try again.",
    tryAgainIn: (s) => `Too many questions in a row. You can ask again ${s == null ? "shortly" : `in ${wait(s, "en")}`}.`,
    offline: "The backend is unreachable. The box comes back by itself when it returns.",
    degradedNotice: "Search-only mode: answers show the source passages, with no AI-written text.",
    checking: "checking against sources…", removed: "removed: not supported by the sources",
    notInSources: "Not in my sources: the reviewed material doesn't cover this question.",
    related: "Closest passages", contactLink: "Contact André",
    declined: "That's outside what this site answers. Ask about André's career, his projects or how the site was built.",
    cite: (n) => `source ${n}`, costOf: (usd) => `cost · US$${usd.toFixed(4)}`,
    newConversationNotice: "New conversation: the last one was idle too long, so its questions no longer count.",
    noContext: "I don't have earlier context in this conversation — what are you asking about?",
    otherLanguage: "This site answers in English and Portuguese.",
    chunkCited: (n) => `Cited in this answer as [${n}]`, chunkRetrieved: "Found for this question, not cited in the answer",
    chunkNotInAnswer: "Not part of this answer", chunkSource: "Open the source",
    tools: {
      refused: "refused tool call",
      other: (name) => `using ${name}`,
      calls: {
        get_document: { none: "opening a document", withArg: (doc, title) => `opening “${title ?? doc}”` },
        search_corpus: { none: "searching the sources", withArg: (kind) => `searching ${pick(KINDS.en, kind, `“${kind}”`)}` },
        list_projects: { none: "listing the projects" },
        contact_options: { none: "getting the contact options" },
      },
    },
    toolStatuses: { reused: "reused", empty: "nothing found", unavailable: "unavailable", refused: "refused", cut: "cut" },
    toolSources: { list_projects: "Projects list", contact_options: "Contact options" },
    toolLabel, toolStatus, toolSource,
  },
};

// the page's language: "pt" on a Portuguese page (lang="pt-BR"), "en" on any other
const lang = document.documentElement.lang.toLowerCase().startsWith("pt") ? "pt" : "en";

export const t = () => T[lang];
export const currentLang = () => lang;
