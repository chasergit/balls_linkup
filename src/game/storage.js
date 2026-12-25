import { detectBrowserLanguage, isSupportedLanguage } from './i18n.js';
import { BALL_STYLE_IDS } from './ballStyles.js';
import { STAGES } from './rules.js';

const STORAGE_KEY = 'bubbles_linkup_js_save_v1';

function defaultSave() {
  return {
    stages: {},
    hints: 3,
    shuffles: 3,
    addTimes: 3,
    soundMuted: false,
    musicMuted: false,
    language: detectBrowserLanguage(),
    languageSaved: false,
    ballStyle: 1,
    ballStyleSaved: false,
  };
}

function toSafeCount(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function sanitizeStages(raw, maxStageId = STAGES.length) {
  const clean = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  for (const [key, val] of Object.entries(raw)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || id > maxStageId) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const stars = Math.min(3, toSafeCount(val.stars, 0));
    if (stars > 0) clean[id] = { stars };
  }
  return clean;
}

export function loadSave(maxStageId = STAGES.length) {
  const base = defaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    const hasSavedLang = isSupportedLanguage(parsed.language);
    const savedStyle = Number(parsed.ballStyle);
    const hasValidStyle = Number.isFinite(savedStyle) && savedStyle >= 1 && savedStyle <= BALL_STYLE_IDS.length;
    const hasSavedStyle = parsed.ballStyleSaved === true && hasValidStyle;
    return {
      stages: sanitizeStages(parsed.stages, maxStageId),
      hints: toSafeCount(parsed.hints, base.hints),
      shuffles: toSafeCount(parsed.shuffles, base.shuffles),
      addTimes: toSafeCount(parsed.addTimes, base.addTimes),
      soundMuted: typeof parsed.soundMuted === 'boolean' ? parsed.soundMuted : base.soundMuted,
      musicMuted: typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : base.musicMuted,
      language: hasSavedLang ? parsed.language : base.language,
      languageSaved: hasSavedLang,
      ballStyle: hasValidStyle ? Math.floor(savedStyle) : base.ballStyle,
      ballStyleSaved: hasSavedStyle,
    };
  } catch {
    return base;
  }
}

export function writeSave(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

const FIRST_CLEAR_BOOSTER_REWARD = 2;

export function recordStageResult(data, stageId, stars) {
  const prevStars = toSafeCount(data.stages[stageId]?.stars, 0);
  const safeStars = Math.min(3, toSafeCount(stars, 0));
  const boosterReward = safeStars > 0 && prevStars === 0 ? FIRST_CLEAR_BOOSTER_REWARD : 0;
  const nextStages = {
    ...data.stages,
    [stageId]: {
      stars: Math.max(prevStars, safeStars),
    },
  };
  return {
    boosterReward,
    next: {
      ...data,
      stages: nextStages,
      hints: data.hints + boosterReward,
      shuffles: data.shuffles + boosterReward,
      addTimes: data.addTimes + boosterReward,
    },
  };
}

export function isStageUnlocked(data, stageId) {
  if (stageId <= 1) return true;
  const stages = data?.stages;
  if (!stages) return false;
  if ((stages[stageId]?.stars || 0) > 0) return true;
  return (stages[stageId - 1]?.stars || 0) > 0;
}

export function getHighestUnlockedStage(data, totalStages) {
  let highest = 1;
  for (let id = 2; id <= totalStages; id++) {
    if (isStageUnlocked(data, id)) highest = id;
  }
  return highest;
}
