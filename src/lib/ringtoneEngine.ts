export type RingtonePreset =
  | 'device-custom'
  | 'classic-bell'
  | 'marimba-pulse'
  | 'crystal-chime';

export const RINGTONE_PRESETS: Array<{
  id: RingtonePreset;
  label: string;
  description: string;
}> = [
  {
    id: 'device-custom',
    label: "Device's Own Ringtone",
    description: 'Use an audio/ringtone file picked from your phone or computer',
  },
  {
    id: 'classic-bell',
    label: 'Classic Device Bell',
    description: 'Crisp dual-harmonic phone ring cadence',
  },
  {
    id: 'marimba-pulse',
    label: 'Marimba Pulse',
    description: 'Warm percussive WhatsApp-inspired melodic loop',
  },
  {
    id: 'crystal-chime',
    label: 'AirHub Spatial Chime',
    description: 'Soft polyphonic harmonic chime',
  },
];

interface StoredRingtoneRecord {
  uid: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  savedAtMs: number;
}

export interface SoundEventEntry {
  kind:
    | 'message-alert'
    | 'message-in-chat'
    | 'message-sent'
    | 'incoming-call-ring'
    | 'incoming-video-ring'
    | 'outgoing-ringback'
    | 'call-connected'
    | 'call-ended';
  playedAt: number;
  method: 'webaudio' | 'html-audio' | 'blocked';
}

const DB_NAME = 'airhub_ringtone_db';
const STORE_NAME = 'ringtones';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;
let unlockListenersAttached = false;
let activeRingCleanup: (() => void) | null = null;
let activeRingbackCleanup: (() => void) | null = null;
let activePreviewCleanup: (() => void) | null = null;
const wavUrlCache = new Map<string, string>();

function recordSoundEvent(entry: SoundEventEntry): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as { __airhubSoundLog?: SoundEventEntry[] };
  if (!Array.isArray(win.__airhubSoundLog)) {
    win.__airhubSoundLog = [];
  }
  win.__airhubSoundLog.push(entry);
  if (win.__airhubSoundLog.length > 60) {
    win.__airhubSoundLog.shift();
  }
}

interface SynthNoteSpec {
  freqs: number[];
  startSec: number;
  durationSec: number;
  gain: number;
  wave?: 'sine' | 'triangle';
}

function buildWavBlobUrl(
  cacheKey: string,
  totalDurationSec: number,
  notes: SynthNoteSpec[]
): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') return null;
  const cached = wavUrlCache.get(cacheKey);
  if (cached) return cached;

  const sampleRate = 22050;
  const numSamples = Math.max(1, Math.floor(totalDurationSec * sampleRate));
  const samples = new Float32Array(numSamples);

  for (const note of notes) {
    const startIdx = Math.max(0, Math.floor(note.startSec * sampleRate));
    const lenSamples = Math.max(1, Math.floor(note.durationSec * sampleRate));
    const endIdx = Math.min(numSamples, startIdx + lenSamples);
    const attackSamples = Math.max(1, Math.floor(0.015 * sampleRate));
    const wave = note.wave || 'sine';

    for (let i = startIdx; i < endIdx; i++) {
      const localIdx = i - startIdx;
      const t = localIdx / sampleRate;
      const progress = localIdx / lenSamples;
      const attack = localIdx < attackSamples ? localIdx / attackSamples : 1;
      const decay = Math.pow(Math.max(0, 1 - progress), 1.45);
      const env = attack * decay * note.gain;

      let sum = 0;
      for (const f of note.freqs) {
        const phase = 2 * Math.PI * f * t;
        if (wave === 'triangle') {
          sum += (2 / Math.PI) * Math.asin(Math.sin(phase));
        } else {
          sum += Math.sin(phase);
        }
      }
      samples[i] += (sum / Math.max(1, note.freqs.length)) * env;
    }
  }

  const dataByteLength = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += 2;
  }

  const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  wavUrlCache.set(cacheKey, url);
  return url;
}

