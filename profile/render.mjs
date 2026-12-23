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
  renderCornerPixels,
  renderSampleBadge,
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

async function assembleSvg({ width, height, title, palette, borderColor, animCss, body }) {
  const usedText = extractRenderedText(body);
  const fontCss = await buildEmbeddedFontCss([usedText]);
  const stroke = borderColor || palette.border;
  const cornerCss = [
    `@keyframes cpPulse{0%,100%{opacity:.85;transform:scale(1)}30%{opacity:1;transform:scale(1.18)}60%{opacity:.85;transform:scale(1)}}`,
    `.cp0,.cp1,.cp2{animation:cpPulse 4.4s ease-in-out infinite;}`,
    `.cp1{animation-delay:.35s}.cp2{animation-delay:.7s}`
  ].join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(title)}">`,
    `<title>${escapeXml(title)}</title>`,
    `<style>`,
    fontCss,
    `text{font-family:'JBMono',monospace;}`,
    `.sq{transform-box:fill-box;transform-origin:center;}`,
    `@media (prefers-reduced-motion: no-preference){`,
    cornerCss,
    animCss,
    `}`,
    `@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important;}}`,
    `</style>`,
    `<rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="8" fill="${palette.card}" stroke="${stroke}" stroke-width="1.5"/>`,
    body,
    `</svg>\n`
  ].join("");
}

function seededCellNoise(row, col) {
  const h = Math.imul(row * 73 + col * 199 + 37, 2654435761) >>> 0;
  const v = (h % 1000) / 1000;
  if (v < 0.68) return 0;
  if (v < 0.88) return 1;
  return 2;
}

