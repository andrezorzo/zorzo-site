// A post's covers and figures (F05-T12; docs/lld.md, "Blog", "Figures"): the limits the build and the browser tests
// hold them to, the scan that refuses an SVG the page can't safely inline or show, and the inlining itself.

/** The most a delivered raster cover file may weigh (each width the build writes). */
export const COVER_MAX_BYTES = 256_000;
/** The most a delivered raster figure file may weigh. */
export const FIGURE_MAX_BYTES = 153_600;
/** The most the 1200 × 630 og:image JPEG may weigh. */
export const OG_IMAGE_MAX_BYTES = 307_200;
/** The most the default art (an SVG) may weigh, as one file. */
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

// names compared lower-cased, as the HTML parser reads an inlined SVG (it lower-cases them, then adjusts the case)
const ANIMATION = /^(animate|animatemotion|animatetransform|animatecolor|set)$/;
/** The attributes an animation may change: the ones tools/draw_figures.mjs animates. */
const ANIMATED = new Set(["opacity"]);
const OWN_FRAGMENT = /^#(\w[\w.-]*)$/;   // an id may start with a digit: a round's prefix is its date
const URL_REF = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
/** CSS that loads a file without url(), and CSS escapes, which could spell url( another way. */
const CSS_LOAD = /image-set\(|src\(|@import|expression\(|\\/i;
/** A character reference other than the five plain ones: the parser would decode it, the scan reads it as written. */
const CHAR_REF = /&(?!(amp|lt|gt|quot|apos);)/;
/** A second line under the tag scan, over the raw text: what no figure may hold anywhere, even in a comment. */
const RAW_DENY = [/<\s*script/i, /foreignobject/i, /<\s*style/i, /[\s"'/]on\w+\s*=/i];
const CLOCK = /^(\d+(?:\.\d+)?)(ms|s|min|h)?$/;
const CLOCK_UNITS = { ms: 0.001, s: 1, min: 60, h: 3600 };

/**
 * The start tags of an SVG text, read as the HTML tokenizer reads them: [{ name, attrs: Map, duplicates }], names
 * lower-cased, attributes separated by white space or `/` (or nothing after a quoted value), the first of a
 * duplicate attribute kept and the others' names in `duplicates`; comments and CDATA dropped.
 */
function startTags(text) {
  const plain = text.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const tags = [];
  const TAG = /<([A-Za-z][^\s/>]*)/g;
  const at = (i, re) => i < plain.length && re.test(plain[i]);
  for (let m; (m = TAG.exec(plain));) {
    const attrs = new Map(), duplicates = [];
    let i = TAG.lastIndex;
    for (;;) {
      while (at(i, /[\s/]/)) i++;
      if (i >= plain.length || plain[i] === ">") break;
      let j = i + 1;   // a name's first character may be "="
      while (j < plain.length && !/[\s/>=]/.test(plain[j])) j++;
      const key = plain.slice(i, j).toLowerCase();
      i = j;
      while (at(i, /\s/)) i++;
      let value = "";
      if (plain[i] === "=") {
        i++;
        while (at(i, /\s/)) i++;
        const quote = plain[i];
        if (quote === '"' || quote === "'") {
          const close = plain.indexOf(quote, i + 1), stop = close < 0 ? plain.length : close;
          value = plain.slice(i + 1, stop);
          i = stop + 1;
        } else {
          j = i;
          while (j < plain.length && !/[\s>]/.test(plain[j])) j++;
          value = plain.slice(i, j);
          i = j;
        }
      }
      if (attrs.has(key)) duplicates.push(key);
      else attrs.set(key, value);
    }
    TAG.lastIndex = i;
    tags.push({ name: m[1].toLowerCase(), attrs, duplicates });
  }
  return tags;
}

/** A clock value in seconds ("1.5s", "300ms", "2"), or NaN. */
function seconds(value) {
  const m = CLOCK.exec(String(value).trim());
  return m ? Number(m[1]) * CLOCK_UNITS[m[2] ?? "s"] : NaN;
}

/**
 * What breaks the SVG rules in `text`, the file `file` (docs/lld.md, "Blog", "Figures"), as messages naming it; []
 * when it keeps them: no `<script>`, `<foreignObject>`, `<style>` or `<a>`, no `on…` attribute, no `href` or `url(`
 * that isn't a fragment of its own ids, no other CSS that loads a file, no duplicate attribute or character
 * reference the parser would decode, every id starting with `prefix`, a viewBox at most DIAGRAM_MAX_WIDTH wide, no
 * font size under DIAGRAM_MIN_FONT, animations that change only an attribute in ANIMATED, never start on their own
 * and end within MOTION_MAX_SECONDS, at most FIGURE_SVG_MAX_BYTES. A small tag-and-attribute scan that reads tags as
 * the HTML parser does (the SVG is inlined in the page), with a raw-text deny pass under it, enough for files the
 * repository's own tool writes and its review reads.
 */
export function svgFindings(text, file, { prefix = "" } = {}) {
  const findings = [];
  const say = (message) => findings.push(`${file}: ${message}`);
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > FIGURE_SVG_MAX_BYTES) say(`the SVG is ${bytes} bytes, over ${FIGURE_SVG_MAX_BYTES}`);

  for (const deny of RAW_DENY) {
    const hit = deny.exec(text);
    if (hit) say(`the text ${JSON.stringify(hit[0].trim())}, which no figure may hold`);
  }
  const tags = startTags(text);
  const root = tags.find((t) => t.name === "svg");
  if (!root) {
    say("no <svg> element");
    return findings;
  }
  const ids = new Set(tags.map((t) => t.attrs.get("id")).filter(Boolean));
  for (const { name, attrs, duplicates } of tags) {
    if (/^(script|foreignobject|style|a)$/.test(name)) say(`a <${name}> element`);
    for (const key of duplicates) say(`a duplicate ${key} attribute on <${name}>`);
    for (const [key, value] of attrs) {
      if (key.startsWith("on")) say(`an ${key} attribute on <${name}>`);
      if (CHAR_REF.test(value)) say(`a character reference in the ${key} attribute on <${name}>`);
      if (CSS_LOAD.test(value)) say(`a ${key} value on <${name}> that could load a file or hide one`);
      if (/^(xlink:)?href$/.test(key)) {
        const own = OWN_FRAGMENT.exec(value.trim());
        if (!own || !ids.has(own[1])) say(`a reference ${value} that is no fragment of its own`);
      }
      for (const [, , ref] of String(value).matchAll(URL_REF)) {
        const own = OWN_FRAGMENT.exec(ref.trim());
        if (!own || !ids.has(own[1])) say(`a url(${ref}) that is no fragment of its own`);
      }
    }
  }
  for (const id of ids) if (!id.startsWith(prefix)) say(`the id ${id} doesn't start with ${prefix}`);
  const viewBox = root.attrs.get("viewbox")?.trim().split(/[\s,]+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || viewBox.some(Number.isNaN)) say("no viewBox");
  else if (viewBox[2] > DIAGRAM_MAX_WIDTH) say(`a viewBox ${viewBox[2]} wide, over ${DIAGRAM_MAX_WIDTH}`);
  for (const { name, attrs } of tags) {
    const sizes = [attrs.get("font-size"), /font-size\s*:\s*([^;]+)/.exec(attrs.get("style") ?? "")?.[1]].filter((s) => s !== undefined);
    for (const size of sizes) {
      const n = parseFloat(size);
      if (!(n >= DIAGRAM_MIN_FONT)) say(`a font size ${size} on <${name}>, under ${DIAGRAM_MIN_FONT}`);
    }
  }
  findings.push(...motionFindings(tags).map((m) => `${file}: ${m}`));
  return findings;
}

/**
 * The rules of a figure's animations: each changes only an attribute in ANIMATED (SMIL could rewrite an href or an
 * `on…`), begins exactly `indefinite` (a script starts it; a syncbase begin
 * is refused too, as Chromium reads the first `-` of a prefixed id as an offset), has no `repeatDur` or `end`, repeats
 * a positive number of times, and ends within MOTION_MAX_SECONDS of its start.
 */
function motionFindings(tags) {
  const findings = [];
  for (const a of tags.filter((t) => ANIMATION.test(t.name))) {
    const target = a.attrs.get("attributename");
    if (target !== undefined && !ANIMATED.has(target.trim())) {
      findings.push(`an <${a.name}> that changes ${target}; an animation may change only ${[...ANIMATED].join(", ")}`);
    }
    const begin = a.attrs.get("begin");
    if (begin !== "indefinite") {
      const written = begin === undefined ? "no begin" : `begin="${begin}"`;
      findings.push(`an <${a.name}> whose begin isn't "indefinite" (${written}): only the motion script may start it`);
      continue;
    }
    // the active duration is dur × repeatCount: repeatDur and end, which would change it, are refused
    const counted = [["repeatdur", "repeatDur"], ["end", "end"]].filter(([key]) => a.attrs.has(key));
    for (const [key, shown] of counted) findings.push(`an animation with ${shown}="${a.attrs.get(key)}", which the duration check doesn't count`);
    const repeatText = (a.attrs.get("repeatcount") ?? "1").trim();
    const repeat = repeatText === "" ? NaN : Number(repeatText);
    if (repeatText === "indefinite") findings.push("an animation that repeats forever");
    else if (!(repeat > 0 && Number.isFinite(repeat))) findings.push(`a repeatCount that is no positive number (repeatCount="${repeatText}")`);
    const durText = a.attrs.get("dur");
    const dur = durText === undefined ? 0 : seconds(durText);
    if (Number.isNaN(dur)) findings.push(`an animation duration that is no clock value (dur="${durText}")`);
    const end = dur * repeat;
    if (!counted.length && Number.isFinite(end) && end > MOTION_MAX_SECONDS + 1e-9) {
      findings.push(`an animation that ends at ${end}s, after ${MOTION_MAX_SECONDS}s`);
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