function getRingNotesForPreset(
  preset: Exclude<RingtonePreset, 'device-custom'>,
  callMode: 'audio' | 'video' = 'audio'
): { totalSec: number; notes: SynthNoteSpec[] } {
  if (preset === 'classic-bell') {
    if (callMode === 'video') {
      return {
        totalSec: 2.2,
        notes: [
          { freqs: [523.25, 659.25], startSec: 0, durationSec: 0.28, gain: 0.48 },
          { freqs: [587.33, 783.99], startSec: 0.32, durationSec: 0.32, gain: 0.5 },
          { freqs: [659.25, 987.77], startSec: 0.68, durationSec: 0.42, gain: 0.48 },
        ],
      };
    }
    return {
      totalSec: 2.2,
      notes: [
        { freqs: [440, 480], startSec: 0, durationSec: 0.34, gain: 0.48 },
        { freqs: [440, 480], startSec: 0.42, durationSec: 0.34, gain: 0.48 },
      ],
    };
  }

  if (preset === 'marimba-pulse') {
    const base =
      callMode === 'video'
        ? [587.33, 739.99, 880, 1174.66, 880, 739.99]
        : [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25];
    return {
      totalSec: 2.2,
      notes: base.map((f, idx) => ({
        freqs: [f],
        startSec: idx * 0.14,
        durationSec: 0.24,
        gain: 0.46,
        wave: 'triangle' as const,
      })),
    };
  }

  // crystal-chime
  const notes: SynthNoteSpec[] = (
    callMode === 'video' ? [659.25, 987.77, 1318.51] : [587.33, 880, 1174.66]
  ).map((f, idx) => ({
    freqs: [f],
    startSec: idx * 0.18,
    durationSec: 0.5,
    gain: 0.42,
  }));
  notes.push({
    freqs: [callMode === 'video' ? 1567.98 : 1318.51],
    startSec: 0.72,
    durationSec: 0.56,
    gain: 0.34,
  });
  return { totalSec: 2.3, notes };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockAudioEngine(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    audioUnlocked = true;
    return;
  }
  void ctx
    .resume()
    .then(() => {
      audioUnlocked = true;
    })
    .catch(() => {});
}

export function installAudioUnlockListeners(): void {
  if (unlockListenersAttached || typeof window === 'undefined') return;
  unlockListenersAttached = true;

  const unlock = () => {
    unlockAudioEngine();
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('click', unlock, { passive: true });
}

export function isAudioReady(): boolean {
  return audioUnlocked || sharedAudioCtx?.state === 'running';
}

function openRingtoneDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveCustomRingtoneFile(
  uid: string,
  file: File
): Promise<{ name: string; size: number; mimeType: string }> {
  const db = await openRingtoneDb();
  const record: StoredRingtoneRecord = {
    uid,
    name: file.name || 'Device Ringtone',
    mimeType: file.type || 'audio/mpeg',
    size: file.size,
    blob: file,
    savedAtMs: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store ringtone'));
  });
  db.close();
  return { name: record.name, size: record.size, mimeType: record.mimeType };
}

export async function loadCustomRingtone(
  uid: string
): Promise<StoredRingtoneRecord | null> {
  try {
    const db = await openRingtoneDb();
    const record = await new Promise<StoredRingtoneRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(uid);
      req.onsuccess = () => resolve((req.result as StoredRingtoneRecord) || null);
      req.onerror = () => reject(req.error || new Error('Failed to load ringtone'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function clearCustomRingtone(uid: string): Promise<void> {
  try {
    const db = await openRingtoneDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(uid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete ringtone'));
    });
    db.close();
  } catch {
    // ignore
  }
}

export function triggerVibration(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore browser restrictions
  }
}

export function stopVibration(): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(0);
  } catch {
    // ignore
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  peakGain: number
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.03);
}

function playSynthNotes(ctx: AudioContext, notes: SynthNoteSpec[]): void {
  for (const n of notes) {
    const gainEach = n.gain / Math.max(1, n.freqs.length);
    for (const f of n.freqs) {
      playTone(ctx, f, n.startSec, n.durationSec, n.wave || 'sine', gainEach * 0.45);
    }
  }
}

async function playOneShotSound(
  kind: SoundEventEntry['kind'],
  cacheKey: string,
  totalDurationSec: number,
  notes: SynthNoteSpec[],
  volume = 0.72
): Promise<void> {
  const ctx = getAudioContext();
  if (ctx) {
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // try HTMLAudio fallback below
      }
    }
    if (ctx.state === 'running') {
      playSynthNotes(ctx, notes);
      recordSoundEvent({ kind, playedAt: Date.now(), method: 'webaudio' });
      return;
    }
  }

  const wavUrl = buildWavBlobUrl(cacheKey, totalDurationSec, notes);
  if (wavUrl && typeof Audio !== 'undefined') {
    try {
      const el = new Audio(wavUrl);
      el.volume = volume;
      await el.play();
      recordSoundEvent({ kind, playedAt: Date.now(), method: 'html-audio' });
      return;
    } catch {
      // Blocked by browser autoplay before gesture
    }
  }

  recordSoundEvent({ kind, playedAt: Date.now(), method: 'blocked' });
}

