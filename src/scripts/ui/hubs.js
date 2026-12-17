// Hub labels next to their brain points, and the card a point opens with its leader line: a hub's card (hover or
// tap) and a chunk's card (tap only), which says how the chunk relates to the answer on screen.
// Only with the 3D brain: without it, the plain links of the hub list show instead.

import { t } from "../i18n.js";
import { chunkLabel } from "../text.js";
import { $, clamp, siteLink } from "../util.js";

const CARD_EXCERPT_CHARS = 160;   // a chunk card's text, cut at the last space before this many characters
const PANEL_GAP = 8;              // px between the answer panel's right edge and a card on desktop
// a hub's label dims (`.back`) behind this depth: its own threshold, not scene.js's FRONT_Z (-0.1, the depth past
// which a tap can't pick a chunk), so a label dims only once its hub has turned further away
const LABEL_BACK_Z = -0.2;
// a chunk card's line on how the chunk relates to the answer on screen, by the relation's kind
const RELATION_TEXT = {
  cited: (text, rel) => text.chunkCited(rel.n),
  retrieved: (text) => text.chunkRetrieved,
  none: (text) => text.chunkNotInAnswer,
};

/** `text` cut at the last space before `max` characters, with "…"; whole when it fits. */
function excerpt(text, max) {
  if (text.length <= max) return text;
  const cut = text.lastIndexOf(" ", max - 1);
  return `${text.slice(0, cut > 0 ? cut : max - 1)}…`;
}

/**
 * @param chunks the published corpus chunks, by point index
 * @param relation (chunk index) → how the chunk relates to the answer on screen ({kind: "cited", n} | {kind:
 *   "retrieved"} | {kind: "none"}), or null with no answer on screen (ui/ask.js)
 * @param onChange (fn) → fn runs when the answer's chunks change
 */
