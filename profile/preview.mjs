import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CARDS_DIR = path.join(__dirname, "cards");
const CONFIG_PATH = path.join(__dirname, "config.json");
const RENDER_PATH = path.join(__dirname, "render.mjs");
const PORT = Number(process.env.PORT || 4173);

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function listRenderedCards() {
  try {
    const files = await fs.readdir(CARDS_DIR);
    return new Set(files.filter((f) => f.endsWith(".svg")));
  } catch {
    return new Set();
  }
}

function renderCardStack(theme, config, isFirstPane) {
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);
  const lazy = isFirstPane ? "" : ' loading="lazy"';
  const heroAttr = isFirstPane ? ' fetchpriority="high"' : ' loading="lazy"';

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((proj, offset) => {
      const idx = i + offset + 1;
      return `<a class="card-link half" href="${escapeHtml(proj.url)}" target="_blank" rel="noopener noreferrer"><img class="svg-card" data-base="/profile/cards/project-${idx}-${theme}.svg" src="/profile/cards/project-${idx}-${theme}.svg" alt="${escapeHtml(`${proj.name}: ${proj.description} (${proj.language})`)}" width="630" height="188"${lazy}></a>`;
    });
    projectRows.push(`<div class="readme-row pair-row">${pair.join("")}</div>`);
  }

  const linkItems = links
    .map(
      (link, i) =>
        `<a class="card-link quarter" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer"><img class="svg-card" data-base="/profile/cards/link-${i + 1}-${theme}.svg" src="/profile/cards/link-${i + 1}-${theme}.svg" alt="${escapeHtml(`${link.label}: ${link.sublabel || link.url}`)}" width="300" height="78"${lazy}></a>`
    )
    .join("");

  return `
    <div class="readme-body">
      <div class="readme-row">
        <img class="svg-card full" data-base="/profile/cards/header-${theme}.svg" src="/profile/cards/header-${theme}.svg" alt="${escapeHtml(`${config.shortName || config.username}: ${config.role} (${config.location})`)}" width="1280" height="376"${heroAttr}>
      </div>
      <div class="readme-row">
        <img class="svg-card full" data-base="/profile/cards/stack-${theme}.svg" src="/profile/cards/stack-${theme}.svg" alt="${escapeHtml(`${config.username} tech stack`)}" width="1280" height="376"${lazy}>
      </div>
      <div class="readme-row pair-row">
        <img class="svg-card half" data-base="/profile/cards/stats-${theme}.svg" src="/profile/cards/stats-${theme}.svg" alt="${escapeHtml(`${config.username} GitHub statistics`)}" width="630" height="328"${lazy}>
        <img class="svg-card half" data-base="/profile/cards/languages-${theme}.svg" src="/profile/cards/languages-${theme}.svg" alt="${escapeHtml(`${config.username} programming languages`)}" width="630" height="328"${lazy}>
      </div>
      <div class="readme-row">
        <img class="svg-card full" data-base="/profile/cards/streak-${theme}.svg" src="/profile/cards/streak-${theme}.svg" alt="${escapeHtml(`${config.username} contribution calendar and longest streak`)}" width="1280" height="264"${lazy}>
      </div>
      <div class="readme-row">
        <img class="svg-card full" data-base="/profile/cards/projects-heading-${theme}.svg" src="/profile/cards/projects-heading-${theme}.svg" alt="Selected repositories heading" width="1280" height="52"${lazy}>
      </div>
      ${projectRows.join("\n")}
      <div class="readme-row links-row">
        ${linkItems}
      </div>
    </div>
  `;
}

