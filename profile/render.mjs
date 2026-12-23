import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readAvatarGrid } from "./lib/avatar.mjs";
import { renderIconMarkup } from "./lib/icons.mjs";
import { buildNameGrid } from "./lib/pixel-font.mjs";
import { buildSampleGitHubData, computeStreaks } from "./lib/sample-data.mjs";
import {
  buildEmbeddedFontCss,
  escapeXml,
  formatMonthDay,
  formatShortDate,
  renderSampleLabel,
  wrapLines
} from "./lib/svg.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_PATH = path.join(__dirname, "data", "github.json");
const CARDS_DIR = path.join(__dirname, "cards");
const README_PATH = path.join(ROOT_DIR, "README.md");

function decodeXmlEntities(str) {
  return str
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function extractRenderedText(svgBody) {
  const chunks = [];
  const regex = /<text\b[^>]*>([\s\S]*?)<\/text>/g;
  let match;
  while ((match = regex.exec(svgBody)) !== null) {
    const plain = decodeXmlEntities(match[1].replace(/<[^>]+>/g, ""));
    chunks.push(plain);
  }
  return chunks.join("");
}

function buildDelayClasses(prefix, count, stepSeconds, baseOffset = 0) {
  const rules = [];
  for (let i = 0; i < count; i++) {
    const delay = (baseOffset + i * stepSeconds).toFixed(3).replace(/\.?0+$/, "");
    rules.push(`.${prefix}${i}{animation-delay:${delay}s}`);
  }
  return rules.join("");
}

async function assembleSvg({ width, height, title, palette, borderColor, animCss = "", body }) {
  const usedText = extractRenderedText(body);
  const fontCss = await buildEmbeddedFontCss([usedText]);
  const stroke = borderColor || palette.border;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(title)}">`,
    `<title>${escapeXml(title)}</title>`,
    `<style>`,
    fontCss,
    `text{font-family:'JBMono',monospace;}`,
    animCss ? `@media (prefers-reduced-motion: no-preference){${animCss}}` : "",
    `@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important;}}`,
    `</style>`,
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="2" fill="${palette.card}" stroke="${stroke}" stroke-width="1"/>`,
    body,
    `</svg>\n`
  ].join("");
}

function renderMatrixCornerTicks(x, y, w, h, color) {
  const len = 8;
  return [
    `<path d="M${x} ${y + len}V${y}H${x + len}" fill="none" stroke="${color}" stroke-width="1.2"/>`,
    `<path d="M${x + w - len} ${y}H${x + w}V${y + len}" fill="none" stroke="${color}" stroke-width="1.2"/>`,
    `<path d="M${x} ${y + h - len}V${y + h}H${x + len}" fill="none" stroke="${color}" stroke-width="1.2"/>`,
    `<path d="M${x + w - len} ${y + h}H${x + w}V${y + h - len}" fill="none" stroke="${color}" stroke-width="1.2"/>`
  ].join("");
}

async function renderHeaderCard(config, avatarCells, themeName, palette) {
  const width = 1280;
  const height = 376;

  // Left architectural pane with 40x40 rounded-square portrait grid and 1px vertical divider
  const sqSize = 6.2;
  const sqStep = 7.7;
  const avatarX = 35;
  const avatarY = 35;
  const dividerX = 376;

  const parts = [
    `<line x1="${dividerX}" y1="1" x2="${dividerX}" y2="${height - 1}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  for (const cell of avatarCells) {
    const shadeIdx = themeName === "dark" ? cell.darkShade : cell.lightShade;
    const fill = cell.isBg ? palette.squares[0] : palette.avatarShades[shadeIdx];
    const x = (avatarX + cell.x * sqStep).toFixed(1).replace(/\.0$/, "");
    const y = (avatarY + cell.y * sqStep).toFixed(1).replace(/\.0$/, "");
    parts.push(`<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="1" fill="${fill}"/>`);
  }

  // Right editorial pane: solid chartreuse tag + handle, framed 5x7 pixel-square name matrix, clean role below
  const rightX = 418;
  let handleX = rightX;

  if (config.location) {
    const locLabel = config.location.toUpperCase();
    const tagW = Math.round(locLabel.length * 8.6 + 20);
    parts.push(
      `<rect x="${rightX}" y="30" width="${tagW}" height="22" rx="1.5" fill="${palette.accentFill}"/>`,
      `<text x="${rightX + tagW / 2}" y="45" text-anchor="middle" font-size="11.5" font-weight="700" fill="${palette.onAccentFill}">${escapeXml(locLabel)}</text>`
    );
    handleX = rightX + tagW + 14;
  }

  parts.push(
    `<text x="${handleX}" y="45" font-size="12.5" fill="${palette.secondaryText}">@${escapeXml(config.username)}</text>`
  );

  // 47x9 square matrix framed by crisp corner ticks matching rry0ku.github.io
  const cols = 47;
  const rows = 9;
  const bSize = 13.5;
  const bStep = 16.6;
  const gridW = (cols - 1) * bStep + bSize;
  const gridH = (rows - 1) * bStep + bSize;
  const bannerX = rightX + 10;
  const bannerY = 78;
  const { mask } = buildNameGrid(config.shortName || config.username, cols, rows);
  const nameFill = themeName === "dark" ? palette.accentFill : palette.text;

  parts.push(renderMatrixCornerTicks(rightX, bannerY - 10, gridW + 20, gridH + 20, palette.controlBorder));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (bannerX + c * bStep).toFixed(1).replace(/\.0$/, "");
      const y = (bannerY + r * bStep).toFixed(1).replace(/\.0$/, "");
      if (mask[r][c]) {
        const band = Math.min(23, Math.floor(c / 2));
        parts.push(`<rect class="nm n${band}" x="${x}" y="${y}" width="${bSize}" height="${bSize}" rx="1.4" fill="${nameFill}"/>`);
      } else {
        parts.push(`<rect x="${x}" y="${y}" width="${bSize}" height="${bSize}" rx="1.4" fill="${palette.squares[0]}"/>`);
      }
    }
  }

  const roleLines = wrapLines(config.role, 72, 2);
  roleLines.forEach((line, idx) => {
    parts.push(
      `<text x="${rightX}" y="${288 + idx * 25}" font-size="15.5" fill="${palette.text}">${escapeXml(line)}</text>`
    );
  });

  // Calm single-pass illumination of the pixel name on load; zero endless clearing or bouncing
  const animCss = [
    `@keyframes nameReveal{0%{opacity:.18}100%{opacity:1}}`,
    `.nm{animation:nameReveal .55s ease-out 1 backwards;}`,
    buildDelayClasses("n", 24, 0.022)
  ].join("");

  return assembleSvg({
    width,
    height,
    title: `${config.shortName || config.username}: ${config.role} (${config.location})`,
    palette,
    animCss,
    body: parts.join("")
  });
}

