const starYellowUrl = new URL('./assets/ui/level_cell_star_yellow-hd.png', import.meta.url).href;
const starGrayUrl = new URL('./assets/ui/level_cell_star_gray-hd.png', import.meta.url).href;
import { LinkUpEngine } from './game/engine.js';
import { STAGES } from './game/rules.js';
import { isStageUnlocked } from './game/storage.js';
import { LANGUAGES, translate } from './game/i18n.js';
import { BALL_STYLE_ICONS, BALL_STYLE_IDS } from './game/ballStyles.js';

const ICONS = {
  play: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="currentColor" aria-hidden="true"><path d="M6.5 4.2c0-1.1 1.2-1.8 2.2-1.2l11.2 7.8c.9.6.9 2 0 2.6L8.7 21.2c-1 .6-2.2-.1-2.2-1.2V4.2z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.5"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.5"/></svg>`,
  restart: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.8"/><path d="M4 4v4.8h4.8"/></svg>`,
  levels: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/></svg>`,
  home: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="currentColor" aria-hidden="true"><path d="M12 3.2 3.5 10.6h2.3V20a1 1 0 0 0 1 1h3.7v-5.5h3V21h3.7a1 1 0 0 0 1-1v-9.4h2.3L12 3.2z"/></svg>`,
  close: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>`,
  hint: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="m16 9 5 6m0-6-5 6" stroke="#ff8282" stroke-width="2.6"/></svg>`,
  musicOn: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3" fill="currentColor"/><circle cx="18" cy="16" r="3" fill="currentColor"/></svg>`,
  musicOff: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3" fill="currentColor"/><circle cx="18" cy="16" r="3" fill="currentColor"/><path d="m3 3 18 18" stroke="#ff8282" stroke-width="2.6"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/></svg>`,
  infinity: `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>`,
  check: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5"/></svg>`,
  rotatePhone: `<svg viewBox="0 0 64 64" class="rotate-icon" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="19" y="8" width="26" height="48" rx="5"/><path d="M28 49h8"/><path d="M12 22A22 22 0 0 1 20 9"/><path d="m11 16 1 6 6-1"/></svg>`,
};

const RING_RADIUS = 50;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const app = document.getElementById('app');
app.innerHTML = `
  <main class="relative w-full h-full overflow-hidden select-none bg-[#0b2556]">
    <canvas id="game-canvas" class="block w-full h-full cursor-pointer"></canvas>
    <div id="ui-layer" class="fixed inset-0 z-10 pointer-events-none"></div>
    <div id="modal-layer" class="fixed inset-0 z-20 pointer-events-none"></div>
    <div id="loading-overlay" class="loading-overlay" role="status" aria-live="polite">
      <div class="loading-ring-wrap">
        <svg class="loading-ring-svg" viewBox="-12 -12 144 144" aria-hidden="true">
          <defs>
            <linearGradient id="loadingGrooveRimGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="rgba(4, 8, 16, 0.55)" />
              <stop offset="45%" stop-color="rgba(12, 22, 38, 0.15)" />
              <stop offset="100%" stop-color="rgba(155, 200, 255, 0.18)" />
            </linearGradient>
            <linearGradient id="loadingGrooveGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#09101d" />
              <stop offset="55%" stop-color="#0f1b2e" />
              <stop offset="100%" stop-color="#172842" />
            </linearGradient>
            <filter id="loadingGrooveInset" x="-25%" y="-25%" width="150%" height="150%">
              <feOffset dx="0" dy="2.2" in="SourceAlpha" result="offShadow" />
              <feGaussianBlur stdDeviation="2" in="offShadow" result="blurShadow" />
              <feComposite operator="out" in="SourceAlpha" in2="blurShadow" result="invShadow" />
              <feFlood flood-color="#02050b" flood-opacity="0.92" result="shadowColor" />
              <feComposite operator="in" in="shadowColor" in2="invShadow" result="topInnerShadow" />
              <feOffset dx="0" dy="-1.4" in="SourceAlpha" result="offLight" />
              <feGaussianBlur stdDeviation="1.4" in="offLight" result="blurLight" />
              <feComposite operator="out" in="SourceAlpha" in2="blurLight" result="invLight" />
              <feFlood flood-color="#9cc6ff" flood-opacity="0.22" result="lightColor" />
              <feComposite operator="in" in="lightColor" in2="invLight" result="bottomInnerLight" />
              <feMerge>
                <feMergeNode in="SourceGraphic" />
                <feMergeNode in="topInnerShadow" />
                <feMergeNode in="bottomInnerLight" />
              </feMerge>
            </filter>
          </defs>
          <circle class="loading-ring-rim" cx="60" cy="60" r="${RING_RADIUS}" stroke="url(#loadingGrooveRimGrad)" />
          <circle class="loading-ring-track" cx="60" cy="60" r="${RING_RADIUS}" stroke="url(#loadingGrooveGrad)" filter="url(#loadingGrooveInset)" />
          <circle id="loading-ring-progress" class="loading-ring-progress" cx="60" cy="60" r="${RING_RADIUS}" transform="rotate(-90 60 60)" stroke-dasharray="${RING_CIRCUMFERENCE}" stroke-dashoffset="${RING_CIRCUMFERENCE}" />
        </svg>
        <span id="loading-percent" class="loading-percent">0%</span>
      </div>
    </div>
    <div id="rotate-overlay" class="rotate-overlay" role="alert" aria-live="assertive">
      ${ICONS.rotatePhone}
      <p id="rotate-text" class="rotate-text" data-rtl-text>Rotate device to portrait</p>
    </div>
  </main>
`;

