/**
 * Utilitas murni untuk:
 * 1. Normalisasi teks Bahasa Indonesia agar pengucapan suara neural manusia terdengar alami.
 * 2. Pengucapan nomor IMO 7-digit, koordinat LS/BT, dan panggilan darurat MAYDAY secara jelas.
 * 3. Estimasi durasi baca per kata & sinkronisasi pengungkapan teks dengan progres audio.
 * 4. Kontrol giliran bicara (turn-taking) ketat agar tidak saling memotong.
 */

export interface VoiceCandidate {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export type TurnState = 'idle' | 'player_speaking' | 'waiting_reply' | 'ai_speaking';

const DIGIT_ID = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];

function spellDigitsId(digits: string): string {
  return digits
    .split('')
    .map((c) => DIGIT_ID[Number(c)] ?? c)
    .join(' ');
}

export function formatHeadingDigitsId(deg: number): string {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  return spellDigitsId(String(norm).padStart(3, '0'));
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\bMAYDAY\b/gi, 'Maydei')
    .replace(/\bIMO\s*([0-9]{7})\b/gi, (_, num: string) => `I M O ${spellDigitsId(num)}`)
    .replace(/\bSOLAS\b/gi, 'Solas')
    .replace(/(\d{3})°/g, (_, d: string) => `${formatHeadingDigitsId(Number(d))} derajat`)
    .replace(/(\d{1,3})°(\d{1,2}(?:\.\d+)?)'\s*LS\b/gi, (_, d: string, m: string) =>
      `${d} derajat ${m.replace('.', ' koma ')} menit lintang selatan`
    )
    .replace(/(\d{1,3})°(\d{1,2}(?:\.\d+)?)'\s*LU\b/gi, (_, d: string, m: string) =>
      `${d} derajat ${m.replace('.', ' koma ')} menit lintang utara`
    )
    .replace(/(\d{1,3})°(\d{1,2}(?:\.\d+)?)'\s*BT\b/gi, (_, d: string, m: string) =>
      `${d} derajat ${m.replace('.', ' koma ')} menit bujur timur`
    )
    .replace(/(\d{1,3})°(\d{1,2}(?:\.\d+)?)'\s*BB\b/gi, (_, d: string, m: string) =>
      `${d} derajat ${m.replace('.', ' koma ')} menit bujur barat`
    )
    .replace(/°/g, ' derajat')
    .replace(/(\d+)\.(\d+)/g, '$1 koma $2')
    .replace(/\bkn\b/gi, 'knot')
    .replace(/\bkm\b/gi, 'kilometer')
    .replace(/\bm\/s\b/gi, 'meter per detik')
    .replace(/\bCH\s*0?(\d{1,2})\b/gi, (_, num: string) => {
      const padded = num.padStart(2, '0');
      return `kanal ${spellDigitsId(padded)}`;
    })
    .replace(/#(\d{2,4})/g, (_, num: string) => `nomor ${spellDigitsId(num)}`)
    .replace(/\bCVN-65\b/gi, 'C V N enam lima')
    .replace(/\bVTS-01\b/gi, 'V T S nol satu')
    .replace(/\bYDA-204\b/gi, 'Y D A dua nol empat')
    .replace(/\bYDB-309\b/gi, 'Y D B tiga nol sembilan')
    .replace(/\bYDC-410\b/gi, 'Y D C empat satu nol')
    .replace(/\bYDD-511\b/gi, 'Y D D lima satu satu')
    .replace(/\bYDE-613\b/gi, 'Y D E enam satu tiga')
    .replace(/\bPKX-881\b/gi, 'P K X delapan delapan satu')
    .replace(/\bYB-101\b/gi, 'Y B satu nol satu')
    .replace(/\bAI-USS\b/gi, 'Kapal A I U S S')
    .replace(/\bKMP\s+/g, 'Kapal K M P ')
    .replace(/\bMV\s+/g, 'Kapal M V ')
    .replace(/\bMT\s+/g, 'Kapal M T ')
    .replace(/\bKM\s+/g, 'Kapal K M ')
    .replace(/\bLNG\b/gi, 'L N G')
    .replace(/\bSTS\b/gi, 'S T S')
    .replace(/\bMHz\b/gi, 'megahertz')
    .replace(/[✓✕•·—⚠🆘]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isLikelyMaleVoice(v: VoiceCandidate): boolean {
  const n = v.name.toLowerCase();
  return /(ardi|andika|budi|rizal|hendra|bagus|agung|bayu|joko|male|laki|pria|man|david|mark|daniel|george|james|ryan|william)/.test(n);
}

export function isLikelyFemaleVoice(v: VoiceCandidate): boolean {
  const n = v.name.toLowerCase();
  return /(gadis|damayanti|sari|putri|ayu|dewi|maya|female|wanita|perempuan|woman|zira|hazel|samantha)/.test(n);
}

export function isIndonesianVoice(v: VoiceCandidate): boolean {
  const lang = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  return lang.startsWith('id') || name.includes('indones') || name.includes('bahasa indonesia');
}

export function scoreIndonesianVoice(v: VoiceCandidate): number {
  const lang = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  let score = 0;
  const isId = isIndonesianVoice(v);
  const isMs = lang.startsWith('ms') || name.includes('malay');
  const isNaturalOrNeural = /natural|neural|online|wavenet|studio|enhanced|premium/.test(name);
  const isGoogle = /google/.test(name);
  const male = isLikelyMaleVoice(v);
  const female = isLikelyFemaleVoice(v);

  if (isId) {
    score += 120;
    if (male) score += 55;
    if (isNaturalOrNeural) score += 45;
    if (isGoogle) score += 30;
    if (female) score -= 18;
    if (lang === 'id-id' || lang === 'id_id') score += 10;
  } else if (isMs) {
    score += 65;
    if (male) score += 35;
    if (isNaturalOrNeural) score += 20;
  } else {
    score -= 60;
    if (male) score += 15;
    if (v.localService) score += 5;
  }
  return score;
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
  const altMaleId = ranked.find(
    (item) => item.v.name !== chosen.name && isIndonesianVoice(item.v) && !isLikelyFemaleVoice(item.v)
  )?.v;
  const altId =
    altMaleId ??
    ranked.find((item) => item.v.name !== chosen.name && isIndonesianVoice(item.v))?.v;
  return {
    primary: chosen,
    secondary: altId ?? chosen,
    hasNativeIndonesian,
  };
}

export function resolveMaleVoicePitch(
  voice: VoiceCandidate | null,
  role: 'player' | 'ai',
  customPitch?: number
): number {
  const isGoogleDefault = voice ? /google/i.test(voice.name) && isIndonesianVoice(voice) : false;
  const needsMasculineShift = voice
    ? isLikelyFemaleVoice(voice) || (isGoogleDefault && !isLikelyMaleVoice(voice))
    : false;
  if (needsMasculineShift) {
    if (role === 'player') return 0.84;
    if (typeof customPitch === 'number') {
      return Math.max(0.74, Math.min(0.83, customPitch - 0.14));
    }
    return 0.77;
  }
  if (typeof customPitch === 'number') {
    return Math.max(0.84, Math.min(1.04, customPitch));
  }
  return role === 'player' ? 0.98 : 0.90;
}

export function estimateSpeechDurationMs(text: string, rate = 0.95): number {
  const clean = text.trim();
  if (!clean) return 300;
  const safeRate = Math.max(0.6, Math.min(1.5, rate));
  const baseMs = (clean.length / 11.5) * 1000;
  const sentencePauses = (clean.match(/[.!?]/g)?.length ?? 0) * 340;
  const commaPauses = (clean.match(/[,;:]/g)?.length ?? 0) * 180;
  return Math.round((baseMs + sentencePauses + commaPauses) / safeRate);
}

export function sliceTextAtProgress(text: string, progress01: number): string {
  const p = Math.max(0, Math.min(1, progress01));
  if (p <= 0) return '';
  if (p >= 1) return text;
  const rawIdx = Math.floor(text.length * p);
  let end = rawIdx;
  while (end < text.length && !/\s/.test(text[end])) {
    end++;
  }
  return text.slice(0, Math.min(text.length, end)).trimEnd();
}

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

export function canStartSpeaking(state: TurnState, speaker: 'player' | 'ai'): boolean {
  if (speaker === 'player') return state === 'idle';
  return state === 'idle' || state === 'waiting_reply';
}
