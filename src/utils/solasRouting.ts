/**
 * Kalkulasi Matematika SOLAS / COLREGs Rule 15 & 16 (Crossing & Give-Way Vessel):
 * - Memprediksi titik terdekat (CPA) dan waktu ke titik terdekat (TCPA) antara
 *   garis rute putus-putus pemain menuju pelabuhan tujuan dengan semua kapal AI.
 * - Jika ada kapal AI yang memotong/melintas di depan jalur pemain, radar menghitung
 *   belokan sedikit KE KANAN (starboard) secara matematis agar kapal pemain lewat
 *   dengan aman di BELAKANG buritan kapal AI tersebut (pass astern).
 */

export interface TrafficTrack {
  id: string;
  name: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  headingRad: number; // konvensi Three.js: 0 = +Z, +X = sin(h), +Z = cos(h)
  halfLen: number;
}

export interface CpaPrediction {
  vesselId: string;
  vesselName: string;
  tcpaSec: number;
  cpaDist: number;
  isCrossingAhead: boolean;
  risk: boolean;
}

export interface SolasRouteSolution {
  /** Arah langsung menuju pelabuhan tujuan (radian, konvensi 0 = +Z) */
  directHeadingRad: number;
  /** Arah aman yang sudah dibelokkan ke kanan jika ada kapal memotong */
  steeredHeadingRad: number;
  /** Sudut belok ke kanan dalam derajat (0 jika jalur bebas) */
  starboardDeflectionDeg: number;
  /** Apakah radar sedang mengaktifkan manuver lewat belakang kapal AI */
  avoiding: boolean;
  /** Kapal ancaman terdekat yang menyebabkan belokan ke kanan */
  threatName: string | null;
  threatId: string | null;
  tcpaSec: number | null;
  cpaDist: number | null;
  /** Titik belok matematis di belakang buritan kapal AI untuk digambar di Radar */
  detourWaypointX: number | null;
  detourWaypointZ: number | null;
  distanceUnits: number;
}