export function playMessageNotificationChime(
  soundEnabled: boolean,
  vibrationEnabled: boolean
): void {
  if (vibrationEnabled) {
    triggerVibration([105, 55, 105]);
  }
  if (!soundEnabled) return;

  void playOneShotSound(
    'message-alert',
    'msg-alert-v2',
    0.42,
    [
      { freqs: [783.99, 1174.66], startSec: 0, durationSec: 0.14, gain: 0.55 },
      { freqs: [1046.5, 1567.98], startSec: 0.11, durationSec: 0.25, gain: 0.6 },
    ],
    0.8
  );
}

export function playMessageInChatChime(soundEnabled: boolean): void {
  if (!soundEnabled) return;
  void playOneShotSound(
    'message-in-chat',
    'msg-inchat-v1',
    0.26,
    [
      { freqs: [659.25], startSec: 0, durationSec: 0.11, gain: 0.36 },
      { freqs: [880], startSec: 0.07, durationSec: 0.16, gain: 0.38 },
    ],
    0.55
  );
}

export function playMessageSentChime(soundEnabled: boolean): void {
  if (!soundEnabled) return;
  void playOneShotSound(
    'message-sent',
    'msg-sent-v1',
    0.18,
    [
      { freqs: [523.25], startSec: 0, durationSec: 0.07, gain: 0.28, wave: 'triangle' },
      { freqs: [783.99], startSec: 0.05, durationSec: 0.11, gain: 0.32, wave: 'triangle' },
    ],
    0.45
  );
}

export function playCallConnectedTone(soundEnabled: boolean): void {
  if (!soundEnabled) return;
  void playOneShotSound(
    'call-connected',
    'call-connected-v1',
    0.34,
    [
      { freqs: [523.25], startSec: 0, durationSec: 0.12, gain: 0.4 },
      { freqs: [783.99], startSec: 0.1, durationSec: 0.2, gain: 0.44 },
    ],
    0.6
  );
}

export function playCallEndedTone(soundEnabled: boolean): void {
  if (!soundEnabled) return;
  void playOneShotSound(
    'call-ended',
    'call-ended-v1',
    0.32,
    [
      { freqs: [523.25], startSec: 0, durationSec: 0.11, gain: 0.38 },
      { freqs: [349.23], startSec: 0.1, durationSec: 0.18, gain: 0.36 },
    ],
    0.55
  );
}

export function stopIncomingCallRing(): void {
  if (activeRingCleanup) {
    activeRingCleanup();
    activeRingCleanup = null;
  }
  stopVibration();
}

export function stopOutgoingRingback(): void {
  if (activeRingbackCleanup) {
    activeRingbackCleanup();
    activeRingbackCleanup = null;
  }
}

export function stopRingtonePreview(): void {
  if (activePreviewCleanup) {
    activePreviewCleanup();
    activePreviewCleanup = null;
  }
  stopVibration();
}

