// A post's covers and figures (F05-T12; docs/lld.md, "Blog", "Figures"): the limits the build and the browser tests
// hold them to, the scan that refuses an SVG the page can't safely inline or show, and the inlining itself.

import { defaultTreeAdapter, html, parseFragment, serializeOuter } from "parse5";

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
/** A post card's cover (F05-T29): the widths the build writes, and the `sizes` of a card in the grid (three columns
 * from 64rem, two from 40rem, one below). */
export const CARD_WIDTHS = [480, 720, 960];
export const CARD_SIZES = "(min-width: 64rem) 22.5rem, (min-width: 40rem) 50vw, 100vw";
/** The most a delivered card image may weigh (each width the build writes), and how many cards load eagerly: one desktop row. */
export const CARD_MAX_BYTES = 49_152;
export const CARD_EAGER = 3;
export const COVER_QUALITY = 80;
export const FIGURE_QUALITY = 85;
/** The og:image the build makes from a cover. */
export const OG_IMAGE = { width: 1200, height: 630, quality: 80, format: "jpg", type: "image/jpeg" };

/** The widths of `widths` a source `width` px wide can serve: those not over it, or the source's own width. */
export function widthsFor(widths, width) {
  const fit = widths.filter((w) => w <= width);
  return fit.length ? fit : [width];
}

const { NS } = html;
/** The element the page inlines a figure in: PostFigure.astro's card, a <div> in the body (set:html). */
const inlineContext = () => defaultTreeAdapter.createElement("div", NS.HTML, []);

/**
 * What tools/draw_figures.mjs writes, and so all a figure may hold: each element (SVG namespace) and its attributes.
 * `svg` is the root only; the animations are the ones the motion rules below check.
 */
const ELEMENTS = new Map(Object.entries({
  svg: ["xmlns", "viewBox", "class"],
  defs: [],
  linearGradient: ["id", "x1", "y1", "x2", "y2"],
  stop: ["offset", "class"],
  filter: ["id", "x", "y", "width", "height"],
  feGaussianBlur: ["stdDeviation"],
  rect: ["class", "x", "y", "width", "height", "rx", "fill"],
  g: ["class", "id"],
  path: ["class", "d", "fill", "stroke-width", "stroke-dasharray", "filter"],
  text: ["class", "x", "y", "font-size", "text-anchor"],
  circle: ["id", "class", "cx", "cy", "r", "opacity"],
  animateMotion: ["id", "href", "begin", "dur", "fill", "path"],
  animate: ["href", "attributeName", "values", "keyTimes", "calcMode", "begin", "dur", "fill"],
}).map(([name, attrs]) => [name, new Set(attrs)]));

