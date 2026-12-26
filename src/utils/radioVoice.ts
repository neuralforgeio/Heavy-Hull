/**
 * Sistem suara Radio HT VHF (Bahasa Indonesia laki-laki natural + sinkronisasi teks):
 * - Jika server Neural TTS lokal (`scripts/tts_server.py` di localhost:5055) aktif,
 *   suara Microsoft Edge Neural `id-ID-ArdiNeural` (laki-laki Indonesia asli!) diputar lewat filter VHF.
 * - Fallback otomatis ke Web Speech API dengan prioritas suara Bahasa Indonesia LAKI-LAKI terbaik.
 * - Jika perangkat (mis. Android Chrome) hanya punya 1 suara wanita `Google Bahasa Indonesia`,
 *   `resolveMaleVoicePitch()` menurunkan pitch secara natural (0.77–0.84) agar berkarakter laki-laki.
 */

import {
  cleanTextForSpeech,
  estimateSpeechDurationMs,
  formatHeadingDigitsId,
  isIndonesianVoice,
  pickBestIndonesianVoices,
  resolveMaleVoicePitch,
  scoreIndonesianVoice,
  sliceTextAtProgress,
  sliceTextFromSpokenBoundary,
} from './radioSync';

export { formatHeadingDigitsId, cleanTextForSpeech };

const TTS_SERVER_URL = 'http://localhost:5055/tts';

export interface SpeakOptions {
  displayText: string;
  role: 'player' | 'ai';
  enabled: boolean;
  volume?: number;
  pitch?: number;
  rate?: number;
  preferredVoiceName?: string | null;
  onTextProgress?: (visibleText: string) => void;
  signal?: { cancelled: boolean };
}

let radioCtx: AudioContext | null = null;
let serverAvailable: boolean | null = null;
let serverLastCheckMs = 0;
let currentAudio: HTMLAudioElement | null = null;
let currentTimer: number | null = null;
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

export function playRadioClick(kind: 'start' | 'end' = 'end') {
  const ctx = getRadioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  if (kind === 'start') {
    osc.frequency.setValueAtTime(1250, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  } else {
    osc.frequency.setValueAtTime(1040, now);
    osc.frequency.setValueAtTime(840, now + 0.045);
    gain.gain.setValueAtTime(0.07, now);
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
  if (currentTimer !== null) {
    window.clearInterval(currentTimer);
    window.clearTimeout(currentTimer);
    currentTimer = null;
  }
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
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (activeCancelResolve) {
    const fn = activeCancelResolve;
    activeCancelResolve = null;
    fn();
  }
}

export function getRankedBrowserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  return [...voices].sort((a, b) => scoreIndonesianVoice(b) - scoreIndonesianVoice(a));
}

export function hasBrowserIndonesianVoice(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  return window.speechSynthesis.getVoices().some(isIndonesianVoice);
}

function waitForVoices(timeoutMs = 700): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', finish);
    window.setTimeout(finish, timeoutMs);
  });
}

async function tryEdgeTtsServer(
  spokenText: string,
  displayText: string,
  role: 'player' | 'ai',
  volume: number,
  onTextProgress?: (visible: string) => void,
  signal?: { cancelled: boolean }
): Promise<boolean> {
  const now = Date.now();
  if (serverAvailable === false && now - serverLastCheckMs < 60_000) return false;
  if (typeof window !== 'undefined' && (!/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname) || new URLSearchParams(window.location.search).get('localtts') !== '1')) {
    serverAvailable = false;
    serverLastCheckMs = now;
    return false;
  }

  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 1800);
    const res = await fetch(TTS_SERVER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: spokenText, role }),
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    if (!res.ok) {
      serverAvailable = false;
      serverLastCheckMs = now;
      return false;
    }
    serverAvailable = true;
    serverLastCheckMs = now;
    const blob = await res.blob();
    if (signal?.cancelled) return true;

    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    currentAudio = audio;

    const ctx = getRadioCtx();
    if (ctx) {
      const src = ctx.createMediaElementSource(audio);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 340;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0.1, Math.min(1, volume));
      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
    } else {
      audio.volume = Math.max(0.1, Math.min(1, volume));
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
      playRadioClick('start');
      void audio.play().catch(() => finish(false));
    });
    return true;
  } catch {
    serverAvailable = false;
    serverLastCheckMs = now;
    return false;
  }
}

