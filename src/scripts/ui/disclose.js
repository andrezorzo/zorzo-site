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
    if (event.target.closest("a")) return;   // a link in a summary navigates, and the part stays as it is
    const summary = event.target.closest("summary");
    const details = summary?.parentElement;
    if (details?.tagName !== "DETAILS" || summary !== details.firstElementChild) return;
    event.preventDefault();
    toggle(details);
  });
}

/** The height of `details` closed: its summary's, plus its own padding and border (border-box sizing). */
function closedHeight(details) {
  const box = getComputedStyle(details);
  const edges = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((sum, side) => sum + parseFloat(box[side]), 0);
  return details.firstElementChild.getBoundingClientRect().height + edges;
}

function toggle(details) {
  const current = running.get(details);
  const closing = current ? !current.closing : details.open;
  const parts = [...details.children].slice(1);   // all but the summary
  // every read before any write: where a turned-around animation is now, and the closed height
  const start = details.getBoundingClientRect().height;
  // the content's opacity to fade from: where a turned-around animation has it now, else fully shown or hidden
  let fade = closing ? 1 : 0;
  if (current && parts.length) fade = Number(getComputedStyle(parts[0]).opacity);
  const shut = closedHeight(details);
  current?.animations.forEach((a) => a.cancel());

  let end = shut;
  if (!closing) {
    details.open = true;
    end = details.getBoundingClientRect().height;   // the one layout an opening needs: its full height
  }
  details.style.overflow = "hidden";
  const timing = { duration: DURATION_MS, easing: EASING, fill: "forwards" };
  const animations = [
    details.animate({ height: [`${start}px`, `${end}px`] }, timing),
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