const NUMBER = /^-?\d+(\.\d+)?%?$/;
const NUMBERS = /^-?\d+(\.\d+)?([;\s]+-?\d+(\.\d+)?)*$/;
const PATH_DATA = /^[MmLlHhVvCcSsQqZz\d\s.,eE+-]+$/;
const ID = /^\w[\w.-]*$/;   // an id may start with a digit: a round's prefix is its date
const OWN_FRAGMENT = /^#(\w[\w.-]*)$/;
const OWN_URL = /^url\(#(\w[\w.-]*)\)$/;
/** The form of each allowed attribute's value, as the generator writes it (id, href, begin and attributeName below). */
const VALUES = new Map([
  ["xmlns", /^http:\/\/www\.w3\.org\/2000\/svg$/],
  ["viewBox", NUMBERS],
  ["class", /^dg(-[a-z0-9]+)*( dg(-[a-z0-9]+)*)*$/],
  ...["x", "y", "width", "height", "rx", "cx", "cy", "r", "x1", "y1", "x2", "y2", "offset", "stdDeviation",
    "stroke-width", "font-size", "opacity"].map((key) => [key, NUMBER]),
  ["d", PATH_DATA], ["path", PATH_DATA],
  ["stroke-dasharray", NUMBERS],
  ["text-anchor", /^(start|middle|end)$/],
  ["fill", /^(none|freeze|url\(#\w[\w.-]*\))$/],
  ["filter", OWN_URL],
  ["values", NUMBERS], ["keyTimes", NUMBERS],
  ["calcMode", /^(discrete|linear|paced)$/],
]);
// animation names compared lower-cased: the parser keeps a name's case only for the SVG names it knows
const ANIMATION = /^(animate|animatemotion|animatetransform|animatecolor|set)$/;
/** The attributes an animation may change: the ones tools/draw_figures.mjs animates. */
const ANIMATED = new Set(["opacity"]);
const CLOCK = /^(\d+(?:\.\d+)?)(ms|s|min|h)?$/;
const CLOCK_UNITS = { ms: 0.001, s: 1, min: 60, h: 3600 };

/** A clock value in seconds ("1.5s", "300ms", "2"), or NaN. */
function seconds(value) {
  const m = CLOCK.exec(String(value).trim());
  return m ? Number(m[1]) * CLOCK_UNITS[m[2] ?? "s"] : NaN;
}

/** Every node under `node`, in document order. */
function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* descendants(child);
  }
}

/**
 * What the parser read and dropped without a word, such as a doctype or an end tag with nothing to close: each stretch
 * of `text` that no node of the fragment came from.
 */
function dropped(fragment, text) {
  const gaps = [];
  const walk = (parent, from, to) => {
    let at = from;
    for (const child of parent.childNodes) {
      const loc = child.sourceCodeLocation;
      if (!loc) continue;
      if (loc.startOffset > at) gaps.push(text.slice(at, loc.startOffset));
      // an element left open (closed by its parent's end tag or at the end) has no endTag: its content runs to its end
      if (loc.startTag) walk(child, loc.startTag.endOffset, loc.endTag?.startOffset ?? loc.endOffset);
      at = Math.max(at, loc.endOffset);
    }
    if (to > at) gaps.push(text.slice(at, to));
  };
  walk(fragment, 0, text.length);
  return gaps;
}

/** An attribute's name as written: `xlink:href`, `xml:base`, `xmlns`. */
const attrName = (a) => (a.prefix ? `${a.prefix}:${a.name}` : a.name);
/** An element's attribute value, or undefined. */
const attr = (node, name) => node.attrs.find((a) => attrName(a) === name)?.value;
const article = (word) => (/^[aeiou]/i.test(word) ? "an" : "a");

/**
 * An SVG text parsed as the page reads it, inlined in PostFigure.astro's <div> (parse5, the HTML parser's algorithm):
 * the fragment, the parser's errors, and its root, the one <svg> element at the top (null if there is none).
 */
function parseSvg(text) {
  const errors = [];
  const fragment = parseFragment(inlineContext(), text, { sourceCodeLocationInfo: true, onParseError: (e) => errors.push(e) });
  const top = fragment.childNodes.filter((n) => n.tagName);
  const root = top.length === 1 && top[0].tagName === "svg" && top[0].namespaceURI === NS.SVG ? top[0] : null;
  return { fragment, errors, root };
}

/**
 * What breaks the SVG rules in `text`, the file `file` (docs/lld.md, "Blog", "Figures"), as messages naming it; []
 * when it keeps them. The text is parsed as the page will read it (parseSvg), and must parse with no error into one
 * <svg> root, holding only the elements and attributes in ELEMENTS (all in the SVG namespace), each value of the
 * form the generator writes (VALUES), text only in <text>, no comment, CDATA section or markup the parser drops (no `<`
 * in any text node's source); every `href` and `url()` a
 * fragment of its own ids, every id starting with `prefix`, a viewBox at most DIAGRAM_MAX_WIDTH wide, no font size
 * under DIAGRAM_MIN_FONT, animations under the motion rules (motionFindings), at most FIGURE_SVG_MAX_BYTES. The
 * page inlines this same tree (inlineSvg).
 */
export function svgFindings(text, file, { prefix = "" } = {}) {
  return checkSvg(text, file, { prefix }).findings;
}

/** svgFindings' check: { findings, root }, the root the page inlines. */
function checkSvg(text, file, { prefix = "" } = {}) {
  const findings = [];
  const say = (message) => findings.push(`${file}: ${message}`);
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > FIGURE_SVG_MAX_BYTES) say(`the SVG is ${bytes} bytes, over ${FIGURE_SVG_MAX_BYTES}`);

  const { fragment, errors, root } = parseSvg(text);
  for (const e of errors) say(`the HTML parser's error ${e.code} at line ${e.startLine}, column ${e.startCol}`);
  if (!root) say("no single <svg> element at the top");
  for (const gap of dropped(fragment, text)) say(`markup the parser drops: ${JSON.stringify(gap.slice(0, 40))}`);
  const ids = new Set();
  for (const node of descendants(fragment)) {
    if (node.tagName) for (const a of node.attrs) if (attrName(a) === "id") ids.add(a.value);
  }
  for (const node of descendants(fragment)) {
    if (node.nodeName === "#comment") say(`a comment, or <? or <! markup the parser reads as one: <!--${node.data.slice(0, 40)}-->`);
    if (node.nodeName === "#text") {
      const { startOffset, endOffset } = node.sourceCodeLocation ?? {};
      // the generator writes `<` in text as &lt;: a `<` in a text node's source is a CDATA section, or markup the
      // parser dropped between two runs of text, which it then merged into this one node
      const source = text.slice(startOffset, endOffset);
      if (source.includes("<")) say(`a CDATA section or markup inside text: ${JSON.stringify(source.trim().slice(0, 40))}`);
      const inText = node.parentNode.tagName === "text" && node.parentNode.namespaceURI === NS.SVG;
      if (!inText && node.value.trim()) say(`the text ${JSON.stringify(node.value.trim().slice(0, 40))} outside a <text> element`);
    }
    if (!node.tagName) continue;
    const name = node.tagName;
    if (node.namespaceURI !== NS.SVG) say(`an HTML <${name}> element`);
    else if (!ELEMENTS.has(name) || (name === "svg" && node.parentNode !== fragment)) say(`${article(name)} <${name}> element, which no figure may hold`);
    if (node.parentNode === fragment && root && node !== root) say(`an element <${name}> beside the <svg> root`);
    const allowed = node.namespaceURI === NS.SVG ? ELEMENTS.get(name) : undefined;
    for (const a of node.attrs) {
      const key = attrName(a), value = a.value;
      const ok = allowed?.has(key) && a.namespace === (key === "xmlns" ? NS.XMLNS : undefined);
      if (!ok) say(`${article(key)} ${key} attribute on <${name}>`);
      else if (VALUES.has(key) && !VALUES.get(key).test(value)) say(`a ${key} value ${JSON.stringify(value)} on <${name}> of no form the figures use`);
      if (key === "id" && !ID.test(value)) say(`an id ${JSON.stringify(value)} of no form the figures use`);
      if (/^(xlink:)?href$/.test(key)) {
        const own = OWN_FRAGMENT.exec(value.trim());
        if (!own || !ids.has(own[1])) say(`a reference ${value} that is no fragment of its own`);
      }
      for (const [, ref] of value.matchAll(/url\(([^)]*)\)?/gi)) {
        const own = OWN_FRAGMENT.exec(ref.trim());
        if (!own || !ids.has(own[1])) say(`a url(${ref}) that is no fragment of its own`);
      }
    }
  }
  for (const id of ids) if (!id.startsWith(prefix)) say(`the id ${id} doesn't start with ${prefix}`);
  if (root) {
    const viewBox = attr(root, "viewBox")?.trim().split(/[\s,]+/).map(Number);
    if (!viewBox || viewBox.length !== 4 || viewBox.some(Number.isNaN)) say("no viewBox");
    else if (viewBox[2] > DIAGRAM_MAX_WIDTH) say(`a viewBox ${viewBox[2]} wide, over ${DIAGRAM_MAX_WIDTH}`);
  }
  for (const node of descendants(fragment)) {
    const size = node.tagName ? attr(node, "font-size") : undefined;
    if (size !== undefined && !(parseFloat(size) >= DIAGRAM_MIN_FONT)) say(`a font size ${size} on <${node.tagName}>, under ${DIAGRAM_MIN_FONT}`);
  }
  findings.push(...motionFindings(fragment).map((m) => `${file}: ${m}`));
  return { findings, root };
}