export function startHubs(scene, stage, { chunks, relation, onChange }) {
  const labels = scene.hubIds.map(() => {
    const el = document.createElement("div"); el.className = "label";
    $("labels").append(el); return el;
  });
  const card = $("card"), leader = $("leader"), leaderLine = $("leaderLine"), leaderDot = $("leaderDot"), answer = $("answer");
  let open = null, hideTimer = 0, cardSide = null, labelW = [];   // open: the { kind, index } whose card shows

  const pointOf = ({ kind, index }) => (kind === "hub" ? scene.hubPoint(index) : index);
  const same = (a, b) => a && b && a.kind === b.kind && a.index === b.index;

  function fillHub(j) {
    const h = t().hubs[scene.hubIds[j]];
    const ttl = document.createElement("h3"); ttl.textContent = h.title;
    const p = document.createElement("p"); p.textContent = h.body;
    card.append(ttl, p);
    if (h.link) { const a = document.createElement("a"); a.textContent = h.link[0]; a.href = h.link[1]; if (h.link[1].endsWith(".pdf")) a.download = ""; card.append(a); }
  }
  /** A chunk: its title and last heading, as its source item writes them, its text cut short, its relation to the
   * answer on screen, and its source's link (siteLink) in a new tab. */
  function fillChunk(k) {
    const ch = chunks[k], text = t();
    const ttl = document.createElement("h3"); ttl.textContent = chunkLabel(ch);
    const p = document.createElement("p"); p.textContent = excerpt(ch.text, CARD_EXCERPT_CHARS);
    card.append(ttl, p);
    const rel = relation(k);
    if (rel) {
      const line = document.createElement("p"); line.className = `card-rel card-rel--${rel.kind}`;
      line.textContent = RELATION_TEXT[rel.kind](text, rel);
      card.append(line);
    }
    const href = siteLink(ch.source_url);
    if (href) { const a = document.createElement("a"); a.textContent = text.chunkSource; a.href = href; a.target = "_blank"; a.rel = "noopener"; card.append(a); }
  }

  function place() {
    const { W, H, s, portrait } = scene.size();
    scene.hubIds.forEach((_, j) => {
      const [x, y, z] = scene.screenOf(scene.hubPoint(j));
      const lw = labelW[j], flip = x + 10 + lw > W - 6;   // near the right edge: label goes to the left of its point
      labels[j].classList.toggle("flip", flip);
      labels[j].style.transform = `translate(${flip ? x - 10 - lw : x + 10 * Math.max(s, 0.6)}px, ${y - 8}px)`;
      labels[j].classList.toggle("back", z < LABEL_BACK_Z);
      labels[j].classList.toggle("on", open?.kind === "hub" && j === open.index);
    });
    if (!open) return;
    const [x, y] = scene.screenOf(pointOf(open)), w = card.offsetWidth, hh = card.offsetHeight;
    // which side (left/right, above/below) is chosen once, when the card opens: recomputing it every frame made
    // the card jump while the brain tilted under the moving pointer, so its link could not be reached
    if (!cardSide) cardSide = { h: x + 90 * s + w > W - 8 ? -1 : 1, v: y - 70 * s - hh < 8 ? 1 : -1 };
    const side = cardSide.h;
    // on desktop with the answer open, the card stays right of the panel
    const minLeft = !answer.hidden && !portrait ? answer.getBoundingClientRect().right - stage.getBoundingClientRect().left + PANEL_GAP : 8;
    let left = side > 0 ? x + 90 * s : x - 90 * s - w, top = cardSide.v < 0 ? y - 70 * s - hh : y + 60 * s;
    left = clamp(left, Math.min(minLeft, W - w - 8), W - w - 8); top = clamp(top, 8, H - hh - 8);
    card.style.transform = `translate(${left}px, ${top}px)`;
    const cx = side > 0 ? left : left + w, cy = top + (top > y ? 0 : hh);
    leaderLine.setAttribute("points", `${x},${y} ${x + (cx - x) * 0.45},${cy} ${cx},${cy}`);
    leaderDot.setAttribute("cx", x); leaderDot.setAttribute("cy", y);
  }

  function closeCard() {
    clearTimeout(hideTimer); hideTimer = 0;
    open = null; card.classList.remove("is-on"); leader.classList.remove("is-on");
  }
  function hideNow() {
    closeCard();
    setTimeout(() => { if (!open) card.hidden = true; }, 160);
  }
  /** Opens the card of `target` ({kind, index}); null closes it after a short delay (the pointer may be on its way). */
  function showCard(target) {
    clearTimeout(hideTimer); hideTimer = 0;
    if (!target) { hideTimer = setTimeout(hideNow, 450); return; }
    if (same(target, open)) return;
    open = target; cardSide = null;
    card.replaceChildren();
    if (target.kind === "hub") fillHub(target.index); else fillChunk(target.index);
    card.hidden = false;
    requestAnimationFrame(() => { if (open) { card.classList.add("is-on"); leader.classList.add("is-on"); } });
  }

  // the card stays open while the pointer is on it (to click the link), and the idle sway does not start under it
  card.addEventListener("pointerenter", () => { clearTimeout(hideTimer); hideTimer = 0; });
  card.addEventListener("pointermove", () => scene.poke());
  card.addEventListener("pointerleave", () => showCard(null));

  // an open card stays open while the pointer travels from its point to it (the box spanning both)
  function inCorridor(px, py) {
    const [x, y] = scene.screenOf(pointOf(open)), c = card.getBoundingClientRect(), o = stage.getBoundingClientRect(), pad = 24;
    const l = Math.min(x, c.left - o.left) - pad, r = Math.max(x, c.right - o.left) + pad;
    const tp = Math.min(y, c.top - o.top) - pad, b = Math.max(y, c.bottom - o.top) + pad;
    return px >= l && px <= r && py >= tp && py <= b;
  }
  // a hub opens on hover; a chunk only on a tap (hundreds of points under a moving pointer would flicker cards)
  scene.onHover((hit, px, py) => {
    if (hit?.kind === "hub") { showCard(hit); return; }
    if (!open) return;
    if (inCorridor(px, py)) { clearTimeout(hideTimer); hideTimer = 0; }
    else if (!hideTimer) showCard(null);
  });
  // a tap on a point opens its card (replacing any other); a tap on empty space closes it
  scene.onTap((hit) => { if (hit) showCard(hit); else if (open) hideNow(); });
  // a chunk's card says how it relates to the answer: a new answer, or none, closes it
  onChange(() => { if (open?.kind === "chunk") hideNow(); });
  scene.onFrame(place);
  scene.onFail(() => { closeCard(); card.hidden = true; });

  // a label may be shorter than its card's title (`label`), so the labels stay clear of each other: a new hub with a
  // long title needs a `label` in both languages' `hubs` (i18n.js), or only the overlap test catches it, afterwards
  scene.hubIds.forEach((id, j) => { const h = t().hubs[id]; labels[j].textContent = h.label ?? h.title; });
  labelW = labels.map((el) => el.offsetWidth);   // measured once, not every frame
}
