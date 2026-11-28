/**
 * Ultra-fast pure TypeScript 1D retail barcode decoder (EAN-13, UPC-A, EAN-8)
 * Uses adaptive local min/max thresholding so colored packaging borders, shadows,
 * flashlight reflections, and diagonal sunlight glare never break bar/space detection.
 */

const L_PATTERNS: number[][] = [
  [3, 2, 1, 1],
  [2, 2, 2, 1],
  [2, 1, 2, 2],
  [1, 4, 1, 1],
  [1, 1, 3, 2],
  [1, 2, 3, 1],
  [1, 1, 1, 4],
  [1, 3, 1, 2],
  [1, 2, 1, 3],
  [3, 1, 1, 2]
];

const G_PATTERNS: number[][] = L_PATTERNS.map((p) => [...p].reverse());

const FIRST_DIGIT_PARITIES = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL'
];

interface DigitMatch {
  digit: number;
  err: number;
}

function matchDigit(runs: number[], offset: number, patterns: number[][]): DigitMatch {
  const total = runs[offset] + runs[offset + 1] + runs[offset + 2] + runs[offset + 3];
  if (total <= 0) return { digit: -1, err: 999 };
  const unit = total / 7;

  let bestDigit = -1;
  let bestErr = 999;

  for (let d = 0; d < 10; d++) {
    const p = patterns[d];
    let err = 0;
    let maxSingle = 0;
    for (let k = 0; k < 4; k++) {
      const diff = Math.abs(runs[offset + k] / unit - p[k]);
      err += diff;
      if (diff > maxSingle) maxSingle = diff;
    }
    if (maxSingle < 0.72 && err < bestErr) {
      bestErr = err;
      bestDigit = d;
    }
  }

  return { digit: bestDigit, err: bestErr };
}