function normalizeRad(a: number): number {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Menghitung CPA & TCPA dua kapal berdasarkan posisi dan vektor kecepatan 2D.
 */
export function computeCpa(
  px: number,
  pz: number,
  pvx: number,
  pvz: number,
  tx: number,
  tz: number,
  tvx: number,
  tvz: number
): { tcpaSec: number; cpaDist: number; relDistAtTcpa: [number, number] } {
  const rx = tx - px;
  const rz = tz - pz;
  const rvx = tvx - pvx;
  const rvz = tvz - pvz;
  const vSq = rvx * rvx + rvz * rvz;

  if (vSq < 1e-4) {
    return {
      tcpaSec: 0,
      cpaDist: Math.hypot(rx, rz),
      relDistAtTcpa: [rx, rz],
    };
  }
  const tcpaSec = -(rx * rvx + rz * rvz) / vSq;
  const cx = rx + rvx * tcpaSec;
  const cz = rz + rvz * tcpaSec;
  return {
    tcpaSec,
    cpaDist: Math.hypot(cx, cz),
    relDistAtTcpa: [cx, cz],
  };
}

/**
 * Menghitung jarak terdekat titik (tx, tz) ke segmen garis (x1,z1) → (x2,z2)
 * serta parameter posisi t ∈ [0,1].
 */
function pointToSegmentDist(
  tx: number,
  tz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): { dist: number; t: number } {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return { dist: Math.hypot(tx - x1, tz - z1), t: 0 };
  const t = Math.max(0, Math.min(1, ((tx - x1) * dx + (tz - z1) * dz) / lenSq));
  return {
    dist: Math.hypot(tx - (x1 + dx * t), tz - (z1 + dz * t)),
    t,
  };
}

/**
 * Solusi rute COLREGs:
 * - Memeriksa seluruh kapal AI terhadap garis putus-putus pemain → pelabuhan.
 * - Jika suatu kapal memotong jalur dengan jarak aman < safePassDist dalam lookaheadSec,
 *   menghitung titik buritan masa depan kapal AI dan membelokkan haluan pemain SEDIKIT KE KANAN
 *   (maksimal +38° starboard) agar lewat dengan mulus di belakang buritan kapal AI!
 *
 * Catatan konvensi koordinat Three.js di game ini:
 * - heading = 0 menghadap +Z (utara)
 * - Belok KANAN (starboard) = mengurangi headingRad (`heading - delta`)!
 */
export function computeSolasPassAsternRoute(opts: {
  playerX: number;
  playerZ: number;
  playerSpeed: number;
  targetX: number;
  targetZ: number;
  traffic: TrafficTrack[];
  safePassDist?: number;
  lookaheadSec?: number;
}): SolasRouteSolution {
  const {
    playerX,
    playerZ,
    playerSpeed,
    targetX,
    targetZ,
    traffic,
    safePassDist = 115,
    lookaheadSec = 42,
  } = opts;

  const dxT = targetX - playerX;
  const dzT = targetZ - playerZ;
  const distanceUnits = Math.hypot(dxT, dzT);
  const directHeadingRad = Math.atan2(dxT, dzT);

  // Gunakan kecepatan proyeksi minimal agar prediksi rute tetap bekerja saat kapal baru berangkat
  const projSpeed = Math.max(playerSpeed, 8.5);
  const pvx = Math.sin(directHeadingRad) * projSpeed;
  const pvz = Math.cos(directHeadingRad) * projSpeed;

  let urgentThreat: TrafficTrack | null = null;
  let bestTcpa = Infinity;
  let bestCpa = Infinity;
  let bestSternX: number | null = null;
  let bestSternZ: number | null = null;
  let bestDeflectionRad = 0;

  for (const ship of traffic) {
    const { tcpaSec, cpaDist } = computeCpa(
      playerX,
      playerZ,
      pvx,
      pvz,
      ship.x,
      ship.z,
      ship.vx,
      ship.vz
    );

    // Periksa juga apakah posisi masa depan kapal AI memotong segmen garis putus-putus rute pemain
    const sampleTime = Math.max(0, Math.min(lookaheadSec, tcpaSec > 0 ? tcpaSec : lookaheadSec * 0.45));
    const futAiX = ship.x + ship.vx * sampleTime;
    const futAiZ = ship.z + ship.vz * sampleTime;
    const seg = pointToSegmentDist(futAiX, futAiZ, playerX, playerZ, targetX, targetZ);

    const isThreat =
      tcpaSec > 0.5 &&
      tcpaSec < lookaheadSec &&
      (cpaDist < safePassDist || (seg.t > 0.02 && seg.t < 0.98 && seg.dist < safePassDist * 0.9));

    if (!isThreat) continue;

    // Hitung titik aman tepat di BELAKANG buritan kapal AI saat waktu melintas
    const aiFwdX = Math.sin(ship.headingRad);
    const aiFwdZ = Math.cos(ship.headingRad);
    const sternClearance = Math.max(72, ship.halfLen * 2.1 + 42);
    const sternX = futAiX - aiFwdX * sternClearance;
    const sternZ = futAiZ - aiFwdZ * sternClearance;

    // Arah menuju belakang buritan kapal AI
    const sternHeading = Math.atan2(sternX - playerX, sternZ - playerZ);
    // Dalam konvensi heading game (0=+Z, kanan=-heading): belokan starboard selalu positif
    const rawStarboardDelta = -normalizeRad(sternHeading - directHeadingRad);

    // Pastikan COLREGs selalu mengarahkan sedikit ke KANAN (starboard 6°–36°)
    const clampedStarboard =
      rawStarboardDelta >= 0.05
        ? Math.min(0.63, Math.max(0.14, rawStarboardDelta))
        : Math.min(0.45, Math.max(0.14, (safePassDist - Math.min(cpaDist, safePassDist)) / safePassDist * 0.42 + 0.14));

    if (tcpaSec < bestTcpa) {
      bestTcpa = tcpaSec;
      bestCpa = cpaDist;
      urgentThreat = ship;
      bestSternX = sternX;
      bestSternZ = sternZ;
      bestDeflectionRad = clampedStarboard;
    }
  }

  if (!urgentThreat) {
    return {
      directHeadingRad,
      steeredHeadingRad: directHeadingRad,
      starboardDeflectionDeg: 0,
      avoiding: false,
      threatName: null,
      threatId: null,
      tcpaSec: null,
      cpaDist: null,
      detourWaypointX: null,
      detourWaypointZ: null,
      distanceUnits,
    };
  }

  // Belok sedikit KE KANAN (kurangi headingRad di konvensi game ini)
  const steeredHeadingRad = normalizeRad(directHeadingRad - bestDeflectionRad);
  return {
    directHeadingRad,
    steeredHeadingRad,
    starboardDeflectionDeg: Math.round((bestDeflectionRad * 180) / Math.PI),
    avoiding: true,
    threatName: urgentThreat.name,
    threatId: urgentThreat.id,
    tcpaSec: Number(bestTcpa.toFixed(1)),
    cpaDist: Number(bestCpa.toFixed(1)),
    detourWaypointX: bestSternX,
    detourWaypointZ: bestSternZ,
    distanceUnits,
  };
}
