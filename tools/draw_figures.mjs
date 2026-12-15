// Draws the posts' diagram figures (F05-T12; docs/lld.md, "Blog", "Figures"): each spec in tools/figures/<base>/<name>.mjs
// (and the test fixture's in tests/fixtures/figure-specs/) becomes <name>-en.svg and <name>-pt.svg beside the post's
// figures file: src/content/figures/<base>/ for a corpus post, src/content/rounds/<base>/ for a round,
// tests/fixtures/figures/<base>/ for the fixture. Strokes are rough.js's (generator only, no DOM), each seeded from
// the spec's name and the element's place, coordinates at one decimal, so a redraw is byte-identical and the drift
// test (tests/build/diagrams.test.mjs) can compare it. Colours are classes the site's stylesheet sets (.dg-*), and
// ids start with <base>-<name>-, so two inline SVGs on one page never share one.
//
// Run with: node tools/draw_figures.mjs            (writes every figure)
//           node tools/draw_figures.mjs <name>...  (only these specs)
//
// A spec's default export: { height, posts?, boxes, arrows?, groups?, notes?, motion? }
//   posts:  the bases it is drawn for (default: its folder's name); one spec may serve two posts
//   boxes:  [{ id, x, y, w, h, label: {en, pt}, sub?: {en, pt}, tone?, glow? }]
//   arrows: [{ from, to, fromSide?, toSide?, start?: [x, y], end?: [x, y], via?: [[x, y]], tone?, label?: {en, pt},
//             at?: [x, y], anchor?, dashed? }]   (`start` / `end` a point instead of a box, such as a group's edge)
//   groups: [{ x, y, w, h, label?: {en, pt}, labelAt?, tone? }]  (dashed frames, drawn first; label at the top-left,
//                                                                or the bottom-left with labelAt: "bottom")
//   notes:  [{ x, y, text: {en, pt}, tone?, anchor?, width? }]   (free text, wrapped at `width` units)
//   motion: { order: [box ids], seconds }                        (the dot's path and one pass's length)
// tone: "mint", "lilac", "amber" (the one thing to notice) or "plain".

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import rough from "roughjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SPEC_ROOTS = [
  { specs: path.join(ROOT, "tools", "figures"), out: (base) => (existsSync(path.join(ROOT, "src", "content", "rounds", base)) ? path.join(ROOT, "src", "content", "rounds", base) : path.join(ROOT, "src", "content", "figures", base)) },
  { specs: path.join(ROOT, "tests", "fixtures", "figure-specs"), out: (base) => path.join(ROOT, "tests", "fixtures", "figures", base) },
];
export const LANGS = ["en", "pt"];

export const WIDTH = 400;           // DIAGRAM_MAX_WIDTH (src/lib/figures.mjs)
const FONT = 14;                     // DIAGRAM_MIN_FONT: every label at the smallest size the build accepts
const ADVANCE = 0.6 * FONT;          // JetBrains Mono's fixed advance
const LINE = 18;                     // line height of a label
const BASELINE = 13;                 // the first baseline below a line's top
const PAD = 8;                       // a box's inner margin
const RADIUS = 6;
const HEAD = 9;                      // an arrowhead's side
const HEAD_ANGLE = Math.PI / 6.5;
const STROKE = 1.4;
const ROUGH = { roughness: 1.1, bowing: 0.8, strokeWidth: STROKE };
const DECIMALS = 1;
const DIM = 0.3;                     // a box's opacity before the dot reaches it

/** A 31-bit FNV-1a hash of a text, never 0 (rough.js draws at random for seed 0). */
function hash(text) {
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return (h & 0x7fffffff) || 1;
}

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n) => String(Math.round(n * 10) / 10);

