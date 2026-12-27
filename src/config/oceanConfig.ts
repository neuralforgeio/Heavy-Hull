/**
 * Spektrum ombak Gerstner / Trochoidal 8-komponen + Kondisi Laut Dinamis
 * (Datar / Sedang / Tinggi — dominan Sedang ke Tinggi) yang tersinkronisasi 100%
 * antara GPU shader (`InfiniteOcean.tsx`), fisika kapal (CPU), dan Echo Sounder.
 */
export interface WaveTrain {
  dirX: number;
  dirZ: number;
  amplitude: number;
  frequency: number;
  speed: number;
  steepness: number;
  phaseOffset: number;
}

export type SeaStateLabel = 'Datar' | 'Sedang' | 'Tinggi';

export interface SeaStateSnapshot {
  /** Pengali tinggi & kecuraman ombak (0.42 = datar .. 1.55 = tinggi) */
  waveScale: number;
  label: SeaStateLabel;
  /** Faktor kecepatan akibat hambatan ombak (1.0 datar .. 0.78 tinggi) */
  speedMultiplier: number;
  /** Penguat gaya hanyut orbital saat kapal diam */
  orbitalPushGain: number;
}

const RAW_WAVES: Array<{
  dx: number;
  dz: number;
  amplitude: number;
  frequency: number;
  steepness: number;
  phaseOffset: number;
}> = [
  { dx: 0.84, dz: 0.54, amplitude: 1.05, frequency: 0.028, steepness: 0.14, phaseOffset: 0.3 },
  { dx: -0.48, dz: 0.88, amplitude: 0.72, frequency: 0.041, steepness: 0.12, phaseOffset: 1.7 },
  { dx: 0.29, dz: -0.96, amplitude: 0.46, frequency: 0.058, steepness: 0.085, phaseOffset: 2.9 },
  { dx: -0.92, dz: -0.39, amplitude: 0.30, frequency: 0.079, steepness: 0.065, phaseOffset: 0.8 },
  { dx: 0.64, dz: -0.77, amplitude: 0.20, frequency: 0.102, steepness: 0.048, phaseOffset: 4.1 },
  { dx: -0.75, dz: 0.66, amplitude: 0.14, frequency: 0.126, steepness: 0.036, phaseOffset: 2.2 },
  { dx: 0.97, dz: 0.24, amplitude: 0.09, frequency: 0.151, steepness: 0.024, phaseOffset: 5.0 },
  { dx: -0.18, dz: -0.98, amplitude: 0.06, frequency: 0.174, steepness: 0.016, phaseOffset: 1.1 },
];

const GRAVITY = 9.81;

export const OCEAN_WAVES: readonly WaveTrain[] = RAW_WAVES.map((w) => {
  const len = Math.hypot(w.dx, w.dz) || 1;
  const dirX = w.dx / len;
  const dirZ = w.dz / len;
  const omega = Math.sqrt(GRAVITY * w.frequency) * 1.42;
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

/**
 * Menghasilkan kondisi laut acak-organik (paling sering Sedang → Tinggi, sesekali Datar)
 * berdasarkan waktu simulasi sehingga transisi terasa alami dan sinkron GPU ↔ CPU.
 */
export function sampleSeaState(timeSec: number): SeaStateSnapshot {
  // Tiga gelombang irasional berperiode panjang menghasilkan variasi acak yang mulus
  const n =
    0.52 * Math.sin(timeSec * 0.043 + 0.7) +
    0.31 * Math.sin(timeSec * 0.097 + 2.4) +
    0.17 * Math.cos(timeSec * 0.021 + 4.2);
  // Dominan Gelombang Agak Tinggi → Tinggi (hanya ~12% datar, ~88% sedang/tinggi realistis!)
  const raw = 1.28 + n * 0.38;
  const waveScale = Math.max(0.72, Math.min(1.62, raw));
  const label: SeaStateLabel =
    waveScale < 0.90 ? 'Datar' : waveScale < 1.28 ? 'Sedang' : 'Tinggi';
  const speedMultiplier = Math.max(0.78, Math.min(1.03, 1.05 - waveScale * 0.16));
  const orbitalPushGain = 0.45 + waveScale * 0.95;

  return { waveScale, label, speedMultiplier, orbitalPushGain };
}

export interface GerstnerSample {
  dispX: number;
  height: number;
  dispZ: number;
  nx: number;
  ny: number;
  nz: number;
  crestFactor: number;
}

export function sampleOceanGerstner(x: number, z: number, time: number): GerstnerSample {
  const { waveScale } = sampleSeaState(time);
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
    const a = w.amplitude * waveScale;
    const qa = w.steepness * waveScale;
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

  const nxRaw = by * tz - bz * ty;
  const nyRaw = bz * tx - bx * tz;
  const nzRaw = bx * ty - by * tx;
  const invLen = 1 / (Math.hypot(nxRaw, nyRaw, nzRaw) || 1);
  const crestFactor = Math.max(0, Math.min(1, (jacobian - 0.1) * 1.45));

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

export function sampleOceanHeight(x: number, z: number, time: number): number {
  const { waveScale } = sampleSeaState(time);
  const first = sampleOceanGerstner(x, z, time);
  const sx = x - first.dispX;
  const sz = z - first.dispZ;
  let height = 0;
  for (let i = 0; i < OCEAN_WAVES.length; i++) {
    const w = OCEAN_WAVES[i];
    const phase = (sx * w.dirX + sz * w.dirZ) * w.frequency + time * w.speed + w.phaseOffset;
    height += Math.sin(phase) * w.amplitude * waveScale;
  }
  return height;
}

export function sampleOceanNormal(x: number, z: number, time: number): { nx: number; ny: number; nz: number } {
  const g = sampleOceanGerstner(x, z, time);
  return { nx: g.nx, ny: g.ny, nz: g.nz };
}

export function sampleOceanOrbitalVelocity(
  x: number,
  z: number,
  time: number
): { vx: number; vy: number; vz: number } {
  const { waveScale, orbitalPushGain } = sampleSeaState(time);
  let vx = 0;
  let vy = 0;
  let vz = 0;
  for (let i = 0; i < 4; i++) {
    const w = OCEAN_WAVES[i];
    const phase = (x * w.dirX + z * w.dirZ) * w.frequency + time * w.speed + w.phaseOffset;
    const c = Math.cos(phase);
    const s = Math.sin(phase);
    const ampVel = w.amplitude * waveScale * w.speed * 0.22 * orbitalPushGain;
    vx += w.dirX * ampVel * s;
    vy += ampVel * c;
    vz += w.dirZ * ampVel * s;
  }
  return { vx, vy, vz };
}

export function sampleSeaDepth(x: number, z: number): number {
  const n1 = Math.sin(x * 0.0022 + 0.6) * Math.cos(z * 0.0026 - 0.3);
  const n2 = Math.sin((x + z) * 0.0014 - 1.1) * 0.65;
  const n3 = Math.cos((x * 0.0041 - z * 0.0033) + 0.8) * 0.35;
  const t = Math.max(0, Math.min(1, 0.52 + (n1 + n2 + n3) * 0.28));
  return 18 + t * 74;
}
