/**
 * Spektrum ombak Gerstner / Trochoidal 8-komponen yang tersinkronisasi 100%
 * antara GPU shader (`InfiniteOcean.tsx`), fisika daya apung kapal (CPU),
 * jejak buih buritan, dan indikator Echo Sounder (`sampleSeaDepth`).
 *
 * Setiap gelombang menggunakan dispersi air dalam: omega = sqrt(g * k)
 * dengan kecuraman (steepness Q) terkontrol agar puncak tajam & lembah landai
 * tanpa membalik permukaan (sum(Q_i) < 1.0).
 */
export interface WaveTrain {
  /** Arah rambat ombak (normalized XZ). */
  dirX: number;
  dirZ: number;
  /** Tinggi puncak ombak (meter skala game). */
  amplitude: number;
  /** Frekuensi spasial k = 2π / panjang gelombang. */
  frequency: number;
  /** Kecepatan fase omega (rad/s). */
  speed: number;
  /** Kecuraman Gerstner (0..1, jumlah total idealnya < 1 agar tidak self-intersect). */
  steepness: number;
  /** Offset fase awal agar spektrum alami. */
  phaseOffset: number;
}

const RAW_WAVES: Array<{
  dx: number;
  dz: number;
  amplitude: number;
  frequency: number;
  steepness: number;
  phaseOffset: number;
}> = [
  // Swell panjang samudera (Barat Daya → Timur Laut)
  { dx: 0.84, dz: 0.54, amplitude: 0.92, frequency: 0.036, steepness: 0.24, phaseOffset: 0.3 },
  // Swell silang utama (Tenggara → Barat Laut)
  { dx: -0.48, dz: 0.88, amplitude: 0.62, frequency: 0.052, steepness: 0.20, phaseOffset: 1.7 },
  // Alun menengah (Utara → Selatan)
  { dx: 0.29, dz: -0.96, amplitude: 0.36, frequency: 0.079, steepness: 0.14, phaseOffset: 2.9 },
  // Ombak angin menengah (Timur → Barat)
  { dx: -0.92, dz: -0.39, amplitude: 0.22, frequency: 0.118, steepness: 0.11, phaseOffset: 0.8 },
  // Chop silang 1
  { dx: 0.64, dz: -0.77, amplitude: 0.13, frequency: 0.175, steepness: 0.08, phaseOffset: 4.1 },
  // Chop silang 2
  { dx: -0.75, dz: 0.66, amplitude: 0.095, frequency: 0.245, steepness: 0.06, phaseOffset: 2.2 },
  // Riak angin cepat 1
  { dx: 0.97, dz: 0.24, amplitude: 0.055, frequency: 0.36, steepness: 0.04, phaseOffset: 5.0 },
  // Riak angin cepat 2
  { dx: -0.18, dz: -0.98, amplitude: 0.038, frequency: 0.49, steepness: 0.03, phaseOffset: 1.1 },
];

const GRAVITY = 9.81;

export const OCEAN_WAVES: readonly WaveTrain[] = RAW_WAVES.map((w) => {
  const len = Math.hypot(w.dx, w.dz) || 1;
  const dirX = w.dx / len;
  const dirZ = w.dz / len;
  // Relasi dispersi gelombang gravitasi air dalam (diskalakan sedikit agar tenang & realistis)
  const omega = Math.sqrt(GRAVITY * w.frequency) * 1.48;
  return {
    dirX,
    dirZ,
    amplitude: w.amplitude,
    frequency: w.frequency,
    speed: omega,
    steepness: w.steepness,
    phaseOffset: w.phaseOffset,
  };
});

export interface GerstnerSample {
  dispX: number;
  height: number;
  dispZ: number;
  /** Komponen normal analitis permukaan air */
  nx: number;
  ny: number;
  nz: number;
  /** Faktor buih/steepness lokal dari Jacobian puncak ombak (0..1) */
  crestFactor: number;
}

/**
 * Evaluasi perpindahan Gerstner + normal analitis + faktor puncak (Jacobian)
 * di titik (x, z) pada waktu t.
 */
