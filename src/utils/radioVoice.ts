import {
  cleanTextForSpeech,
  estimateSpeechDurationMs,
  formatHeadingDigitsId,
  sliceTextAtProgress,
} from './radioSync';

export { formatHeadingDigitsId, cleanTextForSpeech };

const API_TTS_URL = '/api/tts';

export type SpeechOutcome =
  | { ok: true }
  | { ok: false; reason: 'muted' | 'cancelled' | 'network' | 'autoplay' };

export interface SpeakOptions {
  displayText: string;
  role: 'player' | 'ai' | 'port' | 'mayday';
  enabled: boolean;
  volume?: number;
  pitch?: number;
  rate?: number;
  voiceStyle?: {
    voice?: 'id-ID-ArdiNeural' | 'id-ID-GadisNeural';
    pitch?: string;
    rate?: string;
  };
  preferredVoiceName?: string | null;
  onTextProgress?: (visibleText: string) => void;
  onStatus?: (status: 'loading' | 'playing' | 'error' | 'idle', detail?: string) => void;
  signal?: { cancelled: boolean };
}

let radioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let currentAudio: HTMLAudioElement | null = null;
let currentRaf: number | null = null;
let activeCancelResolve: (() => void) | null = null;
let unlockedListenersAdded = false;
let silentBufferPlayed = false;

function getRadioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!radioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) radioCtx = new Ctx();
  }
  if (radioCtx && radioCtx.state === 'suspended') {
    void radioCtx.resume().catch(() => {});
  }
  return radioCtx;
}

/**
 * Buka kunci AudioContext & jalur audio HTML secara sinkron pada sentuhan/klik pertama
 * di Android Chrome, iOS Safari, maupun desktop agar suara HT langsung terdengar!
 */
export function unlockRadioAudio() {
  const ctx = getRadioCtx();
  if (ctx) {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (!silentBufferPlayed) {
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        silentBufferPlayed = true;
      } catch {
        // retry on next gesture
      }
    }
  }
  if (typeof window !== 'undefined' && !unlockedListenersAdded) {
    unlockedListenersAdded = true;
    const kick = () => {
      const c = getRadioCtx();
      if (c && c.state === 'suspended') {
        void c.resume().catch(() => {});
      }
      if (c && !silentBufferPlayed) {
        try {
          const silent = c.createBuffer(1, 1, 22050);
          const src = c.createBufferSource();
          src.buffer = silent;
          src.connect(c.destination);
          src.start(0);
          silentBufferPlayed = true;
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('pointerdown', kick, { passive: true });
    window.addEventListener('touchstart', kick, { passive: true });
    window.addEventListener('keydown', kick, { passive: true });
  }
}

unlockRadioAudio();

export function playRadioClick(kind: 'start' | 'end' | 'mayday' = 'end') {
  const ctx = getRadioCtx();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;

  if (kind === 'mayday') {
    [0, 0.22, 0.44].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(idx % 2 === 0 ? 1120 : 840, now + offset);
      gain.gain.setValueAtTime(0.08, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.19);
    });
    return;
  }

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  if (kind === 'start') {
    osc.frequency.setValueAtTime(1250, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  } else {
    osc.frequency.setValueAtTime(1040, now);
    osc.frequency.setValueAtTime(840, now + 0.045);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  }
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 2.5;
  osc.connect(bp);
  bp.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.12);
}

export function stopRadioSpeech() {
  if (currentRaf !== null) {
    window.cancelAnimationFrame(currentRaf);
    currentRaf = null;
  }
  if (currentSource) {
    try {
      currentSource.stop();
      currentSource.disconnect();
    } catch {
      // ignore
    }
    currentSource = null;
  }
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.src = '';
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if (activeCancelResolve) {
    const fn = activeCancelResolve;
    activeCancelResolve = null;
    fn();
  }
}

export function getRankedBrowserVoices(): SpeechSynthesisVoice[] {
  return [];
}
export function hasBrowserIndonesianVoice(): boolean {
  return true;
}

const ttsCache = new Map<string, ArrayBuffer>();

