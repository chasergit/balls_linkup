import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUBBLE_SPRITES,
  CANDIDATE_POOL,
  applyGravity,
  calculateStars,
  computeDominantColor,
  countRemaining,
  findAnySolution,
  findLinkPath,
  generateBoard,
  getStageConfig,
  getStageHints,
  getStarThresholds,
  shuffleBoard,
  toNeonColor,
} from './rules.js';
import {
  LANGUAGES,
  TRANSLATIONS,
  detectBrowserLanguage,
  isSupportedLanguage,
  translate,
} from './i18n.js';
import {
  BALL_STYLE_ICONS,
  BALL_STYLE_IDS,
  BALL_STYLE_URLS,
  normalizeBallStyle,
} from './ballStyles.js';
import { loadSave, recordStageResult } from './storage.js';

test('findLinkPath connects adjacent and same-row clear line (0 corners)', () => {
  const grid = [
    [1, 0, 1, 2],
    [3, 4, 5, 2],
  ];
  const p = findLinkPath(grid, 0, 0, 0, 2);
  assert.ok(p);
  assert.equal(p.length, 2);
  assert.equal(findLinkPath(grid, 0, 0, 1, 0), null); // different colors
});

test('findLinkPath connects L-shape with 1 corner', () => {
  const grid = [
    [1, 0, 0],
    [3, 4, 1],
  ];
  const p = findLinkPath(grid, 0, 0, 1, 2);
  assert.ok(p);
  assert.equal(p.length, 3);
});

test('findLinkPath connects around outer border with 2 corners', () => {
  const grid = [
    [1, 2, 1],
    [3, 4, 5],
  ];
  const p = findLinkPath(grid, 0, 0, 0, 2);
  assert.ok(p);
  assert.equal(p.length, 4);
  assert.equal(p[1].r, -1); // exits through top virtual border
});

test('findLinkPath rejects path requiring 3 corners', () => {
  const grid = [
    [2, 1, 2],
    [3, 4, 5],
    [6, 3, 1],
  ];
  // (0,1) -> (2,2) blocked on top-right/bottom-left? Wait: (0,1) can exit top (-1,1)->(-1,3)->(2,3)->(2,2) = 3 corners!
  // Let's block every side cleanly:
  const blocked = [
    [0, 2, 0, 0],
    [2, 1, 2, 0],
    [2, 2, 1, 2],
    [0, 2, 0, 0],
  ];
  assert.equal(findLinkPath(blocked, 1, 1, 2, 2), null);
});

