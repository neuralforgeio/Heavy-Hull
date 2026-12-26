import { INDONESIAN_PORTS } from '../config/portsConfig';
import type { PortConfig } from '../config/portsConfig';
import type { LiveShipPhysics } from './shipPhysicsBridge';

export interface CollisionEvent {
  type: 'ship_ship' | 'ship_port';
  bodyA: LiveShipPhysics;
  bodyB?: LiveShipPhysics;
  port?: PortConfig;
  contactX: number;
  contactZ: number;
  approachSpeed: number;
  severe: boolean;
  newlySinkingIds: string[];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function addHullMark(body: LiveShipPhysics, contactX: number, contactZ: number, isHeavy: boolean) {
  const fx = Math.sin(body.heading);
  const fz = Math.cos(body.heading);
  const px = Math.cos(body.heading);
  const pz = -Math.sin(body.heading);
  const dx = contactX - body.x;
  const dz = contactZ - body.z;
  const lz = clamp(dx * fx + dz * fz, -body.halfLen * 0.85, body.halfLen * 0.85);
  const side = dx * px + dz * pz >= 0 ? 1 : -1;
  const lx = side * (body.halfBeam * 0.99);
  const ly = isHeavy ? 2.1 + Math.random() * 1.3 : 1.3 + Math.random() * 1.0;

  if (body.marks.length >= 16) body.marks.shift();
  const tooClose = body.marks.some((m) => Math.abs(m.lz - lz) < 2.2 && Math.sign(m.lx) === side);
  if (!tooClose) {
    body.marks.push({
      lx,
      ly,
      lz,
      size: isHeavy ? 2.8 + Math.random() * 1.4 : 1.5 + Math.random() * 1.1,
      severity: isHeavy ? 1 : 0.35,
      normalSignX: side,
    });
  }
}

/**
 * Resolver kolisi 3-lingkaran OBB antar DUA kapal (pemain, AI-USS, dan seluruh armada AI).
 * Menggunakan impuls bermassa, torsi yaw, kemiringan roll, goresan lambung, dan status tenggelam.
 */
export function resolveShipPairCollision(
  A: LiveShipPhysics,
  B: LiveShipPhysics,
  dt: number
): CollisionEvent | null {
  const quickDist = Math.hypot(A.x - B.x, A.z - B.z);
  if (quickDist > A.halfLen + B.halfLen + A.halfBeam + B.halfBeam + 4) {
    return null;
  }

  const fwdAx = Math.sin(A.heading);
  const fwdAz = Math.cos(A.heading);
  const fwdBx = Math.sin(B.heading);
  const fwdBz = Math.cos(B.heading);

  const offsetsA = [-A.halfLen * 0.72, 0, A.halfLen * 0.72];
  const offsetsB = [-B.halfLen * 0.72, 0, B.halfLen * 0.72];
  const rA = A.halfBeam * 1.02;
  const rB = B.halfBeam * 0.96;

  let hitFound = false;
  let maxOverlap = 0;
  let nx = 0;
  let nz = 0;
  let contactX = 0;
  let contactZ = 0;

  for (const oa of offsetsA) {
    const ax = A.x + fwdAx * oa;
    const az = A.z + fwdAz * oa;
    for (const ob of offsetsB) {
      const bx = B.x + fwdBx * ob;
      const bz = B.z + fwdBz * ob;
      const dx = ax - bx;
      const dz = az - bz;
      const d = Math.hypot(dx, dz);
      const minD = rA + rB;
      if (d < minD && d > 0.001) {
        const overlap = minD - d;
        if (overlap > maxOverlap) {
          maxOverlap = overlap;
          nx = dx / d;
          nz = dz / d;
          contactX = (ax + bx) * 0.5;
          contactZ = (az + bz) * 0.5;
          hitFound = true;
        }
      }
    }
  }

  if (!hitFound) return null;

  const totalMass = Math.max(1, A.mass + B.mass);
  const shareA = B.mass / totalMass;
  const shareB = A.mass / totalMass;
  A.x += nx * maxOverlap * shareA * 1.06;
  A.z += nz * maxOverlap * shareA * 1.06;
  B.x -= nx * maxOverlap * shareB * 1.06;
  B.z -= nz * maxOverlap * shareB * 1.06;

  const rvx = A.vx - B.vx;
  const rvz = A.vz - B.vz;
  const relNormalSpeed = rvx * nx + rvz * nz;
  const approachSpeed = Math.max(0, -relNormalSpeed);
  const tx = -nz;
  const tz = nx;
  const relTangentSpeed = Math.abs(rvx * tx + rvz * tz);

  A.scraping = true;
  B.scraping = true;

  const newlySinkingIds: string[] = [];
  const severe = approachSpeed >= 3.2;

  if (relNormalSpeed < 0) {
    const restitution = approachSpeed > 3.5 ? 0.50 : 0.24;
    const impulse = (-(1 + restitution) * relNormalSpeed) / (1 / Math.max(1, A.mass) + 1 / Math.max(1, B.mass));
    A.impulseX += (impulse * nx) / Math.max(1, A.mass);
    A.impulseZ += (impulse * nz) / Math.max(1, A.mass);
    B.impulseX -= (impulse * nx) / Math.max(1, B.mass);
    B.impulseZ -= (impulse * nz) / Math.max(1, B.mass);

    const relAx = contactX - A.x;
    const relAz = contactZ - A.z;
    const relBx = contactX - B.x;
    const relBz = contactZ - B.z;

    A.impulseYaw += clamp((relAz * nx - relAx * nz) * approachSpeed * 0.004, -0.18, 0.18);
    B.impulseYaw -= clamp((relBz * nx - relBx * nz) * approachSpeed * 0.0035, -0.16, 0.16);

    const portAx = Math.cos(A.heading);
    const portAz = -Math.sin(A.heading);
    const hitSideA = relAx * portAx + relAz * portAz >= 0 ? 1 : -1;
    A.impulseRoll += hitSideA * clamp(approachSpeed * 0.015, 0.01, 0.14);

    const portBx = Math.cos(B.heading);
    const portBz = -Math.sin(B.heading);
    const hitSideB = relBx * portBx + relBz * portBz >= 0 ? 1 : -1;
    B.impulseRoll += hitSideB * clamp(approachSpeed * 0.014, 0.01, 0.13);

    const damageBase = severe ? Math.min(44, 11 + approachSpeed * 4.4) : (0.65 + relTangentSpeed * 0.45) * dt * 3.5;
    if (damageBase > 0.18) {
      // Kapal lebih ringan menerima kerusakan lebih besar (hukum impuls nyata)
      const dmgA = damageBase * (0.6 + shareA * 0.85);
      const dmgB = damageBase * (0.6 + shareB * 0.85);
      A.damagePct = Math.min(100, A.damagePct + dmgA);
      B.damagePct = Math.min(100, B.damagePct + dmgB);

      if (A.damagePct >= 75 && !A.sinking) {
        A.sinking = true;
        A.listAngle = hitSideA * 0.22;
        newlySinkingIds.push(A.id);
      }
      if (B.damagePct >= 75 && !B.sinking) {
        B.sinking = true;
        B.listAngle = hitSideB * 0.20;
        newlySinkingIds.push(B.id);
      }
    }

    if (approachSpeed > 0.55 || relTangentSpeed > 0.75) {
      addHullMark(A, contactX, contactZ, severe);
      addHullMark(B, contactX, contactZ, severe);
      A.scrapeFlash = 0.28;
      B.scrapeFlash = 0.28;
    }
  } else {
    A.speed *= Math.max(0, 1 - 1.1 * dt);
    B.speed *= Math.max(0, 1 - 0.85 * dt);
    A.damagePct = Math.min(100, A.damagePct + (0.35 + relTangentSpeed * 0.22) * dt);
    B.damagePct = Math.min(100, B.damagePct + (0.3 + relTangentSpeed * 0.2) * dt);
  }

  return {
    type: 'ship_ship',
    bodyA: A,
    bodyB: B,
    contactX,
    contactZ,
    approachSpeed,
    severe,
    newlySinkingIds,
  };
}

/**
 * Resolver kolisi kapal ↔ daratan pulau & dinding dermaga (quay wall) pada 5 pelabuhan Indonesia.
 */
export function resolveShipPortCollision(
  body: LiveShipPhysics,
  port: PortConfig,
  dt: number
): CollisionEvent | null {
  const quickDist = Math.hypot(body.x - port.x, body.z - port.z);
  const maxCheck = port.landRadius + port.pierLength * 0.55 + body.halfLen + body.halfBeam + 12;
  if (quickDist > maxCheck) return null;

  const fx = Math.sin(body.heading);
  const fz = Math.cos(body.heading);
  const offsets = [-body.halfLen * 0.72, 0, body.halfLen * 0.72];
  const rShip = body.halfBeam * 0.96;

  // 1. Cek lingkaran daratan pulau
  let bestOverlap = 0;
  let nx = 0;
  let nz = 0;
  let contactX = body.x;
  let contactZ = body.z;

  // Pusat massa pulau sedikit di belakang dermaga
  const pFwdX = Math.sin(port.facingRad);
  const pFwdZ = Math.cos(port.facingRad);
  const islandX = port.x - pFwdX * (port.pierDepth * 0.85);
  const islandZ = port.z - pFwdZ * (port.pierDepth * 0.85);
  const islandR = port.landRadius * 0.78;

  for (const off of offsets) {
    const sx = body.x + fx * off;
    const sz = body.z + fz * off;
    const dx = sx - islandX;
    const dz = sz - islandZ;
    const d = Math.hypot(dx, dz);
    const minD = islandR + rShip;
    if (d < minD && d > 0.01) {
      const ov = minD - d;
      if (ov > bestOverlap) {
        bestOverlap = ov;
        nx = dx / d;
        nz = dz / d;
        contactX = islandX + nx * islandR;
        contactZ = islandZ + nz * islandR;
      }
    }
  }

  // 2. Cek kotak beton dermaga (quay wall) dalam koordinat lokal pelabuhan
  const pierCenterX = port.x + pFwdX * (port.landRadius * 0.34);
  const pierCenterZ = port.z + pFwdZ * (port.landRadius * 0.34);
  const pRightX = Math.cos(port.facingRad);
  const pRightZ = -Math.sin(port.facingRad);
  const halfW = port.pierLength * 0.5;
  const halfD = port.pierDepth * 0.5;

  for (const off of offsets) {
    const sx = body.x + fx * off;
    const sz = body.z + fz * off;
    const relX = sx - pierCenterX;
    const relZ = sz - pierCenterZ;
    const lx = relX * pRightX + relZ * pRightZ;
    const lz = relX * pFwdX + relZ * pFwdZ;

    const closestX = clamp(lx, -halfW, halfW);
    const closestZ = clamp(lz, -halfD, halfD);
    const dx = lx - closestX;
    const dz = lz - closestZ;
    const d = Math.hypot(dx, dz);

    if (d < rShip) {
      let localNx = 0;
      let localNz = 1;
      let ov = rShip - d;
      if (d > 0.001) {
        localNx = dx / d;
        localNz = dz / d;
      } else {
        // Berada tepat di dalam kotak dermaga — dorong keluar ke sisi laut terdekat
        localNx = 0;
        localNz = 1;
        ov = halfD - lz + rShip;
      }
      if (ov > bestOverlap) {
        bestOverlap = ov;
        nx = localNx * pRightX + localNz * pFwdX;
        nz = localNx * pRightZ + localNz * pFwdZ;
        contactX = pierCenterX + closestX * pRightX + closestZ * pFwdX;
        contactZ = pierCenterZ + closestX * pRightZ + closestZ * pFwdZ;
      }
    }
  }

  if (bestOverlap <= 0) return null;

  body.x += nx * bestOverlap * 1.08;
  body.z += nz * bestOverlap * 1.08;

  const relNormalSpeed = body.vx * nx + body.vz * nz;
  const approachSpeed = Math.max(0, -relNormalSpeed);
  body.scraping = true;

  const newlySinkingIds: string[] = [];
  const severe = approachSpeed >= 3.0;

  if (relNormalSpeed < 0) {
    const restitution = approachSpeed > 2.2 ? 0.32 : 0.12;
    const dv = -(1 + restitution) * relNormalSpeed;
    body.impulseX += nx * dv;
    body.impulseZ += nz * dv;

    const relX = contactX - body.x;
    const relZ = contactZ - body.z;
    body.impulseYaw += clamp((relZ * nx - relX * nz) * approachSpeed * 0.003, -0.14, 0.14);

    if (severe) {
      const dmg = Math.min(35, 8 + approachSpeed * 3.6);
      body.damagePct = Math.min(100, body.damagePct + dmg);
      addHullMark(body, contactX, contactZ, true);
      body.scrapeFlash = 0.25;
      if (body.damagePct >= 75 && !body.sinking) {
        body.sinking = true;
        body.listAngle = 0.18;
        newlySinkingIds.push(body.id);
      }
    } else if (approachSpeed > 0.65) {
      body.damagePct = Math.min(100, body.damagePct + 0.6 * dt * 4);
      addHullMark(body, contactX, contactZ, false);
    }
  } else {
    body.speed *= Math.max(0, 1 - 1.4 * dt);
  }

  return {
    type: 'ship_port',
    bodyA: body,
    port,
    contactX,
    contactZ,
    approachSpeed,
    severe,
    newlySinkingIds,
  };
}

/**
 * Jalankan resolusi kolisi N×N seluruh kapal (pemain, AI-USS, dan 6 kapal armada)
 * serta kolisi seluruh kapal terhadap 5 daratan/dermaga Indonesia.
 */
export function resolveAllWorldCollisions(
  bodies: LiveShipPhysics[],
  dt: number,
  ports: PortConfig[] = INDONESIAN_PORTS
): CollisionEvent[] {
  for (const b of bodies) {
    b.scraping = false;
  }
  const events: CollisionEvent[] = [];

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const ev = resolveShipPairCollision(bodies[i], bodies[j], dt);
      if (ev) events.push(ev);
    }
    for (let p = 0; p < ports.length; p++) {
      const ev = resolveShipPortCollision(bodies[i], ports[p], dt);
      if (ev) events.push(ev);
    }
  }
  return events;
}