const canvas = document.getElementById('game-canvas');
const uiLayer = document.getElementById('ui-layer');
const modalLayer = document.getElementById('modal-layer');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingProgressEl = document.getElementById('loading-ring-progress');
const loadingPercentEl = document.getElementById('loading-percent');
const rotateTextEl = document.getElementById('rotate-text');

function updateLoadingProgress(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
  loadingProgressEl.style.strokeDashoffset = String(offset);
  loadingPercentEl.textContent = `${clamped}%`;
}

const preloadedUiImages = [];

function preloadUiImages(urls, onStep) {
  return Promise.all(
    urls.map(
      (url) =>
        new Promise((resolve) => {
          const img = new Image();
          preloadedUiImages.push(img);
          const finish = () => {
            onStep();
            resolve();
          };
          img.onload = () => {
            if (typeof img.decode === 'function') {
              img.decode().then(finish, finish);
            } else {
              finish();
            }
          };
          img.onerror = finish;
          img.src = url;
        }),
    ),
  );
}

let engine = null;
let currentHud = null;
let isLoading = true;
let stagesOpen = false;
let languageOpen = false;
let styleOpen = false;
let resetConfirmOpen = false;
let pendingStyleAfterLanguage = false;
let mountedHudMode = 'none';
let mountedHudLang = '';
let renderedModalKey = 'none';
let stagesResizeObserver = null;

function t(key, vars) {
  return translate(currentHud?.language || 'en', key, vars);
}

function starImg(filled, sizeClass = 'w-4 h-4') {
  return `<img src="${filled ? starYellowUrl : starGrayUrl}" alt="" class="${sizeClass} object-contain" draggable="false" />`;
}

function renderTitle(hud) {
  mountedHudMode = 'title';
  mountedHudLang = hud.language;
  const save = engine.getSaveData();
  const completed = Object.values(save.stages).filter((r) => r && r.stars > 0).length;
  uiLayer.innerHTML = `
    <div class="fixed inset-0 flex flex-col items-center justify-between safe-title pointer-events-none">
      <div class="w-full max-w-5xl flex items-center justify-between pointer-events-auto">
        <div class="ocean-panel rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-bold text-cyan-100 tabular-nums" data-rtl-text>
          ${t('levelsProgress', { done: completed, total: hud.totalStages })}
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-title-music" type="button" aria-label="${hud.musicMuted ? t('musicOn') : t('musicOff')}" class="ocean-panel w-10 h-10 rounded-xl flex items-center justify-center text-cyan-100 hover:brightness-110 active:scale-95 transition cursor-pointer">
            ${hud.musicMuted ? ICONS.musicOff : ICONS.musicOn}
          </button>
          <button id="btn-title-sound" type="button" aria-label="${hud.soundMuted ? t('soundOn') : t('soundOff')}" class="ocean-panel w-10 h-10 rounded-xl flex items-center justify-center text-cyan-100 hover:brightness-110 active:scale-95 transition cursor-pointer">
            ${hud.soundMuted ? ICONS.soundOff : ICONS.soundOn}
          </button>
        </div>
      </div>

      <div class="flex flex-col items-center justify-center gap-3 sm:gap-4 pointer-events-auto max-w-md w-full">
        <div class="flex flex-col items-center">
          <h1 class="game-title select-none">${t('gameTitleLine1')}<br />${t('gameTitleLine2')}</h1>
        </div>

        <div class="ocean-panel rounded-2xl px-4 py-3 max-w-[340px] w-full flex flex-col items-center gap-1">
          <span class="text-xs sm:text-sm font-bold text-cyan-100 text-center hud-stroke" data-rtl-text>${t('ruleText')}</span>
          <span class="text-xs sm:text-sm font-bold text-cyan-100/90 text-center hud-stroke" data-rtl-text>${t('ruleMaxTurns')}</span>
        </div>

        <div class="flex flex-col items-center gap-3 w-full max-w-[260px]">
          <button id="btn-start" data-start="true" type="button" class="btn-gold w-full py-3 sm:py-3.5 px-6 rounded-2xl font-black text-xl tracking-wide flex items-center justify-center gap-2.5 transition cursor-pointer">
            ${ICONS.play}<span>${t('play')}</span>
          </button>
          <div class="flex flex-col gap-2 w-full">
            <button id="btn-open-stages" type="button" class="btn-ocean w-full py-2.5 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer">
              ${ICONS.levels}<span data-rtl-text>${t('selectLevelBtn', { total: hud.totalStages })}</span>
            </button>
            <button id="btn-title-zen" type="button" aria-pressed="${hud.zenMode ? 'true' : 'false'}" class="btn-ocean zen-toggle ${hud.zenMode ? 'is-active' : ''} w-full py-2.5 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer">
              ${ICONS.infinity}<span data-rtl-text>${t('zenMode')}</span>
              <span class="zen-toggle-check" aria-hidden="true">${ICONS.check}</span>
            </button>
            <button id="btn-title-style" type="button" class="btn-ocean w-full py-2.5 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer">
              <img src="${BALL_STYLE_ICONS[hud.ballStyle] || BALL_STYLE_ICONS[1]}" alt="" class="w-5 h-5 object-contain" draggable="false" />
              <span data-rtl-text>${t('ballStyle')}</span>
            </button>
            <button id="btn-title-lang" type="button" class="btn-ocean w-full py-2.5 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer">
              ${ICONS.globe}<span data-rtl-text>${t('language')}</span>
            </button>
          </div>
        </div>
      </div>

      <div aria-hidden="true"></div>
    </div>
  `;

  document.getElementById('btn-start').onclick = (e) => {
    e.currentTarget.blur();
    engine.startStage(hud.stageId);
  };
  document.getElementById('btn-open-stages').onclick = () => {
    stagesOpen = true;
    renderAll(currentHud);
  };
  document.getElementById('btn-title-zen').onclick = (e) => {
    e.currentTarget.blur();
    engine.toggleZenMode();
  };
  document.getElementById('btn-title-style').onclick = (e) => {
    e.currentTarget.blur();
    styleOpen = true;
    renderAll(currentHud);
  };
  document.getElementById('btn-title-lang').onclick = (e) => {
    e.currentTarget.blur();
    languageOpen = true;
    renderAll(currentHud);
  };
  document.getElementById('btn-title-music').onclick = (e) => {
    e.currentTarget.blur();
    engine.toggleMusicMute();
  };
  document.getElementById('btn-title-sound').onclick = (e) => {
    e.currentTarget.blur();
    engine.toggleSoundMute();
  };
}

