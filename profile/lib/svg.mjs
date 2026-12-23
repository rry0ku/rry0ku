import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = path.join(__dirname, "..", "fonts");

let baseFontsPromise = null;
const subsetCache = new Map();

async function loadBaseFonts() {
  if (!baseFontsPromise) {
    baseFontsPromise = Promise.all([
      fs.readFile(path.join(FONTS_DIR, "JetBrainsMono-Regular.ttf")),
      fs.readFile(path.join(FONTS_DIR, "JetBrainsMono-Bold.ttf"))
    ]).then(([regular, bold]) => ({ regular, bold }));
  }
  return baseFontsPromise;
}

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function shortCommitHash(text) {
  return crypto.createHash("sha256").update(String(text)).digest("hex").slice(0, 7);
}

export function formatShortDate(iso) {
  if (!iso) return "N/A";
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[(m || 1) - 1]} ${d}, ${y}`;
}

export function formatMonthDay(iso) {
  if (!iso) return "N/A";
  const [, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[(m || 1) - 1]} ${d}`;
}

export function wrapLines(text, maxChars, maxLines = 2) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    const clipped = lines.slice(0, maxLines);
    const last = clipped[maxLines - 1];
    clipped[maxLines - 1] = last.length > maxChars - 3 ? `${last.slice(0, maxChars - 3).trimEnd()}...` : `${last}...`;
    return clipped;
  }
  return lines;
}

export async function buildEmbeddedFontCss(textSamples) {
  const uniqueChars = [...new Set(textSamples.join("") + " ")].sort().join("");
  const cacheKey = uniqueChars;
  if (subsetCache.has(cacheKey)) return subsetCache.get(cacheKey);

  const { regular, bold } = await loadBaseFonts();
  const [regSub, boldSub] = await Promise.all([
    subsetFont(regular, uniqueChars, { targetFormat: "woff2" }),
    subsetFont(bold, uniqueChars, { targetFormat: "woff2" })
  ]);

  const regB64 = Buffer.from(regSub).toString("base64");
  const boldB64 = Buffer.from(boldSub).toString("base64");

  const css = [
    `@font-face{font-family:'JBMono';font-style:normal;font-weight:400;font-display:block;src:url('data:font/woff2;base64,${regB64}') format('woff2');}`,
    `@font-face{font-family:'JBMono';font-style:normal;font-weight:700;font-display:block;src:url('data:font/woff2;base64,${boldB64}') format('woff2');}`
  ].join("\n");

  subsetCache.set(cacheKey, css);
  return css;
}

export function renderCornerPixels(x, y, palette, size = 6, gap = 2) {
  const step = size + gap;
  return [
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="1.4" fill="${palette.squares[4]}"/>`,
    `<rect x="${x + step}" y="${y}" width="${size}" height="${size}" rx="1.4" fill="${palette.squares[2]}"/>`,
    `<rect x="${x}" y="${y + step}" width="${size}" height="${size}" rx="1.4" fill="${palette.squares[3]}"/>`,
    `<rect x="${x + step}" y="${y + step}" width="${size}" height="${size}" rx="1.4" fill="${palette.squares[0]}"/>`
  ].join("");
}

export function renderSampleBadge(rightX, y, palette) {
  const w = 104;
  const h = 24;
  const x = rightX - w;
  return [
    `<g>`,
    `<rect x="${x}" y="${y - 16}" width="${w}" height="${h}" rx="4" fill="${palette.surface}" stroke="${palette.controlBorder}" stroke-width="1"/>`,
    `<rect x="${x + 8}" y="${y - 8}" width="7" height="7" rx="1.5" fill="${palette.accent}"/>`,
    `<text x="${x + 21}" y="${y}" font-family="'JBMono',monospace" font-size="11" font-weight="700" fill="${palette.text}">Sample data</text>`,
    `</g>`
  ].join("");
}
