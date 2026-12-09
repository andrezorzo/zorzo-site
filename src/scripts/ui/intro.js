// The intro: the typed terminal line, whose text the page holds in its own language (#typed's data-text).

import { $, REDUCED } from "../util.js";

export function startIntro() {
  const el = $("typed"), msg = el.dataset.text ?? "";
  if (REDUCED) { el.textContent = msg; return; }
  let k = 0;
  (function step() { el.textContent = msg.slice(0, k++); if (k <= msg.length) setTimeout(step, 55); })();
}
