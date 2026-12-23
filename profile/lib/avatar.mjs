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
        if (dist > maxBgDist) maxBgDist = dist;
      }
      cells.push({ x, y, isBg, lum, dist });
    }
  }

  const sortedLums = [...fgLums].sort((a, b) => a - b);
  const p10 = sortedLums[Math.floor(sortedLums.length * 0.1)] ?? 0;
  const p50 = sortedLums[Math.floor(sortedLums.length * 0.5)] ?? 0.5;
  const p90 = sortedLums[Math.floor(sortedLums.length * 0.9)] ?? 1;
  // A flat bright mark on a dark plain background clusters most foreground pixels near p90,
  // with lower values coming only from anti-aliased edge blending into the dark background.
  const isDarkBgEmblem = hasPlainBg && bgLum < 0.2 && p90 - p50 < 0.12;

  return cells.map((cell) => {
    if (cell.isBg) {
      return { x: cell.x, y: cell.y, isBg: true, lightShade: -1, darkShade: -1 };
    }

    if (!isDarkBgEmblem) {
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
