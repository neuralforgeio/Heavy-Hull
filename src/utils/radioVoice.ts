/**
 * Sistem suara Radio HT VHF — 100% Suara Manusia Neural Bahasa Indonesia!
 * - Memanggil endpoint serverless `/api/tts` (Microsoft Azure Neural `id-ID-ArdiNeural`
 *   & `id-ID-GadisNeural` melalui `msedge-tts`) — BUKAN suara robotik Google bawaan browser!
 * - Melewati filter bandpass VHF maritim halus (300Hz..3800Hz) agar terdengar otentik
 *   seperti percakapan nakhoda kapal sungguhan lewat radio HT.
 * - Setiap kapal dan dermaga memiliki karakter prosody (`pitch` & `rate`) unik.
 * - Jika sedang benar-benar offline / API gagal, teks tetap terbaca kata-demi-kata secara sinkron
 *   tanpa memaksa suara Google yang kaku.
 */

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
let currentAudio: HTMLAudioElement | null = null;
let currentRaf: number | null = null;
let activeCancelResolve: (() => void) | null = null;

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

export function playRadioClick(kind: 'start' | 'end' | 'mayday' = 'end') {
  const ctx = getRadioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (kind === 'mayday') {
    // Dua nada sirene panggilan darurat Mayday DSC maritim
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
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  } else {
    osc.frequency.setValueAtTime(1040, now);
    osc.frequency.setValueAtTime(840, now + 0.045);
    gain.gain.setValueAtTime(0.065, now);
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

async function playNeuralIndonesianTts(
  spokenText: string,
  displayText: string,
  role: 'player' | 'ai' | 'port' | 'mayday',
  volume: number,
  voiceStyle?: SpeakOptions['voiceStyle'],
  onTextProgress?: (visible: string) => void,
  signal?: { cancelled: boolean }
): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 9000);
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
    if (!res.ok) return false;

    const blob = await res.blob();
    if (blob.size < 256 || signal?.cancelled) return false;

    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    currentAudio = audio;

    const ctx = getRadioCtx();
    if (ctx) {
      try {
        const src = ctx.createMediaElementSource(audio);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 280;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3900;
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0.15, Math.min(1, volume));
        src.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
        gain.connect(ctx.destination);
      } catch {
        audio.volume = Math.max(0.15, Math.min(1, volume));
      }
    } else {
      audio.volume = Math.max(0.15, Math.min(1, volume));
    }

    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = (playEndBeep: boolean) => {
        if (finished) return;
        finished = true;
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
          const ratio = Math.min(1, Math.max(0, audio.currentTime / audio.duration));
          onTextProgress?.(sliceTextAtProgress(displayText, ratio));
        }
        currentRaf = window.requestAnimationFrame(tick);
      };

      audio.onplaying = () => {
        currentRaf = window.requestAnimationFrame(tick);
      };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);

      playRadioClick(role === 'mayday' ? 'mayday' : 'start');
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
    volume = 0.94,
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

  // Utama: Suara manusia neural Bahasa Indonesia (`id-ID-ArdiNeural` via `/api/tts`)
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

  // Fallback halus tanpa suara Google yang kaku: tampilkan teks kata demi kata sinkron
  await revealTextOnly(displayText, rate, onTextProgress, signal);
}

export async function speakRadioLine(
  rawText: string,
  role: 'player' | 'ai',
  enabled: boolean,
  volume = 0.9
): Promise<void> {
  return speakRadioLineSynced({ displayText: rawText, role, enabled, volume });
}