function mountPlayingHud(hud) {
  mountedHudMode = 'playing';
  mountedHudLang = hud.language;
  uiLayer.innerHTML = `
    <div class="fixed inset-0 flex flex-col justify-between safe-hud pointer-events-none">
      <div class="hud-top flex items-start justify-between gap-2 w-full">
        <div class="hud-stats ocean-panel rounded-2xl px-3 sm:px-4 py-1.5 sm:py-2 flex items-center gap-3 sm:gap-4 pointer-events-auto">
          <div class="flex flex-col leading-none">
            <span class="text-[10px] font-bold text-cyan-200/80 uppercase tracking-wider">${t('stageLabel')}</span>
            <span id="hud-stage" data-testid="hud-stage" class="hud-stats-val text-lg sm:text-2xl font-black text-amber-300 tabular-nums hud-stroke">1</span>
          </div>
          <div class="w-px h-7 bg-cyan-300/30"></div>
          <div class="flex flex-col leading-none">
            <span class="text-[10px] font-bold text-cyan-200/80 uppercase tracking-wider">${t('pairsLabel')}</span>
            <span id="hud-pairs" data-testid="hud-pairs" class="hud-stats-val text-lg sm:text-2xl font-black text-cyan-100 tabular-nums hud-stroke">0/0</span>
          </div>
        </div>

        <div class="hud-actions flex items-center gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
          <button id="btn-music" type="button" tabindex="-1" aria-label="" class="hud-action-btn ocean-panel w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-cyan-100 hover:brightness-110 active:scale-95 transition cursor-pointer"></button>
          <button id="btn-sound" type="button" tabindex="-1" aria-label="" class="hud-action-btn ocean-panel w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-cyan-100 hover:brightness-110 active:scale-95 transition cursor-pointer"></button>
          <button id="btn-restart" type="button" tabindex="-1" aria-label="${t('restartAria')}" class="hud-action-btn ocean-panel w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-cyan-100 hover:brightness-110 active:scale-95 transition cursor-pointer">
            ${ICONS.restart}
          </button>
          <button id="btn-pause" type="button" tabindex="-1" aria-label="${t('pauseAria')}" class="hud-action-btn ocean-panel w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-amber-300 hover:brightness-110 active:scale-95 transition cursor-pointer">
            ${ICONS.pause}
          </button>
        </div>
      </div>

      <div class="flex items-center justify-center gap-2 sm:gap-3 w-full pb-1">
        <div class="ocean-panel rounded-2xl px-3 h-10 flex items-center gap-2.5 flex-1 min-w-0 max-w-[290px] sm:max-w-[330px] pointer-events-auto">
          <span id="hud-time-text" data-testid="hud-time" data-rtl-text class="text-xs font-black tabular-nums hud-stroke min-w-[40px] text-white">0</span>
          <div class="timer-track">
            <div class="h-3 rounded-full bg-[#061c42] border border-cyan-300/35 overflow-hidden">
              <div id="hud-timer-bar" class="h-full rounded-full transition-[width] bg-gradient-to-r from-emerald-400"></div>
            </div>
            <img id="hud-star-1" src="${starGrayUrl}" alt="" aria-hidden="true" class="timer-star" style="left: 0%;" draggable="false" />
            <img id="hud-star-2" src="${starGrayUrl}" alt="" aria-hidden="true" class="timer-star" draggable="false" />
            <img id="hud-star-3" src="${starGrayUrl}" alt="" aria-hidden="true" class="timer-star" draggable="false" />
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0 pointer-events-auto">
          <button id="btn-hint" type="button" tabindex="-1" aria-label="${t('hintAria')}" class="ocean-panel rounded-2xl px-3 h-10 flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-cyan-100 hover:brightness-110 active:scale-95 transition cursor-pointer">
            ${ICONS.hint}<span class="hidden sm:inline">${t('hintBtn')}</span>
            <span id="hud-hints" data-testid="hud-hints" class="min-w-[20px] h-5 px-1 rounded-full bg-black/45 text-white text-[11px] flex items-center justify-center tabular-nums">0</span>
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-music').onclick = (e) => { e.currentTarget.blur(); engine.toggleMusicMute(); };
  document.getElementById('btn-sound').onclick = (e) => { e.currentTarget.blur(); engine.toggleSoundMute(); };
  document.getElementById('btn-restart').onclick = (e) => { e.currentTarget.blur(); engine.restartStage(); };
  document.getElementById('btn-pause').onclick = (e) => { e.currentTarget.blur(); engine.pauseGame(); };
  document.getElementById('btn-hint').onclick = (e) => { e.currentTarget.blur(); engine.useHint(); };
}

function renderPlayingHud(hud) {
  if (mountedHudMode !== 'playing' || mountedHudLang !== hud.language) mountPlayingHud(hud);

  const timeSec = Math.ceil(hud.timeLeft);
  const isZen = Boolean(hud.zenMode);
  const timerColor = isZen
    ? 'timer-bar-zen'
    : hud.timeRatio < 0.22
      ? 'bg-gradient-to-r from-rose-500 timer-low'
      : hud.timeRatio < 0.48
        ? 'bg-gradient-to-r from-amber-400'
        : 'bg-gradient-to-r from-emerald-400';

  document.getElementById('hud-stage').textContent = String(hud.stageId);
  document.getElementById('hud-pairs').textContent = `${hud.pairsLeft}/${hud.totalPairs}`;

  const timeText = document.getElementById('hud-time-text');
  timeText.textContent = isZen ? '∞' : t('secShort', { n: timeSec });
  timeText.className = `font-black tabular-nums hud-stroke min-w-[40px] ${isZen ? 'zen-infinity-label text-cyan-200' : `text-xs ${hud.lowTime ? 'text-rose-300' : 'text-white'}`}`;

  const timerBar = document.getElementById('hud-timer-bar');
  timerBar.className = `h-full rounded-full transition-[width] ${timerColor}`;
  timerBar.style.width = isZen ? '100%' : `${Math.max(0, Math.min(100, Math.round(hud.timeRatio * 100)))}%`;

  const starStates = [
    { id: 'hud-star-1', pos: 0, lit: isZen ? true : hud.timeLeft > 0 },
    { id: 'hud-star-2', pos: hud.starTwo * 100, lit: !isZen && hud.timeLeft > 0 && hud.timeRatio >= hud.starTwo },
    { id: 'hud-star-3', pos: hud.starThree * 100, lit: !isZen && hud.timeLeft > 0 && hud.timeRatio >= hud.starThree },
  ];
  for (const s of starStates) {
    const el = document.getElementById(s.id);
    const posStr = `${s.pos.toFixed(1)}%`;
    if (el.dataset.pos !== posStr) {
      el.dataset.pos = posStr;
      el.style.left = posStr;
    }
    const litStr = isZen ? 'zen' : s.lit ? '1' : '0';
    if (el.dataset.lit !== litStr) {
      el.dataset.lit = litStr;
      el.src = s.lit ? starYellowUrl : starGrayUrl;
      el.className = isZen ? 'timer-star hidden' : s.lit ? 'timer-star' : 'timer-star timer-star-off';
    }
  }

  document.getElementById('hud-hints').textContent = String(hud.hints);

  const btnMusic = document.getElementById('btn-music');
  const musicLabel = hud.musicMuted ? t('musicOn') : t('musicOff');
  if (!btnMusic.firstElementChild || btnMusic.getAttribute('aria-label') !== musicLabel) {
    btnMusic.setAttribute('aria-label', musicLabel);
    btnMusic.innerHTML = hud.musicMuted ? ICONS.musicOff : ICONS.musicOn;
  }

  const btnSound = document.getElementById('btn-sound');
  const soundLabel = hud.soundMuted ? t('soundOn') : t('soundOff');
  if (!btnSound.firstElementChild || btnSound.getAttribute('aria-label') !== soundLabel) {
    btnSound.setAttribute('aria-label', soundLabel);
    btnSound.innerHTML = hud.soundMuted ? ICONS.soundOff : ICONS.soundOn;
  }
}

function renderModals(hud) {
  let nextKey = 'none';
  if (resetConfirmOpen) {
    nextKey = `reset:${hud.language}`;
  } else if (languageOpen) {
    nextKey = `lang:${hud.language}`;
  } else if (styleOpen) {
    nextKey = `style:${hud.language}`;
  } else if (stagesOpen) {
    nextKey = `stages:${hud.language}`;
  } else if (hud.gameState === 'paused') {
    nextKey = `paused:${hud.language}:${hud.ballStyle}:${hud.zenMode ? 1 : 0}`;
  } else if (hud.gameState === 'gameover') {
    nextKey = `gameover:${hud.language}:${hud.outcome}:${hud.stageId}:${hud.stars}`;
  }

  if (nextKey === renderedModalKey) {
    if (styleOpen) {
      modalLayer.querySelectorAll('[data-style-pick]').forEach((btn) => {
        const selected = Number(btn.getAttribute('data-style-pick')) === hud.ballStyle;
        btn.classList.toggle('is-selected', selected);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    }
    return;
  }
  renderedModalKey = nextKey;
  if (stagesResizeObserver) {
    stagesResizeObserver.disconnect();
    stagesResizeObserver = null;
  }

  if (resetConfirmOpen) {
    modalLayer.innerHTML = `
      <div class="fixed inset-0 flex items-center justify-center safe-modal bg-[#03122c]/72 pointer-events-auto" role="dialog" aria-modal="true" aria-label="${t('resetProgressTitle')}">
        <div class="ocean-modal rounded-3xl w-full max-w-xs p-6 flex flex-col items-center gap-4 text-center">
          <div class="reset-icon-badge" aria-hidden="true">${ICONS.trash}</div>
          <div class="flex flex-col gap-1.5">
            <h2 class="text-xl font-black text-white hud-stroke">${t('resetProgressTitle')}</h2>
            <p class="text-sm font-semibold text-cyan-100/85" data-rtl-text>${t('resetProgressText')}</p>
          </div>
          <div class="grid grid-cols-2 gap-2.5 w-full">
            <button id="btn-reset-cancel" type="button" class="btn-ocean py-2.5 px-3 rounded-xl font-extrabold text-sm flex items-center justify-center cursor-pointer">${t('cancel')}</button>
            <button id="btn-reset-confirm" type="button" class="btn-danger py-2.5 px-3 rounded-xl font-black text-sm flex items-center justify-center cursor-pointer">${t('resetConfirmBtn')}</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-reset-cancel').onclick = () => {
      resetConfirmOpen = false;
      renderAll(currentHud);
    };
    document.getElementById('btn-reset-confirm').onclick = () => {
      resetConfirmOpen = false;
      stagesOpen = false;
      engine.resetProgress();
    };
    return;
  }

  if (languageOpen) {
    const items = LANGUAGES.map((langMeta) => {
      const selected = langMeta.code === hud.language;
      return `
        <button data-lang-pick="${langMeta.code}" type="button" dir="${langMeta.dir || 'ltr'}" aria-pressed="${selected ? 'true' : 'false'}" class="lang-item ${selected ? 'is-selected' : ''}">
          <span>${langMeta.nativeName}</span>
          <span class="lang-item-check" aria-hidden="true">${ICONS.check}</span>
        </button>
      `;
    }).join('');
    modalLayer.innerHTML = `
      <div class="fixed inset-0 flex items-center justify-center safe-modal bg-[#03122c]/72 pointer-events-auto" role="dialog" aria-modal="true" aria-label="${t('langTitle')}">
        <div class="ocean-modal rounded-3xl w-full max-w-xs flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-5 py-4 border-b border-cyan-300/30">
            <h2 class="text-xl font-black text-white hud-stroke">${t('langTitle')}</h2>
            <button id="btn-close-lang" type="button" aria-label="${t('close')}" class="ocean-panel w-10 h-10 rounded-xl flex items-center justify-center text-white cursor-pointer">${ICONS.close}</button>
          </div>
          <div class="p-4">
            <div id="lang-list" class="lang-list">${items}</div>
          </div>
        </div>
      </div>
    `;
    const finishLanguageModal = (code) => {
      languageOpen = false;
      if (pendingStyleAfterLanguage) {
        pendingStyleAfterLanguage = false;
        if (!currentHud?.ballStyleSaved) {
          styleOpen = true;
        }
      }
      if (code) {
        engine.setLanguage(code, true);
      } else {
        const alreadySaved = Boolean(currentHud?.languageSaved);
        engine.markLanguageConfirmed();
        if (alreadySaved) renderAll(currentHud);
      }
    };
    document.getElementById('btn-close-lang').onclick = () => finishLanguageModal(null);
    const langList = document.getElementById('lang-list');
    langList.querySelectorAll('[data-lang-pick]').forEach((btn) => {
      btn.onclick = () => {
        finishLanguageModal(btn.getAttribute('data-lang-pick'));
      };
    });
    // Ensure detected/selected language is scrolled into view
    const activeBtn = langList.querySelector('.lang-item.is-selected');
    if (activeBtn) {
      activeBtn.scrollIntoView({ block: 'center' });
    }
    return;
  }

  if (styleOpen) {
    const cards = BALL_STYLE_IDS.map((styleId) => {
      const selected = styleId === hud.ballStyle;
      const label = `${t('styleLabel')} ${styleId}`;
      return `
        <button data-style-pick="${styleId}" type="button" aria-label="${label}" aria-pressed="${selected ? 'true' : 'false'}" class="style-card ${selected ? 'is-selected' : ''}">
          <img src="${BALL_STYLE_ICONS[styleId]}" alt="${label}" class="style-card-img" draggable="false" decoding="sync" />
          <span class="style-card-check" aria-hidden="true">${ICONS.check}</span>
        </button>
      `;
    }).join('');
    modalLayer.innerHTML = `
      <div class="fixed inset-0 flex items-center justify-center safe-modal bg-[#03122c]/72 pointer-events-auto" role="dialog" aria-modal="true" aria-label="${t('ballStyle')}">
        <div class="ocean-modal rounded-3xl w-full max-w-xs flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-5 py-4 border-b border-cyan-300/30">
            <h2 class="text-xl font-black text-white hud-stroke">${t('ballStyle')}</h2>
            <button id="btn-close-style" type="button" aria-label="${t('close')}" class="ocean-panel w-10 h-10 rounded-xl flex items-center justify-center text-white cursor-pointer">${ICONS.close}</button>
          </div>
          <div class="p-4 flex flex-col gap-4">
            <div class="style-grid">${cards}</div>
            <button id="btn-confirm-style" type="button" class="btn-gold w-full py-3 rounded-2xl font-black text-lg flex items-center justify-center cursor-pointer">${t('select')}</button>
          </div>
        </div>
      </div>
    `;
    const confirmStyle = () => {
      styleOpen = false;
      engine.markBallStyleConfirmed();
      renderAll(currentHud);
    };
    document.getElementById('btn-close-style').onclick = confirmStyle;
    document.getElementById('btn-confirm-style').onclick = confirmStyle;
    modalLayer.querySelectorAll('[data-style-pick]').forEach((btn) => {
      btn.onclick = () => {
        const id = Number(btn.getAttribute('data-style-pick'));
        engine.setBallStyle(id, Boolean(currentHud?.ballStyleSaved));
      };
    });
    return;
  }

  if (stagesOpen) {
    const save = engine.getSaveData();
    const hasProgress = Object.values(save.stages).some((r) => r && r.stars > 0);
    const cells = STAGES.map((st) => {
      const rec = save.stages[st.id] || { stars: 0 };
      const unlocked = isStageUnlocked(save, st.id);
      if (!unlocked) {
        return `
          <button data-stage="${st.id}" type="button" disabled aria-label="${t('lockedAria', { id: st.id })}" class="rounded-2xl p-2 flex flex-col items-center justify-center gap-0.5 border-2 bg-[#061c42] border-cyan-400/35 text-cyan-200/80 opacity-50 cursor-not-allowed">
            <span class="text-base font-black tabular-nums hud-stroke leading-none">${st.id}</span>
            <span class="text-[10px] font-bold text-cyan-200/80">${st.rows}×${st.cols}</span>
            <div class="flex items-center justify-center mt-0.5">${ICONS.lock}</div>
          </button>
        `;
      }
      const starsHtml = [1, 2, 3].map((i) => starImg(i <= rec.stars, 'w-3.5 h-3.5')).join('');
      return `
        <button data-stage="${st.id}" type="button" class="rounded-2xl p-2 flex flex-col items-center justify-center gap-0.5 border-2 transition cursor-pointer hover:scale-[1.03] active:scale-95 ${
          rec.stars > 0 ? 'bg-[#0e6bc0] border-amber-300/85' : 'bg-[#08356b]/90 border-cyan-400/35'
        }">
          <span class="text-base font-black tabular-nums hud-stroke leading-none">${st.id}</span>
          <span class="text-[10px] font-bold text-cyan-200/80">${st.rows}×${st.cols}</span>
          <div class="flex items-center gap-0.5 mt-0.5">${starsHtml}</div>
        </button>
      `;
    }).join('');
    modalLayer.innerHTML = `
      <div class="fixed inset-0 flex items-center justify-center safe-modal bg-[#03122c]/72 pointer-events-auto" role="dialog" aria-modal="true" aria-label="${t('chooseLevel')}">
        <div class="ocean-modal rounded-3xl w-full max-w-xl max-h-[84vh] flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-5 py-4 border-b border-cyan-300/30">
            <div>
              <h2 class="text-xl sm:text-2xl font-black text-white hud-stroke">${t('chooseLevel')}</h2>
            </div>
            <button id="btn-close-stages" type="button" aria-label="${t('close')}" class="ocean-panel w-10 h-10 rounded-xl flex items-center justify-center text-white cursor-pointer">${ICONS.close}</button>
          </div>
          <div class="stages-scroll-wrap">
            <div id="stages-scroll" class="stages-scroll overflow-y-auto grid grid-cols-4 sm:grid-cols-5 gap-2.5">${cells}</div>
            <div id="stages-scrollbar" class="stages-scrollbar" aria-hidden="true">
              <div id="stages-scrollbar-thumb" class="stages-scrollbar-thumb"></div>
            </div>
          </div>
          <div class="stages-footer">
            <button id="btn-stages-reset" type="button" ${hasProgress ? '' : 'disabled'} class="btn-ocean py-2.5 px-5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 ${hasProgress ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'}">
              ${ICONS.trash}<span>${t('resetProgress')}</span>
            </button>
          </div>
        </div>
      </div>
    `;
    const stagesScroll = document.getElementById('stages-scroll');
    const stagesTrack = document.getElementById('stages-scrollbar');
    const stagesThumb = document.getElementById('stages-scrollbar-thumb');
    const syncStagesScrollbar = () => {
      if (!stagesScroll || !stagesTrack || !stagesThumb) return;
      const maxScroll = stagesScroll.scrollHeight - stagesScroll.clientHeight;
      if (maxScroll <= 1) {
        stagesTrack.style.opacity = '0';
        return;
      }
      stagesTrack.style.opacity = '1';
      const trackH = stagesTrack.clientHeight;
      const thumbH = Math.max(32, Math.round((stagesScroll.clientHeight / stagesScroll.scrollHeight) * trackH));
      const travel = Math.max(0, trackH - thumbH);
      const ratio = Math.max(0, Math.min(1, stagesScroll.scrollTop / maxScroll));
      stagesThumb.style.height = `${thumbH}px`;
      stagesThumb.style.transform = `translateY(${Math.round(ratio * travel)}px)`;
    };
    stagesScroll.addEventListener('scroll', syncStagesScrollbar, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      stagesResizeObserver = new ResizeObserver(syncStagesScrollbar);
      stagesResizeObserver.observe(stagesScroll);
    }
    requestAnimationFrame(syncStagesScrollbar);
    document.getElementById('btn-close-stages').onclick = () => {
      stagesOpen = false;
      renderAll(currentHud);
    };
    document.getElementById('btn-stages-reset').onclick = () => {
      if (!hasProgress) return;
      resetConfirmOpen = true;
      renderAll(currentHud);
    };
    modalLayer.querySelectorAll('[data-stage]').forEach((btn) => {
      if (btn.disabled) return;
      btn.onclick = () => {
        const id = Number(btn.getAttribute('data-stage'));
        stagesOpen = false;
        engine.startStage(id);
      };
    });
    return;
  }

  if (hud.gameState === 'paused') {
    modalLayer.innerHTML = `
      <div class="fixed inset-0 flex items-center justify-center safe-modal bg-[#03122c]/65 pointer-events-auto" role="dialog" aria-modal="true" aria-label="${t('pauseTitle')}">
        <div class="ocean-modal rounded-3xl w-full max-w-xs p-6 flex flex-col items-center gap-3 text-center">
          <h2 class="text-3xl font-black text-amber-300 hud-stroke">${t('pauseTitle')}</h2>
          <div class="flex flex-col gap-2.5 w-full">
            <button id="btn-resume" type="button" class="btn-gold w-full py-3 rounded-2xl font-black text-lg flex items-center justify-center gap-2 cursor-pointer">${ICONS.play}<span>${t('resume')}</span></button>
            <button id="btn-p-restart" type="button" class="btn-ocean w-full py-2.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer">${ICONS.restart}<span>${t('restart')}</span></button>
            <button id="btn-p-zen" type="button" aria-pressed="${hud.zenMode ? 'true' : 'false'}" class="btn-ocean zen-toggle ${hud.zenMode ? 'is-active' : ''} w-full py-2.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer">
              ${ICONS.infinity}<span>${t('zenMode')}</span>
              <span class="zen-toggle-check" aria-hidden="true">${ICONS.check}</span>
            </button>
            <button id="btn-p-style" type="button" class="btn-ocean w-full py-2.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer">
              <img src="${BALL_STYLE_ICONS[hud.ballStyle] || BALL_STYLE_ICONS[1]}" alt="" class="w-5 h-5 object-contain" draggable="false" />
              <span>${t('ballStyle')}</span>
            </button>
            <button id="btn-p-lang" type="button" class="btn-ocean w-full py-2.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer">
              ${ICONS.globe}<span>${t('language')}</span>
            </button>
            <div class="grid grid-cols-2 gap-2">
              <button id="btn-p-stages" type="button" class="btn-ocean py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer">${ICONS.levels}<span>${t('levels')}</span></button>
              <button id="btn-p-home" type="button" class="btn-ocean py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer">${ICONS.home}<span>${t('menu')}</span></button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-resume').onclick = () => engine.resumeGame();
    document.getElementById('btn-p-restart').onclick = () => engine.restartStage();
    document.getElementById('btn-p-zen').onclick = () => engine.toggleZenMode();
    document.getElementById('btn-p-style').onclick = () => { styleOpen = true; renderAll(currentHud); };
    document.getElementById('btn-p-lang').onclick = () => { languageOpen = true; renderAll(currentHud); };
    document.getElementById('btn-p-stages').onclick = () => { stagesOpen = true; renderAll(currentHud); };
    document.getElementById('btn-p-home').onclick = () => engine.goToTitle();
    return;
  }

  if (hud.gameState === 'gameover') {
    const won = hud.outcome === 'win';
    const gameCompleted = won && hud.stageId >= hud.totalStages;
    const starsHtml = won
      ? `<div class="flex items-center justify-center gap-3 my-1">${[1, 2, 3].map((i) => starImg(i <= hud.stars, i === 2 ? 'w-14 h-14 -translate-y-2' : 'w-11 h-11')).join('')}</div>`
      : '';
    const titleText = gameCompleted ? t('gameCompleted') : won ? t('levelCompleted') : t('timeUp');
    const primaryLabel = gameCompleted ? t('toMenu') : won ? t('nextLevel') : t('tryAgain');
    const primaryIcon = gameCompleted ? ICONS.home : ICONS.play;
    modalLayer.innerHTML = `
      <div class="fixed inset-0 flex items-center justify-center safe-modal bg-[#03122c]/72 pointer-events-auto" role="dialog" aria-modal="true" aria-label="${titleText}">
        <div class="ocean-modal rounded-3xl w-full max-w-sm p-6 flex flex-col items-center gap-4 text-center">
          <div>
            <h2 class="text-3xl font-black hud-stroke ${won ? 'text-amber-300' : 'text-rose-300'}">${titleText}</h2>
            ${gameCompleted ? `<p class="text-sm font-extrabold text-amber-200 hud-stroke mt-0.5" data-rtl-text>${t('allLevelsDone', { total: hud.totalStages })}</p>` : ''}
          </div>
          ${starsHtml}
          <div class="flex flex-col gap-4 w-full">
            <button id="btn-res-primary" data-start="true" type="button" class="btn-gold w-full py-3.5 rounded-2xl font-black text-lg flex items-center justify-center gap-2 cursor-pointer">${primaryIcon}<span>${primaryLabel}</span></button>
            <div class="grid grid-cols-3 gap-2">
              <button id="btn-res-retry" type="button" class="btn-ocean py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 cursor-pointer">${ICONS.restart}<span>${t('restart')}</span></button>
              <button id="btn-res-stages" type="button" class="btn-ocean py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 cursor-pointer">${ICONS.levels}<span>${t('levels')}</span></button>
              <button id="btn-res-home" type="button" class="btn-ocean py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 cursor-pointer">${ICONS.home}<span>${t('menu')}</span></button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-res-primary').onclick = () => (won ? engine.nextStage() : engine.restartStage());
    document.getElementById('btn-res-retry').onclick = () => engine.restartStage();
    document.getElementById('btn-res-stages').onclick = () => { stagesOpen = true; renderAll(currentHud); };
    document.getElementById('btn-res-home').onclick = () => engine.goToTitle();
    return;
  }

  modalLayer.innerHTML = '';
}