async function renderStackCard(config, palette) {
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.max(1, Math.ceil(tools.length / cols));
  const tileSize = 134;
  const gap = 16;
  const headerH = 50;
  const startY = headerH + 22;
  const width = 1280;
  const height = startY + rows * tileSize + (rows - 1) * gap + 24;

  const parts = [
    `<text x="36" y="30" font-size="12" fill="${palette.secondaryText}">01</text>`,
    `<text x="64" y="30" font-size="13.5" font-weight="700" fill="${palette.text}">Stack &amp; Tooling</text>`,
    `<text x="1244" y="30" text-anchor="end" font-size="12" fill="${palette.secondaryText}">${tools.length} tools</text>`,
    `<line x1="1" y1="${headerH}" x2="${width - 1}" y2="${headerH}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  for (let r = 0; r < rows; r++) {
    const rowTools = tools.slice(r * cols, (r + 1) * cols);
    const rowWidth = rowTools.length * tileSize + Math.max(0, rowTools.length - 1) * gap;
    const rowStartX = Math.round((width - rowWidth) / 2);

    rowTools.forEach((tool, c) => {
      const idx = r * cols + c;
      const x = rowStartX + c * (tileSize + gap);
      const y = startY + r * (tileSize + gap);
      const cx = x + tileSize / 2;
      const cy = y + tileSize / 2;
      const iconSvg = renderIconMarkup(tool, palette.text, 34);

      parts.push(
        `<g class="st-tile t${Math.min(15, idx)}">`,
        `<rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="2" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1"/>`,
        `<g transform="translate(${cx - 17},${cy - 31})">${iconSvg}</g>`,
        `<text x="${cx}" y="${cy + 36}" text-anchor="middle" font-size="12" font-weight="700" fill="${palette.secondaryText}">${escapeXml(tool)}</text>`,
        `</g>`
      );
    });
  }

  const animCss = [
    `@keyframes calmFade{0%{opacity:0}100%{opacity:1}}`,
    `.st-tile{animation:calmFade .38s ease-out 1 backwards;}`,
    buildDelayClasses("t", Math.min(16, tools.length), 0.025)
  ].join("");

  return assembleSvg({
    width,
    height,
    title: `${config.username} tech stack: ${tools.join(", ")}`,
    palette,
    animCss,
    body: parts.join("")
  });
}