/**
 * The rules of a figure's animations: each but <animateMotion> names the attribute it changes, one in ANIMATED (SMIL
 * could rewrite an href or an `on…`), begins exactly `indefinite` (a script starts it; a syncbase begin is refused
 * too, as Chromium reads the first `-` of a prefixed id as an offset), has no `repeatDur` or `end`, repeats a
 * positive number of times, has a positive dur (with none, or zero, it never ends), and ends within MOTION_MAX_SECONDS of its start.
 */
function motionFindings(fragment) {
  const findings = [];
  for (const a of [...descendants(fragment)].filter((n) => n.tagName && ANIMATION.test(n.tagName.toLowerCase()))) {
    const name = a.tagName;
    const target = attr(a, "attributeName");
    if (name !== "animateMotion" && (target === undefined || !ANIMATED.has(target.trim()))) {
      const changes = target === undefined ? "names no attributeName" : `changes ${target}`;
      findings.push(`an <${name}> that ${changes}; an animation may change only ${[...ANIMATED].join(", ")}`);
    }
    // with no dur an animation's simple duration is indefinite (<animateMotion>'s too): it would never end
    if (attr(a, "dur") === undefined) findings.push(`an <${name}> with no dur: an animation without one never ends`);
    const begin = attr(a, "begin");
    if (begin !== "indefinite") {
      const written = begin === undefined ? "no begin" : `begin="${begin}"`;
      findings.push(`an <${name}> whose begin isn't "indefinite" (${written}): only the motion script may start it`);
      continue;
    }
    // the active duration is dur × repeatCount: repeatDur and end, which would change it, are refused
    const counted = ["repeatDur", "end"].filter((key) => attr(a, key) !== undefined);
    for (const key of counted) findings.push(`an animation with ${key}="${attr(a, key)}", which the duration check doesn't count`);
    const repeatText = (attr(a, "repeatCount") ?? "1").trim();
    const repeat = repeatText === "" ? NaN : Number(repeatText);
    if (repeatText === "indefinite") findings.push("an animation that repeats forever");
    else if (!(repeat > 0 && Number.isFinite(repeat))) findings.push(`a repeatCount that is no positive number (repeatCount="${repeatText}")`);
    const durText = attr(a, "dur");
    const dur = seconds(durText);
    if (durText !== undefined && Number.isNaN(dur)) findings.push(`an animation duration that is no clock value (dur="${durText}")`);
    // SMIL needs dur > 0: a zero dur is treated as none, so the animation would never end either
    else if (durText !== undefined && !(dur > 0)) findings.push(`an <${name}> with a dur of zero (dur="${durText}"): it would never end`);
    const end = dur * repeat;
    if (!counted.length && Number.isFinite(end) && end > MOTION_MAX_SECONDS + 1e-9) {
      findings.push(`an animation that ends at ${end}s, after ${MOTION_MAX_SECONDS}s`);
    }
  }
  return [...new Set(findings)];
}

