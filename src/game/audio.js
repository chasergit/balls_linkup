function getCapacitor() {
  return typeof window !== 'undefined' ? window.Capacitor || null : null;
}

function callNativeSoundPool(method, options) {
  const cap = getCapacitor();
  const plugin = cap?.Plugins?.SoundPoolAudio;
  if (plugin && typeof plugin[method] === 'function') {
    return Promise.resolve(plugin[method](options));
  }
  if (cap && typeof cap.nativePromise === 'function') {
    return cap.nativePromise('SoundPoolAudio', method, options);
  }
  return Promise.reject(new Error('SoundPoolAudio plugin unavailable'));
}

const mainMusicUrl = new URL('../assets/audio/main_music.mp3', import.meta.url).href;

const SFX_URLS = {
  burst: new URL('../assets/audio/bubble_burst.mp3', import.meta.url).href,
  alarm: new URL('../assets/audio/alarm.mp3', import.meta.url).href,
  alert: new URL('../assets/audio/alert.mp3', import.meta.url).href,
  click: new URL('../assets/audio/menu_click.mp3', import.meta.url).href,
  ballClick: new URL('../assets/audio/balls_click.mp3', import.meta.url).href,
  win: new URL('../assets/audio/win.mp3', import.meta.url).href,
  lose: new URL('../assets/audio/lose.mp3', import.meta.url).href,
};

const NATIVE_MUSIC_PATH = 'public/audio/main_music.mp3';
const NATIVE_SFX_PATHS = {
  burst: 'public/audio/bubble_burst.wav',
  alarm: 'public/audio/alarm.wav',
  alert: 'public/audio/alert.wav',
  click: 'public/audio/menu_click.wav',
  ballClick: 'public/audio/balls_click.wav',
  win: 'public/audio/win.wav',
  lose: 'public/audio/lose.wav',
};

const MUSIC_VOLUME = 0.24;
const SILENCE_THRESHOLD = 0.006;
const ATTACK_MARGIN_SEC = 0.002;
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_COOLDOWN_MS = 4000;

function findLeadingSilenceSample(buffer) {
  if (!buffer || buffer.length === 0) return 0;
  const channels = buffer.numberOfChannels;
  const len = buffer.length;
  const sr = buffer.sampleRate;
  const data = [];
  for (let ch = 0; ch < channels; ch++) data.push(buffer.getChannelData(ch));

  const marginSamples = Math.floor(ATTACK_MARGIN_SEC * sr);
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < channels; ch++) {
      if (Math.abs(data[ch][i]) >= SILENCE_THRESHOLD) {
        return Math.max(0, i - marginSamples);
      }
    }
  }
  return 0;
}

function trimBufferStart(ctx, buffer, startSample) {
  if (!buffer || startSample <= 0 || startSample >= buffer.length) return buffer;
  try {
    const newLen = buffer.length - startSample;
    const trimmed = ctx.createBuffer(buffer.numberOfChannels, newLen, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      trimmed.copyToChannel(buffer.getChannelData(ch).subarray(startSample), ch, 0);
    }
    return trimmed;
  } catch {
    return buffer;
  }
}

function stripId3v2(arrayBuffer) {
  try {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return arrayBuffer;
    }
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    const headerLen = 10 + size;
    if (headerLen >= bytes.length) return arrayBuffer;
    return arrayBuffer.slice(headerLen);
  } catch {
    return arrayBuffer;
  }
}

