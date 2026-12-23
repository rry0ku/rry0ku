import sharp from "sharp";

function srgbToLuminance(r, g, b) {
  const lin = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function colorDistance(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export async function readAvatarGrid(avatarPath, gridSize = 40) {
  const { data } = await sharp(avatarPath)
    .resize(gridSize, gridSize, { fit: "cover", position: "attention" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const borderR = [];
  const borderG = [];
  const borderB = [];

  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      if (x === 0 || y === 0 || x === gridSize - 1 || y === gridSize - 1) {
        const idx = (y * gridSize + x) * 4;
        if (data[idx + 3] >= 40) {
          borderR.push(data[idx]);
          borderG.push(data[idx + 1]);
          borderB.push(data[idx + 2]);
        }
      }
    }
  }

  const bgR = median(borderR);
  const bgG = median(borderG);
  const bgB = median(borderB);
  const bgLum = srgbToLuminance(bgR, bgG, bgB);

  // Measure whether the perimeter forms a plain uniform background.
  let plainBorderCount = 0;
  const borderTotal = borderR.length || 1;
  for (let i = 0; i < borderR.length; i++) {
    if (colorDistance(borderR[i], borderG[i], borderB[i], bgR, bgG, bgB) < 34) {
      plainBorderCount++;
    }
  }
  const hasPlainBg = plainBorderCount / borderTotal >= 0.65;

  const cells = [];
  const fgLums = [];
  let maxBgDist = 1;
  let peakCell = { r: 255, g: 255, b: 255 };

  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const idx = (y * gridSize + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      const dist = colorDistance(r, g, b, bgR, bgG, bgB);
      const isBg = a < 40 || (hasPlainBg && dist < 24);
      const lum = srgbToLuminance(r, g, b);

      if (!isBg) {
        fgLums.push(lum);
        if (dist > maxBgDist) {
          maxBgDist = dist;
          peakCell = { r, g, b };
        }
      }
      cells.push({ x, y, r, g, b, isBg, lum, dist });
    }
  }

  // Test RGB collinearity along BG -> peakFG to detect a 1-color mark anti-aliased over a dark background.
  const vx = peakCell.r - bgR;
  const vy = peakCell.g - bgG;
  const vz = peakCell.b - bgB;
  const vLenSq = Math.max(1, vx * vx + vy * vy + vz * vz);
  let offLineSum = 0;
  let fgCount = 0;
  for (const c of cells) {
    if (c.isBg) continue;
    const wx = c.r - bgR;
    const wy = c.g - bgG;
    const wz = c.b - bgB;
    const proj = Math.max(0, Math.min(1, (wx * vx + wy * vy + wz * vz) / vLenSq));
    offLineSum += colorDistance(c.r, c.g, c.b, bgR + proj * vx, bgG + proj * vy, bgB + proj * vz);
    fgCount++;
  }
  const meanOffLine = fgCount ? offLineSum / fgCount : 999;
  const isSingleColorEmblem = hasPlainBg && bgLum < 0.2 && meanOffLine < 18;

  const sortedLums = [...fgLums].sort((a, b) => a - b);
  const p10 = sortedLums[Math.floor(sortedLums.length * 0.1)] ?? 0;
  const p90 = sortedLums[Math.floor(sortedLums.length * 0.9)] ?? 1;

  return cells.map((cell) => {
    if (cell.isBg) {
      return { x: cell.x, y: cell.y, isBg: true, lightShade: -1, darkShade: -1 };
    }

    if (!isSingleColorEmblem) {
      const t = Math.max(0, Math.min(1, (cell.lum - p10) / Math.max(0.05, p90 - p10)));
      // Dark avatarShades run dark -> bright; light avatarShades run light -> dark.
      // Flipping (1 - t) in light mode keeps eyes/shadows dark and highlights bright in both themes.
      return {
        x: cell.x,
        y: cell.y,
        isBg: false,
        darkShade: Math.round(t * 6),
        lightShade: Math.round((1 - t) * 6)
      };
    }

    const intensity = Math.max(0, Math.min(1, cell.dist / maxBgDist));
    const shade = Math.round(intensity * 6);
    return {
      x: cell.x,
      y: cell.y,
      isBg: false,
      darkShade: shade,
      lightShade: shade
    };
  });
}
