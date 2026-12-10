// The career strip points to its cards (docs/lld.md, "Modules"): each stretch and its card share a `data-role`.
// A pointer over the strip picks the stretch whose span holds its x, or the nearest one in a gap, so the short
// stretches can be hit too; the pop-up names that company and its period, read from the card, and the stretch and
// the card get `is-lit`. A mouse or pen shows it while over the strip; a tap shows it, a second tap on the same
// stretch or one outside the strip closes it. A card under the pointer or with focus lights its stretch; the module
// makes each card focusable, so without JavaScript the cards stay as they are. The strip stays aria-hidden.

/** Links the career strip under `root` to its cards. */
export function initCareer(root) {
  const strip = root?.querySelector(".strip");
  const tip = strip?.querySelector(".strip-tip");
  if (!tip) return;
  const segs = [...strip.querySelectorAll(".seg[data-role]")];
  const cards = new Map([...root.querySelectorAll(".roles li[data-role]")].map((li) => [li.dataset.role, li]));
  let shown = null;   // the role the pop-up names

  function light(role) {
    for (const el of [...segs, ...cards.values()]) el.classList.toggle("is-lit", el.dataset.role === role);
  }

  function clear() {
    shown = null;
    tip.classList.remove("is-on");
    light(null);
  }

  /** The stretch under `x`, or the nearest one when `x` falls in a gap. */
  function pick(x) {
    let best = null;
    let bestGap = Infinity;
    for (const seg of segs) {
      const { left, right } = seg.getBoundingClientRect();
      const gap = x < left ? left - x : x > right ? x - right : 0;
      if (gap < bestGap) [best, bestGap] = [seg, gap];
    }
    return best;
  }

  function show(seg) {
    const card = cards.get(seg.dataset.role);
    if (!card) return;
    if (shown !== seg.dataset.role) {
      shown = seg.dataset.role;
      const text = (sel) => card.querySelector(sel)?.textContent.trim() ?? "";
      tip.textContent = `${text("b")} · ${text(".when")}`;
      light(shown);
      tip.classList.add("is-on");
    }
    // above the stretch's center, kept inside the strip's box (which never leaves the column)
    const box = strip.getBoundingClientRect();
    const s = seg.getBoundingClientRect();
    const width = tip.offsetWidth;
    const center = s.left + s.width / 2 - box.left;
    tip.style.left = `${Math.min(Math.max(center - width / 2, 0), Math.max(box.width - width, 0))}px`;
  }

  strip.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") show(pick(event.clientX));
  });
  strip.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") clear();
  });
  strip.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    const seg = pick(event.clientX);
    if (seg.dataset.role === shown) clear();
    else show(seg);
  });
  document.addEventListener("pointerdown", (event) => {
    if (shown && !strip.contains(event.target)) clear();
  });

  for (const [role, card] of cards) {
    card.tabIndex = 0;
    card.addEventListener("pointerenter", () => light(role));
    card.addEventListener("pointerleave", clear);
    card.addEventListener("focusin", () => light(role));
    card.addEventListener("focusout", clear);
  }
}