function renderAll(hud) {
  if (!hud) return;
  if (rotateTextEl) {
    const rotateCopy = t('rotatePortrait');
    if (rotateTextEl.textContent !== rotateCopy) {
      rotateTextEl.textContent = rotateCopy;
    }
  }
  if (hud.gameState === 'title') {
    if (stagesOpen) {
      mountedHudMode = 'hidden';
      uiLayer.innerHTML = '';
    } else if ((styleOpen || languageOpen) && mountedHudMode === 'title' && mountedHudLang === hud.language) {
      const styleImg = document.querySelector('#btn-title-style img');
      const nextSrc = BALL_STYLE_ICONS[hud.ballStyle] || BALL_STYLE_ICONS[1];
      if (styleImg && styleImg.getAttribute('src') !== nextSrc) {
        styleImg.src = nextSrc;
      }
    } else {
      renderTitle(hud);
    }
  } else {
    renderPlayingHud(hud);
  }
  renderModals(hud);
}

// Unified preload progress (engine images + 2 UI images + 7 style preview icons)
const uiUrls = [starYellowUrl, starGrayUrl, ...BALL_STYLE_IDS.map((id) => BALL_STYLE_ICONS[id])];
let engineTotal = 31;
let loadedAssets = 0;
let engineDone = 0;