async function renderHeaderCard(config, avatarCells, themeName, palette) {
  const width = 1280;
  const height = 420;
  const sqSize = 6.5;
  const sqStep = 8;
  const avatarX = 44;
  const avatarY = 51;

  const parts = [
    `<rect x="${avatarX - 10}" y="${avatarY - 10}" width="338.5" height="338.5" rx="6" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  // 40x40 rounded-square avatar grid: stays permanently visible while a continuous diagonal shimmer wave passes across it
  for (const cell of avatarCells) {
    const shadeIdx = themeName === "dark" ? cell.darkShade : cell.lightShade;
    const fill = cell.isBg ? palette.squares[0] : palette.avatarShades[shadeIdx];
    const band = Math.min(26, Math.floor((cell.x + cell.y) / 3));
    const x = (avatarX + cell.x * sqStep).toFixed(1).replace(/\.0$/, "");
    const y = (avatarY + cell.y * sqStep).toFixed(1).replace(/\.0$/, "");
    const cls = cell.isBg ? `av-bg a${band}` : `sq av-fg a${band}`;
    parts.push(`<rect class="${cls}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="1.6" fill="${fill}"/>`);
  }

  // Right 49x11 contribution banner grid: name stays lit continuously while a luminous wave sweeps left-to-right
  const cols = 49;
  const rows = 11;
  const bSize = 14;
  const bStep = 17;
  const bannerX = 406;
  const bannerY = 50;
  const { mask } = buildNameGrid(config.shortName || config.username, cols, rows);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = bannerX + c * bStep;
      const y = bannerY + r * bStep;
      const isName = mask[r][c];
      if (isName) {
        parts.push(
          `<rect class="sq nm c${c}" x="${x}" y="${y}" width="${bSize}" height="${bSize}" rx="3" fill="${palette.squares[4]}"/>`
        );
      } else {
        const rnd = seededCellNoise(r, c);
        const cls = rnd > 0 ? `sq bg${rnd} c${c}` : "";
        parts.push(
          `<rect${cls ? ` class="${cls}"` : ""} x="${x}" y="${y}" width="${bSize}" height="${bSize}" rx="3" fill="${palette.squares[0]}"/>`
        );
      }
    }
  }

  const roleLines = wrapLines(config.role, 74, 2);
  roleLines.forEach((line, idx) => {
    parts.push(
      `<text x="${bannerX}" y="${280 + idx * 26}" font-size="16" font-weight="400" fill="${palette.text}">${escapeXml(line)}</text>`
    );
  });

  const locY = 280 + roleLines.length * 26 + 22;
  if (config.location) {
    parts.push(
      `<g>`,
      `<g class="sq pin">`,
      `<rect x="${bannerX}" y="${locY - 12}" width="4" height="4" rx="0.8" fill="${palette.accent}"/>`,
      `<rect x="${bannerX + 5}" y="${locY - 12}" width="4" height="4" rx="0.8" fill="${palette.accent}"/>`,
      `<rect x="${bannerX + 10}" y="${locY - 12}" width="4" height="4" rx="0.8" fill="${palette.accent}"/>`,
      `<rect x="${bannerX}" y="${locY - 7}" width="4" height="4" rx="0.8" fill="${palette.accent}"/>`,
      `<rect x="${bannerX + 10}" y="${locY - 7}" width="4" height="4" rx="0.8" fill="${palette.accent}"/>`,
      `<rect x="${bannerX + 5}" y="${locY - 2}" width="4" height="4" rx="0.8" fill="${palette.accent}"/>`,
      `</g>`,
      `<text x="${bannerX + 24}" y="${locY}" font-size="14" font-weight="700" fill="${palette.accent}">${escapeXml(config.location)}</text>`,
      `<text x="${bannerX + 24 + config.location.length * 8.8 + 18}" y="${locY}" font-size="14" fill="${palette.secondaryText}">@${escapeXml(config.username)}</text>`,
      `</g>`
    );
  }

  parts.push(renderCornerPixels(1220, 22, palette));

  const sweepColor = themeName === "dark" ? "#F2FFB0" : "#7DA800";
  const animCss = [
    `@keyframes avFgWave{0%,44%,100%{transform:scale(1)}18%{transform:scale(1.14);fill:${sweepColor}}}`,
    `.av-fg{animation:avFgWave 5.6s ease-in-out infinite;}`,
    `@keyframes avBgBreath{0%,50%,100%{opacity:.78}22%{opacity:1}}`,
    `.av-bg{animation:avBgBreath 5.6s ease-in-out infinite;}`,
    buildDelayClasses("a", 27, 0.065),
    `@keyframes nmSweep{0%,46%,100%{transform:scale(1);fill:${palette.squares[4]}}20%{transform:scale(1.14);fill:${sweepColor}}}`,
    `.nm{animation:nmSweep 4.8s ease-in-out infinite;}`,
    `@keyframes bgTwinkle1{0%,55%,100%{fill:${palette.squares[0]}}26%{fill:${palette.squares[1]}}}`,
    `.bg1{animation:bgTwinkle1 6.4s ease-in-out infinite;}`,
    `@keyframes bgTwinkle2{0%,60%,100%{fill:${palette.squares[0]}}32%{fill:${palette.squares[2]};opacity:.65}}`,
    `.bg2{animation:bgTwinkle2 7.6s ease-in-out infinite;}`,
    buildDelayClasses("c", cols, 0.048),
    `@keyframes pinPulse{0%,100%{transform:scale(1);opacity:.85}50%{transform:scale(1.12);opacity:1}}`,
    `.pin{animation:pinPulse 3.2s ease-in-out infinite;}`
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
  const tileSize = 136;
  const gap = 16;
  const startY = 68;
  const width = 1280;
  const height = startY + rows * tileSize + (rows - 1) * gap + 34;

  const parts = [
    renderCornerPixels(40, 24, palette, 5, 2),
    `<text x="64" y="37" font-size="15.5" font-weight="700" fill="${palette.text}">Stack &amp; Tooling</text>`,
    `<text x="1240" y="37" text-anchor="end" font-size="12.5" fill="${palette.secondaryText}">${tools.length} tools</text>`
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
      const half = tileSize / 2;
      const iconSvg = renderIconMarkup(tool, palette.accent, 38);

      parts.push(
        `<g transform="translate(${cx},${cy})">`,
        `<g class="tile t${idx}">`,
        `<rect x="${-half}" y="${-half}" width="${tileSize}" height="${tileSize}" rx="6" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1.2"/>`,
        `<rect class="sq tdot t${idx}" x="${half - 14}" y="${-half + 8}" width="6" height="6" rx="1.4" fill="${palette.squares[idx % 2 === 0 ? 4 : 2]}"/>`,
        `<g transform="translate(-19,-35)">${iconSvg}</g>`,
        `<text x="0" y="39" text-anchor="middle" font-size="12.5" font-weight="700" fill="${palette.text}">${escapeXml(tool)}</text>`,
        `</g>`,
        `</g>`
      );
    });
  }

  // Continuous gentle wave cascade across all tiles without hiding or flipping out
  const animCss = [
    `@keyframes tileFloat{0%,38%,100%{transform:translateY(0) scale(1)}16%{transform:translateY(-4px) scale(1.028)}}`,
    `.tile{animation:tileFloat 6.2s ease-in-out infinite;}`,
    `@keyframes dotPulse{0%,38%,100%{transform:scale(1);fill:${palette.squares[2]}}16%{transform:scale(1.32);fill:${palette.accentStrong}}}`,
    `.tdot{animation:dotPulse 6.2s ease-in-out infinite;}`,
    buildDelayClasses("t", tools.length, 0.22)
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
  const height = 344;
  const items = [
    { label: "Commits", value: ghData.stats.commits || 0 },
    { label: "PRs", value: ghData.stats.prs || 0 },
    { label: "Issues", value: ghData.stats.issues || 0 },
    { label: "Stars", value: ghData.stats.stars || 0 },
    { label: "Repos", value: ghData.stats.repos || 0 }
  ];

  const maxVal = Math.max(10, ...items.map((i) => i.value));
  const maxRows = 10;
  const cellSize = 14;
  const cellStep = 17;
  const baseBottomY = 278;

  const parts = [
    renderCornerPixels(32, 24, palette, 5, 2),
    `<text x="56" y="37" font-size="15.5" font-weight="700" fill="${palette.text}">GitHub Activity</text>`,
    ghData.isSample ? renderSampleBadge(598, 36, palette) : "",
    `<line x1="36" y1="${baseBottomY + 8}" x2="594" y2="${baseBottomY + 8}" stroke="${palette.border}" stroke-width="1"/>`
  ];

  items.forEach((item, colIdx) => {
    const centerX = 95 + colIdx * 110;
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
          `<rect x="${towerLeft + bx * cellStep}" y="${rowY}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${palette.squares[0]}" opacity="0.55"/>`
        );
      }
    }

    for (let r = 0; r < filledRows; r++) {
      const rowY = baseBottomY - (r + 1) * cellStep + 3;
      const shadeIdx = r >= filledRows - 2 ? 4 : r >= Math.floor(filledRows / 2) ? 3 : 2;
      const delayIdx = Math.min(19, colIdx * 2 + r);
      for (let bx = 0; bx < 3; bx++) {
        parts.push(
          `<rect class="sq blk b${delayIdx}" x="${towerLeft + bx * cellStep}" y="${rowY}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${palette.squares[shadeIdx]}"/>`
        );
      }
    }

    const numY = baseBottomY - filledRows * cellStep - 8;
    const numIdx = Math.min(19, colIdx * 2 + filledRows);
    parts.push(
      `<text class="num b${numIdx}" x="${centerX}" y="${numY}" text-anchor="middle" font-size="14.5" font-weight="700" fill="${palette.accent}">${item.value.toLocaleString("en-US")}</text>`,
      `<text x="${centerX}" y="310" text-anchor="middle" font-size="12.5" fill="${palette.secondaryText}">${item.label}</text>`
    );
  });

  // Continuous upward pulse along the stacked blocks without ever dropping opacity to zero
  const animCss = [
    `@keyframes blkWave{0%,42%,100%{transform:scale(1);opacity:.9}18%{transform:scale(1.11);opacity:1}}`,
    `.blk{animation:blkWave 4.6s ease-in-out infinite;}`,
    `@keyframes numLift{0%,42%,100%{transform:translateY(0)}18%{transform:translateY(-3px)}}`,
    `.num{animation:numLift 4.6s ease-in-out infinite;}`,
    buildDelayClasses("b", 20, 0.11)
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
  const height = 344;
  const entries = allocateHundredSquares(ghData.languages || []);

  const squareOwners = [];
  entries.forEach((entry, langIdx) => {
    for (let k = 0; k < entry.percent; k++) {
      squareOwners.push(langIdx);
    }
  });

  const gridX = 36;
  const gridY = 74;
  const sqSize = 19;
  const sqStep = 23.4;

  const parts = [
    renderCornerPixels(32, 24, palette, 5, 2),
    `<text x="56" y="37" font-size="15.5" font-weight="700" fill="${palette.text}">Languages (1 sq = 1%)</text>`,
    ghData.isSample ? renderSampleBadge(598, 36, palette) : ""
  ];

  for (let idx = 0; idx < 100; idx++) {
    const r = Math.floor(idx / 10);
    const c = idx % 10;
    const x = (gridX + c * sqStep).toFixed(1).replace(/\.0$/, "");
    const y = (gridY + r * sqStep).toFixed(1).replace(/\.0$/, "");
    const langIdx = squareOwners[idx] ?? 0;
    const fill = palette.languagePalette[langIdx % palette.languagePalette.length];
    const diagBand = r + c;
    parts.push(
      `<rect class="sq lsq l${diagBand}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${fill}"/>`
    );
  }

  const legX = 296;
  const legStartY = 85;
  const legRowH = entries.length > 5 ? 36 : 38;

  entries.forEach((entry, idx) => {
    const y = legStartY + idx * legRowH;
    const fill = palette.languagePalette[idx % palette.languagePalette.length];
    parts.push(
      `<g>`,
      `<rect class="sq lsw lg${idx}" x="${legX}" y="${y - 12}" width="15" height="15" rx="3" fill="${fill}"/>`,
      `<text x="${legX + 26}" y="${y}" font-size="14" font-weight="700" fill="${palette.text}">${escapeXml(entry.name)}</text>`,
      `<text x="594" y="${y}" text-anchor="end" font-size="14" font-weight="700" fill="${palette.accent}">${entry.percent}%</text>`,
      `<line x1="${legX}" y1="${y + 12}" x2="594" y2="${y + 12}" stroke="${palette.border}" stroke-width="1"/>`,
      `</g>`
    );
  });

  // Continuous diagonal ripple wave across all 100 percentage squares without clearing
  const animCss = [
    `@keyframes langWave{0%,44%,100%{transform:scale(1);opacity:.9}20%{transform:scale(1.1);opacity:1}}`,
    `.lsq{animation:langWave 5.2s ease-in-out infinite;}`,
    buildDelayClasses("l", 19, 0.12),
    `@keyframes swWave{0%,45%,100%{transform:scale(1)}20%{transform:scale(1.16)}}`,
    `.lsw{animation:swWave 5.2s ease-in-out infinite;}`,
    buildDelayClasses("lg", entries.length, 0.35)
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
  const height = 296;
  const weeks = (ghData.calendar?.weeks || []).slice(-53);
  const streakInfo = computeStreaks({ weeks });

  const graphX = 42;
  const graphY = 98;
  const sqSize = 11.5;
  const sqStep = 14.4;

  const parts = [
    renderCornerPixels(40, 24, palette, 5, 2),
    `<text x="64" y="37" font-size="15.5" font-weight="700" fill="${palette.text}">Contribution Graph &amp; Longest Streak</text>`,
    ghData.isSample ? renderSampleBadge(1240, 36, palette) : ""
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
      parts.push(`<text x="${x.toFixed(1)}" y="${graphY - 12}" font-size="11" fill="${palette.secondaryText}">${monthNames[m]}</text>`);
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
        const sBand = Math.min(39, Math.floor((streakSeq / streakTotal) * 40));
        streakSeq++;
        parts.push(
          `<rect class="sq st-day s${sBand}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.3" fill="${palette.squares[4]}" stroke="${palette.accentStrong}" stroke-width="1"/>`
        );
      } else {
        const baseLvl = day.level === 0 ? 0 : Math.min(3, day.level);
        parts.push(
          `<rect class="yr-day w${Math.floor(wIdx / 2)}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.3" fill="${palette.squares[baseLvl]}"/>`
        );
      }
    }
  });

  const legY = 236;
  parts.push(`<text x="${graphX}" y="${legY}" font-size="11.5" fill="${palette.secondaryText}">Less</text>`);
  for (let i = 0; i < 5; i++) {
    parts.push(
      `<rect x="${graphX + 36 + i * 16}" y="${legY - 10}" width="11.5" height="11.5" rx="2.2" fill="${palette.squares[i]}"/>`
    );
  }
  parts.push(
    `<text x="${graphX + 122}" y="${legY}" font-size="11.5" fill="${palette.secondaryText}">More</text>`,
    `<rect class="sq st-leg" x="${graphX + 186}" y="${legY - 10}" width="11.5" height="11.5" rx="2.2" fill="${palette.squares[4]}" stroke="${palette.accentStrong}" stroke-width="1"/>`,
    `<text x="${graphX + 204}" y="${legY}" font-size="11.5" fill="${palette.text}">Longest streak (${streakInfo.longest.count} days)</text>`
  );

  const panelX = 838;
  const panelW = 402;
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
    `<rect x="${panelX}" y="68" width="${panelW}" height="192" rx="6" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1.2"/>`,
    `<line x1="${panelX}" y1="158" x2="${panelX + panelW}" y2="158" stroke="${palette.border}" stroke-width="1"/>`,
    `<line x1="${panelX + panelW / 2}" y1="158" x2="${panelX + panelW / 2}" y2="260" stroke="${palette.border}" stroke-width="1"/>`,
    `<g>`,
    `<text x="${panelX + 22}" y="96" font-size="12" fill="${palette.secondaryText}">Total Contributions</text>`,
    `<text x="${panelX + 22}" y="128" font-size="26" font-weight="700" fill="${palette.text}">${(ghData.calendar?.totalContributions || 0).toLocaleString("en-US")}</text>`,
    `<text x="${panelX + panelW - 20}" y="126" text-anchor="end" font-size="11.5" fill="${palette.secondaryText}">${escapeXml(totalSpan)}</text>`,
    `</g>`,
    `<g>`,
    `<text x="${panelX + 22}" y="184" font-size="12" fill="${palette.secondaryText}">Current Streak</text>`,
    `<text x="${panelX + 22}" y="216" font-size="22" font-weight="700" fill="${palette.text}">${streakInfo.current.count}d</text>`,
    `<text x="${panelX + 22}" y="242" font-size="11.5" fill="${palette.secondaryText}">${escapeXml(currentSpan)}</text>`,
    `</g>`,
    `<g>`,
    `<text x="${panelX + panelW / 2 + 22}" y="184" font-size="12" fill="${palette.secondaryText}">Longest Streak</text>`,
    `<text x="${panelX + panelW / 2 + 22}" y="216" font-size="22" font-weight="700" fill="${palette.accent}">${streakInfo.longest.count}d</text>`,
    `<text x="${panelX + panelW / 2 + 22}" y="242" font-size="11.5" fill="${palette.accent}">${escapeXml(longestSpan)}</text>`,
    `</g>`
  );

  const sweepColor = palette.accentStrong || palette.squares[4];
  // Continuous day-by-day light wave chasing along the longest streak while the full year graph breathes
  const animCss = [
    `@keyframes yrBreath{0%,50%,100%{opacity:.85}24%{opacity:1}}`,
    `.yr-day{animation:yrBreath 6.4s ease-in-out infinite;}`,
    buildDelayClasses("w", 27, 0.08),
    `@keyframes streakChase{0%,44%,100%{transform:scale(1);fill:${palette.squares[4]}}18%{transform:scale(1.24);fill:${sweepColor}}}`,
    `.st-day,.st-leg{animation:streakChase 4.8s ease-in-out infinite;}`,
    buildDelayClasses("s", 40, 0.055)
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
  const height = 74;
  const count = (config.projects || []).length;
  const parts = [
    renderCornerPixels(36, 29, palette, 6, 2),
    `<text x="64" y="43" font-size="16.5" font-weight="700" fill="${palette.text}">Featured Repositories</text>`
  ];

  const trackStart = 310;
  const trackEnd = 1090;
  let sqIdx = 0;
  for (let x = trackStart; x <= trackEnd; x += 16) {
    const shade = sqIdx % 7 === 0 ? palette.squares[3] : palette.squares[1];
    parts.push(`<rect class="sq tk k${sqIdx % 25}" x="${x}" y="34" width="6" height="6" rx="1.2" fill="${shade}"/>`);
    sqIdx++;
  }

  parts.push(
    `<text x="1244" y="43" text-anchor="end" font-size="13" fill="${palette.secondaryText}">0${count} repositories</text>`
  );

  // Continuous light pulse running left-to-right across the dotted square track
  const animCss = [
    `@keyframes trackPulse{0%,45%,100%{transform:scale(1);opacity:.65}18%{transform:scale(1.38);opacity:1;fill:${palette.squares[4]}}}`,
    `.tk{animation:trackPulse 4.2s ease-in-out infinite;}`,
    buildDelayClasses("k", 25, 0.09)
  ].join("");

  return assembleSvg({
    width,
    height,
    title: "Featured Repositories",
    palette,
    animCss,
    body: parts.join("")
  });
}

