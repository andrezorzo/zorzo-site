// The question box, the steps panel (telemetry), the token flight into the brain and the answer panel.
// Answers come only from `ask(question, {signal, token})` (the token from the bot check, see `gated`), which yields the stream events of the API (zorzo-api LLD
// "Stream events"); the brain, when there is one, only reacts to them. Without the brain everything here works
// the same, minus the effects (F01 PRD, story S11).

import { AskError, newConversation, questionSent } from "../data/api.js";
import { currentLang, t } from "../i18n.js";
import { chunkLabel, namedIn, term, words } from "../text.js";
import { $, clamp, REDUCED, siteLink } from "../util.js";

const MAX_TOKENS = 7;                       // words that fly from the box
const flightStart = (n) => n * 140;          // ms after the question, per word
const flightDur = (n) => 950 + n * 40;

/**
 * @param scene the brain's controls, or null without 3D
 * @param ask (question, {signal, token}) → async iterator of stream events
 * @param published { corpus, examples, entities }
 * @param health the API's health (ui/health.js): its state drives the box, and a question that finds the API
 *   unreachable reports it
 * @param bot the bot check (ui/turnstile.js): `token()` hands out a fresh, single-use token
 * @returns { relation(k), onChange(fn) }: how chunk k relates to the reply on screen, and a listener for when the
 *   reply's chunks change (the brain's chunk card, ui/hubs.js)
 */
