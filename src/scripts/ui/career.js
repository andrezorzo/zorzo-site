// The career strip points to its cards (docs/lld.md, "Modules"): each stretch and its card share a `data-role`.
// A pointer over the strip picks the stretch whose span holds its x, or the nearest one in a gap, so the short
// stretches can be hit too; the pop-up names that company and its period, read from the card, and the stretch and
// the card get `is-lit`. A mouse or pen shows it while over the strip; a tap shows it, a second tap on the same
// stretch or one outside the strip closes it; a pen tap shows it too. The pop-up sits above the stretch, or below the
// strip when the strip is at the top of the screen, and a change of the layout's width closes it. A card under the
// pointer or with focus lights its stretch; the module makes each card focusable, so without JavaScript the cards
// stay as they are. A part-time lead-in (`.seg-part`) lights with its role and never takes the pointer. The strip stays
// aria-hidden.

import { clamp } from "../util.js";

// px between the pop-up and the strip, as in styles.css (.strip-tip)
const TIP_GAP_PX = 6;
// how far a pen moves without contact from where it lifted before it counts as hovering: a move at the lift point
// itself, which some platforms send even for a pen that can't hover, doesn't
const PEN_HOVER_MOVE_PX = 4;

/** Links the career strip under `root` to its cards. */
export function initCareer(root) {
  const strip = root?.querySelector(".strip");
  const tip = strip?.querySelector(".strip-tip");
  if (!tip) return;
  const segs = [...strip.querySelectorAll(".seg[data-role]")];
  const cards = new Map([...root.querySelectorAll(".roles li[data-role]")].map((li) => [li.dataset.role, li]));
  // the part-time lead-in is lit with its role but never picked: it is no `.seg`, so a pointer over it picks the stretch under it
  const parts = [...strip.querySelectorAll(".seg-part[data-role]")];
  const lightable = [...segs, ...parts, ...cards.values()];
  let shown = null;   // the role the pop-up names
  // where a pen tap opened it, then where it lifted: that pen leaving the strip as it lifts doesn't close it, until it
  // hovers
  let tapped = null;
  // each stretch's span as a share of the strip's width, read on the first pointer event and again after a resize
  let spans = null;

  function light(role) {
    for (const el of lightable) el.classList.toggle("is-lit", el.dataset.role === role);
  }

  /** Above the strip, or below it when there is no room above it on screen. */
  function place() {
    tip.classList.toggle("below", strip.getBoundingClientRect().top < tip.offsetHeight + TIP_GAP_PX);
  }

  // a tap outside the strip closes the pop-up; listened to only while it shows
  function outside(event) {
    if (!strip.contains(event.target)) clear();
  }

  function clear() {
    shown = null;
    tapped = null;
    tip.classList.remove("is-on");
    removeEventListener("scroll", place);
    document.removeEventListener("pointerdown", outside);
    light(null);
  }

  // a new layout width moves the stretches under an open pop-up: it closes, and the spans are read again. A change
  // of height alone (a phone's address bar hiding as the visitor scrolls to the lit card) or a pinch zoom (the
  // visual viewport, not the layout's) leaves it open
  const layoutWidth = () => document.documentElement.clientWidth;
  let viewWidth = layoutWidth();
  addEventListener("resize", () => {
    if (layoutWidth() === viewWidth) return;
    viewWidth = layoutWidth();
    spans = null;
    clear();
  });

  /** A pen moving without contact (contact bit off, barrel button or not) away from where its tap lifted: it hovers,
   * so its leaving the strip closes the pop-up again. A pen that can't hover sends no such event. */
  function penHovers(event) {
    return Boolean(tapped) && event.pointerType === "pen" && (event.buttons & 1) === 0
      && Math.hypot(event.clientX - tapped.x, event.clientY - tapped.y) > PEN_HOVER_MOVE_PX;
  }

  /** The span under `clientX`, or the nearest one when it falls in a gap; `box` is the strip's rect. */
  function pick(clientX, box) {
    spans ??= segs.map((seg) => {
      const { left, right } = seg.getBoundingClientRect();
      return { role: seg.dataset.role, left: (left - box.left) / box.width, right: (right - box.left) / box.width };
    });
    const x = (clientX - box.left) / box.width;
    let best = null;
    let bestGap = Infinity;
    for (const span of spans) {
      const gap = x < span.left ? span.left - x : x > span.right ? x - span.right : 0;
      if (gap < bestGap) [best, bestGap] = [span, gap];
    }
    return best;
  }

  /** Names the span's company and lights it; nothing to do while the same stretch stays picked. */
  function show(span, box) {
    const card = cards.get(span.role);
    if (!card || shown === span.role) return;
    shown = span.role;
    const text = (sel) => card.querySelector(sel)?.textContent.trim() ?? "";
    tip.textContent = `${text("b")} · ${text(".when")}`;
    light(shown);
    tip.classList.add("is-on");
    // above the stretch's center, or below the strip when there is no room above it on screen (checked again on
    // each scroll while it shows), kept inside the strip's box (which never leaves the column)
    place();
    addEventListener("scroll", place, { passive: true });
    document.addEventListener("pointerdown", outside);
    const width = tip.offsetWidth;
    const center = (span.left + span.right) / 2 * box.width;
    tip.style.left = `${clamp(center - width / 2, 0, box.width - width)}px`;
  }

  strip.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    if (penHovers(event)) tapped = null;
    const box = strip.getBoundingClientRect();
    show(pick(event.clientX, box), box);
  });
  strip.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch" || (event.pointerType === "pen" && tapped && !penHovers(event))) return;
    clear();
  });
  // the hover is measured from where the pen lifts, so a tip that slides while it touches is still a tap
  strip.addEventListener("pointerup", (event) => {
    if (tapped && event.pointerType === "pen") tapped = { x: event.clientX, y: event.clientY };
  });
  // a tap shows the stretch and a second tap closes it; a pen without hover sends no pointermove, so its tap shows
  strip.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    const box = strip.getBoundingClientRect();
    const span = pick(event.clientX, box);
    if (event.pointerType === "touch" && span.role === shown) return clear();
    show(span, box);
    tapped = event.pointerType === "pen" ? { x: event.clientX, y: event.clientY } : null;
  });
  // a card under the pointer or with focus lights its stretch: two listeners on the list, for every card
  const cardOf = (node) => (node instanceof Element ? node.closest(".roles li[data-role]") : null);
  const list = root.querySelector(".roles");
  for (const card of cards.values()) card.tabIndex = 0;
  const enter = (event) => { const card = cardOf(event.target); if (card) light(card.dataset.role); };
  const leave = (event) => { const card = cardOf(event.target); if (card && !card.contains(event.relatedTarget)) clear(); };
  list?.addEventListener("pointerover", enter);
  list?.addEventListener("pointerout", leave);
  list?.addEventListener("focusin", enter);
  list?.addEventListener("focusout", leave);
}
