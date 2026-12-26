import type { AiOrder } from '../types/game';
import { clampNum, wrapAngleRad } from './shipPhysicsCore';

/**
 * Autopilot kemudi + throttle + Bow/Stern Thruster untuk kapal AI (`AI-USS`).
 * Menghasilkan perintah kontrol REAL (`throttleTarget`, `wheelTarget`, `bowThrustTarget`,
 * `sternThrustTarget`) yang masuk ke mesin fisika `stepShipPhysics` yang SAMA persis
 * dengan pemain — tanpa teleportasi dan tanpa mengabaikan arus/angin/inersia!
 */

export interface AiHelmInput {
  order: AiOrder;
  aiX: number;
  aiZ: number;
  aiHeading: number;
  aiSpeed: number;
  aiSwaySpeed: number;
  aiYawRate: number;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  playerSpeed: number;
  waypointX: number;
  waypointZ: number;
  avoiding: boolean;
  avoidTurnSign: number;
  isAssisting: boolean;
  sinking: boolean;
  avoidanceRadius: number;
  cruiseThrottle: number;
  /** Jarak aman lambung ke lambung saat merapat membantu (unit dunia) */
  assistSideGap: number;
}

export interface AiHelmOutput {
  throttleTarget: number;
  wheelTarget: number;
  bowThrustTarget: number;
  sternThrustTarget: number;
  avoiding: boolean;
  avoidTurnSign: number;
  isAssisting: boolean;
  /** True saat mendekat untuk membantu sehingga horn tidak perlu berbunyi */
  suppressHorn: boolean;
  /** True saat sedang memakai thruster untuk manuver merapat/menghindar */
  usingThrusters: boolean;
  distanceToTarget: number;
}

export function computeAiStation(
  order: AiOrder,
  playerX: number,
  playerZ: number,
  playerHeading: number,
  assistSideGap: number,
  isAssisting: boolean,
  fallbackWpX: number,
  fallbackWpZ: number
): { x: number; z: number; matchPlayerHeading: boolean } {
  const pFwdX = Math.sin(playerHeading);
  const pFwdZ = Math.cos(playerHeading);
  const pPortX = Math.cos(playerHeading);
  const pPortZ = -Math.sin(playerHeading);

  if (order === 'escort_port') {
    const sideDist = isAssisting ? assistSideGap : 58;
    const aheadDist = isAssisting ? 2 : 18;
    return {
      x: playerX + pPortX * sideDist + pFwdX * aheadDist,
      z: playerZ + pPortZ * sideDist + pFwdZ * aheadDist,
      matchPlayerHeading: true,
    };
  }
  if (order === 'escort_starboard') {
    const sideDist = isAssisting ? assistSideGap : 58;
    const aheadDist = isAssisting ? 2 : 18;
    return {
      x: playerX - pPortX * sideDist + pFwdX * aheadDist,
      z: playerZ - pPortZ * sideDist + pFwdZ * aheadDist,
      matchPlayerHeading: true,
    };
  }
  if (order === 'escort_ahead') {
    return {
      x: playerX + pFwdX * (isAssisting ? 66 : 110),
      z: playerZ + pFwdZ * (isAssisting ? 66 : 110),
      matchPlayerHeading: true,
    };
  }
  return { x: fallbackWpX, z: fallbackWpZ, matchPlayerHeading: false };
}

