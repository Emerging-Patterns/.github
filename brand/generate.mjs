import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "projects.json"), "utf8"));
const pal = cfg.palette;

const FONTS = [
  path.join(__dirname, "fonts", "Inter-Bold.ttf"),
  path.join(__dirname, "fonts", "Inter-ExtraBold.ttf"),
  path.join(__dirname, "fonts", "JetBrainsMono-Regular.ttf"),
];

const OUT_DIR = path.resolve(__dirname, "..", "generated");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Transform normalized 0..2 emblem path tokens into pixel coordinates at (ox, oy) with grid step S
function scalePath(d, ox, oy, S) {
  const tokens = d.trim().split(/\s+/);
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    out.push(cmd);
    if (cmd === "Z" || cmd === "z") continue;
    if (cmd === "M" || cmd === "L") {
      const [x, y] = tokens[i++].split(",").map(Number);
      out.push(`${(ox + x * S).toFixed(1)},${(oy + y * S).toFixed(1)}`);
    } else if (cmd === "A") {
      const [rx, ry] = tokens[i++].split(",").map(Number);
      const rot = tokens[i++];
      const large = tokens[i++];
      const sweep = tokens[i++];
      const [x, y] = tokens[i++].split(",").map(Number);
      out.push(`${(rx * S).toFixed(1)},${(ry * S).toFixed(1)}`);
      out.push(rot, large, sweep);
      out.push(`${(ox + x * S).toFixed(1)},${(oy + y * S).toFixed(1)}`);
    }
  }
  return out.join(" ");
}

function renderEmblemGroup(emblem, ox, oy, S, strokeWidth, nodeR) {
  const paths = emblem.paths
    .map((d) => `    <path d="${scalePath(d, ox, oy, S)}"/>`)
    .join("\n");
  const nodes = emblem.nodes
    .map((n) => {
      const cx = (ox + n.x * S).toFixed(1);
      const cy = (oy + n.y * S).toFixed(1);
      const fill = pal[n.c] || pal.ink;
      return `    <circle cx="${cx}" cy="${cy}" r="${nodeR}" fill="${fill}"/>`;
    })
    .join("\n");

  return `  <g>
    <g fill="none" stroke="${pal.ink}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">
${paths}
    </g>
${nodes}
  </g>`;
}

function renderBlueprintGrid(W, H, step = 44) {
  const lines = [];
  // Center grid symmetrically so vertical & horizontal cells frame the composition cleanly
  const xStart = Math.floor((W % step) / 2);
  const yStart = Math.floor((H % step) / 2);
  for (let x = xStart; x <= W; x += step) {
    lines.push(`    <line x1="${x}" y1="0" x2="${x}" y2="${H}"/>`);
  }
  for (let y = yStart; y <= H; y += step) {
    lines.push(`    <line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`);
  }
  return `  <g stroke="${pal.grid}" stroke-width="1">
${lines.join("\n")}
  </g>`;
}

function renderRightPrimitives(W, H) {
  // Subtle far-right Swiss geometric constellation matching org-banner-dark.png
  const rx = W - 186;
  const cy = Math.round(H / 2);
  const stroke = pal.accent;
  const fill = pal.accent;
  return `  <g opacity="0.55">
    <!-- fine crosses -->
    <g stroke="${stroke}" stroke-width="1.5" stroke-linecap="round">
      <path d="M ${rx + 20},${cy - 44} v 14 M ${rx + 13},${cy - 37} h 14"/>
      <path d="M ${rx + 84},${cy - 22} v 14 M ${rx + 77},${cy - 15} h 14"/>
      <path d="M ${rx + 104},${cy - 4} v 14 M ${rx + 97},${cy + 3} h 14"/>
      <path d="M ${rx + 20},${cy + 28} v 14 M ${rx + 13},${cy + 35} h 14"/>
      <path d="M ${rx + 42},${cy + 52} v 14 M ${rx + 35},${cy + 59} h 14"/>
    </g>
    <!-- tiny dots -->
    <g fill="${fill}">
      <circle cx="${rx + 2}" cy="${cy - 18}" r="2.2"/>
      <circle cx="${rx + 48}" cy="${cy - 54}" r="1.8"/>
      <circle cx="${rx + 124}" cy="${cy + 18}" r="2.5"/>
    </g>
    <!-- quarter arcs & wedges -->
    <path d="M ${rx + 114},${cy - 68} A 14,14 0 0 1 ${rx + 128},${cy - 54} L ${rx + 114},${cy - 54} Z" fill="${fill}" opacity="0.8"/>
    <path d="M ${rx + 56},${cy - 20} A 10,10 0 0 0 ${rx + 46},${cy - 10} L ${rx + 56},${cy - 10} Z" fill="${fill}" opacity="0.7"/>
    <path d="M ${rx + 80},${cy + 16} A 12,12 0 0 1 ${rx + 68},${cy + 28}" fill="none" stroke="${stroke}" stroke-width="5" stroke-linecap="butt" opacity="0.75"/>
    <path d="M ${rx - 8},${cy + 10} A 14,14 0 0 0 ${rx + 6},${cy + 24}" fill="none" stroke="${stroke}" stroke-width="1.5"/>
    <path d="M ${rx + 128},${cy + 48} A 14,14 0 0 0 ${rx + 114},${cy + 62}" fill="none" stroke="${stroke}" stroke-width="1.5"/>
  </g>`;
}

