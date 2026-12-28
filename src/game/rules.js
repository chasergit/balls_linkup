/**
 * Pure LinkUp (Connect-2) game logic — zero DOM dependencies.
 * Matches Bubbles APK LinkUpManager rules: orthogonal paths with at most 2 corners
 * through empty cells or the 1-cell outer border around the board.
 */

/**
 * 30 playable tile codes matching extracted 128x128 ball textures (assets/balls/1/1.png .. 30.png).
 */
const TOTAL_BALL_TYPES = 30;

export const BUBBLE_SPRITES = Object.fromEntries(
  Array.from({ length: TOTAL_BALL_TYPES }, (_, i) => [i + 1, `${i + 1}.png`]),
);

/** Ordered candidate pool of all tile codes (1..30). */
export const CANDIDATE_POOL = Array.from({ length: TOTAL_BALL_TYPES }, (_, i) => i + 1);

/**
 * Computes a weighted average RGB hex color from an RGBA pixel buffer (Uint8ClampedArray).
 */
export function computeDominantColor(rgbaData, fallback = '#ffe855') {
  if (!rgbaData || rgbaData.length < 4) return fallback;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let weight = 0;
  for (let i = 0; i < rgbaData.length; i += 4) {
    const a = rgbaData[i + 3];
    if (a < 96) continue;
    const w = a / 255;
    sumR += rgbaData[i] * w;
    sumG += rgbaData[i + 1] * w;
    sumB += rgbaData[i + 2] * w;
    weight += w;
  }
  if (weight <= 0) return fallback;
  const r = Math.min(255, Math.max(0, Math.round(sumR / weight)));
  const g = Math.min(255, Math.max(0, Math.round(sumG / weight)));
  const b = Math.min(255, Math.max(0, Math.round(sumB / weight)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Boosts a #rrggbb color into a luminous neon hue for link beams (neutral grays become electric cyan).
 */
export function toNeonColor(hex, fallback = '#00f6ff') {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.18) return fallback;

  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  // HSL (h, 1, 0.58) -> RGB
  const nl = 0.58;
  const ns = 1;
  const q = nl + ns - nl * ns;
  const p = 2 * nl - q;
  const hue2rgb = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const nr = Math.round(hue2rgb(h + 1 / 3) * 255);
  const ng = Math.round(hue2rgb(h) * 255);
  const nb = Math.round(hue2rgb(h - 1 / 3) * 255);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

const GRAVITY_CYCLE = [
  'none',
  'down',
  'up',
  'left',
  'right',
  'centerV',
  'centerH',
  'splitH',
  'downLeft',
  'centerBoth',
];

const SIZE_TIERS = [
  { maxLevel: 6, rows: 4, cols: 4, minTypes: 4, maxTypes: 6, baseTime: 55 },
  { maxLevel: 14, rows: 4, cols: 6, minTypes: 6, maxTypes: 8, baseTime: 72 },
  { maxLevel: 22, rows: 6, cols: 6, minTypes: 8, maxTypes: 11, baseTime: 104 },
  { maxLevel: 32, rows: 6, cols: 7, minTypes: 11, maxTypes: 14, baseTime: 122 },
  { maxLevel: 42, rows: 6, cols: 8, minTypes: 14, maxTypes: 17, baseTime: 142 },
  { maxLevel: 52, rows: 7, cols: 8, minTypes: 17, maxTypes: 20, baseTime: 176 },
  { maxLevel: 62, rows: 8, cols: 8, minTypes: 20, maxTypes: 22, baseTime: 210 },
  { maxLevel: 72, rows: 9, cols: 8, minTypes: 22, maxTypes: 24, baseTime: 224 },
  { maxLevel: 82, rows: 10, cols: 8, minTypes: 24, maxTypes: 26, baseTime: 256 },
  { maxLevel: 91, rows: 11, cols: 8, minTypes: 26, maxTypes: 28, baseTime: 292 },
  { maxLevel: 100, rows: 12, cols: 8, minTypes: 28, maxTypes: 30, baseTime: 330 },
];

const TOTAL_LEVELS = 100;

export const STAGES = Array.from({ length: TOTAL_LEVELS }, (_, idx) => {
  const id = idx + 1;
  let prevMax = 0;
  const tier = SIZE_TIERS.find((t) => {
    if (id <= t.maxLevel) return true;
    prevMax = t.maxLevel;
    return false;
  }) || SIZE_TIERS[SIZE_TIERS.length - 1];

  const span = Math.max(1, tier.maxLevel - prevMax);
  const progress = (id - prevMax - 1) / Math.max(1, span - 1);
  const types = id === TOTAL_LEVELS
    ? CANDIDATE_POOL.length
    : Math.min(
        CANDIDATE_POOL.length,
        Math.round(tier.minTypes + progress * (tier.maxTypes - tier.minTypes)),
      );

  const gravity = id <= 3 ? 'none' : GRAVITY_CYCLE[(id - 1) % GRAVITY_CYCLE.length];
  return {
    id,
    rows: tier.rows,
    cols: tier.cols,
    types,
    time: tier.baseTime + (id - prevMax),
    gravity,
  };
});

export function getStageConfig(stageId) {
  const n = Math.floor(Number(stageId) || 1);
  const idx = Math.max(0, Math.min(STAGES.length - 1, n - 1));
  return STAGES[idx];
}

export function getStageHints(stageId) {
  const clamped = Math.max(1, Math.min(STAGES.length, Math.floor(Number(stageId) || 1)));
  if (STAGES.length <= 1) return 1;
  return 1 + Math.round(((clamped - 1) * 4) / (STAGES.length - 1));
}

function isCellEmpty(grid, r, c) {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  // Virtual 1-cell border outside the board is always empty
  if (r < 0 || r >= rows || c < 0 || c >= cols) return true;
  return grid[r][c] === 0;
}

/**
 * Checks if a straight horizontal or vertical segment strictly between (r1, c1) and (r2, c2) is clear.
 */
function isClearLine(grid, r1, c1, r2, c2) {
  if (r1 === r2 && c1 === c2) return false;
  if (r1 === r2) {
    const start = Math.min(c1, c2) + 1;
    const end = Math.max(c1, c2);
    for (let c = start; c < end; c++) {
      if (!isCellEmpty(grid, r1, c)) return false;
    }
    return true;
  }
  if (c1 === c2) {
    const start = Math.min(r1, r2) + 1;
    const end = Math.max(r1, r2);
    for (let r = start; r < end; r++) {
      if (!isCellEmpty(grid, r, c1)) return false;
    }
    return true;
  }
  return false;
}

function pathLength(pts) {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.abs(pts[i].r - pts[i - 1].r) + Math.abs(pts[i].c - pts[i - 1].c);
  }
  return sum;
}

/**
 * Returns an ordered polyline of corner points [{ r, c }, ...] connecting (r1, c1) and (r2, c2)
 * with at most 2 corners (0, 1, or 2 turns), or null if no valid LinkUp path exists.
 */
export function findLinkPath(grid, r1, c1, r2, c2) {
  if (r1 === r2 && c1 === c2) return null;
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (r1 < 0 || r1 >= rows || c1 < 0 || c1 >= cols) return null;
  if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return null;

  const t1 = grid[r1][c1];
  const t2 = grid[r2][c2];
  if (!t1 || !t2 || t1 !== t2) return null;

  // 0 corners (direct straight line)
  if (isClearLine(grid, r1, c1, r2, c2)) {
    return [
      { r: r1, c: c1 },
      { r: r2, c: c2 },
    ];
  }

  // 1 corner (L-shape through (r1, c2) or (r2, c1))
  if (isCellEmpty(grid, r1, c2) && isClearLine(grid, r1, c1, r1, c2) && isClearLine(grid, r1, c2, r2, c2)) {
    return [
      { r: r1, c: c1 },
      { r: r1, c: c2 },
      { r: r2, c: c2 },
    ];
  }
  if (isCellEmpty(grid, r2, c1) && isClearLine(grid, r1, c1, r2, c1) && isClearLine(grid, r2, c1, r2, c2)) {
    return [
      { r: r1, c: c1 },
      { r: r2, c: c1 },
      { r: r2, c: c2 },
    ];
  }

  // 2 corners: sweep horizontally & vertically including virtual outer ring (-1..rows, -1..cols)
  let bestPath = null;
  let bestLen = Infinity;

  // Sweep vertical bridge columns c in [-1 .. cols]
  for (let c = -1; c <= cols; c++) {
    if (c === c1 || c === c2) continue;
    if (
      isCellEmpty(grid, r1, c) &&
      isCellEmpty(grid, r2, c) &&
      isClearLine(grid, r1, c1, r1, c) &&
      isClearLine(grid, r1, c, r2, c) &&
      isClearLine(grid, r2, c, r2, c2)
    ) {
      const candidate = [
        { r: r1, c: c1 },
        { r: r1, c },
        { r: r2, c },
        { r: r2, c: c2 },
      ];
      const len = pathLength(candidate);
      if (len < bestLen) {
        bestLen = len;
        bestPath = candidate;
      }
    }
  }

  // Sweep horizontal bridge rows r in [-1 .. rows]
  for (let r = -1; r <= rows; r++) {
    if (r === r1 || r === r2) continue;
    if (
      isCellEmpty(grid, r, c1) &&
      isCellEmpty(grid, r, c2) &&
      isClearLine(grid, r1, c1, r, c1) &&
      isClearLine(grid, r, c1, r, c2) &&
      isClearLine(grid, r, c2, r2, c2)
    ) {
      const candidate = [
        { r: r1, c: c1 },
        { r, c: c1 },
        { r, c: c2 },
        { r: r2, c: c2 },
      ];
      const len = pathLength(candidate);
      if (len < bestLen) {
        bestLen = len;
        bestPath = candidate;
      }
    }
  }

  return bestPath;
}

/**
 * Finds any valid linkable pair on the board, returning { a, b, path } or null.
 */
export function findAnySolution(grid) {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const buckets = new Map();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const code = grid[r][c];
      if (!code) continue;
      let list = buckets.get(code);
      if (!list) {
        list = [];
        buckets.set(code, list);
      }
      list.push({ r, c });
    }
  }

  for (const list of buckets.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const path = findLinkPath(grid, a.r, a.c, b.r, b.c);
        if (path) {
          return { a, b, path };
        }
      }
    }
  }
  return null;
}