async function renderStatsCard(config, ghData, palette) {
  const width = 630;
  const height = 328;
  const headerH = 48;
  const items = [
    { label: "Commits", value: ghData.stats.commits || 0 },
    { label: "PRs", value: ghData.stats.prs || 0 },
    { label: "Issues", value: ghData.stats.issues || 0 },
    { label: "Stars", value: ghData.stats.stars || 0 },
    { label: "Repos", value: ghData.stats.repos || 0 }
  ];

  const maxVal = Math.max(10, ...items.map((i) => i.value));
  const maxRows = 9;
  const cellSize = 13.5;
  const cellStep = 16.5;
  const baseBottomY = 266;

  const parts = [
    `<text x="28" y="29" font-size="12" fill="${palette.secondaryText}">02</text>`,
    `<text x="54" y="29" font-size="13.5" font-weight="700" fill="${palette.text}">Activity</text>`,
    ghData.isSample ? renderSampleLabel(602, 29, palette) : "",
    `<line x1="1" y1="${headerH}" x2="${width - 1}" y2="${headerH}" stroke="${palette.border}" stroke-width="1"/>`,
    `<line x1="28" y1="${baseBottomY + 6}" x2="602" y2="${baseBottomY + 6}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  items.forEach((item, colIdx) => {
    const centerX = 91 + colIdx * 112;
    const towerLeft = centerX - (3 * cellStep - 3) / 2;
    let filledRows = 0;
    if (item.value === 1) {
      filledRows = 1;
    } else if (item.value > 1) {
      filledRows = Math.max(
        2,
        Math.min(maxRows, Math.round((Math.log10(item.value + 1) / Math.log10(maxVal + 1)) * maxRows))
      );
    }

    for (let r = 0; r < maxRows; r++) {
      const rowY = baseBottomY - (r + 1) * cellStep + 3;
      for (let bx = 0; bx < 3; bx++) {
        parts.push(
          `<rect x="${(towerLeft + bx * cellStep).toFixed(1)}" y="${rowY.toFixed(1)}" width="${cellSize}" height="${cellSize}" rx="1.2" fill="${palette.squares[0]}"/>`
        );
      }
    }

    const isPrimary = colIdx === 0;
    for (let r = 0; r < filledRows; r++) {
      const rowY = baseBottomY - (r + 1) * cellStep + 3;
      // Restraint: only the top cap row (or primary Commits tower cap) uses the chartreuse accent
      const isCap = r === filledRows - 1;
      const fill = isPrimary && r >= filledRows - 2
        ? palette.squares[4]
        : isCap
          ? palette.squares[4]
          : palette.squares[2];

      parts.push(`<g class="tw c${colIdx}">`);
      for (let bx = 0; bx < 3; bx++) {
        parts.push(
          `<rect x="${(towerLeft + bx * cellStep).toFixed(1)}" y="${rowY.toFixed(1)}" width="${cellSize}" height="${cellSize}" rx="1.2" fill="${fill}"/>`
        );
      }
      parts.push(`</g>`);
    }

    const numY = baseBottomY - filledRows * cellStep - 8;
    parts.push(
      `<text class="tw c${colIdx}" x="${centerX}" y="${numY.toFixed(1)}" text-anchor="middle" font-size="14" font-weight="700" fill="${palette.text}">${item.value.toLocaleString("en-US")}</text>`,
      `<text x="${centerX}" y="296" text-anchor="middle" font-size="12" fill="${palette.secondaryText}">${item.label}</text>`
    );
  });

  const animCss = [
    `@keyframes calmRise{0%{opacity:0}100%{opacity:1}}`,
    `.tw{animation:calmRise .45s ease-out 1 backwards;}`,
    buildDelayClasses("c", 5, 0.06)
  ].join("");

  const sampleNote = ghData.isSample ? " (Sample data)" : "";
  return assembleSvg({
    width,
    height,
    title: `GitHub stats${sampleNote}: ${items.map((i) => `${i.value} ${i.label}`).join(", ")}`,
    palette,
    animCss,
    body: parts.join("")
  });
}

function allocateHundredSquares(rawLanguages) {
  const list = rawLanguages.filter((l) => l.size > 0);
  if (!list.length) {
    return [{ name: "Code", percent: 100 }];
  }

  const top = list.slice(0, 5);
  const restSize = list.slice(5).reduce((sum, l) => sum + l.size, 0);
  if (restSize > 0) {
    top.push({ name: "Other", size: restSize });
  }

  const total = top.reduce((sum, l) => sum + l.size, 0);
  const exact = top.map((l) => ({
    name: l.name,
    raw: (l.size / total) * 100,
    percent: Math.max(1, Math.floor((l.size / total) * 100))
  }));

  let diff = 100 - exact.reduce((s, e) => s + e.percent, 0);
  const byRemainder = [...exact].sort((a, b) => (b.raw % 1) - (a.raw % 1));
  let i = 0;
  while (diff !== 0 && byRemainder.length > 0) {
    const target = byRemainder[i % byRemainder.length];
    if (diff > 0) {
      target.percent += 1;
      diff -= 1;
    } else if (target.percent > 1) {
      target.percent -= 1;
      diff += 1;
    }
    i++;
  }
  return exact;
}

async function renderLanguagesCard(config, ghData, palette) {
  const width = 630;
  const height = 328;
  const headerH = 48;
  const entries = allocateHundredSquares(ghData.languages || []);

  const squareOwners = [];
  entries.forEach((entry, langIdx) => {
    for (let k = 0; k < entry.percent; k++) {
      squareOwners.push(langIdx);
    }
  });

  const gridX = 28;
  const gridY = 72;
  const sqSize = 18.5;
  const sqStep = 22.8;

  const parts = [
    `<text x="28" y="29" font-size="12" fill="${palette.secondaryText}">03</text>`,
    `<text x="54" y="29" font-size="13.5" font-weight="700" fill="${palette.text}">Languages</text>`,
    ghData.isSample ? renderSampleLabel(602, 29, palette) : "",
    `<line x1="1" y1="${headerH}" x2="${width - 1}" y2="${headerH}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  for (let idx = 0; idx < 100; idx++) {
    const r = Math.floor(idx / 10);
    const c = idx % 10;
    const x = (gridX + c * sqStep).toFixed(1).replace(/\.0$/, "");
    const y = (gridY + r * sqStep).toFixed(1).replace(/\.0$/, "");
    const langIdx = squareOwners[idx] ?? 0;
    const fill = palette.languagePalette[langIdx % palette.languagePalette.length];
    parts.push(`<rect class="lg-sq l${r}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="1.4" fill="${fill}"/>`);
  }

  const legX = 286;
  const legStartY = 90;
  const legRowH = 40;

  entries.forEach((entry, idx) => {
    const y = legStartY + idx * legRowH;
    const fill = palette.languagePalette[idx % palette.languagePalette.length];
    parts.push(
      `<rect x="${legX}" y="${y - 11}" width="13" height="13" rx="1.2" fill="${fill}"/>`,
      `<text x="${legX + 24}" y="${y}" font-size="13.5" fill="${palette.text}">${escapeXml(entry.name)}</text>`,
      `<text x="602" y="${y}" text-anchor="end" font-size="13.5" font-weight="700" fill="${palette.text}">${entry.percent}%</text>`,
      `<line x1="${legX}" y1="${y + 14}" x2="602" y2="${y + 14}" stroke="${palette.border}" stroke-width="1"/>`
    );
  });

  const animCss = [
    `@keyframes langIn{0%{opacity:.15}100%{opacity:1}}`,
    `.lg-sq{animation:langIn .45s ease-out 1 backwards;}`,
    buildDelayClasses("l", 10, 0.03)
  ].join("");

  const sampleNote = ghData.isSample ? " (Sample data)" : "";
  return assembleSvg({
    width,
    height,
    title: `Language breakdown${sampleNote}: ${entries.map((e) => `${e.name} ${e.percent}%`).join(", ")}`,
    palette,
    animCss,
    body: parts.join("")
  });
}