test('generateBoard creates even solvable pairs for all 100 levels (4x4 to 12x8)', () => {
  assert.equal(CANDIDATE_POOL.length, 30);
  assert.deepEqual(CANDIDATE_POOL, Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(Object.keys(BUBBLE_SPRITES).length, 30);
  for (let code = 1; code <= 30; code++) {
    assert.equal(BUBBLE_SPRITES[code], `${code}.png`);
  }
  const first = getStageConfig(1);
  assert.equal(first.rows, 4);
  assert.equal(first.cols, 4);
  const last = getStageConfig(100);
  assert.equal(last.rows, 12);
  assert.equal(last.cols, 8);
  assert.equal(last.types, 30);
  let prevTypes = 0;
  for (let id = 1; id <= 100; id++) {
    const cfg = getStageConfig(id);
    assert.ok(cfg.rows <= 12 && cfg.cols <= 8, `level ${id} exceeds 12x8`);
    assert.ok(cfg.types >= prevTypes, `level ${id} types dropped from ${prevTypes} to ${cfg.types}`);
    prevTypes = cfg.types;
    const grid = generateBoard(cfg);
    assert.equal(grid.length, cfg.rows);
    assert.equal(grid[0].length, cfg.cols);
    assert.equal(countRemaining(grid) % 2, 0);
    for (const row of grid) {
      for (const code of row) {
        if (code !== 0) assert.ok(BUBBLE_SPRITES[code], `level ${id} invalid code ${code}`);
      }
    }
    assert.ok(findAnySolution(grid));
  }
});

test('applyGravity packs cells accurately for down, left, and centerV', () => {
  const g1 = [
    [1, 0],
    [0, 2],
    [0, 0],
  ];
  const moves = applyGravity(g1, 'down');
  assert.equal(g1[2][0], 1);
  assert.equal(g1[2][1], 2);
  assert.equal(moves.length, 2);

  const g2 = [
    [0, 3, 0, 4],
  ];
  applyGravity(g2, 'left');
  assert.deepEqual(g2[0], [3, 4, 0, 0]);

  const g3 = [
    [1],
    [0],
    [0],
    [2],
  ];
  applyGravity(g3, 'centerV');
  assert.deepEqual(
    g3.map((r) => r[0]),
    [0, 1, 2, 0],
  );
});

test('applyGravity merges two-pass moves for downLeft and centerBoth', () => {
  const assertMergedMoves = (grid, moves, expectedCount) => {
    assert.equal(countRemaining(grid), expectedCount);
    const destKeys = new Set();
    const fromKeys = new Set();
    for (const m of moves) {
      const destKey = `${m.toR},${m.toC}`;
      const fromKey = `${m.fromR},${m.fromC}`;
      assert.ok(!destKeys.has(destKey), `duplicate destination ${destKey}`);
      destKeys.add(destKey);
      fromKeys.add(fromKey);
      assert.ok(m.fromR !== m.toR || m.fromC !== m.toC, `no-op move at ${destKey}`);
      assert.equal(grid[m.toR][m.toC], m.code, `mismatched code at ${destKey}`);
    }
    for (const destKey of destKeys) {
      assert.ok(!fromKeys.has(destKey), `unmerged chained move through ${destKey}`);
    }
  };

  const gDownLeft = [
    [1, 0, 2],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const mDownLeft = applyGravity(gDownLeft, 'downLeft');
  assert.deepEqual(gDownLeft, [
    [0, 0, 0],
    [0, 0, 0],
    [1, 2, 0],
  ]);
  assert.equal(mDownLeft.length, 2);
  assertMergedMoves(gDownLeft, mDownLeft, 2);
  const moved2 = mDownLeft.find((m) => m.code === 2);
  assert.deepEqual(moved2, { fromR: 0, fromC: 2, toR: 2, toC: 1, code: 2 });

  const gCenterBoth = [
    [1, 0, 0, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [3, 0, 0, 4],
  ];
  const mCenterBoth = applyGravity(gCenterBoth, 'centerBoth');
  assert.deepEqual(gCenterBoth, [
    [0, 0, 0, 0],
    [0, 1, 2, 0],
    [0, 3, 4, 0],
    [0, 0, 0, 0],
  ]);
  assert.equal(mCenterBoth.length, 4);
  assertMergedMoves(gCenterBoth, mCenterBoth, 4);
  assert.deepEqual(
    mCenterBoth.find((m) => m.code === 1),
    { fromR: 0, fromC: 0, toR: 1, toC: 1, code: 1 },
  );
  assert.deepEqual(
    mCenterBoth.find((m) => m.code === 4),
    { fromR: 3, fromC: 3, toR: 2, toC: 2, code: 4 },
  );

  // Edge case: a tile that moves in pass 1 then gets pushed in pass 2 alongside a stationary tile
  const gMixed = [
    [0, 1, 0, 2],
    [3, 0, 0, 0],
    [0, 0, 4, 0],
    [0, 0, 0, 0],
  ];
  const mMixed = applyGravity(gMixed, 'downLeft');
  assertMergedMoves(gMixed, mMixed, 4);
  assert.deepEqual(gMixed[3], [3, 1, 4, 2]);
});

test('shuffleBoard preserves count and produces valid move', () => {
  const grid = [
    [2, 1, 3],
    [4, 2, 5],
    [5, 4, 1],
    [3, 0, 0],
  ];
  const before = countRemaining(grid);
  shuffleBoard(grid);
  assert.equal(countRemaining(grid), before);
  assert.ok(findAnySolution(grid));

  // Sparse board with no horizontally adjacent tiles
  const sparse = [
    [1, 0, 2, 0],
    [0, 3, 0, 4],
    [4, 0, 3, 0],
    [0, 2, 0, 1],
  ];
  const sparseBefore = countRemaining(sparse);
  shuffleBoard(sparse, () => 0);
  assert.equal(countRemaining(sparse), sparseBefore);
  assert.ok(findAnySolution(sparse));
});

test('star ratings scale with board size and remaining time', () => {
  assert.equal(calculateStars(60, 100, true), 3);
  assert.equal(calculateStars(25, 100, true), 2);
  assert.equal(calculateStars(5, 100, true), 1);
  assert.equal(calculateStars(80, 100, false), 0);
  // Larger boards (12x8 = 96 cells) are more lenient than 4x4 (16 cells)
  assert.equal(calculateStars(25, 100, true, 16), 2);
  assert.equal(calculateStars(25, 100, true, 96), 3);
  assert.equal(calculateStars(10, 100, true, 16), 1);
  assert.equal(calculateStars(10, 100, true, 96), 2);
  assert.equal(calculateStars(5, 100, true, 96), 1);

  const lv100 = getStageConfig(100);
  const lv100Cells = lv100.rows * lv100.cols;
  const lv100Pairs = lv100Cells / 2;
  const th100 = getStarThresholds(lv100Cells);
  assert.equal(lv100Cells, 96);
  assert.ok(Math.abs(th100.three - 0.18) < 1e-9);
  assert.ok(Math.abs(th100.two - 0.09) < 1e-9);
  assert.ok((lv100.time * (1 - th100.three)) / lv100Pairs >= 5);
  assert.equal(calculateStars(18, 100, true, 96), 3);
  assert.equal(calculateStars(9, 100, true, 96), 2);
});

test('computeDominantColor ignores transparent pixels and computes weighted hex RGB', () => {
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 0,         // transparent -> ignored
    255, 0, 0, 255,     // opaque red
    255, 128, 0, 255,   // opaque orange
  ]);
  assert.equal(computeDominantColor(rgba), '#ff4000');
  assert.equal(computeDominantColor(new Uint8ClampedArray([0, 0, 0, 10]), '#123456'), '#123456');
});

test('toNeonColor boosts chromatic colors and maps neutral grays to electric cyan', () => {
  assert.equal(toNeonColor('#888888'), '#00f6ff');
  assert.equal(toNeonColor('#222222'), '#00f6ff');
  assert.match(toNeonColor('#aa2222'), /^#[0-9a-f]{6}$/);
  assert.notEqual(toNeonColor('#aa2222'), '#00f6ff');
});

test('i18n has all 27 languages with complete keys and accurate browser detection', () => {
  assert.equal(LANGUAGES.length, 27);
  const baseKeys = Object.keys(TRANSLATIONS.en).sort();
  for (const { code } of LANGUAGES) {
    assert.ok(isSupportedLanguage(code), `unsupported code ${code}`);
    assert.ok(TRANSLATIONS[code], `missing dictionary for ${code}`);
    assert.deepEqual(
      Object.keys(TRANSLATIONS[code]).sort(),
      baseKeys,
      `key mismatch for ${code}`,
    );
    for (const k of baseKeys) {
      assert.ok(typeof TRANSLATIONS[code][k] === 'string' && TRANSLATIONS[code][k].length > 0, `empty ${code}.${k}`);
    }
  }

  assert.equal(detectBrowserLanguage({ languages: ['ru-RU', 'en-US'] }), 'ru');
  assert.equal(detectBrowserLanguage({ languages: ['pt-BR'] }), 'pt-BR');
  assert.equal(detectBrowserLanguage({ languages: ['pt-PT'] }), 'pt-PT');
  assert.equal(detectBrowserLanguage({ languages: ['zh-HK'] }), 'zh-TW');
  assert.equal(detectBrowserLanguage({ languages: ['zh-CN'] }), 'zh-CN');
  assert.equal(detectBrowserLanguage({ languages: ['nb-NO'] }), 'no');
  assert.equal(detectBrowserLanguage({ languages: ['in-ID'] }), 'id');
  assert.equal(detectBrowserLanguage({ languages: ['xx-ZZ'], language: 'uk' }), 'uk');
  assert.equal(detectBrowserLanguage({ languages: ['xx-ZZ'] }), 'en');
  assert.equal(translate('en', 'levelsProgress', { done: 3, total: 100 }), '3/100 levels');
});

test('ballStyles defines 7 packs with preview icons and 30 textures each', () => {
  assert.deepEqual(BALL_STYLE_IDS, [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(normalizeBallStyle(0), 1);
  assert.equal(normalizeBallStyle(8), 1);
  assert.equal(normalizeBallStyle(99), 1);
  assert.equal(normalizeBallStyle('3.7'), 3);
  assert.equal(normalizeBallStyle(7), 7);
  assert.equal(normalizeBallStyle(null), 1);
  for (const id of BALL_STYLE_IDS) {
    assert.ok(typeof BALL_STYLE_ICONS[id] === 'string' && BALL_STYLE_ICONS[id].includes(`/balls/${id}/`));
    assert.equal(Object.keys(BALL_STYLE_URLS[id]).length, 30);
    for (let code = 1; code <= 30; code++) {
      assert.ok(BALL_STYLE_URLS[id][code].endsWith(`/balls/${id}/${code}.png`));
    }
  }
});

test('loadSave sanitizes corrupted stages entries and clamps star counts', () => {
  const prevWindow = globalThis.window;
  const store = new Map([
    [
      'bubbles_linkup_js_save_v1',
      JSON.stringify({
        stages: {
          1: { stars: 2 },
          2: { stars: 9 },
          3: null,
          4: 'bad',
          5: [],
          6: { stars: -1 },
          7: { stars: 0 },
          abc: { stars: 3 },
          0: { stars: 3 },
          999: { stars: 3 },
        },
        hints: -4,
        shuffles: 'oops',
        ballStyle: 99,
      }),
    ],
  ]);
  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
    },
  };
  try {
    const save = loadSave();
    assert.deepEqual(save.stages, {
      1: { stars: 2 },
      2: { stars: 3 },
    });
    assert.equal('hints' in save, false);
    assert.equal('shuffles' in save, false);
    assert.equal(save.ballStyle, 1);
    const afterLoss = recordStageResult(save, 5, 0);
    assert.equal(afterLoss, save);
    assert.equal('5' in afterLoss.stages, false);
    const updated = recordStageResult(save, 3, 2);
    assert.equal(updated.stages[3].stars, 2);
    assert.equal(recordStageResult(updated, 3, 1), updated);
    assert.equal(recordStageResult(updated, 3, 0), updated);
    assert.equal('hints' in updated, false);
    assert.equal('shuffles' in updated, false);
    assert.equal(save.languageSaved, false);

    store.set('bubbles_linkup_js_save_v1', JSON.stringify({ language: 'ru', languageSaved: false }));
    assert.equal(loadSave().languageSaved, false);

    store.set('bubbles_linkup_js_save_v1', JSON.stringify({ language: 'ru' }));
    assert.equal(loadSave().languageSaved, true);

    store.set('bubbles_linkup_js_save_v1', JSON.stringify({ language: 'ru', languageSaved: true }));
    assert.equal(loadSave().languageSaved, true);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('getStageHints scales monotonically from 1 on level 1 to 5 on level 100', () => {
  assert.equal(getStageHints(1), 1);
  assert.equal(getStageHints(100), 5);
  assert.equal(getStageHints(0), 1);
  assert.equal(getStageHints(999), 5);
  let prev = 0;
  for (let id = 1; id <= 100; id++) {
    const h = getStageHints(id);
    assert.ok(h >= 1 && h <= 5, `hints out of range on level ${id}: ${h}`);
    assert.ok(h >= prev, `hints decreased on level ${id}: ${h} < ${prev}`);
    prev = h;
  }
});