export function countRemaining(grid) {
  let count = 0;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] !== 0) count++;
    }
  }
  return count;
}

function shuffleInPlace(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

/**
 * Generates a solvable LinkUp board where every tile type appears in even pairs.
 */
export function generateBoard(stageConfig, rand = Math.random) {
  const { rows, cols, types } = stageConfig;
  const totalCells = rows * cols;
  const pairCount = Math.floor(totalCells / 2);

  const pool = [];
  const paletteCount = Math.max(3, Math.min(CANDIDATE_POOL.length, types));
  for (let i = 0; i < pairCount; i++) {
    const code = CANDIDATE_POOL[i % paletteCount];
    pool.push(code, code);
  }

  // Try up to 16 shuffles to start with a board that has at least 1 valid move
  let grid = [];
  for (let attempt = 0; attempt < 16; attempt++) {
    shuffleInPlace(pool, rand);
    grid = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => pool[r * cols + c] ?? 0),
    );
    if (findAnySolution(grid)) return grid;
  }
  // Deterministic fallback: ensure at least one identical pair sits adjacent
  if (rows > 0 && cols > 1) {
    const v = grid[0][0];
    outer: for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r !== 0 || c !== 0) && grid[r][c] === v) {
          const tmp = grid[0][1];
          grid[0][1] = v;
          grid[r][c] = tmp;
          break outer;
        }
      }
    }
  }
  return grid;
}