async function renderStreakCard(config, ghData, palette) {
  const width = 1280;
  const height = 264;
  const headerH = 48;
  const weeks = (ghData.calendar?.weeks || []).slice(-53);
  const streakInfo = computeStreaks({ weeks });

  const graphX = 36;
  const graphY = 90;
  const sqSize = 11.4;
  const sqStep = 14.3;
  const panelX = 836;

  const parts = [
    `<text x="36" y="29" font-size="12" fill="${palette.secondaryText}">04</text>`,
    `<text x="64" y="29" font-size="13.5" font-weight="700" fill="${palette.text}">Contributions &amp; Streak</text>`,
    ghData.isSample ? renderSampleLabel(1244, 29, palette) : "",
    `<line x1="1" y1="${headerH}" x2="${width - 1}" y2="${headerH}" stroke="${palette.border}" stroke-width="1"/>`,
    `<line x1="${panelX}" y1="${headerH}" x2="${panelX}" y2="${height - 1}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let lastMonth = -1;
  let lastLabelX = -100;

  weeks.forEach((week, wIdx) => {
    const firstDay = week.days?.[0];
    if (!firstDay) return;
    const m = Number(firstDay.date.slice(5, 7)) - 1;
    const x = graphX + wIdx * sqStep;
    if (m !== lastMonth && x - lastLabelX >= 34) {
      parts.push(`<text x="${x.toFixed(1)}" y="${graphY - 11}" font-size="11" fill="${palette.secondaryText}">${monthNames[m]}</text>`);
      lastMonth = m;
      lastLabelX = x;
    }
  });

  const streakTotal = Math.max(1, streakInfo.longest.count);
  let streakSeq = 0;

  weeks.forEach((week, wIdx) => {
    for (const day of week.days || []) {
      const wd = day.weekday ?? 0;
      const x = (graphX + wIdx * sqStep).toFixed(1).replace(/\.0$/, "");
      const y = (graphY + wd * sqStep).toFixed(1).replace(/\.0$/, "");
      const inLongest = streakInfo.longest.dates.has(day.date);

      if (inLongest) {
        const sBand = Math.min(23, Math.floor((streakSeq / streakTotal) * 24));
        streakSeq++;
        parts.push(
          `<rect class="st-lit s${sBand}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="1.3" fill="${palette.squares[4]}"/>`
        );
      } else {
        const baseLvl = day.level === 0 ? 0 : Math.min(3, day.level);
        parts.push(
          `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="1.3" fill="${palette.squares[baseLvl]}"/>`
        );
      }
    }
  });

  const legY = 222;
  parts.push(`<text x="${graphX}" y="${legY}" font-size="11" fill="${palette.secondaryText}">Less</text>`);
  for (let i = 0; i < 4; i++) {
    parts.push(`<rect x="${graphX + 36 + i * 15}" y="${legY - 9.5}" width="11" height="11" rx="1.2" fill="${palette.squares[i]}"/>`);
  }
  parts.push(
    `<text x="${graphX + 102}" y="${legY}" font-size="11" fill="${palette.secondaryText}">More</text>`,
    `<rect x="${graphX + 158}" y="${legY - 9.5}" width="11" height="11" rx="1.2" fill="${palette.squares[4]}"/>`,
    `<text x="${graphX + 176}" y="${legY}" font-size="11" fill="${palette.text}">Longest streak (${streakInfo.longest.count} days)</text>`
  );

  // Structural hairline-divided metrics on the right without nested card boxes
  const midY = 152;
  const splitX = panelX + (width - panelX) / 2;
  const totalSpan =
    streakInfo.firstDate && streakInfo.lastDate
      ? `${formatShortDate(streakInfo.firstDate)} - ${formatShortDate(streakInfo.lastDate)}`
      : "Past 12 months";
  const currentSpan =
    streakInfo.current.count > 0
      ? `${formatMonthDay(streakInfo.current.startDate)} - ${formatMonthDay(streakInfo.current.endDate)}`
      : "No active run";
  const longestSpan =
    streakInfo.longest.count > 0
      ? `${formatMonthDay(streakInfo.longest.startDate)} - ${formatMonthDay(streakInfo.longest.endDate)}`
      : "No active run";

  parts.push(
    `<line x1="${panelX}" y1="${midY}" x2="${width - 1}" y2="${midY}" stroke="${palette.border}" stroke-width="1"/>`,
    `<line x1="${splitX}" y1="${midY}" x2="${splitX}" y2="${height - 1}" stroke="${palette.border}" stroke-width="1"/>`,
    `<text x="${panelX + 26}" y="80" font-size="11.5" fill="${palette.secondaryText}">Total contributions</text>`,
    `<text x="${panelX + 26}" y="118" font-size="28" font-weight="700" fill="${palette.text}">${(ghData.calendar?.totalContributions || 0).toLocaleString("en-US")}</text>`,
    `<text x="${width - 26}" y="118" text-anchor="end" font-size="11" fill="${palette.secondaryText}">${escapeXml(totalSpan)}</text>`,
    `<text x="${panelX + 26}" y="182" font-size="11.5" fill="${palette.secondaryText}">Current streak</text>`,
    `<text x="${panelX + 26}" y="216" font-size="23" font-weight="700" fill="${palette.text}">${streakInfo.current.count}d</text>`,
    `<text x="${panelX + 26}" y="240" font-size="11" fill="${palette.secondaryText}">${escapeXml(currentSpan)}</text>`,
    `<text x="${splitX + 26}" y="182" font-size="11.5" fill="${palette.secondaryText}">Longest streak</text>`,
    `<text x="${splitX + 26}" y="216" font-size="23" font-weight="700" fill="${palette.accent}">${streakInfo.longest.count}d</text>`,
    `<text x="${splitX + 26}" y="240" font-size="11" fill="${palette.accent}">${escapeXml(longestSpan)}</text>`
  );

  // Single calm day-by-day illumination of the longest streak on load
  const animCss = [
    `@keyframes streakSettle{0%{fill:${palette.squares[2]};opacity:.5}100%{fill:${palette.squares[4]};opacity:1}}`,
    `.st-lit{animation:streakSettle .5s ease-out 1 backwards;}`,
    buildDelayClasses("s", 24, 0.025, 0.1)
  ].join("");

  const sampleNote = ghData.isSample ? " (Sample data)" : "";
  return assembleSvg({
    width,
    height,
    title: `Contribution streak${sampleNote}: ${ghData.calendar?.totalContributions || 0} total, ${streakInfo.longest.count} day longest streak`,
    palette,
    animCss,
    body: parts.join("")
  });
}