export function startOutgoingRingback(soundEnabled: boolean): () => void {
  stopOutgoingRingback();
  if (!soundEnabled) {
    return () => {};
  }

  let cancelled = false;
  let timer: number | null = null;

  const firePulse = () => {
    if (cancelled) return;
    void playOneShotSound(
      'outgoing-ringback',
      'outgoing-ringback-v1',
      0.85,
      [
        { freqs: [440, 480], startSec: 0, durationSec: 0.65, gain: 0.24 },
      ],
      0.42
    );
  };

  firePulse();
  timer = window.setInterval(firePulse, 3000);

  const cleanup = () => {
    cancelled = true;
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
  activeRingbackCleanup = cleanup;
  return cleanup;
}

export interface StartRingOptions {
  uid: string;
  preset: RingtonePreset;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  callMode?: 'audio' | 'video';
  onAutoplayBlocked?: (blocked: boolean) => void;
}

export async function startIncomingCallRing(
  options: StartRingOptions
): Promise<() => void> {
  stopIncomingCallRing();

  const callMode = options.callMode || 'audio';
  const eventKind = callMode === 'video' ? 'incoming-video-ring' : 'incoming-call-ring';

  let cancelled = false;
  let audioEl: HTMLAudioElement | null = null;
  let customObjectUrl: string | null = null;
  let synthTimer: number | null = null;
  let vibrateTimer: number | null = null;
  let gestureRetryHandler: (() => void) | null = null;

  const cleanup = () => {
    cancelled = true;
    if (synthTimer !== null) window.clearInterval(synthTimer);
    if (vibrateTimer !== null) window.clearInterval(vibrateTimer);
    if (gestureRetryHandler && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', gestureRetryHandler);
      window.removeEventListener('keydown', gestureRetryHandler);
      gestureRetryHandler = null;
    }
    if (audioEl) {
      audioEl.pause();
      audioEl.src = '';
      audioEl = null;
    }
    if (customObjectUrl) {
      URL.revokeObjectURL(customObjectUrl);
      customObjectUrl = null;
    }
    stopVibration();
    options.onAutoplayBlocked?.(false);
  };

  activeRingCleanup = cleanup;

  if (options.vibrationEnabled) {
    triggerVibration([500, 300, 500, 800]);
    vibrateTimer = window.setInterval(() => {
      if (!cancelled) {
        triggerVibration([500, 300, 500, 800]);
      }
    }, 2350);
  }

  if (options.soundEnabled) {
    let audioStarted = false;

    if (options.preset === 'device-custom') {
      const stored = await loadCustomRingtone(options.uid);
      if (cancelled) return cleanup;
      if (stored?.blob) {
        customObjectUrl = URL.createObjectURL(stored.blob);
        audioEl = new Audio(customObjectUrl);
        audioEl.loop = true;
        audioEl.volume = 0.92;
        try {
          await audioEl.play();
          audioStarted = true;
          options.onAutoplayBlocked?.(false);
          recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'html-audio' });
        } catch {
          options.onAutoplayBlocked?.(true);
        }
      }
    }

    if (!audioStarted && !cancelled) {
      const fallbackPreset: Exclude<RingtonePreset, 'device-custom'> =
        options.preset === 'device-custom' ? 'classic-bell' : options.preset;
      const spec = getRingNotesForPreset(fallbackPreset, callMode);

      // Prefer Web Audio when running; otherwise try looping WAV HTMLAudio + resume AudioContext
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // handled below
        }
      }

      if (ctx && ctx.state === 'running') {
        options.onAutoplayBlocked?.(false);
        playSynthNotes(ctx, spec.notes);
        recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'webaudio' });
        audioStarted = true;

        synthTimer = window.setInterval(() => {
          if (cancelled) return;
          const c = getAudioContext();
          if (c && c.state === 'running') {
            playSynthNotes(c, spec.notes);
          }
        }, 2400);
      } else {
        const wavUrl = buildWavBlobUrl(
          `ring-${fallbackPreset}-${callMode}`,
          spec.totalSec,
          spec.notes
        );
        if (wavUrl && typeof Audio !== 'undefined') {
          audioEl = new Audio(wavUrl);
          audioEl.loop = true;
          audioEl.volume = 0.85;
          try {
            await audioEl.play();
            audioStarted = true;
            options.onAutoplayBlocked?.(false);
            recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'html-audio' });
          } catch {
            options.onAutoplayBlocked?.(true);
            recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'blocked' });
          }
        } else {
          options.onAutoplayBlocked?.(true);
          recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'blocked' });
        }
      }

      if (!audioStarted && !cancelled && typeof window !== 'undefined') {
        gestureRetryHandler = () => {
          if (cancelled) return;
          unlockAudioEngine();
          if (audioEl) {
            void audioEl
              .play()
              .then(() => {
                options.onAutoplayBlocked?.(false);
                recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'html-audio' });
              })
              .catch(() => {});
          } else {
            const c = getAudioContext();
            if (c) {
              void c.resume().then(() => {
                if (!cancelled && c.state === 'running') {
                  options.onAutoplayBlocked?.(false);
                  playSynthNotes(c, spec.notes);
                  recordSoundEvent({ kind: eventKind, playedAt: Date.now(), method: 'webaudio' });
                  if (synthTimer === null) {
                    synthTimer = window.setInterval(() => {
                      if (!cancelled && c.state === 'running') {
                        playSynthNotes(c, spec.notes);
                      }
                    }, 2400);
                  }
                }
              });
            }
          }
        };
        window.addEventListener('pointerdown', gestureRetryHandler, { once: true, passive: true });
        window.addEventListener('keydown', gestureRetryHandler, { once: true, passive: true });
      }
    }
  }

  return cleanup;
}

export async function playRingtonePreview(
  uid: string,
  preset: RingtonePreset,
  vibrationEnabled: boolean,
  callMode: 'audio' | 'video' = 'audio'
): Promise<void> {
  stopRingtonePreview();
  const stop = await startIncomingCallRing({
    uid,
    preset,
    soundEnabled: true,
    vibrationEnabled,
    callMode,
  });
  let stopped = false;
  const finish = () => {
    if (stopped) return;
    stopped = true;
    stop();
  };
  activePreviewCleanup = finish;
  window.setTimeout(finish, 3600);
}
