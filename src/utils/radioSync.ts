/**
 * Utilitas murni untuk:
 * 1. Normalisasi teks Bahasa Indonesia agar pengucapan TTS terdengar natural & tidak kaku.
 * 2. Pemilihan & skoring suara Bahasa Indonesia terbaik (termasuk Google Bahasa Indonesia,
 *    Microsoft Ardi/Gadis Neural, Apple Damayanti — TIDAK lagi memblokir suara Google ID!).
 * 3. Estimasi durasi baca per kata & sinkronisasi pengungkapan teks dengan progres audio.
 * 4. Kontrol giliran bicara (turn-taking) ketat agar tidak pernah saling memotong pembicaraan.
 */

export interface VoiceCandidate {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export type TurnState = 'idle' | 'player_speaking' | 'waiting_reply' | 'ai_speaking';

const DIGIT_ID = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];

export function formatHeadingDigitsId(deg: number): string {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  return String(norm)
    .padStart(3, '0')
    .split('')
    .map((d) => DIGIT_ID[Number(d)] ?? d)
    .join(' ');
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/(\d{3})°/g, (_, d: string) => `${formatHeadingDigitsId(Number(d))} derajat`)
    .replace(/°/g, ' derajat')
    .replace(/(\d+)\.(\d+)/g, '$1 koma $2')
    .replace(/\bkn\b/gi, 'knot')
    .replace(/\bkm\b/gi, 'kilometer')
    .replace(/\bm\/s\b/gi, 'meter per detik')
    .replace(/\bCH\s*0?(\d{1,2})\b/gi, (_, num: string) => {
      const padded = num.padStart(2, '0');
      return `kanal ${DIGIT_ID[Number(padded[0])]} ${DIGIT_ID[Number(padded[1])]}`;
    })
    .replace(/#(\d{4})/g, (_, num: string) => `nomor ${num.split('').map((c) => DIGIT_ID[Number(c)]).join(' ')}`)
    .replace(/\bCVN-65\b/gi, 'C V N enam lima')
    .replace(/\bVTS-01\b/gi, 'V T S nol satu')
    .replace(/\bYDA-204\b/gi, 'Y D A dua nol empat')
    .replace(/\bPKX-881\b/gi, 'P K X delapan delapan satu')
    .replace(/\bYB-101\b/gi, 'Y B satu nol satu')
    .replace(/\bAI-USS\b/gi, 'Kapal A I U S S')
    .replace(/[✓✕•·—]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Memberikan skor kelayakan suara untuk membaca Bahasa Indonesia secara natural.
 * Skor tinggi => pelafalan Bahasa Indonesia alami (tidak terdengar seperti aksen Inggris!).
 */
export function scoreIndonesianVoice(v: VoiceCandidate): number {
  const lang = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  let score = 0;

  const isId = lang.startsWith('id') || name.includes('indones') || name.includes('bahasa indonesia');
  const isMs = lang.startsWith('ms') || name.includes('malay');
  const isNaturalOrNeural = /natural|neural|online|wavenet|studio|enhanced|premium/.test(name);
  const isGoogle = /google/.test(name);
  const isKnownGoodId = /(ardi|gadis|andika|damayanti|budi|sari|rizal|putri)/.test(name);

  if (isId) {
    score += 100;
    if (isNaturalOrNeural) score += 45;
    if (isGoogle) score += 35; // Google Bahasa Indonesia jauh lebih natural daripada voice Inggris!
    if (isKnownGoodId) score += 25;
    if (lang === 'id-id' || lang === 'id_id') score += 10;
  } else if (isMs) {
    score += 65;
    if (isNaturalOrNeural) score += 25;
    if (isGoogle) score += 15;
  } else {
    // Hindari aksen bahasa Inggris kecuali benar-benar tidak ada suara ID/MS sama sekali
    score -= 50;
    if (v.localService) score += 5;
  }

  return score;
}

export function isIndonesianVoice(v: VoiceCandidate): boolean {
  const lang = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  return lang.startsWith('id') || name.includes('indones') || name.includes('bahasa indonesia');
}

export function pickBestIndonesianVoices<T extends VoiceCandidate>(
  voices: T[],
  preferredVoiceName?: string | null
): { primary: T | null; secondary: T | null; hasNativeIndonesian: boolean } {
  if (!voices.length) {
    return { primary: null, secondary: null, hasNativeIndonesian: false };
  }

  const ranked = [...voices]
    .map((v) => ({ v, score: scoreIndonesianVoice(v) }))
    .sort((a, b) => b.score - a.score);

  const chosen = preferredVoiceName
    ? voices.find((v) => v.name === preferredVoiceName) ?? ranked[0].v
    : ranked[0].v;

  const hasNativeIndonesian = voices.some(isIndonesianVoice);

  // Cari suara kedua Bahasa Indonesia jika tersedia (agar dua lawan bicara makin natural berbeda)
  const altId = ranked.find((item) => item.v.name !== chosen.name && isIndonesianVoice(item.v))?.v;
  return {
    primary: chosen,
    secondary: altId ?? chosen,
    hasNativeIndonesian,
  };
}

/**
 * Mengestimasi durasi pengucapan teks Bahasa Indonesia (ms) secara realistis
 * (~11.5 karakter/detik + jeda tanda baca titik/koma/tanda tanya).
 */
export function estimateSpeechDurationMs(text: string, rate = 0.96): number {
  const clean = text.trim();
  if (!clean) return 300;
  const safeRate = Math.max(0.6, Math.min(1.5, rate));
  const baseMs = (clean.length / 11.5) * 1000;
  const sentencePauses = (clean.match(/[.!?]/g)?.length ?? 0) * 340;
  const commaPauses = (clean.match(/[,;:]/g)?.length ?? 0) * 180;
  return Math.round((baseMs + sentencePauses + commaPauses) / safeRate);
}

/**
 * Menghitung potongan teks yang tepat pada batas kata berdasarkan progres waktu (0..1),
 * sehingga teks terbuka pelan-pelan kata demi kata tanpa memotong kata di tengah.
 */
export function sliceTextAtProgress(text: string, progress01: number): string {
  const p = Math.max(0, Math.min(1, progress01));
  if (p <= 0) return '';
  if (p >= 1) return text;
  const rawIdx = Math.floor(text.length * p);
  // Maju hingga akhir kata saat ini supaya kata terbaca utuh & sinkron
  let end = rawIdx;
  while (end < text.length && !/\s/.test(text[end])) {
    end++;
  }
  return text.slice(0, Math.min(text.length, end)).trimEnd();
}

/**
 * Menghitung potongan teks sinkron ketika `SpeechSynthesisUtterance.onboundary`
 * memberikan `charIndex` (dipetakan kembali ke teks tampilan secara proporsional).
 */
export function sliceTextFromSpokenBoundary(
  displayText: string,
  spokenText: string,
  charIndex: number,
  charLength = 0
): string {
  if (!displayText) return '';
  if (!spokenText) return displayText;
  const spokenEnd = Math.min(spokenText.length, Math.max(0, charIndex + Math.max(1, charLength)));
  const ratio = spokenEnd / Math.max(1, spokenText.length);
  return sliceTextAtProgress(displayText, ratio);
}

/**
 * State machine giliran bicara (turn-taking) sederhana & deterministik.
 * Menjamin tidak ada pembicaraan yang tumpang tindih atau memotong lawan bicara.
 */
export function canStartSpeaking(state: TurnState, speaker: 'player' | 'ai'): boolean {
  if (speaker === 'player') return state === 'idle';
  return state === 'idle' || state === 'waiting_reply';
}