async function renderProjectsHeadingCard(config, palette) {
  const width = 1280;
  const height = 52;
  const count = (config.projects || []).length;
  const parts = [
    `<text x="36" y="31" font-size="12" fill="${palette.secondaryText}">05</text>`,
    `<text x="64" y="31" font-size="13.5" font-weight="700" fill="${palette.text}">Selected Repositories</text>`,
    `<line x1="266" y1="26" x2="1196" y2="26" stroke="${palette.border}" stroke-width="1"/>`,
    `<text x="1244" y="31" text-anchor="end" font-size="12" fill="${palette.secondaryText}">0${count}</text>`
  ];

  return assembleSvg({
    width,
    height,
    title: "Selected Repositories",
    palette,
    body: parts.join("")
  });
}

async function renderProjectCard(project, palette) {
  const width = 630;
  const height = 188;
  const [owner, repoName] = project.name.includes("/") ? project.name.split("/") : ["", project.name];
  const descLines = wrapLines(project.description, 56, 2);
  const tags = (project.tags || []).slice(0, 3).join(" / ");

  const parts = [
    `<text x="28" y="40" font-size="16" font-weight="700" fill="${palette.text}">`,
    owner ? `<tspan fill="${palette.secondaryText}" font-weight="400">${escapeXml(owner)}/</tspan>` : "",
    `<tspan fill="${palette.text}">${escapeXml(repoName)}</tspan>`,
    `</text>`
  ];

  descLines.forEach((line, idx) => {
    parts.push(
      `<text x="28" y="${76 + idx * 22}" font-size="13" fill="${palette.secondaryText}">${escapeXml(line)}</text>`
    );
  });

  parts.push(
    `<line x1="1" y1="138" x2="${width - 1}" y2="138" stroke="${palette.border}" stroke-width="1"/>`,
    `<rect x="28" y="157" width="9" height="9" rx="1" fill="${palette.squares[4]}"/>`,
    `<text x="45" y="166" font-size="12.5" font-weight="700" fill="${palette.text}">${escapeXml(project.language)}</text>`,
    `<text x="602" y="166" text-anchor="end" font-size="12" fill="${palette.secondaryText}">${escapeXml(tags)}</text>`
  );

  return assembleSvg({
    width,
    height,
    title: `${project.name}: ${project.description}`,
    palette,
    borderColor: palette.controlBorder,
    body: parts.join("")
  });
}

