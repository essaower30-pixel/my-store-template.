/**
 * Ultra-fast pure TypeScript 1D retail barcode decoder (EAN-13, UPC-A, EAN-8, Code-128)
 * Uses multi-row averaged scanlines, adaptive local min/max thresholding across multiple bias levels,
 * and strict GS1 / Modulo-103 checksums so colored borders, glare, flashlight reflections, and
 * slight compression noise never block instant scanning.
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

// Standard Code-128 bar/space patterns (values 0..105, plus Stop = 106)
const CODE128_PATTERNS: number[][] = [
  [2,1,2,2,2,2],[2,2,2,1,2,2],[2,2,2,2,2,1],[1,2,1,2,2,3],[1,2,1,3,2,2],
  [1,3,1,2,2,2],[1,2,2,2,1,3],[1,2,2,3,1,2],[1,3,2,2,1,2],[2,2,1,2,1,3],
  [2,2,1,3,1,2],[2,3,1,2,1,2],[1,1,2,2,3,2],[1,2,2,1,3,2],[1,2,2,2,3,1],
  [1,1,3,2,2,2],[1,2,3,1,2,2],[1,2,3,2,2,1],[2,2,3,2,1,1],[2,2,1,1,3,2],
  [2,2,1,2,3,1],[2,1,3,2,1,2],[2,2,3,1,1,2],[3,1,2,1,3,1],[3,1,1,2,2,2],
  [3,2,1,1,2,2],[3,2,1,2,2,1],[3,1,2,2,1,2],[3,2,2,1,1,2],[3,2,2,2,1,1],
  [2,1,2,1,2,3],[2,1,2,3,2,1],[2,3,2,1,2,1],[1,1,1,3,2,3],[1,3,1,1,2,3],
  [1,3,1,3,2,1],[1,1,2,3,1,3],[1,3,2,1,1,3],[1,3,2,3,1,1],[2,1,1,3,1,3],
  [2,3,1,1,1,3],[2,3,1,3,1,1],[1,1,2,1,3,3],[1,1,2,3,3,1],[1,3,2,1,3,1],
  [1,1,3,1,2,3],[1,1,3,3,2,1],[1,3,3,1,2,1],[3,1,3,1,2,1],[2,1,1,3,3,1],
  [2,3,1,1,3,1],[2,1,3,1,1,3],[2,1,3,3,1,1],[2,1,3,1,3,1],[3,1,1,1,2,3],
  [3,1,1,3,2,1],[3,3,1,1,2,1],[3,1,2,1,1,3],[3,1,2,3,1,1],[3,3,2,1,1,1],
  [3,1,4,1,1,1],[2,2,1,4,1,1],[4,3,1,1,1,1],[1,1,1,2,2,4],[1,1,1,4,2,2],
  [1,2,1,1,2,4],[1,2,1,4,2,1],[1,4,1,1,2,2],[1,4,1,2,2,1],[1,1,2,2,1,4],
  [1,1,2,4,1,2],[1,2,2,1,1,4],[1,2,2,4,1,1],[1,4,2,1,1,2],[1,4,2,2,1,1],
  [2,4,1,2,1,1],[2,2,1,1,1,4],[4,1,3,1,1,1],[2,4,1,1,1,2],[1,3,4,1,1,1],
  [1,1,1,2,4,2],[1,2,1,1,4,2],[1,2,1,2,4,1],[1,1,4,2,1,2],[1,2,4,1,1,2],
  [1,2,4,2,1,1],[4,1,1,2,1,2],[4,2,1,1,1,2],[4,2,1,2,1,1],[2,1,2,1,4,1],
  [2,1,4,1,2,1],[4,1,2,1,2,1],[1,1,1,1,4,3],[1,1,1,3,4,1],[1,3,1,1,4,1],
  [1,1,4,1,1,3],[1,1,4,3,1,1],[4,1,1,1,1,3],[4,1,1,3,1,1],[1,1,3,1,4,1],
  [1,1,4,1,3,1],[3,1,1,1,4,1],[4,1,1,1,3,1],[2,1,1,4,1,2],[2,1,1,2,1,4],
  [2,1,1,2,3,2]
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
    if (maxSingle < 0.78 && err < bestErr) {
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

function extractRunsAdaptive(
  lumRow: Uint8ClampedArray,
  bias: number = 0.5
): { runs: number[]; colors: number[] } {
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
    const thresh = mx - mn > 20 ? mn + (mx - mn) * bias : 128;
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
      Math.abs(runs[i] - sAvg) > sAvg * 0.7 ||
      Math.abs(runs[i + 1] - sAvg) > sAvg * 0.7 ||
      Math.abs(runs[i + 2] - sAvg) > sAvg * 0.7
    ) {
      continue;
    }

    // Left quiet zone check
    if (i > 0 && runs[i - 1] < sAvg * 1.8) continue;

    // Center guard (5 runs: W B W B W) at i + 27
    const mIdx = i + 27;
    const mAvg = (runs[mIdx] + runs[mIdx + 1] + runs[mIdx + 2] + runs[mIdx + 3] + runs[mIdx + 4]) / 5;
    if (mAvg < 1.1) continue;
    let midOk = true;
    for (let k = 0; k < 5; k++) {
      if (Math.abs(runs[mIdx + k] - mAvg) > mAvg * 0.7) {
        midOk = false;
        break;
      }
    }
    if (!midOk) continue;

    // End guard (3 runs: B W B) at i + 56
    const eIdx = i + 56;
    const eAvg = (runs[eIdx] + runs[eIdx + 1] + runs[eIdx + 2]) / 3;
    if (
      Math.abs(runs[eIdx] - eAvg) > eAvg * 0.7 ||
      Math.abs(runs[eIdx + 1] - eAvg) > eAvg * 0.7 ||
      Math.abs(runs[eIdx + 2] - eAvg) > eAvg * 0.7
    ) {
      continue;
    }

    // Right quiet zone check
    if (eIdx + 3 < runs.length && runs[eIdx + 3] < eAvg * 1.8) continue;

    // Consistent module scale check between start and end
    if (Math.abs(sAvg - eAvg) > Math.max(sAvg, eAvg) * 0.48) continue;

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
      Math.abs(runs[i] - sAvg) > sAvg * 0.65 ||
      Math.abs(runs[i + 1] - sAvg) > sAvg * 0.65 ||
      Math.abs(runs[i + 2] - sAvg) > sAvg * 0.65
    ) {
      continue;
    }
    if (i > 0 && runs[i - 1] < sAvg * 2.0) continue;

    // Center guard at i + 19
    const mIdx = i + 19;
    const mAvg = (runs[mIdx] + runs[mIdx + 1] + runs[mIdx + 2] + runs[mIdx + 3] + runs[mIdx + 4]) / 5;
    let midOk = true;
    for (let k = 0; k < 5; k++) {
      if (Math.abs(runs[mIdx + k] - mAvg) > mAvg * 0.65) {
        midOk = false;
        break;
      }
    }
    if (!midOk) continue;

    // End guard at i + 40
    const eIdx = i + 40;
    const eAvg = (runs[eIdx] + runs[eIdx + 1] + runs[eIdx + 2]) / 3;
    if (
      Math.abs(runs[eIdx] - eAvg) > eAvg * 0.65 ||
      Math.abs(runs[eIdx + 1] - eAvg) > eAvg * 0.65 ||
      Math.abs(runs[eIdx + 2] - eAvg) > eAvg * 0.65
    ) {
      continue;
    }
    if (eIdx + 3 < runs.length && runs[eIdx + 3] < eAvg * 2.0) continue;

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

function matchCode128Symbol(runs: number[], offset: number): { value: number; err: number } {
  let total = 0;
  for (let k = 0; k < 6; k++) total += runs[offset + k];
  if (total <= 0) return { value: -1, err: 999 };
  const unit = total / 11;

  let bestVal = -1;
  let bestErr = 999;

  for (let v = 0; v < CODE128_PATTERNS.length; v++) {
    const p = CODE128_PATTERNS[v];
    let err = 0;
    let maxSingle = 0;
    for (let k = 0; k < 6; k++) {
      const diff = Math.abs(runs[offset + k] / unit - p[k]);
      err += diff;
      if (diff > maxSingle) maxSingle = diff;
    }
    if (maxSingle < 0.72 && err < bestErr) {
      bestErr = err;
      bestVal = v;
    }
  }
  return { value: bestVal, err: bestErr };
}

function decodeRunsCode128(runs: number[], colors: number[]): { code: string; avgErr: number } | null {
  // Minimum Code-128: start(6) + data(6) + check(6) + stop(7) = 25 runs
  for (let i = 0; i <= runs.length - 25; i++) {
    if (colors[i] !== 1) continue;
    const startMatch = matchCode128Symbol(runs, i);
    if (startMatch.value < 103 || startMatch.value > 105) continue;

    let startSum = 0;
    for (let k = 0; k < 6; k++) startSum += runs[i + k];
    const startUnit = startSum / 11;
    if (startUnit < 1.1) continue;
    if (i > 0 && runs[i - 1] < startUnit * 2.5) continue;

    const values: number[] = [startMatch.value];
    let totalErr = startMatch.err;
    let pos = i + 6;
    let stopped = false;

    while (pos + 6 < runs.length) {
      // Check for 7-run Stop pattern: [2, 3, 3, 1, 1, 1, 2]
      if (pos + 7 <= runs.length) {
        let stopSum = 0;
        for (let k = 0; k < 7; k++) stopSum += runs[pos + k];
        const stopUnit = stopSum / 13;
        const stopPat = [2, 3, 3, 1, 1, 1, 2];
        let stopOk = true;
        for (let k = 0; k < 7; k++) {
          if (Math.abs(runs[pos + k] / stopUnit - stopPat[k]) >= 0.72) {
            stopOk = false;
            break;
          }
        }
        if (stopOk) {
          if (pos + 7 < runs.length && runs[pos + 7] < stopUnit * 2.5) {
            break;
          }
          stopped = true;
          break;
        }
      }

      const sym = matchCode128Symbol(runs, pos);
      if (sym.value === -1 || sym.value >= 106) break;
      values.push(sym.value);
      totalErr += sym.err;
      pos += 6;
      if (values.length > 48) break;
    }

    if (!stopped || values.length < 3) continue;

    // Validate modulo-103 checksum (last value before stop is check digit)
    const checkDigit = values[values.length - 1];
    let checksum = values[0];
    for (let idx = 1; idx < values.length - 1; idx++) {
      checksum += values[idx] * idx;
    }
    if ((checksum % 103) !== checkDigit) continue;

    // Convert symbol values to ASCII string
    let codeSet = values[0] === 103 ? 'A' : values[0] === 104 ? 'B' : 'C';
    let decoded = '';
    let validText = true;

    for (let idx = 1; idx < values.length - 1; idx++) {
      const v = values[idx];
      if (codeSet === 'C') {
        if (v < 100) {
          decoded += v < 10 ? `0${v}` : String(v);
        } else if (v === 100) {
          codeSet = 'B';
        } else if (v === 101) {
          codeSet = 'A';
        } else if (v === 102) {
          // FNC1 ignored
        } else {
          validText = false;
          break;
        }
      } else {
        if (v === 99) {
          codeSet = 'C';
        } else if (v === 100 && codeSet === 'A') {
          codeSet = 'B';
        } else if (v === 101 && codeSet === 'B') {
          codeSet = 'A';
        } else if (v === 98) {
          // Shift next char - skip rare shift
        } else if (v < 96) {
          if (codeSet === 'B') {
            decoded += String.fromCharCode(v + 32);
          } else {
            // Code A
            decoded += v < 64 ? String.fromCharCode(v + 32) : String.fromCharCode(v - 64);
          }
        }
      }
    }

    if (validText && decoded.length >= 3) {
      return { code: decoded, avgErr: totalErr / values.length };
    }
  }
  return null;
}

function tryDecodeRuns(runs: number[], colors: number[]): { code: string; avgErr: number } | null {
  const ean13Fwd = decodeRunsEan13(runs, colors);
  if (ean13Fwd) return ean13Fwd;

  const ean8Fwd = decodeRunsEan8(runs, colors);
  if (ean8Fwd) return ean8Fwd;

  const c128Fwd = decodeRunsCode128(runs, colors);
  if (c128Fwd) return c128Fwd;

  const revRuns = runs.slice().reverse();
  const revColors = colors.slice().reverse();

  const ean13Rev = decodeRunsEan13(revRuns, revColors);
  if (ean13Rev) return ean13Rev;

  const ean8Rev = decodeRunsEan8(revRuns, revColors);
  if (ean8Rev) return ean8Rev;

  const c128Rev = decodeRunsCode128(revRuns, revColors);
  if (c128Rev) return c128Rev;

  return null;
}

function tryDecodeLumScanline(lumRow: Uint8ClampedArray): { code: string; avgErr: number } | null {
  // Pass 1: Neutral adaptive threshold (0.50)
  const mid = extractRunsAdaptive(lumRow, 0.5);
  const resMid = tryDecodeRuns(mid.runs, mid.colors);
  if (resMid) return resMid;

  // Pass 2: Handle overexposure / flashlight bloom (white slightly expanded into black bars)
  const high = extractRunsAdaptive(lumRow, 0.6);
  const resHigh = tryDecodeRuns(high.runs, high.colors);
  if (resHigh) return resHigh;

  // Pass 3: Handle dark shadow / ink bleed (black bars slightly expanded into white spaces)
  const low = extractRunsAdaptive(lumRow, 0.4);
  const resLow = tryDecodeRuns(low.runs, low.colors);
  if (resLow) return resLow;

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

  // 1. Scan 30 horizontal 3-row-averaged bands across central 84% of height
  //    3-row averaging eliminates 1px dust, JPEG edge artifacts, and specular speckle!
  const rowBuf = new Uint8ClampedArray(width);
  const numRows = 30;
  for (let r = 0; r < numRows; r++) {
    const cy = Math.floor(height * (0.08 + (0.84 * r) / (numRows - 1)));
    const y0 = Math.max(0, cy - 1);
    const y1 = Math.min(height - 1, cy + 1);
    const rowSpan = y1 - y0 + 1;

    for (let x = 0; x < width; x++) {
      let lumSum = 0;
      for (let y = y0; y <= y1; y++) {
        const idx = (y * width + x) * 4;
        lumSum += (data[idx] + (data[idx + 1] << 1) + data[idx + 2]) >> 2;
      }
      rowBuf[x] = (lumSum / rowSpan) | 0;
    }

    const res = tryDecodeLumScanline(rowBuf);
    recordHit(res);
    if (res && (hits[res.code].count >= 2 || res.avgErr < 0.55)) {
      return res.code;
    }
  }

  // 2. Scan 12 vertical 3-column-averaged bands (handles rotated 90/270-degree barcodes)
  if (height >= 160) {
    const colBuf = new Uint8ClampedArray(height);
    const numCols = 12;
    for (let c = 0; c < numCols; c++) {
      const cx = Math.floor(width * (0.14 + (0.72 * c) / (numCols - 1)));
      const x0 = Math.max(0, cx - 1);
      const x1 = Math.min(width - 1, cx + 1);
      const colSpan = x1 - x0 + 1;

      for (let y = 0; y < height; y++) {
        let lumSum = 0;
        for (let x = x0; x <= x1; x++) {
          const idx = (y * width + x) * 4;
          lumSum += (data[idx] + (data[idx + 1] << 1) + data[idx + 2]) >> 2;
        }
        colBuf[y] = (lumSum / colSpan) | 0;
      }

      const res = tryDecodeLumScanline(colBuf);
      recordHit(res);
      if (res && (hits[res.code].count >= 2 || res.avgErr < 0.55)) {
        return res.code;
      }
    }
  }

  // 3. Scan 6 slightly tilted diagonal scanlines (handles ±8-18 degree angled product holds)
  const slopes = [-0.14, 0.14, -0.07, 0.07];
  const baseFracs = [0.38, 0.5, 0.62];
  for (const frac of baseFracs) {
    for (const slope of slopes) {
      const yMid = height * frac;
      const dyTotal = height * slope;
      for (let x = 0; x < width; x++) {
        const y = Math.max(0, Math.min(height - 1, Math.round(yMid + (x / width - 0.5) * dyTotal)));
        const idx = (y * width + x) * 4;
        rowBuf[x] = (data[idx] + (data[idx + 1] << 1) + data[idx + 2]) >> 2;
      }
      const res = tryDecodeLumScanline(rowBuf);
      recordHit(res);
      if (res && (hits[res.code].count >= 2 || res.avgErr < 0.55)) {
        return res.code;
      }
    }
  }

  // Accept any checksum-validated candidate with strong bar/space match
  let bestCode: string | null = null;
  let bestScore = -1;
  for (const [code, info] of Object.entries(hits)) {
    const score = info.count * 10 - info.minErr;
    if (score > bestScore && (info.count >= 2 || info.minErr < 0.8)) {
      bestScore = score;
      bestCode = code;
    }
  }
  return bestCode;
}
