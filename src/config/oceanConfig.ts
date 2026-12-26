/**
 * Konfigurasi ombak terarah (directional swell) dan peta kedalaman laut prosedural
 * yang dipakai BERSAMA oleh shader laut (GPU), fisika kapal (CPU), dan Echo Sounder.
 */
export interface WaveTrain {
  /** Arah rambat ombak (normalized XZ). */
  dirX: number;
  dirZ: number;
  /** Tinggi puncak ombak (meter skala game). */
  amplitude: number;
  /** Frekuensi spasial (2π / panjang gelombang). */
  frequency: number;
  /** Kecepatan fase ombak. */
  speed: number;
}

export const OCEAN_WAVES: readonly WaveTrain[] = [
  // Swell utama (ombak besar dari barat-daya ke timur-laut)
  { dirX: 0.84, dirZ: 0.54, amplitude: 1.15, frequency: 0.048, speed: 1.15 },
  // Swell sekunder menyilang
  { dirX: -0.45, dirZ: 0.89, amplitude: 0.72, frequency: 0.068, speed: 1.32 },
  // Alun sedang
  { dirX: 0.32, dirZ: -0.95, amplitude: 0.38, frequency: 0.095, speed: 1.65 },
  // Ombak angin kecil
  { dirX: -0.91, dirZ: -0.41, amplitude: 0.16, frequency: 0.175, speed: 2.1 },
] as const;

/**
 * Menghitung tinggi permukaan ombak di koordinat dunia (x, z) pada waktu t.
 */
export function sampleOceanHeight(x: number, z: number, time: number): number {
  let height = 0;
  for (let i = 0; i < OCEAN_WAVES.length; i++) {
    const w = OCEAN_WAVES[i];
    const phase = (x * w.dirX + z * w.dirZ) * w.frequency + time * w.speed;
    height += Math.sin(phase) * w.amplitude;
  }
  return height;
}

/**
 * Kedalaman laut prosedural (meter) sinkron antara penyerapan warna air (GPU)
 * dan indikator Echo Sounder DEPTH + efek perairan dangkal (shallow water effect).
 * Rentang ~18 m (dangkal biru-toska) sampai ~92 m (laut dalam biru pekat).
 */
export function sampleSeaDepth(x: number, z: number): number {
  const n1 = Math.sin(x * 0.0022 + 0.6) * Math.cos(z * 0.0026 - 0.3);
  const n2 = Math.sin((x + z) * 0.0014 - 1.1) * 0.65;
  const n3 = Math.cos((x * 0.0041 - z * 0.0033) + 0.8) * 0.35;
  const t = Math.max(0, Math.min(1, 0.52 + (n1 + n2 + n3) * 0.28));
  return 18 + t * 74;
}