function isValidGs1Checksum(digitsStr: string): boolean {
  let sum = 0;
  const lastIdx = digitsStr.length - 1;
  for (let i = 0; i < lastIdx; i++) {
    const val = digitsStr.charCodeAt(i) - 48;
    const weight = (lastIdx - 1 - i) % 2 === 0 ? 3 : 1;
    sum += val * weight;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === digitsStr.charCodeAt(lastIdx) - 48;
}

function extractRunsAdaptive(lumRow: Uint8ClampedArray): { runs: number[]; colors: number[] } {
  const n = lumRow.length;
  const blockSize = Math.max(14, Math.floor(n / 24));
  const numBlocks = Math.ceil(n / blockSize);
  const bMin = new Uint8Array(numBlocks);
  const bMax = new Uint8Array(numBlocks);

  for (let b = 0; b < numBlocks; b++) {
    let mn = 255;
    let mx = 0;
    const s = b * blockSize;
    const e = Math.min(n, s + blockSize);
    for (let i = s; i < e; i++) {
      const v = lumRow[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    bMin[b] = mn;
    bMax[b] = mx;
  }

  const runs: number[] = [];
  const colors: number[] = [];
  let prevDark = -1;
  let count = 0;

  for (let i = 0; i < n; i++) {
    const b = Math.floor(i / blockSize);
    let mn = bMin[b];
    let mx = bMax[b];
    if (b > 0) {
      if (bMin[b - 1] < mn) mn = bMin[b - 1];
      if (bMax[b - 1] > mx) mx = bMax[b - 1];
    }
    if (b + 1 < numBlocks) {
      if (bMin[b + 1] < mn) mn = bMin[b + 1];
      if (bMax[b + 1] > mx) mx = bMax[b + 1];
    }
    const thresh = mx - mn > 22 ? (mn + mx) * 0.5 : 128;
    const isDark = lumRow[i] < thresh ? 1 : 0;

    if (isDark === prevDark) {
      count++;
    } else {
      if (prevDark !== -1) {
        runs.push(count);
        colors.push(prevDark);
      }
      prevDark = isDark;
      count = 1;
    }
  }
  if (prevDark !== -1) {
    runs.push(count);
    colors.push(prevDark);
  }

  return { runs, colors };
}

function decodeRunsEan13(runs: number[], colors: number[]): { code: string; avgErr: number } | null {
  for (let i = 0; i <= runs.length - 59; i++) {
    if (colors[i] !== 1) continue;

    const sAvg = (runs[i] + runs[i + 1] + runs[i + 2]) / 3;
    if (sAvg < 1.1) continue;
    if (
      Math.abs(runs[i] - sAvg) > sAvg * 0.65 ||
      Math.abs(runs[i + 1] - sAvg) > sAvg * 0.65 ||
      Math.abs(runs[i + 2] - sAvg) > sAvg * 0.65
    ) {
      continue;
    }

    // Left quiet zone check (must have clean white space before start guard)
    if (i > 0 && runs[i - 1] < sAvg * 2.2) continue;

    // Center guard (5 runs: W B W B W) at i + 27
    const mIdx = i + 27;
    const mAvg = (runs[mIdx] + runs[mIdx + 1] + runs[mIdx + 2] + runs[mIdx + 3] + runs[mIdx + 4]) / 5;
    if (mAvg < 1.1) continue;
    let midOk = true;
    for (let k = 0; k < 5; k++) {
      if (Math.abs(runs[mIdx + k] - mAvg) > mAvg * 0.65) {
        midOk = false;
        break;
      }
    }
    if (!midOk) continue;

    // End guard (3 runs: B W B) at i + 56
    const eIdx = i + 56;
    const eAvg = (runs[eIdx] + runs[eIdx + 1] + runs[eIdx + 2]) / 3;
    if (
      Math.abs(runs[eIdx] - eAvg) > eAvg * 0.65 ||
      Math.abs(runs[eIdx + 1] - eAvg) > eAvg * 0.65 ||
      Math.abs(runs[eIdx + 2] - eAvg) > eAvg * 0.65
    ) {
      continue;
    }

    // Right quiet zone check
    if (eIdx + 3 < runs.length && runs[eIdx + 3] < eAvg * 2.2) continue;

    // Consistent module scale check between start and end
    if (Math.abs(sAvg - eAvg) > Math.max(sAvg, eAvg) * 0.45) continue;

    let parityStr = '';
    let leftDigits = '';
    let totalErr = 0;
    let ok = true;

    for (let d = 0; d < 6; d++) {
      const off = i + 3 + d * 4;
      const mL = matchDigit(runs, off, L_PATTERNS);
      const mG = matchDigit(runs, off, G_PATTERNS);
      if (mL.digit === -1 && mG.digit === -1) {
        ok = false;
        break;
      }
      if (mL.err <= mG.err) {
        parityStr += 'L';
        leftDigits += String(mL.digit);
        totalErr += mL.err;
      } else {
        parityStr += 'G';
        leftDigits += String(mG.digit);
        totalErr += mG.err;
      }
    }
    if (!ok) continue;

    const firstDigit = FIRST_DIGIT_PARITIES.indexOf(parityStr);
    if (firstDigit === -1) continue;

    let rightDigits = '';
    for (let d = 0; d < 6; d++) {
      const mR = matchDigit(runs, i + 32 + d * 4, L_PATTERNS);
      if (mR.digit === -1) {
        ok = false;
        break;
      }
      rightDigits += String(mR.digit);
      totalErr += mR.err;
    }
    if (!ok) continue;

    const code = `${firstDigit}${leftDigits}${rightDigits}`;
    if (isValidGs1Checksum(code)) {
      return { code, avgErr: totalErr / 12 };
    }
  }
  return null;
}

function decodeRunsEan8(runs: number[], colors: number[]): { code: string; avgErr: number } | null {
  for (let i = 0; i <= runs.length - 43; i++) {
    if (colors[i] !== 1) continue;

    const sAvg = (runs[i] + runs[i + 1] + runs[i + 2]) / 3;
    if (sAvg < 1.2) continue;
    if (
      Math.abs(runs[i] - sAvg) > sAvg * 0.6 ||
      Math.abs(runs[i + 1] - sAvg) > sAvg * 0.6 ||
      Math.abs(runs[i + 2] - sAvg) > sAvg * 0.6
    ) {
      continue;
    }
    if (i > 0 && runs[i - 1] < sAvg * 2.5) continue;

    // Center guard at i + 19
    const mIdx = i + 19;
    const mAvg = (runs[mIdx] + runs[mIdx + 1] + runs[mIdx + 2] + runs[mIdx + 3] + runs[mIdx + 4]) / 5;
    let midOk = true;
    for (let k = 0; k < 5; k++) {
      if (Math.abs(runs[mIdx + k] - mAvg) > mAvg * 0.6) {
        midOk = false;
        break;
      }
    }
    if (!midOk) continue;

    // End guard at i + 40
    const eIdx = i + 40;
    const eAvg = (runs[eIdx] + runs[eIdx + 1] + runs[eIdx + 2]) / 3;
    if (
      Math.abs(runs[eIdx] - eAvg) > eAvg * 0.6 ||
      Math.abs(runs[eIdx + 1] - eAvg) > eAvg * 0.6 ||
      Math.abs(runs[eIdx + 2] - eAvg) > eAvg * 0.6
    ) {
      continue;
    }
    if (eIdx + 3 < runs.length && runs[eIdx + 3] < eAvg * 2.5) continue;

    let digits = '';
    let totalErr = 0;
    let ok = true;

    for (let d = 0; d < 4; d++) {
      const m = matchDigit(runs, i + 3 + d * 4, L_PATTERNS);
      if (m.digit === -1) {
        ok = false;
        break;
      }
      digits += String(m.digit);
      totalErr += m.err;
    }
    if (!ok) continue;

    for (let d = 0; d < 4; d++) {
      const m = matchDigit(runs, i + 24 + d * 4, L_PATTERNS);
      if (m.digit === -1) {
        ok = false;
        break;
      }
      digits += String(m.digit);
      totalErr += m.err;
    }
    if (!ok) continue;

    if (isValidGs1Checksum(digits)) {
      return { code: digits, avgErr: totalErr / 8 };
    }
  }
  return null;
}

function tryDecodeLumScanline(lumRow: Uint8ClampedArray): { code: string; avgErr: number } | null {
  const { runs, colors } = extractRunsAdaptive(lumRow);

  const ean13Fwd = decodeRunsEan13(runs, colors);
  if (ean13Fwd) return ean13Fwd;

  const ean8Fwd = decodeRunsEan8(runs, colors);
  if (ean8Fwd) return ean8Fwd;

  // Try reversed direction (handles 180-degree upside-down product orientation)
  const revRuns = runs.slice().reverse();
  const revColors = colors.slice().reverse();

  const ean13Rev = decodeRunsEan13(revRuns, revColors);
  if (ean13Rev) return ean13Rev;

  const ean8Rev = decodeRunsEan8(revRuns, revColors);
  if (ean8Rev) return ean8Rev;

  return null;
}

export function decode1DBarcodeFromImageData(imageData: ImageData): string | null {
  const { data, width, height } = imageData;
  if (width < 120 || height < 60) return null;

  const hits: Record<string, { count: number; minErr: number }> = {};
  const recordHit = (res: { code: string; avgErr: number } | null) => {
    if (!res) return;
    const prev = hits[res.code];
    if (!prev) {
      hits[res.code] = { count: 1, minErr: res.avgErr };
    } else {
      prev.count += 1;
      if (res.avgErr < prev.minErr) prev.minErr = res.avgErr;
    }
  };

  // 1. Scan 18 horizontal lines evenly across central region
  const rowBuf = new Uint8ClampedArray(width);
  const numRows = 18;
  for (let r = 0; r < numRows; r++) {
    const y = Math.floor(height * (0.1 + (0.8 * r) / (numRows - 1)));
    const rowStart = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + x * 4;
      rowBuf[x] = (data[idx] + (data[idx + 1] << 1) + data[idx + 2]) >> 2;
    }
    const res = tryDecodeLumScanline(rowBuf);
    recordHit(res);
    if (res && (hits[res.code].count >= 2 || res.avgErr < 0.35)) {
      return res.code;
    }
  }

  // 2. Scan 8 vertical columns (handles 90/270-degree vertical barcodes)
  if (height >= 160) {
    const colBuf = new Uint8ClampedArray(height);
    const numCols = 8;
    for (let c = 0; c < numCols; c++) {
      const x = Math.floor(width * (0.2 + (0.6 * c) / (numCols - 1)));
      for (let y = 0; y < height; y++) {
        const idx = (y * width + x) * 4;
        colBuf[y] = (data[idx] + (data[idx + 1] << 1) + data[idx + 2]) >> 2;
      }
      const res = tryDecodeLumScanline(colBuf);
      recordHit(res);
      if (res && (hits[res.code].count >= 2 || res.avgErr < 0.35)) {
        return res.code;
      }
    }
  }

  // Return best verified candidate if at least one clean hit occurred
  let bestCode: string | null = null;
  let bestScore = -1;
  for (const [code, info] of Object.entries(hits)) {
    const score = info.count * 10 - info.minErr;
    if (score > bestScore && (info.count >= 2 || info.minErr < 0.55)) {
      bestScore = score;
      bestCode = code;
    }
  }
  return bestCode;
}
