/**
 * Detektor potensi tabrakan COLREGs (CPA / TCPA) dan penentuan pihak yang bersalah
 * agar kapal AI bisa:
 * - Meminta maaf dengan sopan jika AI yang berpotensi menabrak pemain (`ai_at_fault`).
 * - Menghubungi dengan nada marah/tegas jika pemain yang akan menabrak AI (`player_at_fault`).
 */

export type CollisionFault = 'none' | 'ai_at_fault' | 'player_at_fault';

export interface VesselKinematics {
  x: number;
  z: number;
  vx: number;
  vz: number;
  halfLen: number;
  halfBeam: number;
}

export interface CollisionWarningResult {
  risk: boolean;
  fault: CollisionFault;
  distance: number;
  cpa: number;
  tcpaSec: number;
  closingSpeed: number;
}

export const APOLOGY_MESSAGES_ID: string[] = [
  'Mohon maaf Container Voyage! Haluan kami terlalu dekat dan berisiko menabrak lambung Anda. Kami segera banting kemudi dan menyalakan thruster untuk menghindar! Ganti.',
  'Maaf sekali Container Voyage, manuver kami kurang perhitungan sehingga mengarah ke jalur Anda. AI-USS segera menjauh sekarang, mohon tetap waspada. Ganti.',
  'Permohonan maaf dari anjungan AI-USS! Kami hampir menyerempet haluan Anda. Mesin dan thruster samping sudah kami aktifkan penuh untuk membuka jarak aman. Ganti.',
];

export const ANGRY_MESSAGES_ID: string[] = [
  'Hei Container Voyage! Anda mengarah tepat ke lambung kami! Segera belokkan kemudi atau kurangi kecepatan sekarang sebelum terjadi tabrakan! Ganti.',
  'Peringatan keras Container Voyage! Jalur Anda membahayakan kapal kami! Jangan memotong haluan kami, segera hindar ke sisi aman sekarang juga! Ganti.',
  'Apa-apaan ini Container Voyage?! Radar kami menunjukkan Anda lurus menabrak sisi kami! Banting kemudi dan hentikan mesin Anda sekarang! Ganti.',
];

export function evaluateCollisionWarning(
  player: VesselKinematics,
  ai: VesselKinematics,
  options?: {
    isAssisting?: boolean;
    lookaheadSec?: number;
    minDangerGap?: number;
  }
): CollisionWarningResult {
  const lookaheadSec = options?.lookaheadSec ?? 24;
  // Radius efektif + margin aman lambung
  const combinedRadius = (player.halfBeam + ai.halfBeam) * 1.15 + (player.halfLen + ai.halfLen) * 0.28;
  const dangerCpa = options?.minDangerGap ?? combinedRadius + 11;

  // Vektor dari AI ke Player
  const rx = player.x - ai.x;
  const rz = player.z - ai.z;
  const dist = Math.hypot(rx, rz);

  // Kecepatan relatif Player terhadap AI
  const rvx = player.vx - ai.vx;
  const rvz = player.vz - ai.vz;
  const rvSq = rvx * rvx + rvz * rvz;

  if (dist < 0.001) {
    return { risk: true, fault: 'ai_at_fault', distance: 0, cpa: 0, tcpaSec: 0, closingSpeed: 0 };
  }

  // Kecepatan saling mendekat (+ = mendekat, - = menjauh)
  const dirAiToPlayerX = rx / dist;
  const dirAiToPlayerZ = rz / dist;
  const closingSpeed = -((rvx * dirAiToPlayerX) + (rvz * dirAiToPlayerZ));

  // Jika sedang menjauh, tidak ada risiko tabrakan baru
  if (closingSpeed <= 0.35) {
    return { risk: false, fault: 'none', distance: dist, cpa: dist, tcpaSec: Infinity, closingSpeed };
  }

  // Saat AI mendekat pelan untuk membantu (assist mode) dengan kecepatan relatif rendah, jangan picu alarm!
  if (options?.isAssisting && closingSpeed < 3.4 && dist > combinedRadius * 0.85) {
    return { risk: false, fault: 'none', distance: dist, cpa: dist, tcpaSec: Infinity, closingSpeed };
  }

  const tcpa = rvSq > 0.0001 ? Math.max(0, -((rx * rvx) + (rz * rvz)) / rvSq) : Infinity;
  if (tcpa > lookaheadSec) {
    return { risk: false, fault: 'none', distance: dist, cpa: dist, tcpaSec: tcpa, closingSpeed };
  }

  const cpaX = rx + rvx * tcpa;
  const cpaZ = rz + rvz * tcpa;
  const cpa = Math.hypot(cpaX, cpaZ);

  const imminentNow = dist < dangerCpa + 8 && closingSpeed > 1.1;
  const risk = cpa < dangerCpa || imminentNow;
  if (!risk) {
    return { risk: false, fault: 'none', distance: dist, cpa, tcpaSec: tcpa, closingSpeed };
  }

  // Tentukan siapa yang paling bertanggung jawab berdasarkan laju gerak masing-masing KE ARAH lawan
  const aiTowardPlayer = ai.vx * dirAiToPlayerX + ai.vz * dirAiToPlayerZ;
  const playerTowardAi = player.vx * -dirAiToPlayerX + player.vz * -dirAiToPlayerZ;

  const aiSpeed = Math.hypot(ai.vx, ai.vz);
  const playerSpeed = Math.hypot(player.vx, player.vz);

  let fault: CollisionFault;
  if (playerSpeed < 0.8 && aiTowardPlayer > 0.6) {
    // Pemain sedang berhenti / nyaris diam, AI yang datang menabrak -> AI minta maaf!
    fault = 'ai_at_fault';
  } else if (aiSpeed < 0.8 && playerTowardAi > 0.6) {
    // AI diam, pemain yang datang menabrak -> AI marah!
    fault = 'player_at_fault';
  } else if (playerTowardAi > aiTowardPlayer + 0.55) {
    // Pemain melaju jauh lebih cepat ke arah AI -> AI marah!
    fault = 'player_at_fault';
  } else if (aiTowardPlayer > playerTowardAi + 0.55) {
    // AI melaju jauh lebih cepat ke arah pemain -> AI minta maaf!
    fault = 'ai_at_fault';
  } else {
    // Keduanya melaju saling bertemu; jika pemain tidak berhenti / kecepatan tinggi, AI memperingatkan tegas
    fault = playerTowardAi >= aiTowardPlayer ? 'player_at_fault' : 'ai_at_fault';
  }

  return { risk: true, fault, distance: dist, cpa, tcpaSec: tcpa, closingSpeed };
}

export function pickCollisionMessage(fault: Exclude<CollisionFault, 'none'>, seed = 0): string {
  const pool = fault === 'ai_at_fault' ? APOLOGY_MESSAGES_ID : ANGRY_MESSAGES_ID;
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx];
}