export function startAsk({ scene: brain, stage, ask, published, health, bot }) {
  let scene = brain;   // becomes null if the brain fails: from then on, the path without 3D
  const chunks = published.corpus.chunks;
  const byId = new Map(chunks.map((c, k) => [c.id, k]));
  const docTitles = new Map(chunks.map((c) => [c.doc_key, c.title]));   // `get_document`'s line names the document
  const tele = $("telemetry"), teleList = tele.querySelector("ol");
  const ans = $("answer"), ansBody = $("ansBody"), ansText = $("ansText"), ansSrc = $("ansSources");
  const citeLine = $("citeLine"), citeDot = $("citeDot"), citeSvg = $("cite");
  const below = $("askBelow"), note = $("askNote"), exList = $("askExamples");   // under the box
  const inputError = $("askError");   // what to fix in the question (422), right under the box
  const form = $("ask"), field = $("q"), go = $("askGo");
  let current = null;            // AbortController of the question in flight
  let busy = false;              // a question runs: the box takes no other until it ends (F05-T37)
  let teleOn = false, teleAnchor = [], citeFrom = null, citeK = -1;
  const flights = [];
  // the chunks of the reply on screen (a failure has none): `cited` chunk index → citation number, in citation
  // order, and `retrieved`, the hits with a brain point that no published claim cites
  let reply = null;
  const changeFns = [];
  function setReply(next) {
    reply = next;
    changeFns.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  }
  /** How chunk `k` relates to the reply on screen, or null with none (zorzo-site LLD "Brain data", "Effects"). */
  function relation(k) {
    if (!reply) return null;
    if (reply.cited.has(k)) return { kind: "cited", n: reply.cited.get(k) };
    return { kind: reply.retrieved.has(k) ? "retrieved" : "none" };
  }

  /* ---- steps panel, next to the region the answer comes from */
  function teleLine(txt, cls) { const li = document.createElement("li"); li.textContent = txt; if (cls) li.className = cls; teleList.append(li); return li; }
  /**
   * A tool call's line: drawn on its `start` as "<label>…", completed in place by its end (same `i`) as
   * "<label> · <status>", in the language it was drawn in. The label is the catalog's, filled only with registry
   * values and corpus titles (zorzo-api LLD "Front against the API", `tool`).
   */
  function toolLine(ev, open) {
    const newLine = () => {
      const text = t();
      return { li: teleLine(""), text, label: text.toolLabel(ev.name, ev.argument, docTitles.get(ev.argument)) };
    };
    if (ev.status === "start") { const line = newLine(); line.li.textContent = `${line.label}…`; open.set(ev.i, line); return; }
    const line = open.get(ev.i) ?? newLine();   // an end with no `start` still gets its line
    open.delete(ev.i);
    endToolLine(line, ev.status, ev.ms, ev.cached);
  }
  function endToolLine({ li, label, text }, status, ms, cached) {
    li.textContent = `${label} · ${text.toolStatus(status, ms, cached)}`;
    if (status === "refused" || status === "unavailable") li.className = "warn";
  }
  function placeTele() {
    if (!scene || !teleOn || !teleAnchor.length) return;
    const { W, H, s, portrait } = scene.size();
    let sx = 0, sy = 0; teleAnchor.forEach((i) => { const [x, y] = scene.screenOf(i); sx += x; sy += y; });
    sx /= teleAnchor.length; sy /= teleAnchor.length;
    const w = tele.offsetWidth, h = tele.offsetHeight;
    const ex = below.offsetHeight;   // the box sits above the notice and the examples
    // 96: the portrait box's bottom and height in styles.css (14px + 50px) plus a 32px gap
    if (portrait) { tele.style.transform = `translate(10px, ${Math.max(8, H - h - 96 - ex)}px)`; return; }
    const openA = !ans.hidden, minLeft = openA ? ans.getBoundingClientRect().right + 24 : 8;
    let left = sx + 120 * s, top = sy - h / 2;
    left = Math.max(minLeft, left);
    if (left + w > W - 8) left = W - w - 8;
    if (openA) top = Math.max(8, H * 0.08);   // with the answer open: top-right corner, out of the way
    top = clamp(top, 8, H - h - 90 * s - ex);
    tele.style.transform = `translate(${left}px, ${top}px)`;
  }

  /* ---- tokens fly from the box into the brain: to a chunk that has the word, an entity named by it, or nowhere */
  function flyTokens(question, hits, entities, blocked, landed) {
    // the answer never waits on frames: a hidden tab or a stalled scene still gets it after the longest flight
    let fired = false;
    // outside the frame: a bug in the panel must not end the brain, nor the brain's end the answer
    const onDone = () => { if (!fired) { fired = true; setTimeout(landed); } };
    setTimeout(onDone, flightStart(MAX_TOKENS - 1) + flightDur(MAX_TOKENS - 1) + 300);
    if (!scene) { onDone(); return; }
    const box = field.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const ws = words(question).slice(0, MAX_TOKENS);
    if (!ws.length) { onDone(); return; }
    const hitWords = hits.map((k) => new Set(words(`${chunks[k].heading} ${chunks[k].text}`).map(term)));
    let left = ws.length;
    ws.forEach((w, n) => {
      const h = hits.findIndex((_, j) => hitWords[j].has(term(w)));
      const e = entities.find((j) => words(published.entities[j].name).includes(w));
      const target = blocked ? -1 : h >= 0 ? hits[h] : e !== undefined ? scene.entityPoint(e) : -1;
      const el = document.createElement("span");
      el.className = "tok" + (blocked ? " blocked" : target < 0 ? " miss" : "");
      el.textContent = w; stage.append(el);
      const x0 = box.left - sr.left + 18 + (box.width - 36) * (ws.length > 1 ? n / (ws.length - 1) : 0.5), y0 = box.top - sr.top;
      flights.push({ el, x0, y0, target, t0: performance.now() + flightStart(n), dur: flightDur(n), done: false,
        land() {
          if (this.target >= 0) { scene.fire(this.target); if (this.target < scene.chunkCount) scene.impulse(this.target, 1); }
          if (--left === 0) onDone();
        } });
    });
  }
  function stepFlights(now) {
    const { W, H, s } = scene.size();
    for (let k = flights.length - 1; k >= 0; k--) {
      const f = flights[k], u = (now - f.t0) / f.dur;
      if (u < 0) { f.el.style.opacity = 0; continue; }
      let tx, ty;
      if (f.target >= 0) [tx, ty] = scene.screenOf(f.target);
      else { tx = f.x0 + (W * 0.5 - f.x0) * 0.55; ty = H * 0.55; }   // no match / blocked: dies on the way
      const e = Math.min(1, u), ease = 1 - Math.pow(1 - e, 3);
      const cx = (f.x0 + tx) / 2, cy = Math.min(f.y0, ty) - 160 * s;
      const x = (1 - ease) ** 2 * f.x0 + 2 * (1 - ease) * ease * cx + ease ** 2 * tx;
      const y = (1 - ease) ** 2 * f.y0 + 2 * (1 - ease) * ease * cy + ease ** 2 * ty;
      const fade = f.target >= 0 ? 1 - Math.max(0, (u - 0.85) / 0.15) : 1 - Math.max(0, (u - 0.5) / 0.5);
      f.el.style.opacity = Math.max(0, fade);
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 - 0.6 * ease})`;
      if (u >= 1 && !f.done) { f.done = true; f.land(); }
      if (u >= 1.05) { f.el.remove(); flights.splice(k, 1); }
    }
  }
  function clearFlights() { flights.forEach((f) => f.el.remove()); flights.length = 0; }

  /* ---- answer panel; a passage's citation line points at its chunk in the brain */
  function openAnswer(on) {
    ans.hidden = !on; stage.classList.toggle("has-answer", on);
    if (!scene) return;
    scene.setAnswering(on);
    if (on) requestAnimationFrame(() => !ans.hidden && scene?.setAnswering(true, ans.getBoundingClientRect().right - stage.getBoundingClientRect().left));
  }
  function hoverChunk(el, k) {
    citeFrom = el; citeK = scene ? k : -1;
    if (citeK >= 0) scene.fire(k);
    citeSvg.classList.toggle("is-on", citeK >= 0);
  }
  function placeCite() {
    if (citeK < 0 || !citeFrom) return;
    const r = citeFrom.getBoundingClientRect(), sr = stage.getBoundingClientRect(), body = ansBody.getBoundingClientRect();
    // a source scrolled out of the panel's body draws no line
    const inBody = r.bottom > body.top && r.top < body.bottom;
    citeSvg.classList.toggle("is-on", inBody);
    if (!inBody) return;
    const x0 = r.right - sr.left + 4, y0 = r.top - sr.top + r.height / 2;
    const [x, y] = scene.screenOf(citeK);
    citeLine.setAttribute("points", `${x0},${y0} ${x0 + (x - x0) * 0.35},${y0} ${x},${y}`);
    citeDot.setAttribute("cx", x); citeDot.setAttribute("cy", y);
  }
  function clearPanel() {
    ans.querySelectorAll(".ans-note, .ans-examples, .ans-contact, .ans-suggestion").forEach((el) => el.remove());   // left by a previous answer
    ansText.replaceChildren(); ansSrc.replaceChildren();
    ansText.className = "ans-text";
  }
  /** Opens the panel for a question; `renewed`: the idle limit started a new conversation, which it says. */
  function startPanel(question, renewed) {
    clearPanel();
    const q = $("ansQ"); q.textContent = question; q.title = question;   // clamped to two lines; the title holds it whole
    ansBody.scrollTop = 0;
    if (renewed) ansText.before(noteLine("ans-new", t().newConversationNotice));
    openAnswer(true);
  }
  function noteLine(cls, text) {
    const p = document.createElement("p"); p.className = `ans-note ${cls}`.trim(); p.textContent = text;
    return p;
  }
  /**
   * A block: the layer and the reason in the page's language, the public defenses page in that language, and
   * "this was a mistake?" pointing to the contact options (zorzo-api LLD "Front against the API"). Any draft is gone.
   */
  function showBlocked(block, contact) {
    ansText.textContent = t().blockedBy(block.layer, block.category);
    ansText.className = "ans-text warn";
    const note = noteLine("", ""), defenses = document.createElement("a");
    defenses.href = dashUrl("defenses"); defenses.textContent = t().defensesLink;
    note.append(defenses, " · ", t().blockMistake);
    ansText.after(note, contactLinks(contact));
  }
  /** A dashboard page on this origin, in the page's language (zorzo-api LLD "Interface language"). */
  function dashUrl(path) {
    return `/dash/${path}?lang=${currentLang()}`;
  }
  /** A question that got no answer: the reason, and the public trace when the API sent one. */
  function showFailure({ kind, traceId, retryAfter }) {
    const reason = { offline: t().offline, dropped: t().connectionLost, bot: t().botCheck, limited: t().tryAgainIn(retryAfter) };
    ansText.textContent = reason[kind] ?? t().error;
    ansText.className = "ans-text warn";
    if (traceId) ansText.after(traceNote(traceId));
  }
  /**
   * The link to the answer's public trace, in the page's language (zorzo-api LLD "Front against the API",
   * "Interface language"), so the trace opens in the language the site is read in.
   */
  function traceNote(traceId) {
    const note = document.createElement("p"), link = document.createElement("a");
    note.className = "ans-note ans-trace";
    link.href = dashUrl(`t/${encodeURIComponent(traceId)}`);
    link.textContent = t().trace;
    note.append(link);
    return note;
  }
  /** A reply with no answer to show, and the example questions to try instead. */
  function showWithExamples(text) {
    ansText.textContent = text;
    if (!examplesInLang().length) return;
    const hint = noteLine("", t().tryExamples);
    const list = document.createElement("ul"); list.className = "ans-examples";
    fillExamples(list);
    ansText.after(hint, list);
  }
  /**
   * One source in the panel's list: its number, title and heading, its text and link from corpus.json. A
   * chunk this page's corpus doesn't have (a version activated after the page loaded) shows by the title the
   * stream sends, with no text, link or brain point.
   */
  function sourceItem(id, title, n, rel) {
    const k = byId.get(id), ch = k === undefined ? null : chunks[k];
    const li = document.createElement("li"), b = document.createElement("button");
    li.dataset.id = id; b.type = "button"; b.className = "src";
    const row = document.createElement("span"); row.className = "src-top";
    const a = document.createElement("span");
    a.textContent = `[${n}] ${ch ? chunkLabel(ch) : title}`;
    row.append(a);
    if (rel !== undefined) {
      const r = document.createElement("span"); r.className = "rel"; r.style.setProperty("--rel", rel.toFixed(2)); r.textContent = rel.toFixed(2);
      row.append(r);
    }
    b.append(row);
    li.append(b); ansSrc.append(li);
    if (!ch) return li;
    const sn = document.createElement("span"); sn.className = "src-text"; sn.textContent = ch.text;
    b.append(sn);
    b.addEventListener("mouseenter", () => hoverChunk(b, k));
    b.addEventListener("mouseleave", () => hoverChunk(null, -1));
    b.addEventListener("click", () => { li.classList.toggle("is-open"); scene?.impulse(k, 2); });
    appendLink(li, ch.source_url);
    scene?.fire(k);
    return li;
  }
  /** A source's link under its item, in a new tab: a web link only, a page of the site's own on this origin (`siteLink`). */
  function appendLink(li, url) {
    const href = siteLink(url);
    if (!href) return;
    const link = document.createElement("a"); link.className = "src-link"; link.href = href; link.textContent = href;
    link.target = "_blank"; link.rel = "noopener"; li.append(link);
  }
  /**
   * A tool source in the panel's list: its number, the tool's fixed label and, for a web link, the link. The
   * stream carries no passage text, so there is nothing to open and no brain point.
   */
  function toolSourceItem(source, n) {
    const li = document.createElement("li"), b = document.createElement("div");   // not a control: it has nothing to open
    li.dataset.id = source.id; b.className = "src src--tool";
    const row = document.createElement("span"); row.className = "src-top";
    const a = document.createElement("span"); a.textContent = `[${n}] ${t().toolSource(source.tool)}`;
    row.append(a); b.append(row); li.append(b);
    appendLink(li, source.url);
    ansSrc.append(li);
    return li;
  }
  function sourcesHeading(text) {
    const head = document.createElement("h4"); head.textContent = text;
    ansSrc.append(head);
  }
  function sourceList(hits, signal, heading = t().sources(hits.length)) {
    sourcesHeading(heading);
    const top = hits[0]?.score || 1;
    // passages appear one by one, each lighting its chunk
    hits.forEach((hit, n) => setTimeout(() => { if (!signal.aborted) sourceItem(hit.id, hit.title, n + 1, hit.score / top); }, n * 120));
  }
  function showPassages(hits, signal) {
    ansText.textContent = t().searchOnlyNotice;
    sourceList(hits, signal);
  }
  /** The domain's contact options of `done`, in their order; with none sent, the page's contact section. */
  function contactLinks(options) {
    const list = document.createElement("ul"); list.className = "ans-contact";
    const items = options?.length ? options : [{ label: t().contactLink, url: "#contact" }];
    for (const option of items) {
      const li = document.createElement("li"), a = document.createElement("a");
      a.textContent = option.label;
      // only web, mail and in-page links: never a javascript: URL from the data
      if (/^(https?:|mailto:|#)/i.test(option.url)) a.href = option.url;
      if (/^https?:/i.test(option.url)) { a.target = "_blank"; a.rel = "noopener"; }
      li.append(a); list.append(li);
    }
    return list;
  }
  /** The example question closest to the visitor's, which a click asks. */
  function suggestionNote(id) {
    const example = published.examples.find((e) => e.id === id);
    if (!example) return null;
    const p = document.createElement("p"), b = document.createElement("button");
    p.className = "ans-note ans-suggestion"; p.textContent = `${t().tryExample} `;
    b.type = "button"; b.className = "ans-suggest"; b.textContent = example.text;
    b.addEventListener("click", () => { if (health.state !== "offline") submit(example.text); });   // hidden when offline; never asks then
    p.append(b); return p;
  }
  /** Opens the draft, marked as being checked; checked claims replace it. */
  function startDraft() {
    ansText.className = "ans-text draft";
    const mark = document.createElement("p"); mark.className = "ans-note ans-checking"; mark.textContent = t().checking;
    ansText.after(mark);
  }
  function clearDraft() {
    ans.querySelectorAll(".ans-checking").forEach((el) => el.remove());
    ansText.className = "ans-text"; ansText.replaceChildren();
  }
  /**
   * The checked claims: each with numbered citations (numbered in order of first use), an unsupported one
   * struck through as removed, the gap sentence as a plain note; the cited sources listed below, a citation
   * opening its passage. Chunks and tool sources share the numbers; within a claim its chunks come first,
   * then its tool sources (keys: a chunk id is a number, a passage id a string, so they never collide). Each cited
   * source is { key, render }, `render(n)` drawing its item in the list as number n. Returns the cited keys in
   * citation order.
   */
  function showClaims(claims, hits) {
    clearDraft();
    const titles = new Map(hits.map((h) => [h.id, h.title]));
    const cited = (c) => [
      ...c.sources.map((id) => ({ key: id, render: (n) => sourceItem(id, titles.get(id) ?? "", n) })),
      ...(c.tool_sources ?? []).map((s) => ({ key: s.id, render: (n) => toolSourceItem(s, n) })),
    ];
    const sources = claims.map(cited);   // per claim, in the claims' order
    const renders = new Map(sources.flat().map(({ key, render }) => [key, render]));
    const order = [];   // cited keys in citation order; a removed claim shows no citation, so it adds none
    claims.forEach((c, k) => { if (c.verdict !== "unsupported") for (const { key } of sources[k]) if (!order.includes(key)) order.push(key); });
    const items = new Map();
    claims.forEach((c, k) => {
      const span = document.createElement("span"); span.className = `claim ${c.verdict}`;
      if (c.verdict === "unsupported") {
        const s = document.createElement("s"); s.textContent = c.text;
        const why = document.createElement("span"); why.className = "claim-why"; why.textContent = ` (${t().removed})`;
        span.append(s, why);
      } else {
        span.append(c.text);
        for (const { key } of sources[k]) {
          const n = order.indexOf(key) + 1, b = document.createElement("button");
          b.type = "button"; b.className = "cite"; b.textContent = `[${n}]`; b.setAttribute("aria-label", t().cite(n));
          b.addEventListener("click", () => openSource(items.get(key)));
          span.append(" ", b);
        }
      }
      ansText.append(span, " ");
    });
    if (!order.length) return order;
    sourcesHeading(t().sources(order.length));
    order.forEach((key, i) => items.set(key, renders.get(key)(i + 1)));
    return order;
  }
  function openSource(li) {
    if (!li) return;
    ansSrc.querySelectorAll("li.is-open").forEach((el) => el !== li && el.classList.remove("is-open"));
    li.classList.add("is-open");
    li.scrollIntoView({ block: "nearest", behavior: REDUCED ? "auto" : "smooth" });
    const k = byId.get(Number(li.dataset.id));
    if (k !== undefined) scene?.impulse(k, 2);
  }
  /** The label of an answer served from the cache (zorzo-api LLD "6.9 Answer cache"). */
  function reusedNote() {
    const note = document.createElement("p"); note.className = "ans-note ans-reused"; note.textContent = t().reusedLabel;
    return note;
  }
  /** "Not in my sources", with the passages that came closest; the contact options follow, as after every reply. */
  function showAbstention(hits, signal, suggestion) {
    clearDraft();
    ansText.textContent = t().notInSources;
    if (suggestion) ansText.after(suggestion);
    if (hits.length) sourceList(hits, signal, t().related);
  }
  function showDecline(suggestion) {
    clearDraft();
    ansText.textContent = t().declined;
    if (suggestion) ansText.after(suggestion);
  }

  /**
   * The question's stream, behind the bot check: a fresh token per request. A 403 gets one more try with a new
   * token; without a token nothing is sent (zorzo-api LLD "Front against the API").
   */
  async function* gated(question, signal) {
    for (let retried = false; ; retried = true) {
      let token;
      try { token = await bot.token(signal); } catch (err) {
        if (signal.aborted) throw err;   // a stop: not a bot-check failure
        console.error(err); throw new AskError("bot");
      }
      try { yield* ask(question, { signal, token }); return; } catch (err) {
        if (retried || !(err instanceof AskError) || err.kind !== "bot") throw err;
      }
    }
  }

  /* ---- one question: the events drive the steps, the brain and the panel */
  async function run(question) {
    // the last reply stays lit until this question is accepted: a 422 leaves the panel, the brain and the cards as they were
    reset();
    setBusy(true);
    // a throw outside the stream's try and show()'s finally would leave the box busy forever
    try { await answer(question); } catch (err) { idle(); throw err; }
  }
  async function answer(question) {
    const controller = new AbortController(), { signal } = controller;
    current = controller;
    const t0 = performance.now();
    const named = namedIn(published.entities, question);
    teleList.replaceChildren(); tele.hidden = false; teleOn = true;
    teleAnchor = scene ? [scene.hubPoint(1)] : [];
    teleLine(t().query(words(question).length, question.length));
    let hits = [], ks = [], blocked = null, failure = null, retrieveMs = null;
    let drafting = false, outcome = null, usage = null, guardAction = null, done = null;
    const renewed = questionSent();   // idle past SESSION_TTL: this question starts a new conversation
    const claims = [];
    const openTools = new Map();   // tool calls started and not ended yet, by `i`
    try {
      let first = true;
      for await (const ev of gated(question, signal)) {
        if (signal.aborted) return;
        if (first) { first = false; health.reached(); clearReply(); }   // a stream: the API answers, the last reply goes
        if (ev.kind === "stage" && ev.status === "end") {
          if (ev.name === "retrieve") { retrieveMs = ev.ms; continue; }   // shown with the hits
          // a block says so by its own line, once `blocked` arrives
          if (ev.name === "guard") { if (guardAction !== "block") teleLine(guardAction === "error" ? t().guardError : t().guardOk); }
          else teleLine(t().stage(ev.name, ev.ms));
          if (ev.name === "guard" && named.length) teleLine(`graph · ${named.map((j) => published.entities[j].name).join(", ")}`);
        } else if (ev.kind === "tool") {
          toolLine(ev, openTools);
        } else if (ev.kind === "guard") {
          guardAction = ev.action;
        } else if (ev.kind === "blocked") {
          blocked = ev; teleLine(t().guardBlocked(ev.layer), "warn");
        } else if (ev.kind === "degraded") {
          teleLine(t().searchOnly, "dim");
        } else if (ev.kind === "retrieval") {
          hits = ev.hits;
          teleLine(t().retrieve(hits.length, chunks.length, retrieveMs));
          if (hits.length) teleLine(t().relevance(hits[0].score.toFixed(3), (hits.at(-1).score / hits[0].score).toFixed(2)));
          else teleLine(t().noHits, "warn");
          ks = hits.map((h) => byId.get(h.id)).filter((k) => k !== undefined);   // the hits with a brain point
          if (scene && ks.length) teleAnchor = ks;
        } else if (ev.kind === "token") {
          // the draft opens the panel at once, marked as being checked (zorzo-api LLD "Front against the API")
          if (!drafting) { drafting = true; clearFlights(); startPanel(question, renewed); startDraft(); }
          ansText.append(ev.text);
        } else if (ev.kind === "claim") {
          claims.push(ev);
        } else if (ev.kind === "usage") {
          usage = ev;
        } else if (ev.kind === "done") {
          outcome = ev.outcome; done = ev;
        }
      }
    } catch (err) {
      if (signal.aborted) return;
      failure = err instanceof AskError ? err : new AskError("failed");
      if (failure.kind === "offline") health.offline();
      console.error(err);
    }
    for (const line of openTools.values()) endToolLine(line, "cut");   // a `start` with no end: the deadline cut it
    if (failure?.kind !== "invalid") clearReply();   // no stream, a failure the panel shows: the last reply goes too
    if (failure?.kind === "invalid") {   // nothing to show in the panel: the question itself needs fixing
      hideTele();
      inputError.textContent = t().invalidInput; inputError.hidden = false;
      idle();
      return;
    }
    // a drafted answer with no checked claim: a failure like any other (warn, trace link, no contact options)
    if (!failure && !blocked && !claims.length && drafting && outcome === "answered" && done?.notice !== "no_context") {
      failure = new AskError("failed", { traceId: done.trace_id });
    }
    const cached = Boolean(done?.cached);
    let citedKeys = [];   // the reply's cited sources in citation order: chunk ids and tool source ids
    if (cached) teleLine(t().reused);   // a stored, verified answer: no retrieval, answer or judge ran
    teleLine(t().latency((performance.now() - t0).toFixed(0)));
    teleLine(usage ? t().costOf(usage.cost_usd) : t().cost, "dim");
    const render = () => {
      clearDraft();   // a draft left by a stream that broke is never shown as an answer
      if (failure) showFailure(failure);
      else if (blocked) showBlocked(blocked, done?.contact);
      else if (claims.length) { citedKeys = showClaims(claims, hits); if (cached) ansText.after(reusedNote()); }
      else if (done?.notice === "no_context") { clearDraft(); showWithExamples(t().noContext); }   // instead of "not in my sources"
      else if (outcome === "abstained") showAbstention(hits, signal, suggestionNote(done?.suggestion));
      else if (outcome === "declined") showDecline(suggestionNote(done?.suggestion));
      else if (outcome === "answered") ansText.textContent = t().contactReply;   // the `contact` intent sends no token: the links follow
      else if (!hits.length) showWithExamples(t().noSources);
      else showPassages(hits, signal);
      // the contact options follow every reply, a failure excepted; a block shows them under "a mistake?"
      if (!failure && !blocked) ansSrc.after(contactLinks(done?.contact));
      // answered in the domain's first language: one line above the answer names the languages the site answers in
      if (!failure && !blocked && done?.notice === "other_language") ansText.before(noteLine("ans-language", t().otherLanguage));
      // every reply that names its trace links to it; a failure already did, under its reason
      if (!failure && done?.trace_id) ansBody.append(traceNote(done.trace_id));
      ansBody.scrollTop = 0;   // the checked answer starts at its top
    };
    // the answer is on screen first, then its chunks: the cited ones (a tool source has no point) and the hits no
    // published claim cites; a failure has none. The brain holds them lit; a brain effect that throws ends the
    // brain, not the answer
    const holdBrain = (impulse) => {
      if (failure) return;
      const cited = new Map();
      citedKeys.forEach((key, i) => { const k = byId.get(key); if (k !== undefined) cited.set(k, i + 1); });
      const c = [...cited.keys()], r = ks.filter((k) => !cited.has(k));
      setReply({ cited, retrieved: new Set(r) });
      if (!scene || (!c.length && !r.length)) return;
      try { scene.hold({ cited: c, retrieved: r }); if (impulse) scene.impulse(c[0] ?? r[0], 2); } catch (err) { console.error(err); scene.fail(); }
    };
    // the box frees once the panel has rendered, even if that throws, then the brain holds the chunks
    const show = (open, impulse) => { try { if (open) startPanel(question, renewed); render(); } finally { idle(); } holdBrain(impulse); };
    if (drafting) { show(false, false); return; }   // the panel is open: the answer replaces the draft
    // the answer opens once the tokens land, so the brain lights up first
    flyTokens(question, ks, named, Boolean(blocked), () => {
      if (signal.aborted) return;
      show(true, true);
    });
  }
  function submit(question) { if (busy) return; field.value = question; run(question); }

  form.addEventListener("submit", (e) => { e.preventDefault(); const q = field.value.trim(); if (q && !busy) run(q); });
  field.addEventListener("input", () => { inputError.hidden = true; });
  /**
   * One question at a time (zorzo-api LLD "Front against the API", "Asking"): while one runs the form is busy, the
   * field read-only (it keeps its text, its focus and a phone's keyboard), the send button disabled and drawn as
   * working, and the example and suggestion buttons dimmed. Offline keeps the field and the button disabled.
   */
  function setBusy(on) {
    busy = on;
    if (on && document.activeElement === go) field.focus();   // a keyboard user who sent with the button keeps their place
    // an ARIA state is "true" or absent: an empty value would read as false
    const flag = (el, name) => (on ? el.setAttribute(name, "true") : el.removeAttribute(name));
    form.classList.toggle("is-busy", on); flag(form, "aria-busy");
    stage.classList.toggle("is-asking", on);
    field.readOnly = on;
    go.disabled = on || health.state === "offline";
    if (on) go.setAttribute("aria-label", go.dataset.answering); else go.removeAttribute("aria-label");
    stage.querySelectorAll(".ans-examples button, .ans-suggest").forEach((b) => flag(b, "aria-disabled"));
  }
  function idle() { if (busy) setBusy(false); }
  // the question in flight stops, and its effects with it; the box is free again
  function reset() { current?.abort(); current = null; clearFlights(); hoverChunk(null, -1); inputError.hidden = true; idle(); }
  // the reply's chunks go with its panel (a new question, the panel closed); closing the steps panel keeps them
  function clearReply() { scene?.clearHeld(); if (reply) setReply(null); }
  function hideTele() { teleOn = false; tele.hidden = true; }
  function stop() { reset(); hideTele(); }
  $("teleClose").addEventListener("click", stop);
  /** Stops the question and closes the panel; `renew`: a new conversation, a new id for the next question and the panel cleared. */
  function closePanel({ renew = false } = {}) {
    stop(); clearReply();
    if (renew) { newConversation(); clearPanel(); }
    openAnswer(false);
  }
  $("ansClose").addEventListener("click", () => closePanel());
  $("ansNew").addEventListener("click", () => closePanel({ renew: true }));

  /* ---- example questions of the page's language: the list under the box and the rotating placeholder */
  const examplesInLang = () => published.examples.filter((e) => e.lang === currentLang());
  function fillExamples(list) {
    list.replaceChildren(...examplesInLang().map((ex) => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.textContent = ex.text; b.addEventListener("click", () => submit(ex.text));
      li.append(b); return li;
    }));
  }
  // the box, the intro and the hub links sit above the notice and the examples, by their height
  new ResizeObserver(([entry]) => stage.style.setProperty("--ex", `${entry.borderBoxSize[0].blockSize}px`)).observe(below);

  /* ---- API health: offline disables the box; search-only mode shows a notice before any question */
  function setHealth(state) {
    const off = state === "offline";
    field.disabled = off; go.disabled = off || busy;
    stage.classList.toggle("offline", off);   // hides every example list, the answer panel's too
    note.hidden = state === "online";
    note.textContent = off ? t().offline : state === "degraded" ? t().degradedNotice : "";
  }
  let phTimer = 0, phIndex = 0;
  function rotatePlaceholder() {
    clearInterval(phTimer); phIndex = 0;
    const list = examplesInLang();
    if (!list.length) { field.placeholder = ""; return; }
    const set = () => { field.placeholder = list[phIndex++ % list.length].text; };
    set();
    if (!REDUCED) phTimer = setInterval(() => { if (document.activeElement !== field) set(); }, 3800);
  }
  rotatePlaceholder();
  fillExamples(exList);
  setHealth(health.state);
  health.subscribe(setHealth);

  if (scene) {
    scene.onFrame((now) => { stepFlights(now); placeTele(); placeCite(); });
    scene.onFail(() => { scene = null; clearFlights(); hoverChunk(null, -1); tele.style.transform = ""; });
  }
  return { relation, onChange: (fn) => changeFns.push(fn) };
}
