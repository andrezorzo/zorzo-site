// A post's covers and figures (F05-T12; docs/lld.md, "Blog", "Figures"): the limits the build and the browser tests
// hold them to, the scan that refuses an SVG the page can't safely inline or show, and the inlining itself.

/** The most a delivered raster cover file may weigh (each width the build writes). */
export const COVER_MAX_BYTES = 256_000;
/** The most a delivered raster figure file may weigh. */
export const FIGURE_MAX_BYTES = 153_600;
/** The most the 1200 × 630 og:image JPEG may weigh. */
export const OG_IMAGE_MAX_BYTES = 307_200;
/** The most an SVG cover (or the default art) may weigh, as one file. */
export const COVER_SVG_MAX_BYTES = 81_920;
/** The most an SVG figure may weigh: it is inlined in the page. */
export const FIGURE_SVG_MAX_BYTES = 40_960;
/** The longest a subtitle may be in a language, in characters. */
export const SUBTITLE_MAX_CHARS = 160;
/** The widest an SVG figure's viewBox may be, in units: drawn at 30rem, its text stays near the body's size. */
export const DIAGRAM_MAX_WIDTH = 400;
/** The smallest font size an SVG figure may set, in viewBox units. */
export const DIAGRAM_MIN_FONT = 14;
/** The longest one pass of a moving figure may last, in seconds (WCAG 2.2.2's limit for motion that starts itself). */
export const MOTION_MAX_SECONDS = 5;

/** A raster cover's smallest size, and how far from 16:9 it may be. */
export const COVER_MIN_WIDTH = 1344;
export const COVER_MIN_HEIGHT = 756;
export const COVER_RATIO_W = 16;
export const COVER_RATIO_H = 9;
export const COVER_RATIO = COVER_RATIO_W / COVER_RATIO_H;
export const COVER_RATIO_TOLERANCE = 0.01;

/** The widths the build writes for a raster cover and a raster figure (those over the source dropped). */
export const COVER_WIDTHS = [640, 960, 1280, 1344, 1920];
export const FIGURE_WIDTHS = [480, 720, 960, 1440];
export const COVER_SIZES = "100vw";
export const FIGURE_SIZES = "(min-width: 30rem) 30rem, 100vw";
export const COVER_QUALITY = 80;
export const FIGURE_QUALITY = 85;
/** The og:image the build makes from a cover. */
export const OG_IMAGE = { width: 1200, height: 630, quality: 80, format: "jpg", type: "image/jpeg" };

/** The widths of `widths` a source `width` px wide can serve: those not over it, or the source's own width. */
export function widthsFor(widths, width) {
  const fit = widths.filter((w) => w <= width);
  return fit.length ? fit : [width];
}

const ANIMATION = /^(animate|animateMotion|animateTransform|set)$/;
const OWN_FRAGMENT = /^#(\w[\w.-]*)$/;   // an id may start with a digit: a round's prefix is its date
const URL_REF = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
const CLOCK = /^(\d+(?:\.\d+)?)(ms|s|min|h)?$/;
const CLOCK_UNITS = { ms: 0.001, s: 1, min: 60, h: 3600 };
const SYNCBASE = /^(\w[\w-]*)\.(begin|end)(?:\s*([+-])\s*(\S+))?$/;