export function computeAiHelmCommand(inp: AiHelmInput): AiHelmOutput {
  const toPlayerX = inp.playerX - inp.aiX;
  const toPlayerZ = inp.playerZ - inp.aiZ;
  const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

  const isEscortOrder =
    inp.order === 'escort_port' ||
    inp.order === 'escort_starboard' ||
    inp.order === 'escort_ahead';

  const isAssisting = isEscortOrder && (inp.isAssisting || Math.abs(inp.playerSpeed) < 1.8);
  const station = computeAiStation(
    inp.order,
    inp.playerX,
    inp.playerZ,
    inp.playerHeading,
    inp.assistSideGap,
    isAssisting,
    inp.waypointX,
    inp.waypointZ
  );

  const dx = station.x - inp.aiX;
  const dz = station.z - inp.aiZ;
  const distToTarget = Math.hypot(dx, dz);

  const fwdX = Math.sin(inp.aiHeading);
  const fwdZ = Math.cos(inp.aiHeading);
  const portX = Math.cos(inp.aiHeading);
  const portZ = -Math.sin(inp.aiHeading);

  // Komponen error posisi dalam koordinat lokal AI (+fwdErr = di depan haluan, +portErr = di kiri lambung)
  const fwdErr = dx * fwdX + dz * fwdZ;
  const portErr = dx * portX + dz * portZ;

  // 1. Mode mendekat / merapat untuk membantu atau mengawal presisi (pakai THROTTLE + BOW/STERN THRUSTER!)
  if (isEscortOrder && distToTarget < (isAssisting ? 145 : 95)) {
    // Saat sudah cukup dekat di sisi lambung atau dalam mode bantu, samakan haluan dengan pemain
    const desiredHeading =
      distToTarget < 48 || isAssisting
        ? inp.playerHeading
        : Math.atan2(dx, dz);
    const headingErr = wrapAngleRad(desiredHeading - inp.aiHeading);

    // Peringatan keselamatan: jika terlalu dekat ke lambung pemain secara literal (< 15u), geser keluar dengan thruster
    const pPortX = Math.cos(inp.playerHeading);
    const pPortZ = -Math.sin(inp.playerHeading);
    const minHullSep = 15.2;
    let safePortBoost = 0;
    if (inp.order !== 'escort_ahead' && distToPlayer < minHullSep) {
      const sideSign = inp.order === 'escort_port' ? 1 : -1;
      const aiOnDesiredSide = (inp.aiX - inp.playerX) * (pPortX * sideSign) + (inp.aiZ - inp.playerZ) * (pPortZ * sideSign);
      if (aiOnDesiredSide < minHullSep) {
        // Dorong menjauh dari lambung pemain dalam koordinat lokal AI
        const pushWorldX = pPortX * sideSign;
        const pushWorldZ = pPortZ * sideSign;
        const pushLocalPort = pushWorldX * portX + pushWorldZ * portZ;
        safePortBoost = clampNum(pushLocalPort * 0.9, -1, 1);
      }
    }

    // Throttle maju/mundur proporsional jarak longitudinal + kompensasi kecepatan pemain
    const baseFwd = inp.playerSpeed / 15.5;
    const fwdCorrection = clampNum(fwdErr * 0.022 - (inp.aiSpeed - inp.playerSpeed) * 0.065, -0.58, 0.72);
    const throttleTarget = inp.sinking
      ? clampNum(fwdCorrection * 0.4, -0.25, 0.3)
      : clampNum(baseFwd + fwdCorrection, -0.55, 0.78);

    // Ingat konvensi fisika kapal kita:
    // thrusterLateralAccel = -(bow + stern) * accel  (positif bow/stern mendorong ke KANAN / -port)
    // thrusterTorque       = (stern - bow) * torque  (positif yawRate memutar ke KIRI / +heading)
    const desiredPortAccel = clampNum(portErr * 0.055 - inp.aiSwaySpeed * 0.65, -1, 1) + safePortBoost;
    const lateralThrusterCmd = clampNum(-desiredPortAccel, -1, 1);

    // Rotasi halus menyamakan heading memakai selisih stern - bow
    const desiredYawCmd = clampNum(headingErr * 2.1 - inp.aiYawRate * 5.2, -0.85, 0.85);
    const bowThrustTarget = clampNum(lateralThrusterCmd - desiredYawCmd * 0.65, -1, 1);
    const sternThrustTarget = clampNum(lateralThrusterCmd + desiredYawCmd * 0.65, -1, 1);

    // Saat masih melaju cukup cepat (>1.5), daun kemudi ikut membantu berbelok
    const wheelTarget =
      Math.abs(inp.aiSpeed) > 1.2
        ? clampNum(headingErr * 1.8, -0.85, 0.85)
        : 0;

    return {
      throttleTarget,
      wheelTarget,
      bowThrustTarget,
      sternThrustTarget,
      avoiding: false,
      avoidTurnSign: inp.avoidTurnSign,
      isAssisting,
      suppressHorn: true, // Tidak perlu horn saat mendekat untuk membantu / mengawal!
      usingThrusters: Math.abs(bowThrustTarget) > 0.05 || Math.abs(sternThrustTarget) > 0.05,
      distanceToTarget: distToTarget,
    };
  }

  // 2. Mode Patroli / Transit / Keep Clear dengan penghindaran tabrakan terkunci (tidak berputar di tempat)
  let avoiding = inp.avoiding;
  let avoidTurnSign = inp.avoidTurnSign;

  const headingToPlayer = Math.atan2(toPlayerX, toPlayerZ);
  const relToPlayer = Math.abs(wrapAngleRad(headingToPlayer - inp.aiHeading));
  // Saat sedang dalam misi bantu/kawal, radius menghindar dikurangi drastis agar tidak gagal mendekat!
  const effectiveAvoidRadius = isEscortOrder ? 52 : inp.avoidanceRadius;
  const needsAvoid = distToPlayer < effectiveAvoidRadius && relToPlayer < Math.PI * 0.58;

  let desiredHeading = Math.atan2(dx, dz);
  let throttleTarget = inp.sinking ? 0.14 : inp.cruiseThrottle;
  let bowThrustTarget = 0;
  let sternThrustTarget = 0;

  if (needsAvoid) {
    if (!avoiding) {
      avoiding = true;
      const cross = fwdX * toPlayerZ - fwdZ * toPlayerX;
      avoidTurnSign = cross >= 0 ? -1 : 1;
    }
    desiredHeading = wrapAngleRad(inp.aiHeading + avoidTurnSign * 0.95);
    throttleTarget = inp.sinking ? 0.12 : Math.max(0.32, inp.cruiseThrottle * 0.82);

    // Gunakan thruster bantu menghindar lebih sigap!
    const steerAwayYaw = avoidTurnSign * 0.65;
    const lateralAway = avoidTurnSign * 0.55; // hindari ke sisi berlawanan
    bowThrustTarget = clampNum(-lateralAway - steerAwayYaw * 0.5, -1, 1);
    sternThrustTarget = clampNum(-lateralAway + steerAwayYaw * 0.5, -1, 1);
  } else if (distToPlayer > effectiveAvoidRadius * 1.18 || relToPlayer >= Math.PI * 0.68) {
    avoiding = false;
  }

  const headingErr = wrapAngleRad(desiredHeading - inp.aiHeading);
  const wheelTarget = clampNum(headingErr * 1.65 - inp.aiYawRate * 3.8, -1, 1);

  // Bila sudut belok ke waypoint cukup tajam (> 40°), bantu putar dengan bow/stern thruster agar lincah namun tetap patuh fisika
  if (!needsAvoid && Math.abs(headingErr) > 0.7) {
    const assistYaw = clampNum(headingErr * 0.95, -0.75, 0.75);
    bowThrustTarget = clampNum(-assistYaw, -1, 1);
    sternThrustTarget = clampNum(assistYaw, -1, 1);
  }

  return {
    throttleTarget,
    wheelTarget,
    bowThrustTarget,
    sternThrustTarget,
    avoiding,
    avoidTurnSign,
    isAssisting,
    suppressHorn: isEscortOrder,
    usingThrusters: Math.abs(bowThrustTarget) > 0.05 || Math.abs(sternThrustTarget) > 0.05,
    distanceToTarget: distToTarget,
  };
}