/** A label's lines within `chars` characters each, split at spaces (and at "\n"); refuses a word that can't fit. */
export function wrap(text, chars, where) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/ +/).filter(Boolean)) {
      if ([...word].length > chars) throw new Error(`${where}: "${word}" is wider than its box (${chars} characters)`);
      const next = line ? `${line} ${word}` : word;
      if ([...next].length > chars) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/** Draws one spec for one post and language: the SVG text. */
export function drawFigure(spec, { base, name, lang }) {
  const id = (s) => `${base}-${name}-${s}`;
  const where = `${name} (${lang})`;
  const gen = rough.generator();
  const seed0 = hash(name);
  let n = 0;
  const seed = () => ((seed0 + 7919 * ++n) % 0x7fffffff) || 1;
  const pathOf = (drawable) => drawable.sets.map((set) => gen.opsToPath(set, DECIMALS)).join(" ");
  const height = spec.height;
  const out = [];
  const animations = [];
  const boxes = new Map(spec.boxes.map((b) => [b.id, b]));

  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" class="dg">`);
  out.push(`<defs><linearGradient id="${id("bg")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="dg-bg0"/><stop offset="1" class="dg-bg1"/></linearGradient>`
    + `<filter id="${id("glow")}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter></defs>`);
  out.push(`<rect class="dg-panel" width="${WIDTH}" height="${height}" rx="12" fill="url(#${id("bg")})"/>`);

  const text = (x, y, lines, cls, anchor = "middle") => lines.map((line, i) =>
    `<text class="${cls}" x="${num(x)}" y="${num(y + i * LINE)}" font-size="${FONT}" text-anchor="${anchor}">${escape(line)}</text>`).join("");

  for (const g of spec.groups ?? []) {
    const d = pathOf(gen.rectangle(g.x, g.y, g.w, g.h, { ...ROUGH, seed: seed(), roughness: 0.6 }));
    const labelY = g.labelAt === "bottom" ? g.y + g.h - PAD - LINE + BASELINE : g.y + PAD + BASELINE;
    const label = g.label ? text(g.x + PAD, labelY, wrap(g.label[lang], Math.floor((g.w - 2 * PAD) / ADVANCE), `${where}: a group`), "dg-s", "start") : "";
    out.push(`<g class="dg-group dg-${g.tone ?? "plain"}"><path class="dg-line" d="${d}" fill="none" stroke-width="1" stroke-dasharray="5 5"/>${label}</g>`);
  }

  // arrows under the boxes, so a head never covers a label
  const side = (b, s) => ({ t: [b.x + b.w / 2, b.y], b: [b.x + b.w / 2, b.y + b.h], l: [b.x, b.y + b.h / 2], r: [b.x + b.w, b.y + b.h / 2] })[s];
  const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  const arrowIds = [];
  (spec.arrows ?? []).forEach((a, i) => {
    // an end is a box (`from`, `to`, with an optional side) or a point (`start`, `end`), such as a group's edge
    const point = (p) => ({ x: p[0], y: p[1], w: 0, h: 0 });
    const from = a.start ? point(a.start) : boxes.get(a.from), to = a.end ? point(a.end) : boxes.get(a.to);
    if (!from || !to) throw new Error(`${where}: arrow ${i + 1} names a box that doesn't exist`);
    const [fx, fy] = center(from), [tx, ty] = center(to);
    const vertical = Math.abs(ty - fy) >= Math.abs(tx - fx);
    const start = a.start ?? side(from, a.fromSide ?? (vertical ? (ty > fy ? "b" : "t") : (tx > fx ? "r" : "l")));
    const end = a.end ?? side(to, a.toSide ?? (vertical ? (ty > fy ? "t" : "b") : (tx > fx ? "l" : "r")));
    const points = [start, ...(a.via ?? []), end];
    const opts = { ...ROUGH, seed: seed(), disableMultiStroke: true };
    const body = points.length > 2 ? gen.curve(points, opts) : gen.line(...start, ...end, opts);
    const [px, py] = points[points.length - 2];
    const angle = Math.atan2(end[1] - py, end[0] - px);
    const wing = (sign) => [end[0] - HEAD * Math.cos(angle + sign * HEAD_ANGLE), end[1] - HEAD * Math.sin(angle + sign * HEAD_ANGLE)];
    const head = gen.linearPath([wing(1), end, wing(-1)], { ...opts, seed: seed(), roughness: 0.4 });
    const dash = a.dashed ? ` stroke-dasharray="5 4"` : "";
    const label = a.label ? text(...(a.at ?? [(start[0] + end[0]) / 2 + 6, (start[1] + end[1]) / 2 + 5]), [a.label[lang]], "dg-s", a.at ? (a.anchor ?? "start") : "start") : "";
    const arrowId = id(`a${i + 1}`);
    arrowIds.push({ id: arrowId, to: a.to, from: a.from });
    out.push(`<g class="dg-arrow dg-${a.tone ?? "lilac"}"${spec.motion ? ` id="${arrowId}"` : ""}><path class="dg-line" d="${pathOf(body)}" fill="none" stroke-width="${STROKE}"${dash}/>`
      + `<path class="dg-line" d="${pathOf(head)}" fill="none" stroke-width="${STROKE}"/>${label}</g>`);
  });

  for (const b of spec.boxes) {
    const chars = Math.floor((b.w - 2 * PAD) / ADVANCE);
    const title = wrap(b.label[lang], chars, `${where}: box ${b.id}`);
    const sub = b.sub ? wrap(b.sub[lang], chars, `${where}: box ${b.id}`) : [];
    const lines = title.length + sub.length;
    if (lines * LINE > b.h - PAD) throw new Error(`${where}: box ${b.id}'s ${lines} lines don't fit its height (${b.h})`);
    const top = b.y + (b.h - lines * LINE) / 2 + BASELINE;
    const stroke = pathOf(gen.rectangle(b.x, b.y, b.w, b.h, { ...ROUGH, seed: seed() }));
    const tone = b.tone ?? "plain";
    const glow = b.glow ? `<path class="dg-glow" d="${stroke}" fill="none" stroke-width="4" filter="url(#${id("glow")})"/>` : "";
    out.push(`<g class="dg-node dg-${tone}"${spec.motion ? ` id="${id(b.id)}"` : ""}>${glow}`
      + `<rect class="dg-fill" x="${num(b.x)}" y="${num(b.y)}" width="${num(b.w)}" height="${num(b.h)}" rx="${RADIUS}"/>`
      + `<path class="dg-line" d="${stroke}" fill="none" stroke-width="${STROKE}"/>`
      + text(b.x + b.w / 2, top, title, "dg-t") + text(b.x + b.w / 2, top + title.length * LINE, sub, "dg-s") + `</g>`);
  }

  for (const note of spec.notes ?? []) {
    const lines = note.width ? wrap(note.text[lang], Math.floor(note.width / ADVANCE), `${where}: a note`) : [note.text[lang]];
    const anchor = note.anchor ?? "start";
    const widest = Math.max(...lines.map((l) => [...l].length)) * ADVANCE;
    const left = anchor === "start" ? note.x : anchor === "end" ? note.x - widest : note.x - widest / 2;
    if (left < 0 || left + widest > WIDTH) throw new Error(`${where}: the note "${note.text[lang]}" runs past the figure's edge`);
    out.push(`<g class="dg-note dg-${note.tone ?? "plain"}">${text(note.x, note.y, lines, "dg-s", anchor)}</g>`);
  }

  if (spec.motion) {
    // the dot travels the boxes' centres at one speed; each box (and the arrow into it) lights when the dot reaches
    // it. Every animation begins "indefinite": nothing moves until the page's script starts them, all at once (a
    // syncbase begin such as "<id>.begin" can't be used: Chromium reads the first "-" of an id as an offset, and every
    // id carries the <base>-<name>- prefix). Each holds its last value (fill="freeze"): the whole diagram lit, the dot
    // gone, as the still.
    const order = spec.motion.order.map((b) => boxes.get(b));
    const points = order.map(center);
    const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    const total = lengths.reduce((s, l) => s + l, 0);
    let run = 0;
    const at = [0, ...lengths.map((l) => (run += l) / total)];
    const dur = `${spec.motion.seconds}s`;
    const runId = id("run"), dotId = id("dot");
    out.push(`<circle id="${dotId}" class="dg-dot" cx="0" cy="0" r="5" opacity="0"/>`);
    animations.push(`<animateMotion id="${runId}" href="#${dotId}" begin="indefinite" dur="${dur}" fill="freeze" path="M${points.map((p) => p.map(num).join(" ")).join(" L")}"/>`);
    animations.push(`<animate href="#${dotId}" attributeName="opacity" values="1;0" keyTimes="0;0.98" calcMode="discrete" begin="indefinite" dur="${dur}" fill="freeze"/>`);
    order.forEach((b, i) => {
      if (i === 0) return;
      const key = Math.round(at[i] * 1000) / 1000;
      const light = (target) => `<animate href="#${target}" attributeName="opacity" values="${DIM};1" keyTimes="0;${key}" calcMode="discrete" begin="indefinite" dur="${dur}" fill="freeze"/>`;
      animations.push(light(id(b.id)));
      for (const a of arrowIds.filter((a) => a.to === b.id)) animations.push(light(a.id));
    });
  }
  out.push(...animations);
  out.push("</svg>");
  return `${out.join("\n")}\n`;
}

/** Every figure to draw: [{ spec, specPath, base, name, outDir }], one per spec and post. */
export async function figureTargets() {
  const targets = [];
  for (const root of SPEC_ROOTS) {
    if (!existsSync(root.specs)) continue;
    for (const folder of readdirSync(root.specs).sort()) {
      for (const file of readdirSync(path.join(root.specs, folder)).filter((f) => f.endsWith(".mjs")).sort()) {
        const specPath = path.join(root.specs, folder, file);
        const spec = (await import(pathToFileURL(specPath).href)).default;
        const name = file.replace(/\.mjs$/, "");
        for (const base of spec.posts ?? [folder]) targets.push({ spec, specPath, base, name, outDir: root.out(base) });
      }
    }
  }
  return targets;
}

/** The file a target's figure is written to in a language. */
export const figureFile = ({ outDir, name }, lang) => path.join(outDir, `${name}-${lang}.svg`);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2);
  for (const target of await figureTargets()) {
    if (only.length && !only.includes(target.name)) continue;
    for (const lang of LANGS) {
      const file = figureFile(target, lang);
      mkdirSync(target.outDir, { recursive: true });
      writeFileSync(file, drawFigure(target.spec, { ...target, lang }));
      console.log(path.relative(ROOT, file));
    }
  }
}
