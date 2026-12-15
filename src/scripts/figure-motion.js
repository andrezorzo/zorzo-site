// A post's moving figures (F05-T12; docs/lld.md, "Blog", "Figures"): each is an inline SVG whose animations begin
// "indefinite", so it stays still, its rest state, until this script starts them, all at once. Unless the visitor asks for
// reduced motion, it plays once when half the figure is in view, and the figure's "Play again" button, hidden until
// then, plays it again. Without this script (no JavaScript) or with reduced motion, nothing moves.

const IN_VIEW = 0.5;
const ANIMATIONS = "animate, animateMotion, animateTransform, set";

function play(figure) {
  for (const animation of figure.querySelectorAll(ANIMATIONS)) animation.beginElement();
}

function start() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const figures = [...document.querySelectorAll("figure[data-motion]")];
  if (!figures.length) return;
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      seen.unobserve(entry.target);
      play(entry.target);
      const button = entry.target.querySelector(".figure-replay");
      if (button) button.hidden = false;
    }
  }, { threshold: IN_VIEW });
  for (const figure of figures) {
    figure.querySelector(".figure-replay")?.addEventListener("click", () => play(figure));
    seen.observe(figure);
  }
}

start();
