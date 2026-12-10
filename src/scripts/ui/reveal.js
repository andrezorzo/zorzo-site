// Each section comes in as it scrolls into view (docs/lld.md, "Modules"): a block gets `is-in` the first time 15%
// of it is visible, and the styles fade it in from below. The hiding rule applies only under `html.reveal`, set
// here and only without reduced motion, so a page without JavaScript, or where this never runs, shows everything.

import { REDUCED } from "../util.js";

const VISIBLE_RATIO = 0.15;

/** Watches each of `blocks` and marks it `is-in` once it has been seen. */
export function initReveal(blocks) {
  if (REDUCED) return;
  document.documentElement.classList.add("reveal");
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      watcher.unobserve(entry.target);
    }
  }, { threshold: VISIBLE_RATIO });
  blocks.forEach((block) => watcher.observe(block));
}