async function revealTextOnly(
  displayText: string,
  rate: number,
  onTextProgress?: (visible: string) => void,
  signal?: { cancelled: boolean }
): Promise<void> {
  const totalMs = Math.max(900, estimateSpeechDurationMs(displayText, rate) * 0.85);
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

export async function speakRadioLineSynced(opts: SpeakOptions): Promise<void> {
  const {
    displayText,
    role,
    enabled,
    volume = 0.92,
    pitch,
    rate,
    preferredVoiceName,
    onTextProgress,
    signal,
  } = opts;

  if (signal?.cancelled) return;
  stopRadioSpeech();

  const spokenText = cleanTextForSpeech(displayText);
  const targetRate = rate ?? (role === 'player' ? 0.95 : 0.93);

  if (!enabled) {
    await revealTextOnly(displayText, targetRate, onTextProgress, signal);
    return;
  }

  const usedServer = await tryEdgeTtsServer(spokenText, displayText, role, volume, onTextProgress, signal);
  if (usedServer || signal?.cancelled) return;

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    await revealTextOnly(displayText, targetRate, onTextProgress, signal);
    return;
  }

  const voices = await waitForVoices();
  if (signal?.cancelled) return;

  const { primary, secondary } = pickBestIndonesianVoices(voices, preferredVoiceName);
  const chosenVoice = role === 'player' ? primary : secondary ?? primary;
  const resolvedPitch = resolveMaleVoicePitch(chosenVoice, role, pitch);
  const estimatedMs = estimateSpeechDurationMs(spokenText, targetRate);

  await new Promise<void>((resolve) => {
    let finished = false;
    let boundarySeen = false;
    let startedAt = performance.now();

    const finish = (withBeep: boolean) => {
      if (finished) return;
      finished = true;
      activeCancelResolve = null;
      if (currentTimer !== null) {
        window.clearInterval(currentTimer);
        window.clearTimeout(currentTimer);
        currentTimer = null;
      }
      if (currentRaf !== null) {
        window.cancelAnimationFrame(currentRaf);
        currentRaf = null;
      }
      if (!signal?.cancelled) {
        onTextProgress?.(displayText);
        if (withBeep) playRadioClick('end');
      }
      resolve();
    };

    activeCancelResolve = () => finish(false);

    const utter = new SpeechSynthesisUtterance(spokenText);
    if (chosenVoice) {
      utter.voice = chosenVoice;
      utter.lang = chosenVoice.lang || 'id-ID';
    } else {
      utter.lang = 'id-ID';
    }
    utter.volume = Math.max(0.1, Math.min(1, volume));
    utter.pitch = resolvedPitch;
    utter.rate = targetRate;

    utter.onboundary = (ev) => {
      if (finished || signal?.cancelled) return;
      if (ev.name === 'word' || typeof ev.charIndex === 'number') {
        boundarySeen = true;
        const partial = sliceTextFromSpokenBoundary(displayText, spokenText, ev.charIndex, ev.charLength);
        onTextProgress?.(partial);
      }
    };

    utter.onstart = () => {
      startedAt = performance.now();
    };
    utter.onend = () => finish(true);
    utter.onerror = () => finish(false);

    currentTimer = window.setInterval(() => {
      if (finished || signal?.cancelled) return;
      const elapsed = performance.now() - startedAt;
      if (!boundarySeen) {
        const ratio = Math.min(0.96, elapsed / Math.max(1000, estimatedMs));
        onTextProgress?.(sliceTextAtProgress(displayText, ratio));
      }
      if (elapsed > estimatedMs + 11000) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        finish(true);
      }
    }, 90);

    playRadioClick('start');
    try {
      window.speechSynthesis.speak(utter);
    } catch {
      finish(false);
    }
  });
}

export async function speakRadioLine(
  rawText: string,
  role: 'player' | 'ai',
  enabled: boolean,
  volume = 0.9
): Promise<void> {
  return speakRadioLineSynced({ displayText: rawText, role, enabled, volume });
}