function syncPreloadPercent() {
  if (!isLoading) return;
  const totalAssets = engineTotal + uiUrls.length;
  const pct = Math.min(99, Math.round((loadedAssets / Math.max(1, totalAssets)) * 100));
  updateLoadingProgress(pct);
}

const params = new URLSearchParams(window.location.search);
const isAutostart = params.get('autostart') === '1';

const SELF_SFX_BUTTONS = new Set(['btn-hint', 'btn-sound', 'btn-title-sound', 'btn-resume']);
let lastSfxBtn = null;

app.addEventListener(
  'touchstart',
  () => {
    if (engine) engine.unlockAudio();
  },
  { capture: true, passive: true },
);

app.addEventListener(
  'pointerdown',
  (e) => {
    const btn = e.target?.closest?.('button');
    if (!btn || btn.disabled || !engine || SELF_SFX_BUTTONS.has(btn.id)) return;
    if (btn.closest('.overflow-y-auto, .lang-list')) return;
    lastSfxBtn = btn;
    engine.playClick();
  },
  true,
);

app.addEventListener(
  'pointercancel',
  () => {
    lastSfxBtn = null;
  },
  true,
);

app.addEventListener(
  'click',
  (e) => {
    const btn = e.target?.closest?.('button');
    if (!btn || btn.disabled || !engine || SELF_SFX_BUTTONS.has(btn.id)) return;
    if (e.detail > 0 && btn === lastSfxBtn) {
      lastSfxBtn = null;
      return;
    }
    lastSfxBtn = null;
    engine.playClick();
  },
  true,
);