async function renderProjectCard(project, index, palette) {
  const width = 630;
  const height = 208;
  const [owner, repoName] = project.name.includes("/") ? project.name.split("/") : ["", project.name];
  const descLines = wrapLines(project.description, 56, 2);
  const tags = (project.tags || []).slice(0, 3);

  const parts = [
    `<g>`,
    `<rect class="sq pg0" x="32" y="29" width="6" height="6" rx="1.2" fill="${palette.accent}"/>`,
    `<rect class="sq pg1" x="40" y="29" width="6" height="6" rx="1.2" fill="${palette.squares[2]}"/>`,
    `<rect class="sq pg2" x="32" y="37" width="6" height="6" rx="1.2" fill="${palette.squares[3]}"/>`,
    `<rect class="sq pg3" x="40" y="37" width="6" height="6" rx="1.2" fill="${palette.accent}"/>`,
    `<text x="58" y="42" font-size="16.5" font-weight="700" fill="${palette.text}">`,
    owner ? `<tspan fill="${palette.secondaryText}" font-weight="400">${escapeXml(owner)}/</tspan>` : "",
    `<tspan fill="${palette.text}">${escapeXml(repoName)}</tspan>`,
    `</text>`,
    `</g>`,
    renderCornerPixels(580, 28, palette, 5, 2)
  ];

  descLines.forEach((line, idx) => {
    parts.push(
      `<text x="32" y="${84 + idx * 23}" font-size="13.5" fill="${palette.secondaryText}">${escapeXml(line)}</text>`
    );
  });

  const bottomY = 172;
  parts.push(
    `<g>`,
    `<rect class="sq ldot" x="32" y="${bottomY - 11}" width="12" height="12" rx="2.5" fill="${palette.accent}"/>`,
    `<text x="52" y="${bottomY}" font-size="13" font-weight="700" fill="${palette.text}">${escapeXml(project.language)}</text>`,
    `</g>`
  );

  let cursorRight = 598;
  for (let i = tags.length - 1; i >= 0; i--) {
    const tag = tags[i];
    const pillW = Math.round(tag.length * 7.8 + 22);
    const x = cursorRight - pillW;
    parts.push(
      `<g class="ptag pt${i}">`,
      `<rect x="${x}" y="${bottomY - 16}" width="${pillW}" height="24" rx="4" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1"/>`,
      `<text x="${x + pillW / 2}" y="${bottomY}" text-anchor="middle" font-size="11.5" fill="${palette.secondaryText}">${escapeXml(tag)}</text>`,
      `</g>`
    );
    cursorRight = x - 8;
  }

  const baseDelay = index * 0.35;
  const animCss = [
    `@keyframes pgShimmer{0%,50%,100%{transform:scale(1);opacity:.85}22%{transform:scale(1.25);opacity:1}}`,
    `.pg0,.pg1,.pg2,.pg3,.ldot{animation:pgShimmer 4.8s ease-in-out infinite;}`,
    `.pg0{animation-delay:${baseDelay.toFixed(2)}s}`,
    `.pg1{animation-delay:${(baseDelay + 0.15).toFixed(2)}s}`,
    `.pg2{animation-delay:${(baseDelay + 0.3).toFixed(2)}s}`,
    `.pg3{animation-delay:${(baseDelay + 0.45).toFixed(2)}s}`,
    `.ldot{animation-delay:${(baseDelay + 0.6).toFixed(2)}s}`,
    `@keyframes tagFloat{0%,50%,100%{transform:translateY(0)}22%{transform:translateY(-2px)}}`,
    `.ptag{animation:tagFloat 4.8s ease-in-out infinite;}`,
    `.pt0{animation-delay:${(baseDelay + 0.5).toFixed(2)}s}`,
    `.pt1{animation-delay:${(baseDelay + 0.65).toFixed(2)}s}`,
    `.pt2{animation-delay:${(baseDelay + 0.8).toFixed(2)}s}`
  ].join("");

  return assembleSvg({
    width,
    height,
    title: `${project.name}: ${project.description}`,
    palette,
    borderColor: palette.controlBorder,
    animCss,
    body: parts.join("")
  });
}

