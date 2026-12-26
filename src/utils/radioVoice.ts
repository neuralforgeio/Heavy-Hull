import {
  cleanTextForSpeech,
  estimateSpeechDurationMs,
  formatHeadingDigitsId,
  sliceTextAtProgress,
} from './radioSync';

export { formatHeadingDigitsId, cleanTextForSpeech };

const API_TTS_URL = '/api/tts';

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
  signal?: { cancelled: boolean };
}

let radioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let currentAudio: HTMLAudioElement | null = null;
let currentRaf: number | null = null;
let activeCancelResolve: (() => void) | null = null;
let unlockedListenersAdded = false;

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

/** Buka kunci AudioContext begitu ada sentuhan/klik pertama di HP maupun laptop */
export function unlockRadioAudio() {
  const ctx = getRadioCtx();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  if (typeof window !== 'undefined' && !unlockedListenersAdded) {
    unlockedListenersAdded = true;
    const kick = () => {
      const c = getRadioCtx();
      if (c && c.state === 'suspended') {
        void c.resume().catch(() => {});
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

async function fetchTtsArrayBuffer(
  spokenText: string,
  role: 'player' | 'ai' | 'port' | 'mayday',
  voiceStyle?: SpeakOptions['voiceStyle']
): Promise<ArrayBuffer | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      const res = await fetch(API_TTS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: spokenText,
          role,
          voice: voiceStyle?.voice ?? 'id-ID-ArdiNeural',
          pitch: voiceStyle?.pitch,
          rate: voiceStyle?.rate,
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 256) return buf;
      }
    } catch {
      // retry sekali jika cold-start gagal
    }
    await new Promise((r) => setTimeout(r, 220));
  }
  return null;
}

async function revealTextOnly(
  displayText: string,
  rate: number,
  onTextProgress?: (visible: string) => void,
  signal?: { cancelled: boolean }
): Promise<void> {
  const totalMs = Math.max(950, estimateSpeechDurationMs(displayText, rate) * 0.85);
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

/**
 * Putar suara manusia neural Indonesia di SEMUA perangkat (Android Chrome, iOS Safari, Desktop):
 * 1. Utamakan `AudioContext.decodeAudioData` → `AudioBufferSourceNode` → filter VHF ringan
 *    (paling andal di Android Chrome karena TIDAK memakai `createMediaElementSource` yang rawan senyap!).
 * 2. Fallback langsung ke `new Audio(blobUrl)` polos (tanpa `crossOrigin`) bila AudioContext terkunci.
 * 3. Watchdog timer ketat agar giliran bicara tidak pernah macet.
 */
async function playNeuralIndonesianTts(
  spokenText: string,
  displayText: string,
  role: 'player' | 'ai' | 'port' | 'mayday',
  volume: number,
  voiceStyle?: SpeakOptions['voiceStyle'],
  onTextProgress?: (visible: string) => void,
  signal?: { cancelled: boolean }
): Promise<boolean> {
  const buf = await fetchTtsArrayBuffer(spokenText, role, voiceStyle);
  if (!buf || signal?.cancelled) return false;

  const ctx = getRadioCtx();
  // Jalur 1: Web Audio Buffer (jernih, andal di Android Chrome + filter HT VHF!)
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      if (ctx.state === 'running') {
        const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
        if (signal?.cancelled) return false;

        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        currentSource = src;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 240;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 4600;
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0.25, Math.min(1.35, volume));

        src.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
        gain.connect(ctx.destination);

        const durationMs = Math.max(400, audioBuffer.duration * 1000);
        const startCtxTime = ctx.currentTime;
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
        return true;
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
    audio.volume = Math.max(0.25, Math.min(1, volume));
    audio.preload = 'auto';
    currentAudio = audio;

    const maxWaitMs = Math.max(4000, estimateSpeechDurationMs(displayText, 0.9) + 2500);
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
        currentRaf = window.requestAnimationFrame(tick);
      };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      void audio.play().catch(() => finish(false));
    });
    return true;
  } catch {
    return false;
  }
}

export async function speakRadioLineSynced(opts: SpeakOptions): Promise<void> {
  const {
    displayText,
    role,
    enabled,
    volume = 0.98,
    rate = 0.95,
    voiceStyle,
    onTextProgress,
    signal,
  } = opts;
  if (signal?.cancelled) return;
  stopRadioSpeech();
  const spokenText = cleanTextForSpeech(displayText);
  if (!enabled) {
    await revealTextOnly(displayText, rate, onTextProgress, signal);
    return;
  }
  const ok = await playNeuralIndonesianTts(
    spokenText,
    displayText,
    role,
    volume,
    voiceStyle,
    onTextProgress,
    signal
  );
  if (ok || signal?.cancelled) return;
  await revealTextOnly(displayText, rate, onTextProgress, signal);
}

export async function speakRadioLine(
  rawText: string,
  role: 'player' | 'ai',
  enabled: boolean,
  volume = 0.95
): Promise<void> {
  return speakRadioLineSynced({ displayText: rawText, role, enabled, volume });
}
