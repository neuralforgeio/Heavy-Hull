/**
 * Radio VHF / Handy Talkie Voice Engine (Non-Google)
 * - Mendukung server lokal opsional `scripts/tts_server.py` (edge-tts, id-ID-ArdiNeural, laki-laki vs laki-laki)
 *   yang otomatis disaring efek radio VHF bandpass (350–3200 Hz).
 * - Jika server lokal tidak berjalan, otomatis fallback ke voice OS/browser NON-Google
 *   (misalnya Microsoft Edge Ardi/David/Mark atau suara laki-laki lokal lainnya)
 *   disertai bunyi klik PTT & roger beep via Web Audio API.
 */

const TTS_SERVER_URL = 'http://localhost:5055/tts';
const DIGIT_ID = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];

export function formatHeadingDigitsId(deg: number): string {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  const s = String(norm).padStart(3, '0');
  return s
    .split('')
    .map((d) => DIGIT_ID[Number(d)] ?? d)
    .join('-');
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/(\d{3})°/g, (_, d: string) => `${formatHeadingDigitsId(Number(d))} derajat`)
    .replace(/°/g, ' derajat')
    .replace(/\bkn\b/gi, 'knot')
    .replace(/\bkm\b/gi, 'kilometer')
    .replace(/\bCH\s*06\b/gi, 'kanal nol enam')
    .replace(/\bCH\s*16\b/gi, 'kanal satu enam')
    .replace(/\bCVN-65\b/gi, 'C V N enam lima')
    .replace(/[✓✕]/g, '');
}

let radioCtx: AudioContext | null = null;
let serverAvailable: boolean | null = null;
let currentAudio: HTMLAudioElement | null = null;

function getRadioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!radioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  } else {
    // Roger beep khas HT maritim
    osc.frequency.setValueAtTime(1040, now);
    osc.frequency.setValueAtTime(840, now + 0.045);
    gain.gain.setValueAtTime(0.075, now);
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
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = '';
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function pickNonGoogleMaleVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const isGoogle = (v: SpeechSynthesisVoice) => /google/i.test(v.name);
  const isId = (v: SpeechSynthesisVoice) => /^id[-_]/i.test(v.lang) || /indones/i.test(v.name);
  const isMaleHint = (v: SpeechSynthesisVoice) =>
    /(ardi|andika|david|mark|george|daniel|james|male|guy|ryan|william|ravi|budi)/i.test(v.name);

  // Prioritas 1: non-Google Indonesian male
  const p1 = voices.find((v) => !isGoogle(v) && isId(v) && isMaleHint(v));
  if (p1) return p1;
  // Prioritas 2: non-Google Indonesian apa saja
  const p2 = voices.find((v) => !isGoogle(v) && isId(v));
  if (p2) return p2;
  // Prioritas 3: non-Google male Microsoft/Apple/OS
  const p3 = voices.find((v) => !isGoogle(v) && isMaleHint(v));
  if (p3) return p3;
  // Prioritas 4: non-Google apa saja
  const p4 = voices.find((v) => !isGoogle(v));
  return p4 ?? voices[0];
}

async function tryEdgeTtsServer(text: string, role: 'player' | 'ai', volume: number): Promise<boolean> {
  if (serverAvailable === false) return false;
  try {
    const res = await fetch(TTS_SERVER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        role, // backend bedakan pitch/rate laki-laki #1 (player) vs laki-laki #2 (ai)
      }),
    });
    if (!res.ok) {
      serverAvailable = false;
      return false;
    }
    serverAvailable = true;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    currentAudio = audio;

    // Filter radio VHF lewat Web Audio API
    const ctx = getRadioCtx();
    if (ctx) {
      const src = ctx.createMediaElementSource(audio);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 360;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3100;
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
      audio.onended = () => {
        URL.revokeObjectURL(url);
        playRadioClick('end');
        resolve();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      playRadioClick('start');
      void audio.play().catch(() => resolve());
    });
    return true;
  } catch {
    serverAvailable = false;
    return false;
  }
}

export async function speakRadioLine(
  rawText: string,
  role: 'player' | 'ai',
  enabled: boolean,
  volume = 0.85
): Promise<void> {
  if (!enabled) return;
  stopRadioSpeech();

  const text = cleanTextForSpeech(rawText);
  const usedServer = await tryEdgeTtsServer(text, role, volume);
  if (usedServer) return;

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const utter = new SpeechSynthesisUtterance(text);
  const chosen = pickNonGoogleMaleVoice();
  if (chosen) utter.voice = chosen;
  utter.lang = chosen?.lang || 'id-ID';
  utter.volume = Math.max(0.1, Math.min(1, volume));
  // Dua profil suara laki-laki berbeda agar percakapan player vs AI-USS mudah dibedakan
  if (role === 'player') {
    utter.pitch = 0.92;
    utter.rate = 1.03;
  } else {
    utter.pitch = 0.72;
    utter.rate = 0.96;
  }

  playRadioClick('start');
  utter.onend = () => playRadioClick('end');
  try {
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis errors
  }
}