async function renderLinkCard(link, palette) {
  const width = 300;
  const height = 78;
  const iconSvg = renderIconMarkup(link.icon || link.label, palette.text, 22);

  const parts = [
    `<g transform="translate(22,28)">${iconSvg}</g>`,
    `<line x1="62" y1="16" x2="62" y2="62" stroke="${palette.border}" stroke-width="1"/>`,
    `<text x="78" y="36" font-size="15" font-weight="700" fill="${palette.text}">${escapeXml(link.label)}</text>`,
    `<text x="78" y="56" font-size="11.5" fill="${palette.secondaryText}">${escapeXml(link.sublabel || "")}</text>`
  ];

  return assembleSvg({
    width,
    height,
    title: `${link.label} (${link.sublabel || link.url})`,
    palette,
    borderColor: palette.controlBorder,
    body: parts.join("")
  });
}

function pictureTag(baseName, altText, widthAttr) {
  return [
    `<picture>`,
    `  <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${baseName}-dark.svg">`,
    `  <source media="(prefers-color-scheme: light)" srcset="./profile/cards/${baseName}-light.svg">`,
    `  <img alt="${escapeXml(altText)}" src="./profile/cards/${baseName}-light.svg" width="${widthAttr}">`,
    `</picture>`
  ].join("\n");
}