async function fetchTtsArrayBuffer(
  spokenText: string,
  role: 'player' | 'ai' | 'port' | 'mayday',
  voiceStyle?: SpeakOptions['voiceStyle']
): Promise<ArrayBuffer | null> {
  const voice = voiceStyle?.voice ?? 'id-ID-ArdiNeural';
  const cacheKey = `${voice}|${role}|${voiceStyle?.pitch ?? ''}|${voiceStyle?.rate ?? ''}|${spokenText}`;
  const cached = ttsCache.get(cacheKey);
  if (cached && cached.byteLength > 256) {
    return cached.slice(0);
  }

  const timeouts = [11000, 7500];
  for (let attempt = 0; attempt < timeouts.length; attempt++) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeouts[attempt]);
    try {
      const res = await fetch(API_TTS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: spokenText,
          role,
          voice,
          pitch: voiceStyle?.pitch,
          rate: voiceStyle?.rate,
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 256) {
          if (ttsCache.size > 40) {
            const firstKey = ttsCache.keys().next().value;
            if (firstKey) ttsCache.delete(firstKey);
          }
          ttsCache.set(cacheKey, buf.slice(0));
          return buf;
        }
      }
    } catch {
      // retry once on cold-start or transient abort
    } finally {
      window.clearTimeout(timeout);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

async function revealTextOnly(
  displayText: string,
  rate: number,
  onTextProgress?: (visible: string) => void,
  signal?: { cancelled: boolean }
): Promise<void> {
  const totalMs = Math.max(850, Math.min(4800, estimateSpeechDurationMs(displayText, rate) * 0.72));
  const startMs = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      if (signal?.cancelled) {
        activeCancelResolve = null;
        resolve();
        return;
      }
      const elapsed = performance.now() - startMs;
      const ratio = Math.min(1, elapsed / totalMs);
      onTextProgress?.(sliceTextAtProgress(displayText, ratio));
      if (ratio >= 1) {
        activeCancelResolve = null;
        resolve();
      } else {
        currentRaf = window.requestAnimationFrame(step);
      }
    };
    activeCancelResolve = () => resolve();
    currentRaf = window.requestAnimationFrame(step);
  });
}