async function renderLinkCard(link, index, palette) {
  const width = 300;
  const height = 92;
  const iconSvg = renderIconMarkup(link.icon || link.label, palette.accent, 24);

  const parts = [
    `<g>`,
    `<g transform="translate(44,46)"><g class="ibadge"><rect x="-26" y="-26" width="52" height="52" rx="6" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1"/><g transform="translate(-12,-12)">${iconSvg}</g></g></g>`,
    `<text x="84" y="43" font-size="16.5" font-weight="700" fill="${palette.text}">${escapeXml(link.label)}</text>`,
    `<text x="84" y="65" font-size="12.5" fill="${palette.secondaryText}">${escapeXml(link.sublabel || "")}</text>`,
    renderCornerPixels(270, 16, palette, 5, 2),
    `</g>`
  ];

  const delay = (index * 0.35).toFixed(2);
  const animCss = [
    `@keyframes badgeBob{0%,48%,100%{transform:translateY(0) scale(1)}20%{transform:translateY(-2.5px) scale(1.05)}}`,
    `.ibadge{animation:badgeBob 4.6s ease-in-out infinite;animation-delay:${delay}s;}`
  ].join("");

  return assembleSvg({
    width,
    height,
    title: `${link.label} (${link.sublabel || link.url})`,
    palette,
    borderColor: palette.controlBorder,
    animCss,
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
    `<p align="center">\n${pictureTag("projects-heading", "Featured repositories heading", "100%")}\n</p>`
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
      cardEntries.push([`project-${i + 1}-${themeName}.svg`, await renderProjectCard(projects[i], i, palette)]);
    }

    const links = (config.links || []).slice(0, 4);
    for (let i = 0; i < links.length; i++) {
      cardEntries.push([`link-${i + 1}-${themeName}.svg`, await renderLinkCard(links[i], i, palette)]);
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