function buildReadme(config, ghData) {
  const sampleSuffix = ghData.isSample ? " (sample data)" : "";
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const sections = [
    `<p align="center">\n${pictureTag("header", `${config.shortName || config.username}: ${config.role} (${config.location})`, "100%")}\n</p>`,
    `<p align="center">\n${pictureTag("stack", `${config.username} tech stack: ${(config.stack || []).join(", ")}`, "100%")}\n</p>`,
    [
      `<p align="center">`,
      pictureTag("stats", `${config.username} GitHub statistics${sampleSuffix}`, "49%"),
      pictureTag("languages", `${config.username} top programming languages${sampleSuffix}`, "49%"),
      `</p>`
    ].join("\n"),
    `<p align="center">\n${pictureTag("streak", `${config.username} contribution calendar and longest streak${sampleSuffix}`, "100%")}\n</p>`,
    `<p align="center">\n${pictureTag("projects-heading", "Selected repositories heading", "100%")}\n</p>`
  ];

  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((proj, offset) => {
      const num = i + offset + 1;
      const pic = pictureTag(`project-${num}`, `${proj.name}: ${proj.description} (${proj.language})`, "49%");
      return `<a href="${escapeXml(proj.url)}">\n${pic}\n</a>`;
    });
    sections.push(`<p align="center">\n${pair.join("\n")}\n</p>`);
  }

  if (links.length) {
    const linkAnchors = links.map((link, idx) => {
      const pic = pictureTag(`link-${idx + 1}`, `${link.label}: ${link.sublabel || link.url}`, "23%");
      return `<a href="${escapeXml(link.url)}">\n${pic}\n</a>`;
    });
    sections.push(`<p align="center">\n${linkAnchors.join("&nbsp;\n")}\n</p>`);
  }

  return `${sections.join("\n\n")}\n`;
}

