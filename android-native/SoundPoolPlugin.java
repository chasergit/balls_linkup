package com.ballslinkup.game;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.SoundPool;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(name = "SoundPoolAudio")
public class SoundPoolPlugin extends Plugin {
    private SoundPool soundPool;
    private final Map<String, Integer> soundIds = new ConcurrentHashMap<>();
    private final Set<Integer> loadedIds = ConcurrentHashMap.newKeySet();

    private MediaPlayer musicPlayer;
    private String musicPath;
    private float musicVolume = 0.24f;
    private boolean musicPrepared = false;
    private boolean musicPreparing = false;
    private boolean musicShouldPlay = false;
    private boolean musicMuted = false;
    private boolean appSuspended = false;
    private boolean activityPaused = false;

    private synchronized void ensureSoundPool() {
        if (soundPool != null) return;
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        soundPool = new SoundPool.Builder()
            .setMaxStreams(8)
            .setAudioAttributes(attrs)
            .build();
        soundPool.setOnLoadCompleteListener((pool, sampleId, status) -> {
            if (status == 0) {
                loadedIds.add(sampleId);
            }
        });
    }

    @PluginMethod
    public void preload(PluginCall call) {
        AssetManager am = getContext().getAssets();
        JSObject sfxMap = call.getObject("sfx");
        Double vol = call.getDouble("musicVolume");
        String nextMusicPath = call.getString("music");

        synchronized (this) {
            ensureSoundPool();
            if (sfxMap != null && soundPool != null) {
                Iterator<String> keys = sfxMap.keys();
                while (keys.hasNext()) {
                    String name = keys.next();
                    String path = sfxMap.getString(name);
                    if (path == null || path.isEmpty() || soundIds.containsKey(name)) continue;
                    try (AssetFileDescriptor afd = am.openFd(path)) {
                        int id = soundPool.load(afd, 1);
                        if (id > 0) {
                            soundIds.put(name, id);
                        }
                    } catch (IOException ignored) {
                        // Skip missing asset gracefully
                    }
                }
            }

            if (vol != null) {
                musicVolume = Math.max(0f, Math.min(1f, vol.floatValue()));
            }

            if (nextMusicPath != null && !nextMusicPath.isEmpty()) {
                musicPath = nextMusicPath;
                prepareMusicIfNeeded();
            }
        }

        call.resolve();
    }

    private synchronized void prepareMusicIfNeeded() {
        if (musicPath == null || musicPrepared || musicPreparing) return;
        musicPreparing = true;
        MediaPlayer mp = null;
        try {
            if (musicPlayer != null) {
                musicPlayer.setOnPreparedListener(null);
                musicPlayer.setOnErrorListener(null);
                musicPlayer.release();
                musicPlayer = null;
            }
            mp = new MediaPlayer();
            mp.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            );
            try (AssetFileDescriptor afd = getContext().getAssets().openFd(musicPath)) {
                mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            }
            mp.setLooping(true);
            mp.setVolume(musicVolume, musicVolume);
            mp.setOnPreparedListener(player -> {
                synchronized (SoundPoolPlugin.this) {
                    if (musicPlayer != player) return;
                    musicPrepared = true;
                    musicPreparing = false;
                    applyMusicStateLocked();
                }
            });
            mp.setOnErrorListener((player, what, extra) -> {
                synchronized (SoundPoolPlugin.this) {
                    musicPrepared = false;
                    musicPreparing = false;
                    try {
                        player.setOnPreparedListener(null);
                        player.setOnErrorListener(null);
                        player.release();
                    } catch (Exception ignored) {
                        // Ignore release errors
                    }
                    if (musicPlayer == player) {
                        musicPlayer = null;
                    }
                }
                return true;
            });
            musicPlayer = mp;
            mp.prepareAsync();
        } catch (Exception ignored) {
            if (mp != null) {
                try {
                    mp.setOnPreparedListener(null);
                    mp.setOnErrorListener(null);
                    mp.release();
                } catch (Exception ignoredRelease) {
                    // Ignore release errors
                }
                if (musicPlayer == mp) {
                    musicPlayer = null;
                }
            }
            musicPreparing = false;
            musicPrepared = false;
        }
    }

    private void applyMusicStateLocked() {
        if (musicPlayer == null || !musicPrepared) return;
        boolean shouldRun = musicShouldPlay && !musicMuted && !appSuspended && !activityPaused;
        try {
            if (shouldRun) {
                musicPlayer.setVolume(musicVolume, musicVolume);
                if (!musicPlayer.isPlaying()) {
                    musicPlayer.start();
                }
            } else {
                if (musicPlayer.isPlaying()) {
                    musicPlayer.pause();
                }
            }
        } catch (IllegalStateException ignored) {
            // Ignore transient MediaPlayer state errors
        }
    }

    @PluginMethod
    public void playSfx(PluginCall call) {
        String name = call.getString("name");
        if (name == null) {
            call.resolve();
            return;
        }
        Float rawVol = call.getFloat("volume", 0.55f);
        Float rawRate = call.getFloat("rate", 1.0f);
        float vol = Math.max(0f, Math.min(1f, rawVol != null ? rawVol : 0.55f));
        float rate = Math.max(0.5f, Math.min(2.0f, rawRate != null ? rawRate : 1.0f));
        synchronized (this) {
            if (!appSuspended && !activityPaused && soundPool != null) {
                Integer id = soundIds.get(name);
                if (id != null && loadedIds.contains(id)) {
                    soundPool.play(id, vol, vol, 1, 0, rate);
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void syncMusic(PluginCall call) {
        synchronized (this) {
            Boolean playing = call.getBoolean("playing");
            if (playing != null) {
                musicShouldPlay = playing;
            }
            Boolean muted = call.getBoolean("muted");
            if (muted != null) {
                musicMuted = muted;
            }
            Boolean suspended = call.getBoolean("suspended");
            if (suspended != null) {
                appSuspended = suspended;
            }
            if (musicShouldPlay && !musicPrepared && !musicPreparing) {
                prepareMusicIfNeeded();
            }
            applyMusicStateLocked();
        }
        call.resolve();
    }

    @PluginMethod
    public void setSuspended(PluginCall call) {
        synchronized (this) {
            appSuspended = Boolean.TRUE.equals(call.getBoolean("suspended", false));
            if (soundPool != null) {
                if (appSuspended) {
                    soundPool.autoPause();
                } else if (!activityPaused) {
                    soundPool.autoResume();
                }
            }
            applyMusicStateLocked();
        }
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        synchronized (this) {
            activityPaused = true;
            if (soundPool != null) {
                soundPool.autoPause();
            }
            applyMusicStateLocked();
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        synchronized (this) {
            activityPaused = false;
            if (soundPool != null && !appSuspended) {
                soundPool.autoResume();
            }
            applyMusicStateLocked();
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) {
            if (musicPlayer != null) {
                try {
                    musicPlayer.setOnPreparedListener(null);
                    musicPlayer.setOnErrorListener(null);
                    musicPlayer.release();
                } catch (Exception ignored) {
                    // Ignore
                }
                musicPlayer = null;
            }
            musicPrepared = false;
            musicPreparing = false;
            if (soundPool != null) {
                soundPool.setOnLoadCompleteListener(null);
                soundPool.release();
                soundPool = null;
            }
            soundIds.clear();
            loadedIds.clear();
        }
        super.handleOnDestroy();
    }
}