export function sampleOceanGerstner(x: number, z: number, time: number): GerstnerSample {
  let dispX = 0;
  let height = 0;
  let dispZ = 0;
  let tx = 1;
  let ty = 0;
  let tz = 0;
  let bx = 0;
  let by = 0;
  let bz = 1;
  let jacobian = 0;

  for (let i = 0; i < OCEAN_WAVES.length; i++) {
    const w = OCEAN_WAVES[i];
    const k = w.frequency;
    const a = w.amplitude;
    const qa = w.steepness; // amplitudo horizontal langsung terkontrol agar Jacobian > 0
    const phase = (x * w.dirX + z * w.dirZ) * k + time * w.speed + w.phaseOffset;
    const c = Math.cos(phase);
    const s = Math.sin(phase);

    dispX += w.dirX * qa * c;
    height += a * s;
    dispZ += w.dirZ * qa * c;

    const kqaS = k * qa * s;
    const kaC = k * a * c;

    tx -= w.dirX * w.dirX * kqaS;
    ty += w.dirX * kaC;
    tz -= w.dirX * w.dirZ * kqaS;

    bx -= w.dirX * w.dirZ * kqaS;
    by += w.dirZ * kaC;
    bz -= w.dirZ * w.dirZ * kqaS;

    jacobian += kqaS;
  }

  // Normal = B × T
  const nxRaw = by * tz - bz * ty;
  const nyRaw = bz * tx - bx * tz;
  const nzRaw = bx * ty - by * tx;
  const invLen = 1 / (Math.hypot(nxRaw, nyRaw, nzRaw) || 1);
  const crestFactor = Math.max(0, Math.min(1, (jacobian - 0.12) * 1.45));

  return {
    dispX,
    height,
    dispZ,
    nx: nxRaw * invLen,
    ny: nyRaw * invLen,
    nz: nzRaw * invLen,
    crestFactor,
  };
}

/**
 * Menghitung tinggi permukaan ombak di koordinat dunia (x, z) pada waktu t.
 * Menggunakan iterasi koreksi posisi horizontal 1x agar selaras dengan perpindahan Gerstner GPU.
 */
export function sampleOceanHeight(x: number, z: number, time: number): number {
  const first = sampleOceanGerstner(x, z, time);
  const sx = x - first.dispX;
  const sz = z - first.dispZ;
  let height = 0;
  for (let i = 0; i < OCEAN_WAVES.length; i++) {
    const w = OCEAN_WAVES[i];
    const phase = (sx * w.dirX + sz * w.dirZ) * w.frequency + time * w.speed + w.phaseOffset;
    height += Math.sin(phase) * w.amplitude;
  }
  return height;
}

/**
 * Normal permukaan laut di (x, z, t) untuk kalkulasi kemiringan gelombang & gaya dorong ombak.
 */
export function sampleOceanNormal(x: number, z: number, time: number): { nx: number; ny: number; nz: number } {
  const g = sampleOceanGerstner(x, z, time);
  return { nx: g.nx, ny: g.ny, nz: g.nz };
}

/**
 * Kecepatan orbital partikel air (m/s) akibat spektrum ombak Gerstner.
 * Berguna untuk efek drift/alun realistis pada lambung kapal.
 */
export function sampleOceanOrbitalVelocity(
  x: number,
  z: number,
  time: number
): { vx: number; vy: number; vz: number } {
  let vx = 0;
  let vy = 0;
  let vz = 0;
  for (let i = 0; i < 4; i++) {
    const w = OCEAN_WAVES[i];
    const phase = (x * w.dirX + z * w.dirZ) * w.frequency + time * w.speed + w.phaseOffset;
    const c = Math.cos(phase);
    const s = Math.sin(phase);
    const ampVel = w.amplitude * w.speed * 0.22;
    vx += w.dirX * ampVel * s;
    vy += ampVel * c;
    vz += w.dirZ * ampVel * s;
  }
  return { vx, vy, vz };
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
