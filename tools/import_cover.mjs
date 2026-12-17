// Imports the owner's generated covers (F05-T12; docs/lld.md, "Blog", "Figures"): each image in covers-inbox/ (git-
// ignored), named <base>.<png|jpg|jpeg|webp>, is cropped to 16:9 around its centre, resized down to at most
// 1920 × 1080 (never up), and written as cover.webp in the post's folder: src/content/rounds/<base>/ for a round,
// src/content/figures/<base>/ for a corpus post. Quality 90, lowered in steps of 5 until the file is at most
// MAX_BYTES, so the repository keeps one modest source per post; the build makes the sizes the page serves. A source
// whose 16:9 crop is under 1344 × 756 (the build's smallest cover) is refused. The post's figures file names the
// cover and its alt text (`cover:`), written by hand.
//
// Run with: node tools/import_cover.mjs                 (every image in covers-inbox/)
//           node tools/import_cover.mjs <file>...       (these images)

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { COVER_MIN_HEIGHT, COVER_MIN_WIDTH, COVER_RATIO_H, COVER_RATIO_W } from "../src/lib/figures.mjs";
import { postDir } from "./post_dir.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INBOX = path.join(ROOT, "covers-inbox");
const SOURCE = /^(.+)\.(png|jpe?g|webp)$/i;
export const MAX_WIDTH = 1920;
export const MAX_BYTES = 600 * 1024;
export const START_QUALITY = 90;
export const QUALITY_STEP = 5;
const MIN_QUALITY = 50;

/** The 16:9 crop around the centre of a width × height image: { left, top, width, height }. */
export function centreCrop(width, height) {
  const w = Math.min(width, Math.floor((height * COVER_RATIO_W) / COVER_RATIO_H));
  const cropW = w - (w % COVER_RATIO_W), cropH = (cropW / COVER_RATIO_W) * COVER_RATIO_H;
  return { left: Math.floor((width - cropW) / 2), top: Math.floor((height - cropH) / 2), width: cropW, height: cropH };
}

/** The cover.webp of one source image: { buffer, width, height, quality }. */
export async function coverOf(file) {
  const oriented = await sharp(file).rotate().toBuffer();   // its EXIF orientation applied, so the crop sees it upright
  const meta = await sharp(oriented).metadata();
  const crop = centreCrop(meta.width, meta.height);
  if (crop.width < COVER_MIN_WIDTH || crop.height < COVER_MIN_HEIGHT) {
    throw new Error(`${file}: its 16:9 crop is ${crop.width} × ${crop.height}, under ${COVER_MIN_WIDTH} × ${COVER_MIN_HEIGHT}`);
  }
  const width = Math.min(crop.width, MAX_WIDTH), height = (width / COVER_RATIO_W) * COVER_RATIO_H;
  // cropped and resized once, to raw pixels; each quality step only encodes them
  const { data, info } = await sharp(oriented).extract(crop).resize(width, height).raw().toBuffer({ resolveWithObject: true });
  const pixels = { raw: { width: info.width, height: info.height, channels: info.channels } };
  for (let quality = START_QUALITY; quality >= MIN_QUALITY; quality -= QUALITY_STEP) {
    const buffer = await sharp(data, pixels).webp({ quality }).toBuffer();
    if (buffer.length <= MAX_BYTES) return { buffer, width, height, quality };
  }
  throw new Error(`${file}: no quality from ${START_QUALITY} down to ${MIN_QUALITY} keeps it under ${MAX_BYTES} bytes`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.length > 2
    ? process.argv.slice(2).map((f) => path.resolve(f))
    : (existsSync(INBOX) ? readdirSync(INBOX).sort().filter((f) => SOURCE.test(f)).map((f) => path.join(INBOX, f)) : []);
  if (!files.length) console.log(`nothing to import in ${path.relative(ROOT, INBOX)}/`);
  for (const file of files) {
    const match = SOURCE.exec(path.basename(file));
    if (!match) throw new Error(`${file}: a cover is named <base>.<png|jpg|jpeg|webp>`);
    const dir = postDir(match[1]);
    const { buffer, width, height, quality } = await coverOf(file);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "cover.webp"), buffer);
    console.log(`${path.relative(ROOT, path.join(dir, "cover.webp"))}: ${width} × ${height}, quality ${quality}, ${buffer.length} bytes (name it in its figures.yaml's cover:)`);
  }
}