async function playNeuralIndonesianTts(
  spokenText: string,
  displayText: string,
  role: 'player' | 'ai' | 'port' | 'mayday',
  volume: number,
  voiceStyle?: SpeakOptions['voiceStyle'],
  onTextProgress?: (visible: string) => void,
  onStatus?: SpeakOptions['onStatus'],
  signal?: { cancelled: boolean }
): Promise<SpeechOutcome> {
  onStatus?.('loading', 'Menyiapkan suara...');
  const buf = await fetchTtsArrayBuffer(spokenText, role, voiceStyle);
  if (signal?.cancelled) return { ok: false, reason: 'cancelled' };
  if (!buf) {
    onStatus?.('error', 'Server suara sibuk — teks tetap terkirim');
    return { ok: false, reason: 'network' };
  }

  const ctx = getRadioCtx();
  // Jalur 1: Web Audio Buffer (jernih, andal di Android Chrome + filter HT VHF!)
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 300)),
        ]);
      }
      if (signal?.cancelled) return { ok: false, reason: 'cancelled' };
      if (ctx.state === 'running') {
        const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
        if (signal?.cancelled) return { ok: false, reason: 'cancelled' };

        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        currentSource = src;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 220;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 4800;
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0.35, Math.min(1.4, volume));

        src.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
        gain.connect(ctx.destination);

        const durationMs = Math.max(400, audioBuffer.duration * 1000);
        const startCtxTime = ctx.currentTime;
        onStatus?.('playing');
        playRadioClick(role === 'mayday' ? 'mayday' : 'start');

        await new Promise<void>((resolve) => {
          let finished = false;
          const watchdog = window.setTimeout(() => finish(false), durationMs + 1400);
          const finish = (playEndBeep: boolean) => {
            if (finished) return;
            finished = true;
            window.clearTimeout(watchdog);
            activeCancelResolve = null;
            if (currentRaf !== null) {
              window.cancelAnimationFrame(currentRaf);
              currentRaf = null;
            }
            if (currentSource === src) currentSource = null;
            if (!signal?.cancelled) onTextProgress?.(displayText);
            if (playEndBeep && !signal?.cancelled) playRadioClick('end');
            resolve();
          };
          activeCancelResolve = () => finish(false);
          const tick = () => {
            if (finished || signal?.cancelled) return;
            const elapsed = Math.max(0, ctx.currentTime - startCtxTime);
            const ratio = Math.min(1, elapsed / Math.max(0.15, audioBuffer.duration));
            onTextProgress?.(sliceTextAtProgress(displayText, ratio));
            currentRaf = window.requestAnimationFrame(tick);
          };
          src.onended = () => finish(true);
          src.start(0);
          currentRaf = window.requestAnimationFrame(tick);
        });
        onStatus?.('idle');
        return { ok: true };
      }
    } catch {
      // Lanjut ke jalur HTMLAudioElement polos
    }
  }

  // Jalur 2: HTMLAudioElement polos tanpa `crossOrigin` maupun `createMediaElementSource`
  try {
    const blob = new Blob([buf], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = Math.max(0.35, Math.min(1, volume));
    audio.preload = 'auto';
    currentAudio = audio;

    const maxWaitMs = Math.max(4000, estimateSpeechDurationMs(displayText, 0.9) + 2500);
    let played = false;
    await new Promise<void>((resolve) => {
      let finished = false;
      const watchdog = window.setTimeout(() => finish(false), maxWaitMs);
      const finish = (playEndBeep: boolean) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(watchdog);
        activeCancelResolve = null;
        if (currentRaf !== null) {
          window.cancelAnimationFrame(currentRaf);
          currentRaf = null;
        }
        URL.revokeObjectURL(url);
        if (currentAudio === audio) currentAudio = null;
        if (!signal?.cancelled) onTextProgress?.(displayText);
        if (playEndBeep && !signal?.cancelled) playRadioClick('end');
        resolve();
      };
      activeCancelResolve = () => finish(false);
      const tick = () => {
        if (finished || signal?.cancelled) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0.05) {
          onTextProgress?.(sliceTextAtProgress(displayText, Math.min(1, audio.currentTime / audio.duration)));
        }
        currentRaf = window.requestAnimationFrame(tick);
      };
      audio.onplaying = () => {
        played = true;
        onStatus?.('playing');
        currentRaf = window.requestAnimationFrame(tick);
      };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      void audio.play().catch(() => finish(false));
    });
    if (played) {
      onStatus?.('idle');
      return { ok: true };
    }
    onStatus?.('error', 'Sentuh layar / tombol suara untuk mengizinkan audio');
    return { ok: false, reason: 'autoplay' };
  } catch {
    onStatus?.('error', 'Audio browser tidak tersedia');
    return { ok: false, reason: 'autoplay' };
  }
}

export async function speakRadioLineWithStatus(opts: SpeakOptions): Promise<SpeechOutcome> {
  const {
    displayText,
    role,
    enabled,
    volume = 1.0,
    rate = 0.95,
    voiceStyle,
    onTextProgress,
    onStatus,
    signal,
  } = opts;
  if (signal?.cancelled) return { ok: false, reason: 'cancelled' };
  stopRadioSpeech();
  const spokenText = cleanTextForSpeech(displayText);
  if (!enabled) {
    await revealTextOnly(displayText, rate, onTextProgress, signal);
    onStatus?.('idle');
    return { ok: false, reason: 'muted' };
  }
  const outcome = await playNeuralIndonesianTts(
    spokenText,
    displayText,
    role,
    volume,
    voiceStyle,
    onTextProgress,
    onStatus,
    signal
  );
  if (outcome.ok || outcome.reason === 'cancelled' || signal?.cancelled) return outcome;
  await revealTextOnly(displayText, rate, onTextProgress, signal);
  return outcome;
}

export async function speakRadioLineSynced(opts: SpeakOptions): Promise<void> {
  await speakRadioLineWithStatus(opts);
}

export async function speakRadioLine(
  rawText: string,
  role: 'player' | 'ai',
  enabled: boolean,
  volume = 0.95
): Promise<void> {
  await speakRadioLineWithStatus({ displayText: rawText, role, enabled, volume });
}
