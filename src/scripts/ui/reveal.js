// Each section comes in as it scrolls into view (docs/lld.md, "Modules"): a block gets `is-in` the first time 15%
// of it is visible, or, for a block too tall to ever show 15% of itself, once it fills 15% of the screen's height;
// the styles fade it in from below. The hiding rule applies only under `html.reveal`, set here and only without
// reduced motion, so a page without JavaScript, or where this never runs, shows everything.

import { REDUCED } from "../util.js";

const VISIBLE_RATIO = 0.15;
// a callback at every 1% of a block shown, so a tall block's share of the screen is checked as it grows
const STEPS = 100;
const THRESHOLDS = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);

/** Seen enough: 15% of the block, or a part of it as tall as 15% of the screen. */
function seen(entry) {
  const screen = entry.rootBounds?.height ?? innerHeight;
  return entry.isIntersecting
    && (entry.intersectionRatio >= VISIBLE_RATIO || entry.intersectionRect.height >= VISIBLE_RATIO * screen);
}

/** Watches each of `blocks` and marks it `is-in` once it has been seen; the watcher stops after the last. */
export function initReveal(blocks) {
  if (REDUCED) return;
  document.documentElement.classList.add("reveal");
  let left = blocks.length;
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!seen(entry) || entry.target.classList.contains("is-in")) continue;   // one batch can hold a block twice
      entry.target.classList.add("is-in");
      watcher.unobserve(entry.target);
      if (--left === 0) watcher.disconnect();
    }
  }, { threshold: THRESHOLDS });
  blocks.forEach((block) => watcher.observe(block));
}