function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildBannerSvg({ title, subtitle, emblem, isOrg = false, W = 1344, H = 440 }) {
  const cy = Math.round(H / 2);

  // Emblem geometry: 3x3 grid with spacing S = 68 -> total span 136 + 2*nodeR = ~174px
  const S = isOrg ? 66 : 68;
  const strokeWidth = 10.5;
  const nodeR = 18.5;

  // Position emblem + text block cleanly left-of-center (matching ez-dark-preview / thalia-dark-preview)
  const emblemX = isOrg ? 188 : 268;
  const emblemY = cy - S;
  const textX = emblemX + 2 * S + 76;

  let textBlock;
  if (isOrg) {
    textBlock = `  <g>
    <text x="${textX}" y="${cy + 6}" fill="${pal.ink}" font-family="Inter" font-weight="800" font-size="78" letter-spacing="-2.4">${escapeXml(title)}</text>
    <text x="${textX + 2}" y="${cy + 48}" fill="${pal.subtitle}" font-family="JetBrains Mono" font-weight="400" font-size="25" letter-spacing="0.4">${escapeXml(subtitle)}</text>
  </g>`;
  } else {
    textBlock = `  <g>
    <text x="${textX + 2}" y="${cy - 54}" fill="${pal.eyebrow}" font-family="JetBrains Mono" font-weight="400" font-size="20" letter-spacing="2.6">EMERGING PATTERNS</text>
    <text x="${textX}" y="${cy + 26}" fill="${pal.ink}" font-family="Inter" font-weight="800" font-size="94" letter-spacing="-2.8">${escapeXml(title)}</text>
    <text x="${textX + 2}" y="${cy + 68}" fill="${pal.subtitle}" font-family="JetBrains Mono" font-weight="400" font-size="24" letter-spacing="0.2">${escapeXml(subtitle)}</text>
  </g>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escapeXml(title)} — ${escapeXml(subtitle)}">
  <rect width="${W}" height="${H}" fill="${pal.bg}"/>
${renderBlueprintGrid(W, H, 44)}
${renderEmblemGroup(emblem, emblemX, emblemY, S, strokeWidth, nodeR)}
${textBlock}
${renderRightPrimitives(W, H)}
</svg>
`;
}

function buildStandaloneMarkSvg(title, emblem) {
  const S = 102;
  const ox = 154;
  const oy = 154;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="112 112 288 288" width="288" height="288" role="img" aria-label="${escapeXml(title)} mark">
${renderEmblemGroup(emblem, ox, oy, S, 14, 27)}
</svg>
`;
}

function renderPng(svg, outPath) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" },
    font: {
      fontFiles: FONTS,
      loadSystemFonts: false,
      defaultFontFamily: "Inter",
    },
  });
  const png = resvg.render().asPng();
  fs.writeFileSync(outPath, png);
}

// 1. Org banner (3:1 README + 2:1 Social)
{
  const dir = path.join(OUT_DIR, "org");
  fs.mkdirSync(dir, { recursive: true });
  const bannerSvg = buildBannerSvg({ ...cfg.org, isOrg: true, W: 1344, H: 440 });
  const socialSvg = buildBannerSvg({ ...cfg.org, isOrg: true, W: 1280, H: 640 });
  fs.writeFileSync(path.join(dir, "org-banner-dark.svg"), bannerSvg);
  renderPng(bannerSvg, path.join(dir, "org-banner-dark.png"));
  renderPng(socialSvg, path.join(dir, "org-banner-social-dark.png"));
  console.log("generated org");
}

// 2. All project banners + social previews + standalone mark SVGs
for (const proj of cfg.projects) {
  const dir = path.join(OUT_DIR, proj.id);
  fs.mkdirSync(dir, { recursive: true });
  const bannerSvg = buildBannerSvg({ ...proj, isOrg: false, W: 1344, H: 440 });
  const socialSvg = buildBannerSvg({ ...proj, isOrg: false, W: 1280, H: 640 });
  const markSvg = buildStandaloneMarkSvg(proj.title, proj.emblem);

  fs.writeFileSync(path.join(dir, "banner.svg"), bannerSvg);
  fs.writeFileSync(path.join(dir, "mark.svg"), markSvg);
  renderPng(bannerSvg, path.join(dir, "banner.png"));
  renderPng(socialSvg, path.join(dir, "social.png"));
  console.log(`generated ${proj.id}`);
}