/**
 * Shuffles all remaining non-zero tiles in-place, guaranteeing a solvable move if possible.
 */
export function shuffleBoard(grid, rand = Math.random) {
  const coords = [];
  const values = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] !== 0) {
        coords.push({ r, c });
        values.push(grid[r][c]);
      }
    }
  }
  if (coords.length < 2) return grid;

  for (let attempt = 0; attempt < 24; attempt++) {
    shuffleInPlace(values, rand);
    for (let i = 0; i < coords.length; i++) {
      grid[coords[i].r][coords[i].c] = values[i];
    }
    if (findAnySolution(grid)) return grid;
  }

  // Deterministic fallback: try pairing identical tiles on adjacent horizontal/vertical cells,
  // then fall back to checking any remaining pair until a valid path exists.
  const coordMap = new Map();
  for (let i = 0; i < coords.length; i++) {
    coordMap.set(`${coords[i].r},${coords[i].c}`, coords[i]);
  }
  const tryPair = (first, target) => {
    const v = grid[first.r][first.c];
    if (grid[target.r][target.c] === v && findLinkPath(grid, first.r, first.c, target.r, target.c)) {
      return true;
    }
    for (let i = 0; i < coords.length; i++) {
      const p = coords[i];
      if ((p.r === first.r && p.c === first.c) || (p.r === target.r && p.c === target.c)) continue;
      if (grid[p.r][p.c] !== v) continue;
      const tmp = grid[target.r][target.c];
      grid[target.r][target.c] = v;
      grid[p.r][p.c] = tmp;
      if (findLinkPath(grid, first.r, first.c, target.r, target.c)) return true;
      grid[p.r][p.c] = v;
      grid[target.r][target.c] = tmp;
    }
    return false;
  };
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i];
    const right = coordMap.get(`${a.r},${a.c + 1}`);
    if (right && tryPair(a, right)) return grid;
    const down = coordMap.get(`${a.r + 1},${a.c}`);
    if (down && tryPair(a, down)) return grid;
  }
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      if (tryPair(coords[i], coords[j])) return grid;
    }
  }
  return grid;
}

