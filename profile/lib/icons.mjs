import * as simpleIcons from "simple-icons";

const SLUG_OVERRIDES = {
  "arch linux": "siArchlinux",
  archlinux: "siArchlinux",
  "gnu bash": "siGnubash",
  bash: "siGnubash",
  shell: "siGnubash",
  sh: "siGnubash",
  "c++": "siCplusplus",
  "c#": "siSharp",
  golang: "siGo",
  neovim: "siNeovim",
  nvim: "siNeovim",
  ffmpeg: "siFfmpeg",
  wireshark: "siWireshark",
  hyprland: "siHyprland",
  wayland: "siWayland",
  typescript: "siTypescript",
  javascript: "siJavascript",
  discord: "siDiscord",
  github: "siGithub",
  instagram: "siInstagram"
};

function toExportKey(name) {
  const lower = String(name || "").trim().toLowerCase();
  if (SLUG_OVERRIDES[lower]) return SLUG_OVERRIDES[lower];
  const cleaned = lower
    .replace(/\+/g, "plus")
    .replace(/\./g, "dot")
    .replace(/[^a-z0-9]/g, "");
  if (!cleaned) return null;
  return `si${cleaned[0].toUpperCase()}${cleaned.slice(1)}`;
}

// Crisp 24x24 vector line icons used when a tool or link is not in simple-icons.
const LINE_ICONS = {
  nmap: `<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3.4"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M12 3v2.5M12 18.5V21M3.5 7.5l2 1.2M18.5 15.3l2 1.2M20.5 7.5l-2 1.2M5.5 15.3l-2 1.2"/></g>`,
  globe: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 4 9 14 14 0 0 1-4 9 14 14 0 0 1-4-9 14 14 0 0 1 4-9z"/></g>`,
  waveform: `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4"/></g>`,
  mail: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></g>`,
  email: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></g>`,
  linkedin: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 11v5M8 8v.01M12 16v-3a2 2 0 0 1 4 0v3M12 11v5"/></g>`,
  default: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></g>`
};

export function renderIconMarkup(nameOrKey, color, size = 24) {
  const raw = String(nameOrKey || "").trim();
  const lower = raw.toLowerCase();

  if (LINE_ICONS[lower]) {
    const scale = (size / 24).toFixed(4);
    return `<g transform="scale(${scale})" style="color:${color}">${LINE_ICONS[lower]}</g>`;
  }

  const exportKey = toExportKey(raw);
  const icon = exportKey ? simpleIcons[exportKey] : null;
  if (icon?.path) {
    const scale = (size / 24).toFixed(4);
    return `<g transform="scale(${scale})"><path d="${icon.path}" fill="${color}"/></g>`;
  }

  const scale = (size / 24).toFixed(4);
  return `<g transform="scale(${scale})" style="color:${color}">${LINE_ICONS.default}</g>`;
}