engine = new LinkUpEngine(
  canvas,
  (hud) => {
    currentHud = hud;
    if (engine) renderAll(hud);
  },
  (done, total) => {
    if (typeof total === 'number' && total > 0) engineTotal = total;
    const delta = done - engineDone;
    engineDone = done;
    loadedAssets += Math.max(0, delta);
    syncPreloadPercent();
  },
);
renderAll(currentHud);

const landscapeMq = typeof window.matchMedia === 'function'
  ? window.matchMedia('(orientation: landscape) and (max-height: 540px)')
  : null;
const syncLandscapePause = () => {
  if (landscapeMq && landscapeMq.matches && engine && currentHud?.gameState === 'playing') {
    engine.pauseGame();
  }
};
if (landscapeMq) {
  if (typeof landscapeMq.addEventListener === 'function') {
    landscapeMq.addEventListener('change', syncLandscapePause);
  } else if (typeof landscapeMq.addListener === 'function') {
    landscapeMq.addListener(syncLandscapePause);
  }
}

const uiReadyPromise = preloadUiImages(uiUrls, () => {
  loadedAssets += 1;
  syncPreloadPercent();
});

Promise.all([engine.whenAssetsReady(), uiReadyPromise]).then(() => {
  updateLoadingProgress(100);
  window.setTimeout(() => {
    isLoading = false;
    loadingOverlay.classList.add('is-hidden');
    if (isAutostart) {
      engine.markLanguageConfirmed();
      const st = Number(params.get('stage') || '1');
      engine.startStage(Number.isFinite(st) && st >= 1 ? Math.floor(st) : 1, false);
      syncLandscapePause();
    } else if (!currentHud?.languageSaved) {
      pendingStyleAfterLanguage = !currentHud?.ballStyleSaved;
      languageOpen = true;
      renderAll(currentHud);
    } else if (!currentHud?.ballStyleSaved) {
      styleOpen = true;
      renderAll(currentHud);
    }
  }, 650);
});
