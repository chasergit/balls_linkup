const mainBackUrl = new URL('../assets/ui/main_back-hd.png', import.meta.url).href;
import { AudioManager } from './audio.js';
import {
  BUBBLE_SPRITES,
  STAGES,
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
import { getHighestUnlockedStage, isStageUnlocked, loadSave, recordStageResult, writeSave } from './storage.js';
import { isSupportedLanguage, translate } from './i18n.js';
import { BALL_STYLE_URLS, normalizeBallStyle } from './ballStyles.js';

const PARTICLE_POOL = 160;
const POPUP_POOL = 28;
const BURST_POOL = 8;
const MAX_STYLE_CACHE = 3;
const LOW_TIME_SECONDS = 15;

export class LinkUpEngine {
  constructor(canvas, onHud, onAssetProgress) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHud = onHud;
    this.onAssetProgress = onAssetProgress;

    this.save = loadSave();
    this.save.ballStyle = normalizeBallStyle(this.save.ballStyle);
    this.ballImages = {};
    this.ballColors = {};
    this.styleCache = new Map();
    this.requestedStyleId = this.save.ballStyle;
    this.audio = new AudioManager(this.save.soundMuted, this.save.musicMuted);

    this.gameState = 'title';
    this.outcome = 'none';
    this.stageId = getHighestUnlockedStage(this.save, STAGES.length);
    this.stageConfig = getStageConfig(this.stageId);
    this.grid = [];
    this.initialPairs = 1;
    this.remainingPairs = 0;

    this.timeLeft = 100;
    this.totalTime = 100;
    this.starsEarned = 0;
    this.hintsLeft = getStageHints(this.stageId);
    this.zenUsedInStage = Boolean(this.save.zenMode);
    this.lowTimeBeepTimer = 0;

    this.selected = null; // { r, c }
    this.hoverR = -1;
    this.hoverC = -1;
    this.hintPair = null; // { a, b, path, timer }
    this.hintSpentForMove = false;
    this.tutorialHint = null; // { a, b, path } shown on Stage 1 until cleared
    this.blockedPair = null; // { a, b, timer }
    this.errorFlash = 0; // 0..1 smooth red border flash on mismatch
    this.activeLink = null; // { path, a, b, code, age, duration }
    this.slideOffsets = new Map(); // key (r * cols + c) -> { dx, dy }
    this.slidePool = [];
    this.bursts = Array.from({ length: BURST_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      code: 0,
      age: 0,
      duration: 0.22,
    }));

    this.elapsed = 0;
    this.shakeTrauma = 0;
    this.lastTs = 0;
    this.rafId = null;
    this.destroyed = false;
    this.pausedByHidden = false;

    this.particles = Array.from({ length: PARTICLE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      color: '#fff',
      age: 0,
      life: 0.5,
      gravity: 0,
    }));

    this.popups = Array.from({ length: POPUP_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -42,
      age: 0,
      duration: 0.9,
      scale: 1,
      text: '',
      color: '#ffe455',
    }));

    this.layout = {
      viewW: 1,
      viewH: 1,
      boardX: 0,
      boardY: 0,
      boardW: 100,
      boardH: 100,
      cellSize: 48,
      pad: 16,
    };

    this.dpr = 1;
    this.canvasRect = null;
    this.bgReady = false;
    this.bgCache = null;
    this.boardCache = null;
    this.lowTimeVignette = null;
    this.safeProbe = document.createElement('div');
    this.safeProbe.className = 'safe-probe';
    this.safeProbe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.safeProbe);
    this.bgDirty = true;
    this.hadGameoverEffects = false;
    this.tickFn = (now) => this.tick(now);
    this.assetsReadyPromise = this.preloadAssets();

    this.syncBodyState();
    this.updateLayout();
    this.bindEvents();
    this.audio.playMusic('none');
    this.emitHud();
    this.wakeLoop();
  }

  t(key, vars) {
    return translate(this.save.language, key, vars);
  }

  unlockAudio() {
    this.audio.unlock();
  }

  playClick(volume = 0.45) {
    this.audio.unlock();
    this.audio.play('click', volume);
  }

  setLanguage(code, markSaved = true) {
    const nextLang = isSupportedLanguage(code) ? code : this.save.language;
    this.save = {
      ...this.save,
      language: nextLang,
      languageSaved: markSaved ? true : this.save.languageSaved,
    };
    writeSave(this.save);
    this.syncBodyState();
    this.emitHud();
  }

  markLanguageConfirmed() {
    if (this.save.languageSaved) return;
    this.save = { ...this.save, languageSaved: true };
    writeSave(this.save);
    this.emitHud();
  }

  markBallStyleConfirmed() {
    if (this.save.ballStyleSaved) return;
    this.save = { ...this.save, ballStyleSaved: true };
    writeSave(this.save);
    this.emitHud();
  }

  applyCachedStyle(pack) {
    this.ballImages = pack.images;
    this.ballColors = { ...pack.colors };
  }

  touchStyleCache(styleId, pack) {
    this.styleCache.delete(styleId);
    this.styleCache.set(styleId, pack);
    if (this.styleCache.size <= MAX_STYLE_CACHE) return;
    for (const [key, oldPack] of this.styleCache) {
      if (this.styleCache.size <= MAX_STYLE_CACHE) break;
      if (key === this.requestedStyleId || oldPack?.images === this.ballImages) continue;
      this.styleCache.delete(key);
      if (oldPack?.images) {
        for (const entry of Object.values(oldPack.images)) {
          if (entry?.img) {
            entry.img.onload = null;
            entry.img.onerror = null;
            entry.img.removeAttribute('src');
          }
          entry.loaded = false;
        }
      }
    }
  }

  loadStylePack(styleId, onStep) {
    const validId = normalizeBallStyle(styleId);
    const cached = this.styleCache.get(validId);
    if (cached) {
      this.touchStyleCache(validId, cached);
      if (onStep) {
        const count = Object.keys(BUBBLE_SPRITES).length;
        for (let i = 0; i < count; i++) onStep();
      }
      return Promise.resolve(cached);
    }

    const ballKeys = Object.keys(BUBBLE_SPRITES);
    const urls = BALL_STYLE_URLS[validId] || BALL_STYLE_URLS[1];
    const images = {};
    const colors = {};

    const sampleSize = 32;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sampleSize;
    sampleCanvas.height = sampleSize;
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

    let hasError = false;
    const promises = ballKeys.map((key) => {
      const code = Number(key);
      const url = urls[code];
      if (!url) {
        if (onStep) onStep();
        return Promise.resolve();
      }
      const img = new Image();
      const entry = { img, loaded: false };
      images[code] = entry;
      return new Promise((resolve) => {
        img.onload = () => {
          img.onload = null;
          img.onerror = null;
          if (!this.destroyed) {
            entry.loaded = true;
            if (sampleCtx) {
              try {
                sampleCtx.clearRect(0, 0, sampleSize, sampleSize);
                sampleCtx.drawImage(img, 0, 0, sampleSize, sampleSize);
                const { data } = sampleCtx.getImageData(0, 0, sampleSize, sampleSize);
                colors[code] = computeDominantColor(data);
              } catch {
                // Keep default fallback color if pixel read fails
              }
            }
          }
          if (onStep) onStep();
          resolve();
        };
        img.onerror = () => {
          img.onload = null;
          img.onerror = null;
          hasError = true;
          if (onStep) onStep();
          resolve();
        };
        img.src = url;
      });
    });

    return Promise.all(promises).then(() => {
      sampleCanvas.width = 0;
      sampleCanvas.height = 0;
      const pack = { images, colors };
      if (!hasError && !this.destroyed) {
        this.touchStyleCache(validId, pack);
      }
      return pack;
    });
  }

  setBallStyle(styleId, markSaved = false) {
    const validId = normalizeBallStyle(styleId);
    const shouldSaveFlag = markSaved ? true : this.save.ballStyleSaved;
    this.save = {
      ...this.save,
      ballStyle: validId,
      ballStyleSaved: shouldSaveFlag,
    };
    this.requestedStyleId = validId;
    writeSave(this.save);
    this.emitHud();

    const cached = this.styleCache.get(validId);
    if (cached) {
      this.touchStyleCache(validId, cached);
      this.applyCachedStyle(cached);
      this.bgDirty = true;
      this.wakeLoop();
      return Promise.resolve();
    }
    return this.loadStylePack(validId).then((pack) => {
      if (!this.destroyed && this.requestedStyleId === validId) {
        this.applyCachedStyle(pack);
        this.bgDirty = true;
        this.wakeLoop();
      }
    });
  }

  whenAssetsReady() {
    return this.assetsReadyPromise;
  }

  preloadAssets() {
    const ballKeys = Object.keys(BUBBLE_SPRITES);
    const total = ballKeys.length + 1;
    let done = 0;
    const bump = () => {
      done += 1;
      if (this.onAssetProgress) this.onAssetProgress(done, total);
    };

    const promises = [];

    // Background image
    this.bgImage = new Image();
    promises.push(
      new Promise((resolve) => {
        this.bgImage.onload = () => {
          this.bgImage.onload = null;
          this.bgImage.onerror = null;
          if (!this.destroyed) {
            this.bgReady = true;
            this.rebuildBgCache();
          }
          bump();
          resolve();
        };
        this.bgImage.onerror = () => {
          this.bgImage.onload = null;
          this.bgImage.onerror = null;
          bump();
          resolve();
        };
        this.bgImage.src = mainBackUrl;
      }),
    );

    const initialStyle = normalizeBallStyle(this.save.ballStyle);
    this.requestedStyleId = initialStyle;
    promises.push(
      this.loadStylePack(initialStyle, bump).then((pack) => {
        if (!this.destroyed && this.requestedStyleId === initialStyle) {
          this.applyCachedStyle(pack);
          this.bgDirty = true;
          this.wakeLoop();
        }
      }),
    );

    return Promise.all(promises);
  }

  drawBall(ctx, code, cx, cy, size, alpha = 1) {
    const entry = this.ballImages[code];
    if (!entry || !entry.loaded) return false;
    if (alpha !== 1) {
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.drawImage(entry.img, cx - size / 2, cy - size / 2, size, size);
      ctx.restore();
    } else {
      ctx.drawImage(entry.img, cx - size / 2, cy - size / 2, size, size);
    }
    return true;
  }

  getSaveData() {
    return this.save;
  }

  syncBodyState() {
    document.body.dataset.state = this.gameState;
    document.body.dataset.lang = this.save.language;
    document.documentElement.lang = this.save.language;
  }

  emitHud() {
    const { three, two } = getStarThresholds(this.stageConfig.rows * this.stageConfig.cols);
    this.onHud({
      gameState: this.gameState,
      outcome: this.outcome,
      stageId: this.stageId,
      totalStages: STAGES.length,
      timeLeft: this.timeLeft,
      timeRatio: Math.max(0, Math.min(1, this.timeLeft / Math.max(1, this.totalTime))),
      starTwo: two,
      starThree: three,
      pairsLeft: this.remainingPairs,
      totalPairs: this.initialPairs,
      hints: this.hintsLeft,
      stars: this.starsEarned,
      soundMuted: this.save.soundMuted,
      musicMuted: this.save.musicMuted,
      zenMode: Boolean(this.save.zenMode),
      language: this.save.language,
      languageSaved: this.save.languageSaved,
      ballStyle: this.save.ballStyle,
      ballStyleSaved: this.save.ballStyleSaved,
      lowTime: this.gameState === 'playing' && !this.save.zenMode && this.timeLeft <= LOW_TIME_SECONDS,
    });
  }

  startStage(stageId, fromUser = true) {
    let target = Math.max(1, Math.min(STAGES.length, Math.floor(Number(stageId) || 1)));
    if (!isStageUnlocked(this.save, target)) {
      if (fromUser) return false;
      target = getHighestUnlockedStage(this.save, STAGES.length);
    }
    this.pausedByHidden = false;
    this.audio.setSuspended(false);
    if (fromUser) {
      this.audio.unlock();
    }
    this.stageId = target;
    this.stageConfig = getStageConfig(this.stageId);
    this.grid = generateBoard(this.stageConfig);
    this.initialPairs = Math.floor(countRemaining(this.grid) / 2);
    this.remainingPairs = this.initialPairs;

    this.timeLeft = this.stageConfig.time;
    this.totalTime = this.stageConfig.time;
    this.starsEarned = 0;
    this.hintsLeft = getStageHints(this.stageId);
    this.zenUsedInStage = Boolean(this.save.zenMode);
    this.outcome = 'none';
    this.lowTimeBeepTimer = 0;

    this.selected = null;
    this.hoverR = -1;
    this.hoverC = -1;
    this.hintPair = null;
    this.hintSpentForMove = false;
    this.tutorialHint = null;
    this.blockedPair = null;
    this.errorFlash = 0;
    this.activeLink = null;
    this.clearSlideOffsets();
    this.clearPools();

    this.gameState = 'playing';
    this.bgDirty = true;
    this.refreshTutorialHint();
    this.syncBodyState();
    this.updateLayout();
    this.audio.playMusic('game');
    this.emitHud();
    this.wakeLoop();
  }

  restartStage() {
    this.startStage(this.stageId);
  }

  nextStage() {
    if (this.stageId < STAGES.length) {
      this.startStage(this.stageId + 1);
    } else {
      this.goToTitle();
    }
  }

  pauseGame() {
    if (this.gameState !== 'playing') return;
    this.gameState = 'paused';
    this.bgDirty = true;
    this.audio.playMusic('none');
    this.syncBodyState();
    this.emitHud();
    this.wakeLoop();
  }

  resumeGame() {
    if (this.gameState !== 'paused') return;
    this.pausedByHidden = false;
    this.audio.setSuspended(false);
    this.audio.play('click', 0.45);
    this.gameState = 'playing';
    this.bgDirty = true;
    this.audio.playMusic('game');
    this.syncBodyState();
    this.emitHud();
    this.wakeLoop();
  }

  goToTitle() {
    this.pausedByHidden = false;
    this.audio.setSuspended(false);
    this.audio.unlock();
    this.gameState = 'title';
    this.bgDirty = true;
    this.outcome = 'none';
    this.selected = null;
    this.hoverR = -1;
    this.hoverC = -1;
    this.hintPair = null;
    this.hintSpentForMove = false;
    this.tutorialHint = null;
    this.blockedPair = null;
    this.errorFlash = 0;
    this.activeLink = null;
    this.clearSlideOffsets();
    this.clearPools();
    this.syncBodyState();
    this.audio.playMusic('none');
    this.emitHud();
    this.wakeLoop();
  }

  resetProgress() {
    this.save = {
      ...this.save,
      stages: {},
    };
    writeSave(this.save);
    this.stageId = 1;
    this.stageConfig = getStageConfig(1);
    this.starsEarned = 0;
    this.hintsLeft = getStageHints(1);
    this.zenUsedInStage = Boolean(this.save.zenMode);
    this.timeLeft = this.stageConfig.time;
    this.totalTime = this.stageConfig.time;
    this.goToTitle();
  }

  isTutorialStageActive() {
    return (
      this.gameState === 'playing' &&
      this.stageId === 1 &&
      !((this.save.stages[1]?.stars || 0) > 0)
    );
  }

  refreshTutorialHint() {
    if (!this.isTutorialStageActive() || this.activeLink) {
      this.tutorialHint = null;
      return;
    }
    this.tutorialHint = findAnySolution(this.grid) || null;
  }

  toggleZenMode() {
    this.audio.unlock();
    const zenMode = !this.save.zenMode;
    this.save = { ...this.save, zenMode };
    if (zenMode) {
      if (this.gameState === 'playing' || this.gameState === 'paused') {
        this.zenUsedInStage = true;
      }
    }
    writeSave(this.save);
    this.emitHud();
  }

  toggleSoundMute() {
    this.audio.unlock();
    const muted = !this.save.soundMuted;
    this.save = { ...this.save, soundMuted: muted };
    this.audio.setSoundMuted(muted);
    writeSave(this.save);
    if (!muted) this.audio.play('click', 0.45);
    this.emitHud();
  }

  toggleMusicMute() {
    this.audio.unlock();
    const muted = !this.save.musicMuted;
    this.save = { ...this.save, musicMuted: muted };
    this.audio.setMusicMuted(muted);
    writeSave(this.save);
    this.emitHud();
  }

  useHint() {
    if (this.gameState !== 'playing' || this.activeLink) return;
    this.audio.unlock();
    const sol = findAnySolution(this.grid);
    if (!sol) {
      this.autoShuffle();
      return;
    }
    if (this.isTutorialStageActive()) {
      this.tutorialHint = sol;
      this.hintPair = { ...sol, timer: 2.5 };
      this.blockedPair = null;
      this.selected = null;
      this.audio.play('click', 0.5, 1.35);
      return;
    }
    if (this.hintPair || this.hintSpentForMove) {
      this.hintPair = { ...sol, timer: 5.5 };
      this.blockedPair = null;
      this.selected = null;
      this.audio.play('click', 0.5, 1.35);
      return;
    }
    if (this.hintsLeft <= 0) {
      this.spawnTextPopup(this.layout.viewW / 2, this.layout.boardY + 32, this.t('noHints'), '#ffd966');
      this.audio.play('alert', 0.4);
      return;
    }
    this.hintsLeft -= 1;
    this.hintSpentForMove = true;
    this.hintPair = { ...sol, timer: 5.5 };
    this.blockedPair = null;
    this.selected = null;
    this.audio.play('click', 0.5, 1.35);
    this.emitHud();
  }

  autoShuffle() {
    shuffleBoard(this.grid);
    this.selected = null;
    this.hintPair = null;
    this.hintSpentForMove = false;
    this.blockedPair = null;
    this.clearSlideOffsets();
    this.refreshTutorialHint();
    this.audio.play('click', 0.5, 1.35);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.16);
    this.spawnTextPopup(this.layout.viewW / 2, this.layout.boardY + this.layout.boardH / 2, this.t('autoShuffled'), '#7ef6ff');
  }

  clearSlideOffsets() {
    for (const off of this.slideOffsets.values()) {
      this.slidePool.push(off);
    }
    this.slideOffsets.clear();
  }

  clearPools() {
    for (const p of this.particles) p.active = false;
    for (const pop of this.popups) pop.active = false;
    for (const b of this.bursts) b.active = false;
  }

  bindEvents() {
    this.resizeObserver = new ResizeObserver(() => this.updateLayout());
    this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
  }

  destroy() {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    this.audio.destroy();
    if (this.bgImage) {
      this.bgImage.onload = null;
      this.bgImage.onerror = null;
      this.bgImage.removeAttribute('src');
      this.bgImage = null;
    }
    if (this.bgCache) {
      this.bgCache.width = 0;
      this.bgCache.height = 0;
      this.bgCache = null;
    }
    if (this.boardCache) {
      this.boardCache.width = 0;
      this.boardCache.height = 0;
      this.boardCache = null;
    }
    this.lowTimeVignette = null;
    if (this.safeProbe) {
      this.safeProbe.remove();
      this.safeProbe = null;
    }
    for (const pack of this.styleCache.values()) {
      if (pack?.images) {
        for (const entry of Object.values(pack.images)) {
          if (entry?.img) {
            entry.img.onload = null;
            entry.img.onerror = null;
            entry.img.removeAttribute('src');
          }
          entry.loaded = false;
        }
      }
    }
    this.styleCache.clear();
    this.ballImages = {};
    this.slideOffsets.clear();
    this.slidePool.length = 0;
  }

  handlePageHidden() {
    if (this.destroyed) return;
    if (this.gameState === 'playing') {
      this.pausedByHidden = true;
      this.gameState = 'paused';
      this.bgDirty = true;
      this.audio.playMusic('none');
      this.syncBodyState();
      this.emitHud();
      this.wakeLoop();
    }
    this.audio.setSuspended(true);
  }

  handlePageVisible() {
    if (this.destroyed) return;
    if (this.gameState === 'paused' && this.pausedByHidden) return;
    this.audio.setSuspended(false);
  }

  onVisibilityChange = () => {
    if (document.hidden || document.visibilityState === 'hidden') {
      this.handlePageHidden();
    } else {
      this.handlePageVisible();
    }
  };

  onPageHide = () => {
    this.handlePageHidden();
  };

  updateLayout() {
    this.clearSlideOffsets();
    const parent = this.canvas.parentElement || this.canvas;
    const rect = parent.getBoundingClientRect();
    const viewW = Math.max(1, Math.round(rect.width));
    const viewH = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.dpr = dpr;
    this.canvas.width = Math.round(viewW * dpr);
    this.canvas.height = Math.round(viewH * dpr);
    this.canvas.style.width = `${viewW}px`;
    this.canvas.style.height = `${viewH}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.canvasRect = this.canvas.getBoundingClientRect();

    const rows = this.stageConfig.rows;
    const cols = this.stageConfig.cols;
    const isMobile = viewW < 640;
    const probeStyle = this.safeProbe ? getComputedStyle(this.safeProbe) : null;
    const sat = probeStyle ? parseFloat(probeStyle.paddingTop) || 0 : 0;
    const sar = probeStyle ? parseFloat(probeStyle.paddingRight) || 0 : 0;
    const sab = probeStyle ? parseFloat(probeStyle.paddingBottom) || 0 : 0;
    const sal = probeStyle ? parseFloat(probeStyle.paddingLeft) || 0 : 0;
    const topPad = (isMobile ? 96 : 86) + sat;
    const botPad = (isMobile ? 76 : 80) + sab;
    const sideLeft = (isMobile ? 12 : 28) + sal;
    const sideRight = (isMobile ? 12 : 28) + sar;
    const availW = Math.max(200, viewW - sideLeft - sideRight);
    const availH = Math.max(140, viewH - topPad - botPad);

    // Reserve 0.68 cell margin around all 4 sides so outer border link paths stay comfortably inside the frame
    const cellW = availW / (cols + 1.4);
    const cellH = availH / (rows + 1.4);
    const cellSize = Math.max(24, Math.min(78, Math.floor(Math.min(cellW, cellH))));
    const pad = Math.round(cellSize * 0.68);
    const boardW = cols * cellSize + pad * 2;
    const boardH = rows * cellSize + pad * 2;
    const boardX = Math.round(sideLeft + (availW - boardW) / 2);
    const boardY = Math.round(topPad + (availH - boardH) / 2);

    this.layout = { viewW, viewH, boardX, boardY, boardW, boardH, cellSize, pad };

    this.rebuildBgCache();
    this.rebuildBoardCache();
    const grad = this.ctx.createRadialGradient(
      viewW / 2,
      viewH / 2,
      Math.min(viewW, viewH) * 0.34,
      viewW / 2,
      viewH / 2,
      Math.max(viewW, viewH) * 0.72,
    );
    grad.addColorStop(0, 'rgba(255, 48, 72, 0)');
    grad.addColorStop(1, 'rgba(255, 42, 68, 1)');
    this.lowTimeVignette = grad;
    this.wakeLoop();
  }

  rebuildBoardCache() {
    const { boardW, boardH, cellSize, pad } = this.layout;
    const rows = this.stageConfig.rows;
    const cols = this.stageConfig.cols;
    if (boardW <= 0 || boardH <= 0 || rows <= 0 || cols <= 0) return;
    const dpr = this.dpr || 1;
    const margin = 12;
    const totalW = boardW + margin * 2;
    const totalH = boardH + margin * 2;
    const targetW = Math.round(totalW * dpr);
    const targetH = Math.round(totalH * dpr);
    if (!this.boardCache) {
      this.boardCache = document.createElement('canvas');
    }
    const c = this.boardCache;
    if (c.width !== targetW) c.width = targetW;
    if (c.height !== targetH) c.height = targetH;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, totalW, totalH);

    const bx = margin;
    const by = margin;

    // Outer drop shadow
    ctx.fillStyle = 'rgba(2, 10, 30, 0.42)';
    ctx.beginPath();
    ctx.roundRect(bx - 8, by - 2, boardW + 16, boardH + 14, 24);
    ctx.fill();

    // Glossy ocean board frame
    const grad = ctx.createLinearGradient(bx, by, bx, by + boardH);
    grad.addColorStop(0, '#135ba8');
    grad.addColorStop(0.5, '#0b3872');
    grad.addColorStop(1, '#082756');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(bx - 5, by - 5, boardW + 10, boardH + 10, 22);
    ctx.fill();

    ctx.strokeStyle = 'rgba(122, 228, 255, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Inner recessed dark indigo grid trough
    ctx.fillStyle = 'rgba(10, 14, 52, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx + 3, by + 3, boardW - 6, boardH - 6, 16);
    ctx.fill();

    // Recessed cell slots
    const originX = bx + pad;
    const originY = by + pad;
    const slotSize = cellSize * 0.88;
    const slotHalf = cellSize * 0.44;
    const slotRadius = Math.max(6, cellSize * 0.2);

    for (let r = 0; r < rows; r++) {
      const cy = originY + (r + 0.5) * cellSize;
      for (let col = 0; col < cols; col++) {
        const cx = originX + (col + 0.5) * cellSize;
        ctx.fillStyle = (r + col) % 2 === 0 ? 'rgba(26, 48, 112, 0.42)' : 'rgba(18, 36, 92, 0.34)';
        ctx.beginPath();
        ctx.roundRect(cx - slotHalf, cy - slotHalf, slotSize, slotSize, slotRadius);
        ctx.fill();
      }
    }
    this.bgDirty = true;
  }

  rebuildBgCache() {
    const { viewW, viewH } = this.layout;
    if (viewW <= 0 || viewH <= 0) return;
    const dpr = this.dpr || 1;
    const targetW = Math.round(viewW * dpr);
    const targetH = Math.round(viewH * dpr);
    if (!this.bgCache) {
      this.bgCache = document.createElement('canvas');
    }
    const c = this.bgCache;
    if (c.width !== targetW) c.width = targetW;
    if (c.height !== targetH) c.height = targetH;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.bgReady && this.bgImage) {
      ctx.drawImage(this.bgImage, 0, 0, viewW, viewH);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, '#2bb8cc');
      g.addColorStop(0.4, '#136ea3');
      g.addColorStop(1, '#0b2556');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, viewW, viewH);
    }
    const glow = ctx.createRadialGradient(viewW * 0.5, viewH * 0.05, 10, viewW * 0.5, viewH * 0.05, viewW * 0.55);
    glow.addColorStop(0, 'rgba(130, 245, 255, 0.25)');
    glow.addColorStop(1, 'rgba(20, 120, 180, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, viewW, viewH);
    this.bgDirty = true;
    this.wakeLoop();
  }

  cellCenterX(c) {
    return this.layout.boardX + this.layout.pad + (c + 0.5) * this.layout.cellSize;
  }

  cellCenterY(r) {
    return this.layout.boardY + this.layout.pad + (r + 0.5) * this.layout.cellSize;
  }

  hitTestCell(clientX, clientY) {
    const rect = this.canvasRect || this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { boardX, boardY, pad, cellSize } = this.layout;
    const c = Math.floor((sx - boardX - pad) / cellSize);
    const r = Math.floor((sy - boardY - pad) / cellSize);
    if (r < 0 || r >= this.grid.length || c < 0 || c >= (this.grid[0]?.length || 0)) return null;
    if (!this.grid[r][c]) return null;
    return { r, c };
  }

  onPointerMove = (e) => {
    if (this.gameState !== 'playing') return;
    const rect = this.canvasRect || this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { boardX, boardY, pad, cellSize } = this.layout;
    const c = Math.floor((sx - boardX - pad) / cellSize);
    const r = Math.floor((sy - boardY - pad) / cellSize);
    if (r >= 0 && r < this.grid.length && c >= 0 && c < (this.grid[0]?.length || 0) && this.grid[r][c]) {
      this.hoverR = r;
      this.hoverC = c;
    } else {
      this.hoverR = -1;
      this.hoverC = -1;
    }
  };

  onPointerLeave = () => {
    this.hoverR = -1;
    this.hoverC = -1;
  };

  onPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.audio.unlock();
    if (this.gameState !== 'playing' || this.activeLink) return;
    this.canvasRect = this.canvas.getBoundingClientRect();
    const hit = this.hitTestCell(e.clientX, e.clientY);
    if (!hit) {
      this.selected = null;
      return;
    }
    this.selectCell(hit.r, hit.c);
  };

  selectCell(r, c) {
    if (!this.grid[r]?.[c]) return;

    if (!this.selected) {
      this.blockedPair = null;
      this.selected = { r, c };
      this.audio.play('ballClick', 0.38, 1.15);
      return;
    }

    if (this.selected.r === r && this.selected.c === c) {
      this.blockedPair = null;
      this.selected = null;
      this.audio.play('ballClick', 0.3, 0.9);
      return;
    }

    const a = this.selected;
    const b = { r, c };
    const codeA = this.grid[a.r][a.c];
    const codeB = this.grid[b.r][b.c];

    if (codeA !== codeB) {
      // Switch selection immediately for crisp feel
      this.blockedPair = null;
      this.selected = b;
      this.audio.play('ballClick', 0.38, 1.15);
      return;
    }

    const path = findLinkPath(this.grid, a.r, a.c, b.r, b.c);
    if (!path) {
      this.blockedPair = { a, b, timer: 0.45 };
      this.errorFlash = 1.0;
      this.selected = null;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.14);
      this.audio.play('alert', 0.45, 0.95);
      this.spawnTextPopup(this.cellCenterX(b.c), this.cellCenterY(b.r) - 26, this.t('noPathPopup'), '#ff7a82', 1.0, 1.28);
      return;
    }

    // Valid match! Animate connector beam then clear pair
    this.audio.play('ballClick', 0.38, 1.15);
    this.selected = null;
    this.hintPair = null;
    this.hintSpentForMove = false;
    this.tutorialHint = null;
    const color = this.ballColors[codeA] || '#ffe855';
    this.activeLink = {
      path,
      a,
      b,
      code: codeA,
      neonColor: toNeonColor(color, '#00f6ff'),
      age: 0,
      duration: 0.24,
    };

    this.spawnBurst(this.cellCenterX(a.c), this.cellCenterY(a.r), color, 10, 175);
    this.spawnBurst(this.cellCenterX(b.c), this.cellCenterY(b.r), color, 10, 175);
  }

  finishActiveLink() {
    const link = this.activeLink;
    if (!link) return;
    this.activeLink = null;

    const { a, b, code } = link;
    const p1x = this.cellCenterX(a.c);
    const p1y = this.cellCenterY(a.r);
    const p2x = this.cellCenterX(b.c);
    const p2y = this.cellCenterY(b.r);
    this.grid[a.r][a.c] = 0;
    this.grid[b.r][b.c] = 0;

    this.remainingPairs = Math.floor(countRemaining(this.grid) / 2);
    if (this.remainingPairs > 0 && !this.save.zenMode && this.timeLeft <= 0) {
      this.finalizeEnd(false);
      return;
    }

    this.spawnTileBurst(p1x, p1y, code, 0.22);
    this.spawnTileBurst(p2x, p2y, code, 0.22);

    this.audio.play('burst', 0.58);

    // Apply stage gravity shift & enqueue smooth visual slide offsets (preserving in-flight offsets)
    const cols = this.stageConfig.cols;
    for (const pt of [a, b]) {
      const k = pt.r * cols + pt.c;
      const old = this.slideOffsets.get(k);
      if (old) {
        this.slideOffsets.delete(k);
        this.slidePool.push(old);
      }
    }
    const moves = applyGravity(this.grid, this.stageConfig.gravity);
    if (moves.length > 0) {
      const oldOffsets = this.slideOffsets;
      const movedFrom = new Set();
      const movedTo = new Set();
      for (let i = 0; i < moves.length; i++) {
        movedFrom.add(moves[i].fromR * cols + moves[i].fromC);
        movedTo.add(moves[i].toR * cols + moves[i].toC);
      }
      const nextOffsets = new Map();
      // Keep offsets for stationary tiles
      for (const [key, off] of oldOffsets) {
        if (!movedFrom.has(key) && !movedTo.has(key)) {
          nextOffsets.set(key, off);
        }
      }
      // Compute combined offsets for moved tiles without mutating oldOffsets during read
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const prevOff = oldOffsets.get(m.fromR * cols + m.fromC);
        const toKey = m.toR * cols + m.toC;
        const off = this.slidePool.length > 0 ? this.slidePool.pop() : { dx: 0, dy: 0 };
        off.dx = (prevOff ? prevOff.dx : 0) + (m.fromC - m.toC) * this.layout.cellSize;
        off.dy = (prevOff ? prevOff.dy : 0) + (m.fromR - m.toR) * this.layout.cellSize;
        nextOffsets.set(toKey, off);
      }
      // Recycle retired oldOffset objects back into the pool
      for (const [key, off] of oldOffsets) {
        if (movedFrom.has(key) || movedTo.has(key)) {
          this.slidePool.push(off);
        }
      }
      this.slideOffsets = nextOffsets;
    }

    if (this.remainingPairs <= 0) {
      this.finalizeEnd(true);
      return;
    }

    // Auto-shuffle if no valid pairs remain (deadlock protection)
    if (!findAnySolution(this.grid)) {
      this.autoShuffle();
    } else {
      this.refreshTutorialHint();
    }

    this.emitHud();
  }

  finalizeEnd(won) {
    if (this.gameState === 'gameover') return;
    this.outcome = won ? 'win' : 'lose';
    this.gameState = 'gameover';
    this.bgDirty = true;
    this.hadGameoverEffects = false;
    this.selected = null;
    this.hoverR = -1;
    this.hoverC = -1;
    this.hintPair = null;
    this.hintSpentForMove = false;
    this.tutorialHint = null;
    this.blockedPair = null;
    this.errorFlash = 0;
    this.audio.playMusic('none');
    const totalCells = this.stageConfig.rows * this.stageConfig.cols;
    this.starsEarned =
      won && (this.save.zenMode || this.zenUsedInStage)
        ? 1
        : calculateStars(this.timeLeft, this.totalTime, won, totalCells);

    if (won) {
      this.save = recordStageResult(this.save, this.stageId, this.starsEarned);
      writeSave(this.save);
      this.audio.play('win', 0.68);
      this.spawnBurst(this.layout.viewW / 2, this.layout.viewH * 0.42, '#ffe455', 26, 260);
      this.spawnBurst(this.layout.viewW / 2, this.layout.viewH * 0.45, '#5ef2ff', 22, 240);
    } else {
      this.audio.play('lose', 0.65);
    }

    this.syncBodyState();
    this.emitHud();
  }

  spawnTileBurst(x, y, code, duration = 0.22) {
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i];
      if (!b.active) {
        b.active = true;
        b.x = x;
        b.y = y;
        b.code = code;
        b.age = 0;
        b.duration = duration;
        return;
      }
    }
  }

  hasActiveEffects() {
    if (this.shakeTrauma > 0.001) return true;
    for (let i = 0; i < this.particles.length; i++) {
      if (this.particles[i].active) return true;
    }
    for (let i = 0; i < this.popups.length; i++) {
      if (this.popups[i].active) return true;
    }
    for (let i = 0; i < this.bursts.length; i++) {
      if (this.bursts[i].active) return true;
    }
    return false;
  }

  spawnParticle(opts) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = opts.x;
        p.y = opts.y;
        p.vx = opts.vx;
        p.vy = opts.vy;
        p.size = opts.size;
        p.color = opts.color;
        p.age = 0;
        p.life = opts.life;
        p.gravity = opts.gravity ?? 260;
        return;
      }
    }
  }

  spawnBurst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const m = speed * (0.45 + Math.random() * 0.75);
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(a) * m,
        vy: Math.sin(a) * m - 30,
        size: 3 + Math.random() * 4.5,
        color,
        life: 0.32 + Math.random() * 0.28,
        gravity: 300,
      });
    }
  }

  spawnTextPopup(x, y, text, color, scale = 1, duration = 1.05) {
    for (const pop of this.popups) {
      if (!pop.active) {
        pop.active = true;
        pop.x = x;
        pop.y = y;
        pop.vy = -42;
        pop.age = 0;
        pop.duration = duration;
        pop.scale = scale;
        pop.text = text;
        pop.color = color;
        return;
      }
    }
  }

  shouldAnimate() {
    if (this.destroyed) return false;
    if (this.gameState === 'playing') return true;
    if (this.gameState === 'gameover') {
      return this.hasActiveEffects() || this.hadGameoverEffects;
    }
    return false;
  }

  wakeLoop() {
    if (this.destroyed || this.rafId !== null) return;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.tickFn);
  }

  tick(now) {
    this.rafId = null;
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.update(dt);
    this.render();
    if (this.shouldAnimate()) {
      this.rafId = requestAnimationFrame(this.tickFn);
    }
  }

  update(dt) {
    if (this.gameState === 'paused' || this.gameState === 'title') return;

    this.elapsed += dt;

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
    this.errorFlash = Math.max(0, this.errorFlash - dt * 2.4);

    // Update particles & popups even on gameover for celebration
    for (const p of this.particles) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.age += dt;
      if (pop.age >= pop.duration) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.94, dt * 60);
    }

    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.duration) b.active = false;
    }

    if (this.gameState !== 'playing') return;

    // Ease cell slide animations after gravity shifts
    if (this.slideOffsets.size > 0) {
      const f = Math.min(1, dt * 13);
      for (const [key, off] of this.slideOffsets) {
        off.dx *= 1 - f;
        off.dy *= 1 - f;
        if (Math.abs(off.dx) < 0.6 && Math.abs(off.dy) < 0.6) {
          this.slideOffsets.delete(key);
          this.slidePool.push(off);
        }
      }
    }

    if (this.hintPair) {
      this.hintPair.timer -= dt;
      if (this.hintPair.timer <= 0) this.hintPair = null;
    }

    if (this.blockedPair) {
      this.blockedPair.timer -= dt;
      if (this.blockedPair.timer <= 0) this.blockedPair = null;
    }

    // Countdown timer (paused in Zen mode) — tick before finishActiveLink so a
    // non-last pair completing on the exact expiry frame ends cleanly without burst+lose overlap.
    if (!this.save.zenMode) {
      const prevSec = Math.ceil(this.timeLeft);
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= LOW_TIME_SECONDS && this.timeLeft > 0) {
        this.lowTimeBeepTimer -= dt;
        if (this.lowTimeBeepTimer <= 0) {
          this.lowTimeBeepTimer = 1.0;
          this.audio.play('alarm', 0.25);
        }
      }
      if (Math.ceil(this.timeLeft) !== prevSec) {
        this.emitHud();
      }
    }

    if (this.activeLink) {
      this.activeLink.age += dt;
      if (this.activeLink.age >= this.activeLink.duration) {
        this.finishActiveLink();
        if (this.gameState !== 'playing') return;
      }
    }

    if (!this.save.zenMode && this.timeLeft <= 0 && !this.activeLink) {
      this.finalizeEnd(false);
    }
  }

  render() {
    const isStaticState = this.gameState === 'title' || this.gameState === 'paused';
    let isIdleGameover = false;
    if (this.gameState === 'gameover') {
      const hasEffects = this.hasActiveEffects();
      if (hasEffects) {
        this.hadGameoverEffects = true;
      } else if (this.hadGameoverEffects) {
        this.hadGameoverEffects = false;
        this.bgDirty = true;
      } else {
        isIdleGameover = true;
      }
    }
    if ((isStaticState || isIdleGameover) && !this.bgDirty) return;
    this.bgDirty = false;

    const ctx = this.ctx;
    const { viewW, viewH, boardX, boardY, boardW, boardH, cellSize } = this.layout;

    // 1. Ocean backdrop
    if (this.bgCache) {
      ctx.drawImage(this.bgCache, 0, 0, viewW, viewH);
    } else {
      ctx.fillStyle = '#0d4e8c';
      ctx.fillRect(0, 0, viewW, viewH);
    }

    if (isStaticState) return;

    const shakeMag = this.shakeTrauma * this.shakeTrauma * 9;
    const sx = shakeMag > 0 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
    const sy = shakeMag > 0 ? (Math.random() - 0.5) * 2 * shakeMag : 0;

    ctx.save();
    ctx.translate(sx, sy);

    // 2. Cached board frame & recessed cell slots
    const margin = 12;
    if (this.boardCache) {
      ctx.drawImage(this.boardCache, boardX - margin, boardY - margin, boardW + margin * 2, boardH + margin * 2);
    } else {
      ctx.fillStyle = '#0b3872';
      ctx.beginPath();
      ctx.roundRect(boardX - 5, boardY - 5, boardW + 10, boardH + 10, 22);
      ctx.fill();
    }

    // 2.5 Soft red visual glow on board frame for low time & mismatch errors
    const lowTimeAlpha =
      this.gameState === 'playing' && !this.save.zenMode && this.timeLeft <= LOW_TIME_SECONDS && this.timeLeft > 0
        ? Math.max(0, Math.min(1, (LOW_TIME_SECONDS - this.timeLeft) / 10)) *
          (0.45 + 0.55 * Math.abs(Math.sin(this.elapsed * (3.2 + (LOW_TIME_SECONDS - this.timeLeft) * 0.2))))
        : 0;
    const redGlow = Math.max(lowTimeAlpha, this.errorFlash);
    if (redGlow > 0.01) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 72, 92, ${(redGlow * 0.85).toFixed(3)})`;
      ctx.lineWidth = 4 + redGlow * 4;
      ctx.shadowColor = 'rgba(255, 58, 82, 0.9)';
      ctx.shadowBlur = 16 + redGlow * 18;
      ctx.beginPath();
      ctx.roundRect(boardX - 4, boardY - 4, boardW + 8, boardH + 8, 22);
      ctx.stroke();
      ctx.restore();
    }

    const rows = this.grid.length;
    const cols = rows > 0 ? this.grid[0].length : 0;
    const originX = boardX + this.layout.pad;
    const originY = boardY + this.layout.pad;
    const slotSize = cellSize * 0.88;
    const slotHalf = cellSize * 0.44;

    // 4. Hint path preview (manual booster or persistent Stage 1 tutorial hint)
    const activeHint = this.hintPair || (this.isTutorialStageActive() ? this.tutorialHint : null);
    const isTutorialOnly = !this.hintPair && Boolean(activeHint);
    if (activeHint) {
      const hAlpha = isTutorialOnly
        ? 0.42 + 0.30 * Math.sin(this.elapsed * 5.2)
        : 0.65 + 0.35 * Math.sin(this.elapsed * 9);
      this.drawLinkPath(ctx, activeHint.path, '#00f6ff', hAlpha, isTutorialOnly ? 4.5 : 5.5);
    }

    // 5. Tiles (30 ball textures)
    const tileDrawSize = cellSize * 0.84;
    const hasSlides = this.slideOffsets.size > 0;
    const hiRadius = Math.max(8, cellSize * 0.22);
    for (let r = 0; r < rows; r++) {
      const baseY = originY + (r + 0.5) * cellSize;
      const row = this.grid[r];
      const rowKeyBase = r * cols;
      for (let c = 0; c < cols; c++) {
        const code = row[c];
        if (!code) continue;

        const baseX = originX + (c + 0.5) * cellSize;
        const slide = hasSlides ? this.slideOffsets.get(rowKeyBase + c) : null;
        const px = slide ? baseX + slide.dx : baseX;
        const py = slide ? baseY + slide.dy : baseY;

        const isSel = this.selected && this.selected.r === r && this.selected.c === c;
        const isHover = this.hoverR === r && this.hoverC === c;
        const isHint =
          activeHint &&
          ((activeHint.a.r === r && activeHint.a.c === c) ||
            (activeHint.b.r === r && activeHint.b.c === c));
        const isBlocked =
          this.blockedPair &&
          ((this.blockedPair.a.r === r && this.blockedPair.a.c === c) ||
            (this.blockedPair.b.r === r && this.blockedPair.b.c === c));

        // Selection / hint / hover highlight ring
        if (isSel || isHint || isBlocked) {
          const pulse = 1 + Math.sin(this.elapsed * (isSel ? 8 : 11)) * 0.08;
          ctx.save();
          ctx.fillStyle = isSel
            ? 'rgba(255, 230, 80, 0.34)'
            : isBlocked
              ? 'rgba(255, 82, 92, 0.35)'
              : 'rgba(94, 246, 255, 0.32)';
          ctx.strokeStyle = isSel ? '#ffe855' : isBlocked ? '#ff6470' : '#78ffff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(
            px - cellSize * 0.45 * pulse,
            py - cellSize * 0.45 * pulse,
            cellSize * 0.9 * pulse,
            cellSize * 0.9 * pulse,
            hiRadius,
          );
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (isHover) {
          ctx.fillStyle = 'rgba(130, 228, 255, 0.16)';
          ctx.beginPath();
          ctx.roundRect(px - slotHalf, py - slotHalf, slotSize, slotSize, hiRadius);
          ctx.fill();
        }

        const scale = isSel ? 1.12 : isHover ? 1.05 : isHint ? 1 + Math.sin(this.elapsed * 10) * 0.08 : 1;
        const size = tileDrawSize * scale;

        const drawn = this.drawBall(ctx, code, px, py, size);
        if (!drawn) {
          ctx.fillStyle = this.ballColors[code] || '#ff4d6d';
          ctx.beginPath();
          ctx.arc(px, py, size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 6. Active glowing neon link beam between matched pair!
    if (this.activeLink) {
      const t = this.activeLink.age / this.activeLink.duration;
      const alpha = 1 - t * 0.3;
      this.drawLinkPath(ctx, this.activeLink.path, this.activeLink.neonColor, alpha, 5.5);
    }

    // 7. Pooled bursting tiles
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i];
      if (!b.active) continue;
      const t = b.age / b.duration;
      const size = tileDrawSize * (1 + t * 0.65);
      this.drawBall(ctx, b.code, b.x, b.y, size, 1 - t);
    }

    // 8. Pooled particles
    ctx.save();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = 1 - p.age / p.life;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 9. Floating text popups
    let lastFontPx = -1;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(6, 20, 56, 0.94)';
    for (let i = 0; i < this.popups.length; i++) {
      const pop = this.popups[i];
      if (!pop.active || !pop.text) continue;
      const t = pop.age / pop.duration;
      const alpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
      const popIn = t < 0.14 ? 0.6 + (t / 0.14) * 0.52 : t < 0.24 ? 1.12 - ((t - 0.14) / 0.1) * 0.12 : 1;
      const s = pop.scale * popIn;
      const fontPx = Math.round(23 * s);

      ctx.globalAlpha = Math.max(0, alpha);
      if (fontPx !== lastFontPx) {
        lastFontPx = fontPx;
        ctx.font = `900 ${fontPx}px system-ui, -apple-system, sans-serif`;
      }
      ctx.lineWidth = Math.max(5, Math.round(5.5 * s));
      const margin = 12;
      const maxWidth = Math.max(80, viewW - margin * 2);
      const measured = ctx.measureText(pop.text).width;
      const halfW = Math.min(measured, maxWidth) / 2;
      const clampedX = Math.max(margin + halfW, Math.min(viewW - margin - halfW, pop.x));
      ctx.strokeText(pop.text, clampedX, pop.y, maxWidth);
      ctx.fillStyle = pop.color || '#ffe855';
      ctx.fillText(pop.text, clampedX, pop.y, maxWidth);
    }
    ctx.restore();

    ctx.restore();

    // 10. Subtle screen-edge pulse vignette when timer is almost out
    if (lowTimeAlpha > 0.05 && this.lowTimeVignette) {
      ctx.save();
      ctx.globalAlpha = lowTimeAlpha * 0.24;
      ctx.fillStyle = this.lowTimeVignette;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }
  }

  drawLinkPath(ctx, path, neonColor, alpha, width) {
    if (!path || path.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (let i = 0; i < path.length; i++) {
      const pt = path[i];
      const px = this.cellCenterX(pt.c);
      const py = this.cellCenterY(pt.r);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }

    const baseAlpha = Math.max(0, Math.min(1, alpha));

    // Additive multi-layer neon tube (crisp glow with zero blur overhead)
    ctx.strokeStyle = neonColor;
    ctx.globalAlpha = baseAlpha * 0.16;
    ctx.lineWidth = width * 3.1;
    ctx.stroke();

    ctx.globalAlpha = baseAlpha * 0.28;
    ctx.lineWidth = width * 2.0;
    ctx.stroke();

    ctx.globalAlpha = baseAlpha * 0.58;
    ctx.lineWidth = width * 1.15;
    ctx.stroke();

    ctx.globalAlpha = baseAlpha * 0.92;
    ctx.lineWidth = Math.max(3, width * 0.68);
    ctx.stroke();

    // White-hot plasma core
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = baseAlpha;
    ctx.lineWidth = Math.max(2, width * 0.3);
    ctx.stroke();

    // Glowing neon corner orbs
    const haloR = Math.max(7, width * 1.25);
    const midR = Math.max(4.5, width * 0.72);
    const coreR = Math.max(2.2, width * 0.34);
    for (let i = 0; i < path.length; i++) {
      const pt = path[i];
      const nx = this.cellCenterX(pt.c);
      const ny = this.cellCenterY(pt.r);
      ctx.fillStyle = neonColor;
      ctx.globalAlpha = baseAlpha * 0.26;
      ctx.beginPath();
      ctx.arc(nx, ny, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = baseAlpha * 0.72;
      ctx.beginPath();
      ctx.arc(nx, ny, midR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      ctx.arc(nx, ny, coreR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
