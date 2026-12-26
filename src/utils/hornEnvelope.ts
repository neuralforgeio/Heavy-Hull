/**
 * Kalkulator envelope & pemotongan jeda hening (silence trim) untuk klakson kapal (`horn-ship.mp3`).
 * - Memangkas jeda diam di awal file (0..~0.64s) agar suara LANGSUNG terdengar begitu tombol/H ditekan.
 * - Menyediakan titik loop sustain yang mulus saat klakson ditahan.
 * - Menyediakan parameter fade-out lembut saat tombol/H dilepas agar tidak terpotong kasar.
 */

export interface HornTrimBounds {
  /** Awal serangan suara aktif (detik) */
  startSec: number;
  /** Awal bagian sustain stabil untuk loop (detik) */
  loopStartSec: number;
  /** Akhir bagian sustain stabil untuk loop (detik) */
  loopEndSec: number;
  /** Akhir suara aktif sebelum jeda diam (detik) */
  endSec: number;
}

export const HORN_ENVELOPE_CONFIG = {
  /** Waktu naik (attack) saat ditekan: sangat cepat supaya instan tanpa bunyi klik */
  attackSec: 0.045,
  /** Konstanta waktu peluruhan eksponensial saat dilepas (detik) => fade halus ~1.1s */
  releaseTimeConstantSec: 0.28,
  /** Total durasi fade-out sebelum node dihentikan */
  releaseTailSec: 1.25,
  /** Ambang batas amplitudo untuk mendeteksi suara aktif vs hening */
  silenceThreshold: 0.02,
} as const;

export function detectActiveAudioRange(
  samples: Float32Array,
  sampleRate: number,
  threshold = HORN_ENVELOPE_CONFIG.silenceThreshold
): HornTrimBounds {
  const duration = sampleRate > 0 ? samples.length / sampleRate : 0;
  if (samples.length === 0 || duration <= 0.2) {
    return { startSec: 0, loopStartSec: 0, loopEndSec: Math.max(0.1, duration), endSec: Math.max(0.1, duration) };
  }

  // Gunakan jendela RMS kecil (~10ms) agar kebal terhadap spike noise tunggal
  const winSize = Math.max(1, Math.floor(sampleRate * 0.01));
  let firstActive = 0;
  let lastActive = samples.length - 1;

  for (let i = 0; i + winSize < samples.length; i += winSize) {
    let sumSq = 0;
    for (let j = 0; j < winSize; j++) {
      const s = samples[i + j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSize);
    if (rms >= threshold) {
      firstActive = Math.max(0, i - Math.floor(sampleRate * 0.015));
      break;
    }
  }

  for (let i = samples.length - winSize; i > firstActive; i -= winSize) {
    let sumSq = 0;
    for (let j = 0; j < winSize; j++) {
      const s = samples[i + j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSize);
    if (rms >= threshold) {
      lastActive = Math.min(samples.length - 1, i + winSize);
      break;
    }
  }

  const startSec = firstActive / sampleRate;
  const endSec = Math.max(startSec + 0.25, lastActive / sampleRate);
  const activeSpan = endSec - startSec;

  // Titik loop berada di area tengah (22%..76% rentang aktif) agar sustain mulus tanpa silence
  const loopStartSec = startSec + activeSpan * 0.22;
  const loopEndSec = startSec + activeSpan * 0.76;

  return {
    startSec: Number(startSec.toFixed(3)),
    loopStartSec: Number(loopStartSec.toFixed(3)),
    loopEndSec: Number(Math.max(loopStartSec + 0.2, loopEndSec).toFixed(3)),
    endSec: Number(endSec.toFixed(3)),
  };
}

/**
 * Nilai penguatan (gain 0..1) eksponensial halus setelah tombol klakson dilepas pada t=0.
 */
export function computeHornReleaseGain(initialGain: number, elapsedSinceReleaseSec: number): number {
  if (elapsedSinceReleaseSec <= 0) return Math.max(0, initialGain);
  if (elapsedSinceReleaseSec >= HORN_ENVELOPE_CONFIG.releaseTailSec) return 0;
  return initialGain * Math.exp(-elapsedSinceReleaseSec / HORN_ENVELOPE_CONFIG.releaseTimeConstantSec);
}