/** Whether an SVG text holds an animation, and so needs the motion script and its replay button. */
export const moves = (text) => [...descendants(parseSvg(text).fragment)].some((n) => n.tagName && ANIMATION.test(n.tagName.toLowerCase()));
/** A text escaped for an XML attribute or text node. */
export const escapeAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The SVG of `text` ready to inline: the tree svgFindings checked (refused here too if it breaks a rule), its root
 * given `role="img"` and `aria-label` (the alt text), so a screen reader reads the alt once and not each label,
 * serialized by parse5. Re-parsed in the page's <div>, it is the same tree.
 */
export function inlineSvg(text, { alt }) {
  const { findings, root } = checkSvg(text, "an inlined SVG figure");
  if (findings.length) throw new Error(findings.join("\n"));
  root.attrs.unshift({ name: "role", value: "img" }, { name: "aria-label", value: String(alt) });
  return serializeOuter(root);
}

/** The tree an SVG text parses to in the page's <div>, as plain data a test can compare (parseSvg). */
export function svgTree(text) {
  const plain = (n) => (n.tagName
    ? { tag: n.tagName, ns: n.namespaceURI, attrs: n.attrs.map((a) => [a.namespace ?? null, attrName(a), a.value]), children: n.childNodes.map(plain) }
    : { node: n.nodeName, value: n.value ?? n.data });
  return parseSvg(text).fragment.childNodes.map(plain);
}