/**
 * Applies the stage's gravity shift after a pair is removed.
 * Returns a list of moves { fromR, fromC, toR, toC, code } for smooth slide animation.
 */
export function applyGravity(grid, mode) {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const moves = [];

  if (!mode || mode === 'none') return moves;

  const packColDown = (c) => {
    let write = rows - 1;
    for (let r = rows - 1; r >= 0; r--) {
      const val = grid[r][c];
      if (val !== 0) {
        if (r !== write) {
          moves.push({ fromR: r, fromC: c, toR: write, toC: c, code: val });
          grid[write][c] = val;
          grid[r][c] = 0;
        }
        write--;
      }
    }
  };

  const packColUp = (c) => {
    let write = 0;
    for (let r = 0; r < rows; r++) {
      const val = grid[r][c];
      if (val !== 0) {
        if (r !== write) {
          moves.push({ fromR: r, fromC: c, toR: write, toC: c, code: val });
          grid[write][c] = val;
          grid[r][c] = 0;
        }
        write++;
      }
    }
  };

  const packRowLeft = (r) => {
    let write = 0;
    for (let c = 0; c < cols; c++) {
      const val = grid[r][c];
      if (val !== 0) {
        if (c !== write) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: write, code: val });
          grid[r][write] = val;
          grid[r][c] = 0;
        }
        write++;
      }
    }
  };

  const packRowRight = (r) => {
    let write = cols - 1;
    for (let c = cols - 1; c >= 0; c--) {
      const val = grid[r][c];
      if (val !== 0) {
        if (c !== write) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: write, code: val });
          grid[r][write] = val;
          grid[r][c] = 0;
        }
        write--;
      }
    }
  };

  const packColCenter = (c) => {
    const mid = Math.floor(rows / 2);
    let writeUp = mid - 1;
    for (let r = mid - 1; r >= 0; r--) {
      const val = grid[r][c];
      if (val !== 0) {
        if (r !== writeUp) {
          moves.push({ fromR: r, fromC: c, toR: writeUp, toC: c, code: val });
          grid[writeUp][c] = val;
          grid[r][c] = 0;
        }
        writeUp--;
      }
    }
    let writeDown = mid;
    for (let r = mid; r < rows; r++) {
      const val = grid[r][c];
      if (val !== 0) {
        if (r !== writeDown) {
          moves.push({ fromR: r, fromC: c, toR: writeDown, toC: c, code: val });
          grid[writeDown][c] = val;
          grid[r][c] = 0;
        }
        writeDown++;
      }
    }
  };

  const packRowCenter = (r) => {
    const mid = Math.floor(cols / 2);
    let writeL = mid - 1;
    for (let c = mid - 1; c >= 0; c--) {
      const val = grid[r][c];
      if (val !== 0) {
        if (c !== writeL) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: writeL, code: val });
          grid[r][writeL] = val;
          grid[r][c] = 0;
        }
        writeL--;
      }
    }
    let writeR = mid;
    for (let c = mid; c < cols; c++) {
      const val = grid[r][c];
      if (val !== 0) {
        if (c !== writeR) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: writeR, code: val });
          grid[r][writeR] = val;
          grid[r][c] = 0;
        }
        writeR++;
      }
    }
  };

  const packRowSplit = (r) => {
    const mid = Math.floor(cols / 2);
    let writeL = 0;
    for (let c = 0; c < mid; c++) {
      const val = grid[r][c];
      if (val !== 0) {
        if (c !== writeL) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: writeL, code: val });
          grid[r][writeL] = val;
          grid[r][c] = 0;
        }
        writeL++;
      }
    }
    let writeR = cols - 1;
    for (let c = cols - 1; c >= mid; c--) {
      const val = grid[r][c];
      if (val !== 0) {
        if (c !== writeR) {
          moves.push({ fromR: r, fromC: c, toR: r, toC: writeR, code: val });
          grid[r][writeR] = val;
          grid[r][c] = 0;
        }
        writeR--;
      }
    }
  };

  const mergeTwoPassMoves = (pass1Moves, pass2Moves) => {
    const pass1Map = new Map();
    for (let i = 0; i < pass1Moves.length; i++) {
      const m = pass1Moves[i];
      pass1Map.set(m.toR * cols + m.toC, m);
    }
    const merged = [];
    for (let i = 0; i < pass2Moves.length; i++) {
      const m2 = pass2Moves[i];
      const fromKey = m2.fromR * cols + m2.fromC;
      const m1 = pass1Map.get(fromKey);
      if (m1) {
        pass1Map.delete(fromKey);
        if (m1.fromR !== m2.toR || m1.fromC !== m2.toC) {
          merged.push({ fromR: m1.fromR, fromC: m1.fromC, toR: m2.toR, toC: m2.toC, code: m2.code });
        }
      } else {
        merged.push(m2);
      }
    }
    for (const leftover of pass1Map.values()) {
      merged.push(leftover);
    }
    return merged;
  };

  if (mode === 'down') {
    for (let c = 0; c < cols; c++) packColDown(c);
  } else if (mode === 'up') {
    for (let c = 0; c < cols; c++) packColUp(c);
  } else if (mode === 'left') {
    for (let r = 0; r < rows; r++) packRowLeft(r);
  } else if (mode === 'right') {
    for (let r = 0; r < rows; r++) packRowRight(r);
  } else if (mode === 'centerV') {
    for (let c = 0; c < cols; c++) packColCenter(c);
  } else if (mode === 'centerH') {
    for (let r = 0; r < rows; r++) packRowCenter(r);
  } else if (mode === 'splitH') {
    for (let r = 0; r < rows; r++) packRowSplit(r);
  } else if (mode === 'downLeft') {
    for (let c = 0; c < cols; c++) packColDown(c);
    const pass1 = moves.splice(0, moves.length);
    for (let r = 0; r < rows; r++) packRowLeft(r);
    return mergeTwoPassMoves(pass1, moves);
  } else if (mode === 'centerBoth') {
    for (let c = 0; c < cols; c++) packColCenter(c);
    const pass1 = moves.splice(0, moves.length);
    for (let r = 0; r < rows; r++) packRowCenter(r);
    return mergeTwoPassMoves(pass1, moves);
  }

  return moves;
}

export function getStarThresholds(totalCells = 16) {
  const t = Math.max(0, Math.min(1, (totalCells - 16) / (96 - 16)));
  return {
    three: 0.36 - 0.18 * t, // 36% at 4x4 (16 cells) -> 18% at 12x8 (96 cells)
    two: 0.16 - 0.07 * t, // 16% at 4x4 (16 cells) -> 9% at 12x8 (96 cells)
  };
}

export function calculateStars(timeLeft, totalTime, won, totalCells = 16) {
  if (!won) return 0;
  const ratio = timeLeft / Math.max(1, totalTime);
  const { three, two } = getStarThresholds(totalCells);
  if (ratio >= three) return 3;
  if (ratio >= two) return 2;
  return 1;
}