/** The start tags of an SVG text: [{ name, attrs: Map }], comments and CDATA dropped. */
function startTags(text) {
  const plain = text.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  return [...plain.matchAll(/<([A-Za-z][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g)].map(([, name, rest]) => ({
    name,
    attrs: new Map([...rest.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].map(([, k, a, b, c]) => [k, a ?? b ?? c ?? ""])),
  }));
}

/** A clock value in seconds ("1.5s", "300ms", "2"), or NaN. */
function seconds(value) {
  const m = CLOCK.exec(String(value).trim());
  return m ? Number(m[1]) * CLOCK_UNITS[m[2] ?? "s"] : NaN;
}

/**
 * What breaks the SVG rules in `text`, the file `file` (docs/lld.md, "Blog", "Figures"), as messages naming it; []
 * when it keeps them. Every SVG, cover or figure: no `<script>`, `<foreignObject>` or `<style>`, no `on…` attribute,
 * no `href` or `url(` that isn't a fragment of its own ids. A figure, inlined in the page, also: every id starts with
 * `prefix`, a viewBox at most DIAGRAM_MAX_WIDTH wide, no font size under DIAGRAM_MIN_FONT, animations that never
 * start on their own and end within MOTION_MAX_SECONDS, at most FIGURE_SVG_MAX_BYTES; a cover, at most
 * COVER_SVG_MAX_BYTES. A small tag-and-attribute scan, enough for files the repository's own tool writes and its
 * review reads.
 */
export function svgFindings(text, file, { prefix = "", cover = false } = {}) {
  const findings = [];
  const say = (message) => findings.push(`${file}: ${message}`);
  const bytes = Buffer.byteLength(text, "utf8");
  const max = cover ? COVER_SVG_MAX_BYTES : FIGURE_SVG_MAX_BYTES;
  if (bytes > max) say(`the SVG is ${bytes} bytes, over ${max}`);

  const tags = startTags(text);
  const root = tags.find((t) => t.name === "svg");
  if (!root) {
    say("no <svg> element");
    return findings;
  }
  const ids = new Set(tags.map((t) => t.attrs.get("id")).filter(Boolean));
  for (const { name, attrs } of tags) {
    if (/^(script|foreignObject|style)$/i.test(name)) say(`a <${name}> element`);
    for (const [key, value] of attrs) {
      if (/^on/i.test(key)) say(`an ${key} attribute on <${name}>`);
      if (/^(xlink:)?href$/i.test(key)) {
        const own = OWN_FRAGMENT.exec(value.trim());
        if (!own || !ids.has(own[1])) say(`a reference ${value} that is no fragment of its own`);
      }
      for (const [, , ref] of String(value).matchAll(URL_REF)) {
        const own = OWN_FRAGMENT.exec(ref.trim());
        if (!own || !ids.has(own[1])) say(`a url(${ref}) that is no fragment of its own`);
      }
    }
  }
  if (cover) return findings;

  for (const id of ids) if (!id.startsWith(prefix)) say(`the id ${id} doesn't start with ${prefix}`);
  const viewBox = root.attrs.get("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || viewBox.some(Number.isNaN)) say("no viewBox");
  else if (viewBox[2] > DIAGRAM_MAX_WIDTH) say(`a viewBox ${viewBox[2]} wide, over ${DIAGRAM_MAX_WIDTH}`);
  for (const { name, attrs } of tags) {
    const sizes = [attrs.get("font-size"), /font-size\s*:\s*([^;]+)/.exec(attrs.get("style") ?? "")?.[1]].filter((s) => s !== undefined);
    for (const size of sizes) {
      const n = parseFloat(size);
      if (!(n >= DIAGRAM_MIN_FONT)) say(`a font size ${size} on <${name}>, under ${DIAGRAM_MIN_FONT}`);
    }
  }
  findings.push(...motionFindings(tags, ids).map((m) => `${file}: ${m}`));
  return findings;
}

/**
 * The timing rules of a figure's animations: each begins `indefinite` (a script starts it) or at its own ids'
 * `.begin` / `.end`, with an offset or not, has no `repeatDur` or `end`, repeats a positive number of times, and none
 * ends after MOTION_MAX_SECONDS from the start.
 */
function motionFindings(tags, ids) {
  const findings = [];
  const animations = tags.filter((t) => ANIMATION.test(t.name));
  const byId = new Map(animations.filter((a) => a.attrs.get("id")).map((a) => [a.attrs.get("id"), a]));
  const times = new Map();   // animation → { begin, end }, seconds after the start
  const timing = (a, seen = new Set()) => {
    if (times.has(a)) return times.get(a);
    if (seen.has(a)) throw new Error("a loop of begin references");
    seen.add(a);
    const begin = (a.attrs.get("begin") ?? "0").trim();
    let start;
    if (begin === "indefinite") start = 0;
    else {
      const m = SYNCBASE.exec(begin);
      const base = m && byId.get(m[1]);
      if (!m || !base || !ids.has(m[1])) throw new Error(`an animation that starts on its own (begin="${begin}")`);
      const offset = m[3] ? (m[3] === "-" ? -1 : 1) * seconds(m[4]) : 0;
      if (Number.isNaN(offset)) throw new Error(`an animation offset that is no clock value (begin="${begin}")`);
      const t = timing(base, seen);
      start = (m[2] === "begin" ? t.begin : t.end) + offset;
    }
    // the active duration is dur × repeatCount: repeatDur and end, which would change it, are refused
    for (const key of ["repeatDur", "end"]) {
      if (a.attrs.has(key)) throw new Error(`an animation with ${key}="${a.attrs.get(key)}", which the duration check doesn't count`);
    }
    const repeatText = (a.attrs.get("repeatCount") ?? "1").trim();
    if (repeatText === "indefinite") throw new Error("an animation that repeats forever");
    const repeat = Number(repeatText);
    if (repeatText === "" || !Number.isFinite(repeat) || repeat <= 0) {
      throw new Error(`a repeatCount that is no positive number (repeatCount="${repeatText}")`);
    }
    const durText = a.attrs.get("dur");
    const dur = durText === undefined ? 0 : seconds(durText);
    if (Number.isNaN(dur)) throw new Error(`an animation duration that is no clock value (dur="${durText}")`);
    const result = { begin: start, end: start + dur * repeat };
    times.set(a, result);
    return result;
  };
  for (const a of animations) {
    try {
      const { end } = timing(a);
      if (end > MOTION_MAX_SECONDS + 1e-9) findings.push(`an animation that ends at ${end}s, after ${MOTION_MAX_SECONDS}s`);
    } catch (error) {
      findings.push(error.message);
    }
  }
  return [...new Set(findings)];
}

/** Whether an SVG text holds an animation, and so needs the motion script and its replay button. */
export const moves = (text) => startTags(text).some((t) => ANIMATION.test(t.name));

/** A text escaped for an XML attribute or text node. */
export const escapeAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The SVG of `text` ready to inline: any XML declaration, doctype and comment dropped, the root given `role="img"`
 * and `aria-label` (the alt text), so a screen reader reads the alt once and not each label.
 */
export function inlineSvg(text, { alt }) {
  const body = text.replace(/<\?xml[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  return body.replace(/<svg\b/, `<svg role="img" aria-label="${escapeAttr(alt)}"`);
}
