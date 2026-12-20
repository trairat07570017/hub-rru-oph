/**
 * Minimal Zero-Dependency QR Code Generator (ISO/IEC 18004)
 * Model 2, Byte Mode (UTF-8), Error Correction Level M, Versions 1–10 (up to 213 UTF-8 bytes)
 * Works 100% offline in the browser — exports Canvas / PNG Data URL.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

// EC Level M specs for Versions 1–10: [totalDataCw, ecCwPerBlock, [[numBlocks, dataCw], ...], alignmentCoords]
const VERSION_SPECS = [
  null,
  [16, 10, [[1, 16]], []],
  [28, 16, [[1, 28]], [6, 18]],
  [44, 26, [[1, 44]], [6, 22]],
  [64, 18, [[2, 32]], [6, 26]],
  [86, 24, [[2, 43]], [6, 30]],
  [108, 16, [[4, 27]], [6, 34]],
  [124, 18, [[4, 31]], [6, 22, 38]],
  [154, 22, [[2, 38], [2, 39]], [6, 24, 42]],
  [182, 22, [[3, 36], [2, 37]], [6, 26, 46]],
  [216, 26, [[4, 43], [1, 44]], [6, 28, 50]],
];

function getVersionForByteLength(byteLen) {
  for (let v = 1; v < VERSION_SPECS.length; v++) {
    const [totalDataCw] = VERSION_SPECS[v];
    const countBits = v <= 9 ? 8 : 16;
    const capacityBits = totalDataCw * 8;
    const neededBits = 4 + countBits + byteLen * 8;
    if (neededBits <= capacityBits) return v;
  }
  return -1;
}

function buildDataCodewords(bytes, version) {
  const [totalDataCw] = VERSION_SPECS[version];
  const countBits = version <= 9 ? 8 : 16;
  const bits = [];

  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(bytes.length, countBits);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  const maxBits = totalDataCw * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const cw = new Uint8Array(totalDataCw);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    cw[i] = b;
  }
  let padIdx = 0;
  for (let i = byteCount; i < totalDataCw; i++) {
    cw[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx++;
  }
  return cw;
}

function interleaveBlocks(dataCw, version) {
  const [, ecCwPerBlock, blockGroups] = VERSION_SPECS[version];
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;

  for (const [count, size] of blockGroups) {
    for (let i = 0; i < count; i++) {
      const slice = dataCw.slice(offset, offset + size);
      offset += size;
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeEc(slice, ecCwPerBlock));
    }
  }

  const out = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < ecCwPerBlock; i++) {
    for (const ec of ecBlocks) out.push(ec[i]);
  }
  return new Uint8Array(out);
}

function bchRemainder(val, poly, dataBits, totalBits) {
  let rem = val << (totalBits - dataBits);
  const topBit = 1 << (totalBits - dataBits);
  for (let i = dataBits - 1; i >= 0; i--) {
    if ((rem >>> (i + (totalBits - dataBits))) & 1) {
      rem ^= poly << i;
    }
  }
  void topBit;
  return (val << (totalBits - dataBits)) | rem;
}

function computeFormatBits(ecLevelBits, maskPattern) {
  // ecLevelBits for M = 0b00
  const data = (ecLevelBits << 3) | maskPattern;
  return bchRemainder(data, 0x537, 5, 15) ^ 0x5412;
}

function computeVersionBits(version) {
  return bchRemainder(version, 0x1f25, 6, 18);
}

function createMatrix(size) {
  return {
    size,
    modules: Array.from({ length: size }, () => new Uint8Array(size)),
    isFunc: Array.from({ length: size }, () => new Uint8Array(size)),
  };
}

function setFunc(m, r, c, val) {
  m.modules[r][c] = val ? 1 : 0;
  m.isFunc[r][c] = 1;
}

function drawFinder(m, row, col) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= m.size || c < 0 || c >= m.size) continue;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setFunc(m, r, c, inOuter && (onBorder || inCenter));
    }
  }
}

function drawAlignment(m, centerR, centerC) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunc(m, centerR + dr, centerC + dc, dist !== 1);
    }
  }
}

function drawFunctionPatterns(m, version) {
  const size = m.size;
  drawFinder(m, 0, 0);
  drawFinder(m, 0, size - 7);
  drawFinder(m, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(m, 6, i, i % 2 === 0);
    setFunc(m, i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const coords = VERSION_SPECS[version][3];
  for (const r of coords) {
    for (const c of coords) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      drawAlignment(m, r, c);
    }
  }

  // Reserve format info areas
  for (let i = 0; i <= 8; i++) {
    if (!m.isFunc[8][i]) setFunc(m, 8, i, 0);
    if (!m.isFunc[i][8]) setFunc(m, i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    setFunc(m, 8, size - 1 - i, 0);
  }
  for (let i = 0; i < 7; i++) {
    setFunc(m, size - 1 - i, 8, 0);
  }
  // Dark module
  setFunc(m, 4 * version + 9, 8, 1);

  // Version info (V7+)
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >>> i) & 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(m, b, a, bit);
      setFunc(m, a, b, bit);
    }
  }
}

function drawDataBits(m, codewords) {
  const size = m.size;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = rightCol - j;
        if (!m.isFunc[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          m.modules[r][c] = bit;
        }
      }
    }
    upward = !upward;
  }
}

function maskBit(pattern, r, c) {
  switch (pattern) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMaskAndFormat(base, maskPattern) {
  const size = base.size;
  const modules = base.modules.map((row) => new Uint8Array(row));
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!base.isFunc[r][c] && maskBit(maskPattern, r, c)) {
        modules[r][c] ^= 1;
      }
    }
  }

  // Format bits for EC Level M (0b00)
  const fmt = computeFormatBits(0b00, maskPattern);
  const bit = (i) => (fmt >>> i) & 1;

  // Around top-left finder
  for (let i = 0; i <= 5; i++) modules[8][i] = bit(14 - i);
  modules[8][7] = bit(8);
  modules[8][8] = bit(7);
  modules[7][8] = bit(6);
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = bit(5 - i);

  // Along top-right & bottom-left
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = bit(i);
  for (let i = 0; i < 7; i++) modules[size - 7 + i][8] = bit(14 - i);

  return modules;
}

function penaltyScore(modules) {
  const n = modules.length;
  let score = 0;

  // Rule 1: adjacent runs >= 5
  for (let r = 0; r < n; r++) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 4: dark ratio
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) dark += modules[r][c];
  }
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const version = getVersionForByteLength(bytes.length);
  if (version === -1) {
    throw new Error('URL ยาวเกินขีดจำกัดการสร้าง QR Code (รองรับสูงสุด 213 bytes)');
  }

  const size = version * 4 + 17;
  const dataCw = buildDataCodewords(bytes, version);
  const fullCw = interleaveBlocks(dataCw, version);

  const base = createMatrix(size);
  drawFunctionPatterns(base, version);
  drawDataBits(base, fullCw);

  let bestScore = Infinity;
  let bestModules = null;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMaskAndFormat(base, mask);
    const s = penaltyScore(candidate);
    if (s < bestScore) {
      bestScore = s;
      bestModules = candidate;
    }
  }
  return { size, modules: bestModules, version };
}

export function renderQrToCanvas(canvas, text, options = {}) {
  const {
    pixelSize = 320,
    quietZone = 4,
    darkColor = '#0f172a',
    lightColor = '#ffffff',
  } = options;

  const { size, modules } = encodeQrMatrix(text);
  const totalModules = size + quietZone * 2;
  const scale = Math.max(2, Math.floor(pixelSize / totalModules));
  const actualPx = totalModules * scale;

  canvas.width = actualPx;
  canvas.height = actualPx;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = lightColor;
  ctx.fillRect(0, 0, actualPx, actualPx);

  ctx.fillStyle = darkColor;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        ctx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
      }
    }
  }
  return canvas;
}
