// The parts that open and close in place (docs/lld.md, "Modules"): a native <details>, which opens with a click,
// the keyboard and find-in-page, and works without JavaScript. Here a summary click (Enter and Space on a summary
// click it too) animates the part's height and its content's opacity with the Web Animations API, then sets `open`.
// With reduced motion nothing is animated and the native toggle stays.

import { REDUCED } from "../util.js";

const DURATION_MS = 240;
const EASING = "ease-out";

// each part's animation in progress: a click during one turns it around from where it is
const running = new WeakMap();

/** Animates every <details> under `root` when its summary is clicked. */
export function initDisclose(root) {
  if (REDUCED) return;
  root.addEventListener("click", (event) => {
    const summary = event.target.closest("summary");
    const details = summary?.parentElement;
    if (details?.tagName !== "DETAILS" || summary !== details.firstElementChild) return;
    event.preventDefault();
    toggle(details);
  });
}

/** The details' height with `open` set to `open` (set back to open after, before any paint). */
function heightWhen(details, open) {
  details.open = open;
  return details.getBoundingClientRect().height;
}

function toggle(details) {
  const current = running.get(details);
  const closing = current ? !current.closing : details.open;
  const parts = [...details.children].slice(1);   // all but the summary
  // where a turned-around animation is now, before it is cancelled
  const start = details.getBoundingClientRect().height;
  const fade = current && parts.length ? Number(getComputedStyle(parts[0]).opacity) : closing ? 1 : 0;
  current?.animations.forEach((a) => a.cancel());

  const shut = heightWhen(details, false);
  const full = heightWhen(details, true);
  details.style.overflow = "hidden";
  const timing = { duration: DURATION_MS, easing: EASING, fill: "forwards" };
  const animations = [
    details.animate({ height: [`${start}px`, `${closing ? shut : full}px`] }, timing),
    ...parts.map((el) => el.animate({ opacity: [fade, closing ? 0 : 1] }, timing)),
  ];
  const state = { closing, animations };
  running.set(details, state);
  animations[0].finished.then(() => {
    if (running.get(details) !== state) return;
    running.delete(details);
    details.open = !closing;
    details.style.overflow = "";
    animations.forEach((a) => a.cancel());
  }, () => {});   // cancelled: a click turned it around
}