async function loadGitHubData(username) {
  try {
    const raw = await fs.readFile(DATA_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: Boolean(parsed.isSample) };
  } catch {
    return buildSampleGitHubData(username);
  }
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const ghData = await loadGitHubData(config.username);
  const avatarPath = path.resolve(ROOT_DIR, config.avatar || "profile/avatar.png");
  const avatarCells = await readAvatarGrid(avatarPath, 40);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const written = [];
  for (const themeName of ["light", "dark"]) {
    const palette = config.colors[themeName];

    const cardEntries = [
      [`header-${themeName}.svg`, await renderHeaderCard(config, avatarCells, themeName, palette)],
      [`stack-${themeName}.svg`, await renderStackCard(config, palette)],
      [`stats-${themeName}.svg`, await renderStatsCard(config, ghData, palette)],
      [`languages-${themeName}.svg`, await renderLanguagesCard(config, ghData, palette)],
      [`streak-${themeName}.svg`, await renderStreakCard(config, ghData, palette)],
      [`projects-heading-${themeName}.svg`, await renderProjectsHeadingCard(config, palette)]
    ];

    const projects = (config.projects || []).slice(0, 4);
    for (let i = 0; i < projects.length; i++) {
      cardEntries.push([`project-${i + 1}-${themeName}.svg`, await renderProjectCard(projects[i], palette)]);
    }

    const links = (config.links || []).slice(0, 4);
    for (let i = 0; i < links.length; i++) {
      cardEntries.push([`link-${i + 1}-${themeName}.svg`, await renderLinkCard(links[i], palette)]);
    }

    for (const [filename, content] of cardEntries) {
      await fs.writeFile(path.join(CARDS_DIR, filename), content, "utf8");
      written.push(filename);
    }
  }

  const readme = buildReadme(config, ghData);
  await fs.writeFile(README_PATH, readme, "utf8");
  console.log(`Rendered ${written.length} SVG cards into profile/cards/ and wrote README.md (${ghData.isSample ? "sample data" : "live GitHub data"}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