async function buildPreviewHtml() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const cards = await listRenderedCards();
  const hasAllCards = cards.has("header-dark.svg") && cards.has("header-light.svg");

  const mainContent = hasAllCards
    ? `
      <section id="pane-dark" class="gh-frame gh-dark" aria-labelledby="heading-dark">
        <div class="gh-frame-bar">
          <h2 id="heading-dark">${escapeHtml(config.username)} / README.md (Dark, 894px)</h2>
          <span class="canvas-tag">#0D1117</span>
        </div>
        ${renderCardStack("dark", config, true)}
      </section>

      <section id="pane-light" class="gh-frame gh-light" aria-labelledby="heading-light">
        <div class="gh-frame-bar">
          <h2 id="heading-light">${escapeHtml(config.username)} / README.md (Light, 894px)</h2>
          <span class="canvas-tag">#FFFFFF</span>
        </div>
        ${renderCardStack("light", config, false)}
      </section>
    `
    : `
      <section class="state-box" aria-live="polite">
        <h2>No rendered SVG cards found</h2>
        <p>profile/cards/ has no SVG files yet. Click Re-render cards above or run <code>node profile/render.mjs</code> to build them.</p>
      </section>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(config.username)} / README.md Preview</title>
  <style>
    :root {
      --bg: #0c0c0c;
      --panel: #121212;
      --border: #63635e;
      --border-subtle: #242424;
      --text: #f5f5f3;
      --muted: #94948e;
      --accent: #c6f135;
      --on-accent: #121212;
      --error-bg: #261212;
      --error-border: #e06c6c;
      --error-text: #ffd6d6;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      line-height: 1.5;
    }

    a, button {
      cursor: pointer;
    }

    button:disabled {
      cursor: not-allowed;
      opacity: 0.6;
    }

    a:focus-visible,
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .skip-link {
      position: absolute;
      left: -9999px;
      top: 8px;
      background: var(--accent);
      color: var(--on-accent);
      padding: 10px 16px;
      border-radius: 2px;
      font-weight: 700;
      z-index: 100;
    }

    .skip-link:focus {
      left: 12px;
    }

    .topbar {
      border-bottom: 1px solid var(--border-subtle);
      background: var(--panel);
      padding: 14px 20px;
    }

    .topbar-inner {
      max-width: 960px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .index-mark {
      width: 10px;
      height: 10px;
      background: var(--accent);
      flex-shrink: 0;
    }

    h1 {
      margin: 0;
      font-size: clamp(0.95rem, 2vw, 1.1rem);
      font-weight: 700;
    }

    .subtitle {
      margin: 2px 0 0;
      font-size: 0.78rem;
      color: var(--muted);
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .btn {
      min-height: 44px;
      min-width: 44px;
      padding: 0 14px;
      border-radius: 2px;
      border: 1px solid var(--border);
      background: #161616;
      color: var(--text);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 700;
      transition: background-color 0.12s ease, border-color 0.12s ease;
    }

    .btn:hover:not(:disabled) {
      background: #202020;
      border-color: var(--text);
    }

    .btn:active:not(:disabled) {
      transform: translateY(1px);
    }

    .btn[aria-pressed="true"],
    .btn[aria-pressed="true"]:hover:not(:disabled) {
      background: var(--accent);
      color: var(--on-accent);
      border-color: var(--accent);
    }

    .btn[aria-pressed="true"]:hover:not(:disabled) {
      background: #d5f65e;
      border-color: #d5f65e;
    }

    main {
      max-width: 960px;
      margin: 0 auto;
      padding: 24px 16px 48px;
      display: flex;
      flex-direction: column;
      gap: 32px;
    }

    .status-banner {
      padding: 12px 16px;
      border-radius: 2px;
      border: 1px solid var(--border);
      background: var(--panel);
      font-size: 0.82rem;
    }

    .status-banner[hidden] {
      display: none;
    }

    .status-banner.is-error {
      background: var(--error-bg);
      border-color: var(--error-border);
      color: var(--error-text);
    }

    .gh-frame {
      width: 100%;
      max-width: 958px;
      margin: 0 auto;
      border-radius: 2px;
      overflow: hidden;
    }

    .gh-frame[hidden] {
      display: none;
    }

    .gh-dark {
      background: #0d1117;
      border: 1px solid #262c34;
      color: #e6edf3;
    }

    .gh-light {
      background: #ffffff;
      border: 1px solid #d0d7de;
      color: #1f2328;
    }

    .gh-frame-bar {
      padding: 10px 20px;
      border-bottom: 1px solid rgba(128, 128, 128, 0.22);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .gh-frame-bar h2 {
      margin: 0;
      font-size: clamp(0.8rem, 1.7vw, 0.88rem);
      font-weight: 700;
    }

    .canvas-tag {
      font-size: 0.74rem;
      padding: 1px 7px;
      border: 1px solid currentColor;
    }

    .readme-body {
      max-width: 894px;
      margin: 0 auto;
      padding: 24px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .readme-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }

    .svg-card {
      display: block;
      height: auto;
      max-width: 100%;
    }

    .svg-card.full {
      width: 100%;
    }

    .svg-card.half {
      width: 49%;
    }

    .card-link {
      display: block;
      text-decoration: none;
      border-radius: 2px;
      min-height: 44px;
    }

    .card-link.half {
      width: 49%;
    }

    .card-link.half .svg-card,
    .card-link.quarter .svg-card {
      width: 100%;
    }

    .card-link.quarter {
      width: 23.5%;
    }

    .state-box {
      padding: 28px 22px;
      border-radius: 2px;
      border: 1px solid var(--border);
      background: var(--panel);
    }

    footer {
      max-width: 960px;
      margin: 0 auto;
      padding: 16px 20px 36px;
      border-top: 1px solid var(--border-subtle);
      color: var(--muted);
      font-size: 0.78rem;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
    }

    @media (max-width: 820px) {
      .readme-body {
        padding: 18px 14px;
      }
      .card-link.quarter {
        width: 48.8%;
      }
    }

    @media (max-width: 560px) {
      .topbar {
        padding: 12px 14px;
      }
      main {
        padding: 16px 10px 32px;
        gap: 20px;
      }
      .readme-body {
        padding: 12px 10px;
      }
      .svg-card.half,
      .card-link.half,
      .card-link.quarter {
        width: 100%;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        transition: none !important;
      }
    }
  </style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to README preview</a>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <div>
          <h1>${escapeHtml(config.username)} / README.md</h1>
          <p class="subtitle">28 standalone SVGs rendered from profile/config.json</p>
        </div>
      </div>
      <nav class="controls" aria-label="Preview controls">
        <button type="button" class="btn" id="view-both" aria-pressed="true">Both</button>
        <button type="button" class="btn" id="view-dark" aria-pressed="false">Dark</button>
        <button type="button" class="btn" id="view-light" aria-pressed="false">Light</button>
        <button type="button" class="btn" id="toggle-motion" aria-pressed="false">Static mode</button>
        <button type="button" class="btn" id="btn-rerender">Re-render</button>
      </nav>
    </div>
  </header>

  <main id="main-content">
    <div id="status-banner" class="status-banner" role="status" aria-live="polite" hidden></div>
    ${mainContent}
  </main>

  <footer>
    <span>Edit <code>profile/config.json</code> and click Re-render to rebuild cards.</span>
    <span>894px GitHub README width</span>
  </footer>

  <script>
    const paneDark = document.getElementById("pane-dark");
    const paneLight = document.getElementById("pane-light");
    const viewBtns = {
      both: document.getElementById("view-both"),
      dark: document.getElementById("view-dark"),
      light: document.getElementById("view-light")
    };
    const motionBtn = document.getElementById("toggle-motion");
    const rerenderBtn = document.getElementById("btn-rerender");
    const statusBanner = document.getElementById("status-banner");

    let isStatic = false;
    let cacheRev = Date.now();

    function showStatus(msg, isError) {
      statusBanner.hidden = false;
      statusBanner.textContent = msg;
      statusBanner.classList.toggle("is-error", Boolean(isError));
    }

    function updateCardUrls() {
      const imgs = document.querySelectorAll("img.svg-card");
      imgs.forEach((img) => {
        const base = img.getAttribute("data-base");
        const params = new URLSearchParams();
        if (isStatic) params.set("static", "1");
        params.set("v", String(cacheRev));
        img.src = base + "?" + params.toString();
      });
    }

    function setView(mode) {
      Object.entries(viewBtns).forEach(([key, btn]) => {
        btn.setAttribute("aria-pressed", key === mode ? "true" : "false");
      });
      if (paneDark) paneDark.hidden = mode === "light";
      if (paneLight) paneLight.hidden = mode === "dark";
    }

    viewBtns.both.addEventListener("click", () => setView("both"));
    viewBtns.dark.addEventListener("click", () => setView("dark"));
    viewBtns.light.addEventListener("click", () => setView("light"));

    motionBtn.addEventListener("click", () => {
      isStatic = !isStatic;
      motionBtn.setAttribute("aria-pressed", isStatic ? "true" : "false");
      motionBtn.textContent = isStatic ? "Motion enabled" : "Static mode";
      cacheRev = Date.now();
      updateCardUrls();
    });

    rerenderBtn.addEventListener("click", async () => {
      rerenderBtn.disabled = true;
      showStatus("Rendering 28 SVG cards from profile/config.json...", false);
      try {
        const res = await fetch("/api/rerender", { method: "POST" });
        const payload = await res.json();
        if (!res.ok || !payload.ok) {
          throw new Error(payload.error || "Render failed. Check profile/config.json syntax.");
        }
        cacheRev = Date.now();
        updateCardUrls();
        showStatus("Re-rendered 28 light and dark SVG cards and updated README.md.", false);
      } catch (err) {
        showStatus("Render error: " + (err.message || String(err)) + " Fix profile/config.json and try again.", true);
      } finally {
        rerenderBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);

    if (req.method === "POST" && url.pathname === "/api/rerender") {
      try {
        const { stdout } = await execFileAsync(process.execPath, [RENDER_PATH], { cwd: ROOT_DIR });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, message: stdout.trim() }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: err.stderr?.trim() || err.message }));
      }
      return;
    }

    if (url.pathname.startsWith("/profile/cards/") && url.pathname.endsWith(".svg")) {
      const filename = path.basename(url.pathname);
      const filePath = path.join(CARDS_DIR, filename);
      let svg = await fs.readFile(filePath, "utf8");
      if (url.searchParams.get("static") === "1") {
        svg = svg.replace("</style>", "*{animation:none!important;transition:none!important;}</style>");
      }
      res.writeHead(200, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(svg);
      return;
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      const html = await buildPreviewHtml();
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(html);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`Server error: ${err.message}`);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Profile README preview running at http://localhost:${PORT}`);
});