function xhrArrayBuffer(url, withCredentials) {
  return new Promise((resolve, reject) => {
    if (typeof XMLHttpRequest !== 'function') {
      reject(new Error('XHR unavailable'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.withCredentials = Boolean(withCredentials);
    xhr.onload = () => {
      const okStatus = xhr.status === 200 || (xhr.status === 0 && xhr.response && xhr.response.byteLength > 0);
      if (okStatus && xhr.response && xhr.response.byteLength > 0) {
        resolve(xhr.response);
      } else {
        reject(new Error(`XHR HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('XHR network error'));
    xhr.send();
  });
}

async function loadArrayBuffer(url) {
  let lastErr = null;
  const isFileProtocol = typeof window !== 'undefined' && window.location?.protocol === 'file:';
  if (!isFileProtocol && typeof fetch === 'function') {
    for (const credentials of ['same-origin', 'include']) {
      try {
        const res = await fetch(url, { credentials });
        if (res.ok) {
          const ab = await res.arrayBuffer();
          if (ab && ab.byteLength > 0) return ab;
        }
        lastErr = new Error(`fetch HTTP ${res.status} (${credentials})`);
      } catch (err) {
        lastErr = err;
      }
    }
  }
  for (const withCredentials of [false, true]) {
    try {
      return await xhrArrayBuffer(url, withCredentials);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Audio fetch failed');
}

function decodeAudioPromise(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const onOk = (buf) => {
      if (settled) return;
      settled = true;
      resolve(buf);
    };
    const onErr = (err) => {
      if (settled) return;
      settled = true;
      reject(err || new Error('decodeAudioData failed'));
    };
    try {
      const copy = arrayBuffer.slice(0);
      const maybePromise = ctx.decodeAudioData(copy, onOk, onErr);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(onOk, onErr);
      }
    } catch (err) {
      onErr(err);
    }
  });
}

async function decodeWithId3Fallback(ctx, arrayBuffer) {
  try {
    return await decodeAudioPromise(ctx, arrayBuffer);
  } catch (firstErr) {
    const stripped = stripId3v2(arrayBuffer);
    if (stripped !== arrayBuffer) {
      return decodeAudioPromise(ctx, stripped);
    }
    throw firstErr;
  }
}

export class AudioManager {
  constructor(soundMuted = false, musicMuted = false) {
    this.soundMuted = soundMuted;
    this.musicMuted = musicMuted;
    this.rawSfx = new Map();
    this.sfxBuffers = new Map();
    this.sfxLoading = new Set();
    this.sfxDecoding = new Set();
    this.sfxLoadRetries = new Map();
    this.sfxDecodeRetries = new Map();
    this.sfxUrls = SFX_URLS;
    this.musicUrl = mainMusicUrl;
    this.rawMusic = null;
    this.musicBuffer = null;
    this.musicLoading = false;
    this.musicDecoding = false;
    this.musicLoadRetry = { count: 0, nextAt: 0 };
    this.musicDecodeRetry = { count: 0, nextAt: 0 };
    this.musicSource = null;
    this.musicGain = null;
    this.musicOffset = 0;
    this.musicStartedAt = 0;
    this.activeMusic = 'none';
    this.webAudio = null;
    this.unlocked = false;
    this.suspended = false;
    this.suspendPromise = null;
    this.destroyed = false;
    const cap = getCapacitor();
    this.isNativeAndroid = Boolean(
      cap &&
      typeof cap.isNativePlatform === 'function' &&
      cap.isNativePlatform() &&
      typeof cap.getPlatform === 'function' &&
      cap.getPlatform() === 'android'
    );

    if (this.isNativeAndroid) {
      this.unlocked = true;
      this.initNativeAudio();
    } else {
      this.initContext();
      this.preloadSfx();
      this.preloadMusic();
    }
  }

  initNativeAudio() {
    callNativeSoundPool('preload', {
      sfx: NATIVE_SFX_PATHS,
      music: NATIVE_MUSIC_PATH,
      musicVolume: MUSIC_VOLUME,
    })
      .then(() => {
        if (!this.destroyed && this.isNativeAndroid) {
          this.syncMusic();
        }
      })
      .catch((err) => {
        if (this.destroyed) return;
        console.warn('[Audio] Native SoundPool unavailable, falling back to Web Audio:', err);
        this.isNativeAndroid = false;
        this.musicUrl = './audio/main_music.mp3';
        this.sfxUrls = Object.fromEntries(
          Object.entries(NATIVE_SFX_PATHS).map(([k, p]) => [k, `./${p.replace(/^public\//, '')}`]),
        );
        this.initContext();
        this.preloadSfx();
        this.preloadMusic();
      });
  }

  initContext() {
    if (this.destroyed || typeof window === 'undefined') return null;
    if (this.webAudio) return this.webAudio;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      this.webAudio = new AC({ latencyHint: 'interactive' });
    } catch {
      try {
        this.webAudio = new AC();
      } catch {
        this.webAudio = null;
      }
    }
    if (this.webAudio) {
      this.musicGain = this.webAudio.createGain();
      this.musicGain.gain.value = MUSIC_VOLUME;
      this.musicGain.connect(this.webAudio.destination);
      this.decodePending();
    }
    return this.webAudio;
  }

  canRetry(state) {
    if (!state) return true;
    return state.count < MAX_RETRY_ATTEMPTS && Date.now() >= state.nextAt;
  }

  bumpRetry(state) {
    const count = (state?.count || 0) + 1;
    return { count, nextAt: Date.now() + RETRY_COOLDOWN_MS * count };
  }

  loadSfx(name) {
    const url = this.sfxUrls[name];
    if (!url || this.destroyed || this.sfxBuffers.has(name) || this.rawSfx.has(name) || this.sfxLoading.has(name)) {
      return;
    }
    if (!this.canRetry(this.sfxLoadRetries.get(name))) return;
    this.sfxLoading.add(name);
    loadArrayBuffer(url)
      .then((ab) => {
        this.sfxLoading.delete(name);
        if (this.destroyed || !ab) return;
        this.sfxLoadRetries.delete(name);
        this.rawSfx.set(name, ab);
        if (this.webAudio) this.decodeOneSfx(name);
      })
      .catch((err) => {
        this.sfxLoading.delete(name);
        this.sfxLoadRetries.set(name, this.bumpRetry(this.sfxLoadRetries.get(name)));
        if (!this.destroyed) console.warn(`[Audio] Failed to load SFX "${name}":`, err);
      });
  }

  preloadSfx() {
    for (const name of Object.keys(this.sfxUrls)) {
      this.loadSfx(name);
    }
  }

  preloadMusic() {
    if (this.destroyed || this.musicBuffer || this.rawMusic || this.musicLoading) return;
    if (!this.canRetry(this.musicLoadRetry)) return;
    this.musicLoading = true;
    loadArrayBuffer(this.musicUrl)
      .then((ab) => {
        this.musicLoading = false;
        if (this.destroyed || !ab) return;
        this.musicLoadRetry = { count: 0, nextAt: 0 };
        this.rawMusic = ab;
        if (this.webAudio) this.decodeMusic();
      })
      .catch((err) => {
        this.musicLoading = false;
        this.musicLoadRetry = this.bumpRetry(this.musicLoadRetry);
        if (!this.destroyed) console.warn('[Audio] Failed to load music:', err);
      });
  }

  decodeOneSfx(name) {
    const ctx = this.webAudio;
    const ab = this.rawSfx.get(name);
    if (!ctx || !ab || this.destroyed || this.sfxBuffers.has(name) || this.sfxDecoding.has(name)) return;
    if (!this.canRetry(this.sfxDecodeRetries.get(name))) return;
    this.sfxDecoding.add(name);
    decodeWithId3Fallback(ctx, ab)
      .then((audioBuf) => {
        this.sfxDecoding.delete(name);
        if (this.destroyed || !audioBuf || this.sfxBuffers.has(name)) return;
        this.sfxDecodeRetries.delete(name);
        const startSample = findLeadingSilenceSample(audioBuf);
        this.sfxBuffers.set(name, trimBufferStart(ctx, audioBuf, startSample));
        this.rawSfx.delete(name);
      })
      .catch((err) => {
        this.sfxDecoding.delete(name);
        this.sfxDecodeRetries.set(name, this.bumpRetry(this.sfxDecodeRetries.get(name)));
        // Keep rawSfx so decodePending() can retry once AudioContext is running
        if (!this.destroyed) console.warn(`[Audio] Failed to decode SFX "${name}":`, err);
      });
  }

  decodeMusic() {
    const ctx = this.webAudio;
    const ab = this.rawMusic;
    if (!ctx || !ab || this.destroyed || this.musicBuffer || this.musicDecoding) return;
    if (!this.canRetry(this.musicDecodeRetry)) return;
    this.musicDecoding = true;
    decodeWithId3Fallback(ctx, ab)
      .then((audioBuf) => {
        this.musicDecoding = false;
        if (this.destroyed || !audioBuf || this.musicBuffer) return;
        this.musicDecodeRetry = { count: 0, nextAt: 0 };
        this.musicBuffer = audioBuf;
        this.rawMusic = null;
        this.syncMusic();
      })
      .catch((err) => {
        this.musicDecoding = false;
        this.musicDecodeRetry = this.bumpRetry(this.musicDecodeRetry);
        // Keep rawMusic so decodePending() can retry once AudioContext is running
        if (!this.destroyed) console.warn('[Audio] Failed to decode music:', err);
      });
  }

  decodePending() {
    if (!this.webAudio || this.destroyed) return;
    for (const name of Object.keys(this.sfxUrls)) {
      if (this.sfxBuffers.has(name)) continue;
      if (this.rawSfx.has(name)) {
        this.decodeOneSfx(name);
      } else if (!this.sfxLoading.has(name)) {
        this.loadSfx(name);
      }
    }
    if (!this.musicBuffer) {
      if (this.rawMusic) {
        this.decodeMusic();
      } else if (!this.musicLoading) {
        this.preloadMusic();
      }
    }
  }

  unlock() {
    if (this.suspended || this.destroyed) return;
    if (this.isNativeAndroid) {
      this.unlocked = true;
      return;
    }
    try {
      const ctx = this.initContext();
      if (!ctx) {
        this.unlocked = true;
        return;
      }
      if (!this.unlocked) {
        this.unlocked = true;
        // Play a 1-sample silent buffer inside the user gesture to unlock iOS Web Audio synchronously
        try {
          const silent = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = silent;
          src.connect(ctx.destination);
          src.start(0);
        } catch {
          // Ignore
        }
      }
      // Handle both 'suspended' and iOS Safari 'interrupted' states
      if (ctx.state !== 'running' && ctx.state !== 'closed') {
        ctx.resume().then(() => {
          if (this.destroyed) return;
          this.decodePending();
          if (this.activeMusic !== 'none') this.syncMusic();
        }).catch(() => {});
      } else {
        this.decodePending();
        if (this.activeMusic !== 'none' && !this.musicSource) {
          this.syncMusic();
        }
      }
    } catch {
      this.unlocked = true;
    }
  }

  setSoundMuted(muted) {
    this.soundMuted = muted;
  }

  setMusicMuted(muted) {
    this.musicMuted = muted;
    this.syncMusic();
  }

  playMusic(track) {
    this.activeMusic = track;
    this.syncMusic();
  }

  stopMusicSource(saveOffset = true) {
    const src = this.musicSource;
    if (!src) return;
    this.musicSource = null;
    if (saveOffset && this.musicBuffer && this.webAudio) {
      const elapsed = Math.max(0, this.webAudio.currentTime - this.musicStartedAt);
      this.musicOffset = (this.musicOffset + elapsed) % Math.max(0.001, this.musicBuffer.duration);
    }
    try {
      src.stop();
    } catch {
      // Ignore if already stopped
    }
    try {
      src.disconnect();
    } catch {
      // Ignore
    }
  }

  setSuspended(suspended) {
    const next = Boolean(suspended);
    if (this.suspended === next) return;
    this.suspended = next;
    if (this.isNativeAndroid) {
      callNativeSoundPool('setSuspended', { suspended: next }).catch(() => {});
      return;
    }
    if (next) {
      this.stopMusicSource(true);
      if (this.webAudio && this.webAudio.state === 'running') {
        const ctx = this.webAudio;
        const p = ctx.suspend().catch(() => {}).finally(() => {
          if (this.suspendPromise === p) this.suspendPromise = null;
        });
        this.suspendPromise = p;
      }
    } else {
      const wait = this.suspendPromise;
      const resumeCtx = () => {
        if (this.destroyed || this.suspended || this.suspendPromise) return;
        if (this.unlocked && this.webAudio && this.webAudio.state !== 'running' && this.webAudio.state !== 'closed') {
          this.webAudio.resume().then(() => {
            if (!this.destroyed && !this.suspended) this.syncMusic();
          }).catch(() => {});
        } else {
          this.syncMusic();
        }
      };
      if (wait) {
        wait.then(resumeCtx);
      } else {
        resumeCtx();
      }
    }
  }

  syncMusic() {
    if (this.isNativeAndroid) {
      callNativeSoundPool('syncMusic', {
        playing: this.activeMusic !== 'none',
        muted: this.musicMuted,
        suspended: this.suspended,
      }).catch(() => {});
      return;
    }
    if (this.suspended || this.musicMuted || this.activeMusic === 'none') {
      this.stopMusicSource(true);
      return;
    }
    if (!this.unlocked || this.musicSource) return;

    const ctx = this.webAudio;
    const buf = this.musicBuffer;
    if (!ctx || !buf || !this.musicGain || ctx.state === 'closed') return;
    if (ctx.state !== 'running') {
      ctx.resume().then(() => {
        if (!this.destroyed) this.syncMusic();
      }).catch(() => {});
      return;
    }

    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.musicGain);
      const offset = this.musicOffset % Math.max(0.001, buf.duration);
      this.musicStartedAt = ctx.currentTime;
      src.start(0, offset);
      this.musicSource = src;
    } catch {
      this.musicSource = null;
    }
  }

  play(name, volume = 0.55, rate = 1) {
    if (this.suspended || this.soundMuted || !this.unlocked || this.destroyed) return;
    if (this.isNativeAndroid) {
      callNativeSoundPool('playSfx', {
        name,
        volume: Math.max(0, Math.min(1, volume)),
        rate: Math.max(0.5, Math.min(2.0, rate)),
      }).catch(() => {});
      return;
    }
    const ctx = this.webAudio;
    if (!ctx || ctx.state === 'closed') return;

    const buf = this.sfxBuffers.get(name);
    if (!buf) {
      if (this.rawSfx.has(name)) {
        this.decodeOneSfx(name);
      } else {
        this.loadSfx(name);
      }
      return;
    }

    try {
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      };
      src.start(0);
    } catch {
      // Ignore
    }
  }

  destroy() {
    this.destroyed = true;
    this.activeMusic = 'none';
    if (this.isNativeAndroid) {
      callNativeSoundPool('syncMusic', { playing: false, muted: this.musicMuted, suspended: true }).catch(() => {});
    }
    this.stopMusicSource(false);
    if (this.musicGain) {
      try {
        this.musicGain.disconnect();
      } catch {
        // Ignore
      }
      this.musicGain = null;
    }
    this.rawSfx.clear();
    this.sfxBuffers.clear();
    this.sfxLoading.clear();
    this.sfxDecoding.clear();
    this.sfxLoadRetries.clear();
    this.sfxDecodeRetries.clear();
    this.rawMusic = null;
    this.musicBuffer = null;
    this.musicLoading = false;
    this.musicDecoding = false;
    this.musicLoadRetry = { count: 0, nextAt: 0 };
    this.musicDecodeRetry = { count: 0, nextAt: 0 };
    this.suspendPromise = null;
    if (this.webAudio) {
      if (this.webAudio.state !== 'closed') {
        this.webAudio.close().catch(() => {});
      }
      this.webAudio = null;
    }
    this.unlocked = false;
  }
}
