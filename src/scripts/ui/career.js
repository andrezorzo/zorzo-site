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
  const lightable = [...segs, ...cards.values()];
  let shown = null;   // the role the pop-up names
  // each stretch's span as a share of the strip's width, read on the first pointer event and again after a resize
  let spans = null;
  addEventListener("resize", () => { spans = null; });

  function light(role) {
    for (const el of lightable) el.classList.toggle("is-lit", el.dataset.role === role);
  }

  function clear() {
    shown = null;
    tip.classList.remove("is-on");
    light(null);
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
    // above the stretch's center, kept inside the strip's box (which never leaves the column)
    const width = tip.offsetWidth;
    const center = (span.left + span.right) / 2 * box.width;
    tip.style.left = `${Math.min(Math.max(center - width / 2, 0), Math.max(box.width - width, 0))}px`;
  }

  strip.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const box = strip.getBoundingClientRect();
    show(pick(event.clientX, box), box);
  });
  strip.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") clear();
  });
  strip.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    const box = strip.getBoundingClientRect();
    const span = pick(event.clientX, box);
    if (span.role === shown) clear();
    else show(span, box);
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
