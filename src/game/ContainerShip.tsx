import { useEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sampleOceanHeight, sampleSeaDepth } from '../config/oceanConfig';
import { SHIP_CONFIG } from '../config/shipConfig';
import { useShipControls } from '../hooks/useShipControls';
import { useGameStore } from '../store/useGameStore';
import { resetShipBridgeBody, shipPhysicsBridge } from './shipPhysicsBridge';
import type { HullDamageMark } from './shipPhysicsBridge';

interface ContainerShipProps {
  shipRef: React.RefObject<THREE.Group>;
}

const PROP_PIVOT = new THREE.Vector3(5.385, 3.89, -26.21);
const RUDDER_PIVOT = new THREE.Vector3(5.35, 3.89, -27.35);

// Konstanta fisik untuk perhitungan drag kuadratik air & angin di koordinat lokal kapal
const RHO_WATER = 1025; // kg/m³
const RHO_AIR = 1.225;  // kg/m³
const AREA_WATER_SURGE = 280; // m²
const AREA_WATER_SWAY = 2150; // m² (~8× lebih besar agar drift khas kapal kontainer)
const CD_WATER_SURGE = 0.24;
const CD_WATER_SWAY = 0.85;
const AREA_WIND_SURGE = 620; // m² penampang depan tumpukan kontainer
const CD_WIND_SURGE = 0.72;
const AREA_WIND_SWAY = 3200; // m² dinding kontainer tinggi
const CD_WIND_SWAY = 1.05;
const WIND_LEVER_ARM_M = 7.5; // offset titik tangkap angin (weathercocking ringan)

function isPropellerTriangle(cx: number, cy: number, cz: number): boolean {
  return cx >= 4.55 && cx <= 6.22 && cy >= 3.05 && cy <= 4.72 && cz >= -26.52 && cz <= -25.15;
}

function isRudderTriangle(cx: number, cy: number, cz: number): boolean {
  return cx >= 4.35 && cx <= 6.38 && cy >= 3.7 && cy <= 4.08 && cz >= -28.15 && cz <= -27.05;
}

function rigOriginalHullParts(root: THREE.Object3D): {
  propPivots: THREE.Group[];
  rudderPivots: THREE.Group[];
  cleanup: () => void;
} {
  const propPivots: THREE.Group[] = [];
  const rudderPivots: THREE.Group[] = [];
  const createdGeos: THREE.BufferGeometry[] = [];
  const targets: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.name.startsWith('Ship_Hull')) {
      targets.push(obj as THREE.Mesh);
    }
  });

  for (const mesh of targets) {
    const geo = mesh.geometry as THREE.BufferGeometry;
    const posAttr = geo.getAttribute('position');
    const indexAttr = geo.getIndex();
    const parent = mesh.parent;
    if (!posAttr || !indexAttr || !parent) continue;
    if (mesh.userData.__riggedSplit) continue;

    const hullIdx: number[] = [];
    const propIdx: number[] = [];
    const rudderIdx: number[] = [];

    for (let i = 0; i < indexAttr.count; i += 3) {
      const a = indexAttr.getX(i);
      const b = indexAttr.getX(i + 1);
      const c = indexAttr.getX(i + 2);
      const cx = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
      const cy = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
      const cz = (posAttr.getZ(a) + posAttr.getZ(b) + posAttr.getZ(c)) / 3;

      if (isPropellerTriangle(cx, cy, cz)) propIdx.push(a, b, c);
      else if (isRudderTriangle(cx, cy, cz)) rudderIdx.push(a, b, c);
      else hullIdx.push(a, b, c);
    }

    if (propIdx.length === 0 && rudderIdx.length === 0) continue;

    geo.setIndex(hullIdx);
    mesh.userData.__riggedSplit = true;

    const cloneSharedGeometry = (indices: number[]) => {
      const subGeo = new THREE.BufferGeometry();
      for (const attrName of Object.keys(geo.attributes)) {
        subGeo.setAttribute(attrName, geo.attributes[attrName]);
      }
      subGeo.setIndex(indices);
      createdGeos.push(subGeo);
      return subGeo;
    };

    if (propIdx.length > 0) {
      const pivot = new THREE.Group();
      pivot.name = `${mesh.name}_propeller_pivot`;
      pivot.position.copy(PROP_PIVOT);
      const subMesh = new THREE.Mesh(cloneSharedGeometry(propIdx), mesh.material);
      subMesh.position.copy(PROP_PIVOT).negate();
      subMesh.castShadow = true;
      subMesh.receiveShadow = true;
      pivot.add(subMesh);
      parent.add(pivot);
      propPivots.push(pivot);
    }

    if (rudderIdx.length > 0) {
      const pivot = new THREE.Group();
      pivot.name = `${mesh.name}_rudder_pivot`;
      pivot.position.copy(RUDDER_PIVOT);
      const subMesh = new THREE.Mesh(cloneSharedGeometry(rudderIdx), mesh.material);
      subMesh.position.copy(RUDDER_PIVOT).negate();
      subMesh.castShadow = true;
      subMesh.receiveShadow = true;
      pivot.add(subMesh);
      parent.add(pivot);
      rudderPivots.push(pivot);
    }
  }

  return {
    propPivots,
    rudderPivots,
    cleanup: () => createdGeos.forEach((g) => g.dispose()),
  };
}

function resolveShipCollision(dt: number) {
  if (shipPhysicsBridge.spawnGraceTimer > 0) {
    shipPhysicsBridge.spawnGraceTimer = Math.max(0, shipPhysicsBridge.spawnGraceTimer - dt);
    shipPhysicsBridge.player.scraping = false;
    shipPhysicsBridge.ai.scraping = false;
    return;
  }
  const A = shipPhysicsBridge.player;
  const B = shipPhysicsBridge.ai;

  const quickDist = Math.hypot(A.x - B.x, A.z - B.z);
  if (quickDist > A.halfLen + B.halfLen + A.halfBeam + B.halfBeam + 4) {
    A.scraping = false;
    B.scraping = false;
    return;
  }

  const fwdAx = Math.sin(A.heading);
  const fwdAz = Math.cos(A.heading);
  const fwdBx = Math.sin(B.heading);
  const fwdBz = Math.cos(B.heading);

  const offsetsA = [-A.halfLen * 0.72, 0, A.halfLen * 0.72];
  const offsetsB = [-B.halfLen * 0.74, 0, B.halfLen * 0.74];
  const rA = A.halfBeam * 1.05;
  const rB = B.halfBeam * 0.92;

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

  if (!hitFound) {
    A.scraping = false;
    B.scraping = false;
    return;
  }

  const totalMass = A.mass + B.mass;
  const shareA = B.mass / totalMass;
  const shareB = A.mass / totalMass;
  A.x += nx * maxOverlap * shareA * 1.05;
  A.z += nz * maxOverlap * shareA * 1.05;
  B.x -= nx * maxOverlap * shareB * 1.05;
  B.z -= nz * maxOverlap * shareB * 1.05;

  const rvx = A.vx - B.vx;
  const rvz = A.vz - B.vz;
  const relNormalSpeed = rvx * nx + rvz * nz;
  const approachSpeed = Math.max(0, -relNormalSpeed);
  const tx = -nz;
  const tz = nx;
  const relTangentSpeed = Math.abs(rvx * tx + rvz * tz);

  A.scraping = true;
  B.scraping = true;

  if (relNormalSpeed < 0) {
    const restitution = approachSpeed > 3.6 ? 0.52 : 0.22;
    const impulse = (-(1 + restitution) * relNormalSpeed) / (1 / A.mass + 1 / B.mass);
    A.impulseX += (impulse * nx) / A.mass;
    A.impulseZ += (impulse * nz) / A.mass;
    B.impulseX -= (impulse * nx) / B.mass;
    B.impulseZ -= (impulse * nz) / B.mass;

    const relAx = contactX - A.x;
    const relAz = contactZ - A.z;
    const relBx = contactX - B.x;
    const relBz = contactZ - B.z;

    A.impulseYaw += THREE.MathUtils.clamp((relAz * nx - relAx * nz) * approachSpeed * 0.004, -0.18, 0.18);
    B.impulseYaw -= THREE.MathUtils.clamp((relBz * nx - relBx * nz) * approachSpeed * 0.003, -0.12, 0.12);

    const portAx = Math.cos(A.heading);
    const portAz = -Math.sin(A.heading);
    const hitSideA = relAx * portAx + relAz * portAz >= 0 ? 1 : -1;
    A.impulseRoll += hitSideA * THREE.MathUtils.clamp(approachSpeed * 0.015, 0.01, 0.14);

    const severe = approachSpeed >= 3.8;
    const damageDelta = severe ? Math.min(48, 12 + approachSpeed * 4.5) : (0.6 + relTangentSpeed * 0.45) * dt * 3.5;

    if (damageDelta > 0.2) {
      A.damagePct = Math.min(100, A.damagePct + damageDelta);
      B.damagePct = Math.min(100, B.damagePct + damageDelta * 0.72);
      if (A.damagePct >= 75 && !A.sinking) {
        A.sinking = true;
        A.listAngle = hitSideA * 0.22;
      }
      if (B.damagePct >= 75 && !B.sinking) {
        B.sinking = true;
        const portBx = Math.cos(B.heading);
        const portBz = -Math.sin(B.heading);
        const hitSideB = relBx * portBx + relBz * portBz >= 0 ? 1 : -1;
        B.listAngle = hitSideB * 0.18;
      }
    }

    const addMark = (body: typeof A, isHeavy: boolean) => {
      const fx = Math.sin(body.heading);
      const fz = Math.cos(body.heading);
      const px = Math.cos(body.heading);
      const pz = -Math.sin(body.heading);
      const dx = contactX - body.x;
      const dz = contactZ - body.z;
      const lz = THREE.MathUtils.clamp(dx * fx + dz * fz, -body.halfLen * 0.85, body.halfLen * 0.85);
      const side = dx * px + dz * pz >= 0 ? 1 : -1;
      const lx = side * (body.halfBeam * 0.99);
      const ly = isHeavy ? 2.1 + Math.random() * 1.4 : 1.4 + Math.random() * 1.1;

      if (body.marks.length >= 16) body.marks.shift();
      const tooClose = body.marks.some((m) => Math.abs(m.lz - lz) < 2.2 && Math.sign(m.lx) === side);
      if (!tooClose) {
        body.marks.push({
          lx,
          ly,
          lz,
          size: isHeavy ? 2.8 + Math.random() * 1.4 : 1.6 + Math.random() * 1.2,
          severity: isHeavy ? 1 : 0.35,
          normalSignX: side,
        });
      }
    };

    if (approachSpeed > 0.6 || relTangentSpeed > 0.8) {
      addMark(A, severe);
      addMark(B, severe);
      A.scrapeFlash = 0.28;
      B.scrapeFlash = 0.28;
      shipPhysicsBridge.lastContactX = contactX;
      shipPhysicsBridge.lastContactZ = contactZ;
      shipPhysicsBridge.lastContactTimer = 0.45;
      shipPhysicsBridge.lastContactSeverity = severe ? 1 : 0.4;
    }
  } else {
    A.speed *= Math.max(0, 1 - 1.2 * dt);
    B.speed *= Math.max(0, 1 - 0.5 * dt);
    A.damagePct = Math.min(100, A.damagePct + (0.4 + relTangentSpeed * 0.25) * dt);
    B.damagePct = Math.min(100, B.damagePct + (0.25 + relTangentSpeed * 0.18) * dt);
  }
}

export function ContainerShip({ shipRef }: ContainerShipProps) {
  const { scene } = useGLTF(SHIP_CONFIG.modelPath);
  const { readKeyboardInput } = useShipControls();
  const setTelemetry = useGameStore((s) => s.setTelemetry);
  const resetCount = useGameStore((s) => s.resetCount);

  const propPivotsRef = useRef<THREE.Group[]>([]);
  const rudderPivotsRef = useRef<THREE.Group[]>([]);
  const [damageMarks, setDamageMarks] = useState<HullDamageMark[]>([]);

  const physicsRef = useRef({
    speed: 0,
    swaySpeed: 0,
    heading: 0,
    yawRate: 0,
    rudderNormalized: 0,
    actualThrottle: 0,
    smoothedRpm: 0,
    bowActualThrust: 0,
    sternActualThrust: 0,
    fuelPct: 84.0,
    propAngle: 0,
    heave: 0,
    heaveVel: 0,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    hudTimer: 0,
    lastMarkCount: 0,
  });

  useEffect(() => {
    if (resetCount === 0) return;
    const p = physicsRef.current;
    p.speed = 0;
    p.swaySpeed = 0;
    p.heading = 0;
    p.yawRate = 0;
    p.rudderNormalized = 0;
    p.actualThrottle = 0;
    p.smoothedRpm = 0;
    p.bowActualThrust = 0;
    p.sternActualThrust = 0;
    p.heave = SHIP_CONFIG.waterlineOffset;
    p.heaveVel = 0;
    p.pitch = 0;
    p.pitchVel = 0;
    p.roll = 0;
    p.rollVel = 0;
    p.lastMarkCount = 0;
    if (shipRef.current) {
      shipRef.current.position.set(0, SHIP_CONFIG.waterlineOffset, 0);
      shipRef.current.rotation.set(0, 0, 0);
    }
    resetShipBridgeBody(shipPhysicsBridge.player);
    setDamageMarks([]);
  }, [resetCount, shipRef]);

  const normalization = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const horizontalMax = Math.max(size.x, size.z, 0.001);
    const scale = SHIP_CONFIG.targetLength / horizontalMax;
    const autoYaw = size.x > size.z ? Math.PI / 2 : 0;

    return {
      scale,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
      autoYaw,
    };
  }, [scene]);

  useEffect(() => {
    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const rigged = rigOriginalHullParts(scene);
    if (rigged.propPivots.length > 0) propPivotsRef.current = rigged.propPivots;
    if (rigged.rudderPivots.length > 0) rudderPivotsRef.current = rigged.rudderPivots;

    return () => rigged.cleanup();
  }, [scene]);

  useEffect(() => {
    if (shipRef.current) shipRef.current.rotation.order = 'YXZ';
  }, [shipRef]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ship = shipRef.current;
    if (!ship) return;

    const kb = readKeyboardInput();
    const p = physicsRef.current;
    const b = shipPhysicsBridge.player;
    const cfg = SHIP_CONFIG.physics;
    const env = cfg.environment;
    const buoy = cfg.buoyancy;
    const store = useGameStore.getState();
    const t = state.clock.getElapsedTime();

    if (Math.abs(b.impulseX) > 0.001 || Math.abs(b.impulseZ) > 0.001) {
      const fwdX0 = Math.sin(p.heading);
      const fwdZ0 = Math.cos(p.heading);
      const portX0 = Math.cos(p.heading);
      const portZ0 = -Math.sin(p.heading);
      p.speed += b.impulseX * fwdX0 + b.impulseZ * fwdZ0;
      p.swaySpeed += b.impulseX * portX0 + b.impulseZ * portZ0;
      b.impulseX = 0;
      b.impulseZ = 0;
    }
    if (Math.abs(b.impulseYaw) > 0.0001) {
      p.yawRate += b.impulseYaw;
      b.impulseYaw = 0;
    }
    if (Math.abs(b.impulseRoll) > 0.0001) {
      p.rollVel += b.impulseRoll * 1.4;
      b.impulseRoll = 0;
    }
    if (b.scrapeFlash > 0) b.scrapeFlash -= dt;

    if (b.scraping) {
      ship.position.x = b.x;
      ship.position.z = b.z;
    }

    const sinkPowerFactor = b.sinking ? Math.max(0.1, 1 - b.sinkDepth / 5.5) : 1;
    if (b.sinking) {
      b.sinkDepth = Math.min(7.5, b.sinkDepth + dt * 0.42);
    }

    // 1. Throttle via W/S atau tuas throttle HUD
    const throttleDelta = (kb.forward ? 1 : 0) - (kb.backward ? 1 : 0);
    if (throttleDelta !== 0) {
      store.nudgeThrottleTarget(throttleDelta * cfg.throttleRampRate * dt);
    }

    const rawTargetThrottle = useGameStore.getState().throttleTarget;
    const targetThrottle = rawTargetThrottle * sinkPowerFactor;
    p.actualThrottle = THREE.MathUtils.lerp(p.actualThrottle, targetThrottle, dt * 0.65);

    // 2. Kontrol keyboard Q/E (BOW) & F/G (STERN)
    const bowKeyDelta = (kb.bowRight ? 1 : 0) - (kb.bowLeft ? 1 : 0);
    const sternKeyDelta = (kb.sternRight ? 1 : 0) - (kb.sternLeft ? 1 : 0);
    if (bowKeyDelta !== 0) store.nudgeBowThrust(bowKeyDelta * cfg.thrusterKeyRate * dt);
    if (sternKeyDelta !== 0) store.nudgeSternThrust(sternKeyDelta * cfg.thrusterKeyRate * dt);

    const latestStore = useGameStore.getState();
    p.bowActualThrust = THREE.MathUtils.lerp(p.bowActualThrust, latestStore.bowThrust * sinkPowerFactor, Math.min(1, dt * cfg.thrusterSpoolRate));
    p.sternActualThrust = THREE.MathUtils.lerp(p.sternActualThrust, latestStore.sternThrust * sinkPowerFactor, Math.min(1, dt * cfg.thrusterSpoolRate));
    if (Math.abs(latestStore.bowThrust) < 0.001 && Math.abs(p.bowActualThrust) < 0.004) p.bowActualThrust = 0;
    if (Math.abs(latestStore.sternThrust) < 0.001 && Math.abs(p.sternActualThrust) < 0.004) p.sternActualThrust = 0;

    // 3. Kecepatan dasar & efek perairan dangkal
    const depthMeters = sampleSeaDepth(ship.position.x, ship.position.z);
    const shallowFactor = depthMeters < 32 ? 0.78 + ((depthMeters - 18) / 14) * 0.22 : 1.0;

    const targetSpeed =
      p.actualThrottle >= 0
        ? p.actualThrottle * cfg.maxForwardSpeed * shallowFactor
        : p.actualThrottle * cfg.maxReverseSpeed * shallowFactor;

    if (Math.abs(targetThrottle) > 0.015) {
      p.speed = THREE.MathUtils.lerp(p.speed, targetSpeed, Math.min(1, dt * cfg.speedResponse));
    } else {
      const dragFactor = Math.max(0, 1 - cfg.waterDrag * dt);
      p.speed *= dragFactor;
      if (Math.abs(p.speed) < 0.025) p.speed = 0;
    }

    // 4. Vektor sumbu lokal kapal, arus laut, dan angin (dipakai juga untuk beban hidrodinamika kemudi)
    const windSpeedMs = env.windBaseSpeedMs + Math.sin(t * 0.14) * 1.1;
    const windDirRad = env.windDirRad + Math.sin(t * 0.05) * 0.22;
    const currentSpeedUnits = env.currentSpeedUnits;
    const currentDirRad = env.currentDirRad;

    const fwdX = Math.sin(p.heading);
    const fwdZ = Math.cos(p.heading);
    const portX = Math.cos(p.heading);
    const portZ = -Math.sin(p.heading);

    // 4b. Helm Order (hold-position default realistis) & laju mesin kemudi SOLAS (~3.2°/dtk)
    const kbRudder = (kb.left ? 1 : 0) - (kb.right ? 1 : 0);
    if (kbRudder !== 0) {
      store.setWheelTarget(THREE.MathUtils.clamp(latestStore.wheelTarget + kbRudder * 0.42 * dt, -1, 1));
    } else if (
      latestStore.steeringAutoCenter &&
      !latestStore.wheelDragging &&
      Math.abs(latestStore.wheelTarget) > 0.002
    ) {
      const autoStep = 0.22 * dt;
      const next =
        Math.abs(latestStore.wheelTarget) <= autoStep
          ? 0
          : latestStore.wheelTarget - Math.sign(latestStore.wheelTarget) * autoStep;
      store.setWheelTarget(next);
    }

    const desiredRudder = useGameStore.getState().wheelTarget;
    // Hambatan arus silang pada daun kemudi: saat arus deras menekan sisi berlawanan,
    // gerak kembali ke 0° melambat dan bisa tertahan tipis beberapa persen.
    const crossCurr = Math.sin(currentDirRad) * portX + Math.cos(currentDirRad) * portZ;
    const currLoad = Math.min(1, Math.abs(crossCurr) * currentSpeedUnits * 2.1);
    const solasRate = 0.135; // ~4.7°/dtk (terasa berat & mekanis sesuai SOLAS)
    const isReturning = Math.abs(desiredRudder) < Math.abs(p.rudderNormalized);
    const currentPenalty = isReturning ? 1 - currLoad * 0.45 : 1;
    const maxStep = Math.max(0.05, solasRate * currentPenalty) * dt;

    // Jika perintah tepat 0° namun arus silang kuat, kemudi sesekali menyangkut tipis (1–3%)
    let effectiveDesired = desiredRudder;
    if (Math.abs(desiredRudder) < 0.005 && currLoad > 0.35 && Math.abs(p.speed) > 0.6) {
      const hangSign = crossCurr >= 0 ? 1 : -1;
      const hangMag = 0.012 + Math.abs(Math.sin(t * 0.65)) * 0.018 * currLoad;
      effectiveDesired = hangSign * hangMag;
    }

    p.rudderNormalized = THREE.MathUtils.clamp(
      p.rudderNormalized + THREE.MathUtils.clamp(effectiveDesired - p.rudderNormalized, -maxStep, maxStep),
      -1,
      1
    );

    const currVx = Math.sin(currentDirRad) * currentSpeedUnits;
    const currVz = Math.cos(currentDirRad) * currentSpeedUnits;

    // Angin bertiup MENUJU kebalikan arah datang
    const windPushX = -Math.sin(windDirRad) * windSpeedMs;
    const windPushZ = -Math.cos(windDirRad) * windSpeedMs;
    const crossWindOnPort = windPushX * portX + windPushZ * portZ;
    const surgeWind = windPushX * fwdX + windPushZ * fwdZ;

    // 6. Torsi belok (kunci penuh jika kecepatan 0 & mesin diam) + efek weathercock angin kecil
    const effectiveRudder = Math.abs(p.rudderNormalized) < 0.015 ? 0 : p.rudderNormalized;
    const rudderAngle = effectiveRudder * cfg.maxRudderAngleRad;
    const propWashFlow = Math.abs(p.actualThrottle) * cfg.propWashFactor;
    const absFlow = Math.abs(p.speed) + propWashFlow;
    const flowDir = Math.abs(p.speed) > 0.08 ? (p.speed >= 0 ? 1 : -1) : p.actualThrottle >= 0 ? 1 : -1;

    const rudderTorque = absFlow > 0.02 ? cfg.rudderTorque * shallowFactor * absFlow * Math.sin(rudderAngle) * flowDir : 0;
    const thrusterNetYaw = p.sternActualThrust - p.bowActualThrust;
    const thrusterTorque = thrusterNetYaw * cfg.thrusterYawTorque;
    const isCourseKeeping = effectiveRudder === 0 && Math.abs(thrusterNetYaw) < 0.03;
    const extraCenterDamping = isCourseKeeping ? 14.0 * p.yawRate : 0;
    const dampingTorque = cfg.yawLinearDamping * p.yawRate + cfg.yawQuadDamping * p.yawRate * Math.abs(p.yawRate) + extraCenterDamping;

    const yawAccel = (rudderTorque + thrusterTorque - dampingTorque) / cfg.yawInertia;
    p.yawRate = THREE.MathUtils.clamp(p.yawRate + yawAccel * dt, -0.11, 0.11);
    if (isCourseKeeping && Math.abs(p.yawRate) < 0.0012) {
      p.yawRate = 0;
    }

    const prevHeading = p.heading;
    p.heading += p.yawRate * dt;
    const dHeading = p.heading - prevHeading;

    // 7. Drift / sway & kecepatan dunia
    const massScale = 65000 / cfg.massTonnes;
    const centrifugalAccel = p.speed * p.yawRate;
    const thrusterLateralAccel = -(p.bowActualThrust + p.sternActualThrust) * cfg.thrusterLateralAccel * massScale;
    const windLateralAccel = crossWindOnPort * env.windLeewayFactor;

    const swayAccel = -centrifugalAccel * cfg.swayCoupling + thrusterLateralAccel + windLateralAccel;
    p.swaySpeed += (swayAccel - cfg.swayDamping * p.swaySpeed) * dt;

    const hasMotion = Math.abs(p.speed) > 0.01 || Math.abs(p.bowActualThrust) > 0.01 || Math.abs(p.sternActualThrust) > 0.01;
    const currFactor = hasMotion ? 1.0 : 0.35;

    const vx = fwdX * p.speed + portX * p.swaySpeed + currVx * currFactor;
    const vz = fwdZ * p.speed + portZ * p.swaySpeed + currVz * currFactor;
    const pivotDrift = -dHeading * cfg.pivotOffsetAhead;

    ship.position.x += vx * dt + portX * pivotDrift;
    ship.position.z += vz * dt + portZ * pivotDrift;

    b.x = ship.position.x;
    b.z = ship.position.z;
    b.vx = vx;
    b.vz = vz;
    b.heading = p.heading;
    b.yawRate = p.yawRate;
    b.speed = p.speed;

    resolveShipCollision(dt);

    ship.position.x = b.x;
    ship.position.z = b.z;
    if (b.marks.length !== p.lastMarkCount) {
      p.lastMarkCount = b.marks.length;
      setDamageMarks([...b.marks]);
    }

    // 8. Kecepatan relatif air (STW) & perhitungan drag kuadratik dalam koordinat lokal (untuk panel Calc + windmilling RPM)
    const unitToMs = SHIP_CONFIG.speedToKnots * 0.514444;
    const relWx = vx - currVx;
    const relWz = vz - currVz;
    const uWaterMs = THREE.MathUtils.clamp((relWx * fwdX + relWz * fwdZ) * unitToMs, -18, 18);
    const vWaterMs = THREE.MathUtils.clamp((relWx * portX + relWz * portZ) * unitToMs, -10, 10);

    const uwMs = THREE.MathUtils.clamp(uWaterMs - surgeWind, -25, 25);
    const vwMs = THREE.MathUtils.clamp(vWaterMs - crossWindOnPort, -25, 25);

    const fWaterSurgeN = -0.5 * RHO_WATER * CD_WATER_SURGE * AREA_WATER_SURGE * uWaterMs * Math.abs(uWaterMs);
    const fWaterSwayN = -0.5 * RHO_WATER * CD_WATER_SWAY * AREA_WATER_SWAY * vWaterMs * Math.abs(vWaterMs);
    const fWindSurgeN = -0.5 * RHO_AIR * CD_WIND_SURGE * AREA_WIND_SURGE * uwMs * Math.abs(uwMs);
    const fWindSwayN = -0.5 * RHO_AIR * CD_WIND_SWAY * AREA_WIND_SWAY * vwMs * Math.abs(vwMs);
    const tauWindNm = fWindSwayN * WIND_LEVER_ARM_M;
    const tauAirZ = -(cfg.yawQuadDamping * p.yawRate * Math.abs(p.yawRate) + cfg.yawLinearDamping * p.yawRate);

    // 9. Propeller RPM + Windmilling saat STOP (0%)
    let targetRpm = Math.abs(p.actualThrottle) * 185;
    let rpmMode: 'FWD' | 'REV' | 'FLOW' | 'STOP' = 'STOP';
    if (Math.abs(rawTargetThrottle) > 0.04) {
      rpmMode = rawTargetThrottle > 0 ? 'FWD' : 'REV';
    } else if (Math.abs(uWaterMs) > 0.35 || Math.abs(p.actualThrottle) > 0.03) {
      // Windmilling: baling-baling ikut berputar pelan oleh aliran air saat mesin STOP
      targetRpm = Math.max(targetRpm, Math.min(28, Math.abs(uWaterMs) * 4.5));
      rpmMode = 'FLOW';
    }
    p.smoothedRpm = THREE.MathUtils.lerp(p.smoothedRpm, targetRpm, Math.min(1, dt * 1.4));

    const propSpinSign = rpmMode === 'REV' ? -1 : 1;
    p.propAngle += (p.smoothedRpm / 185) * propSpinSign * 14.5 * dt;
    for (const pivot of propPivotsRef.current) pivot.rotation.z = p.propAngle;
    for (const pivot of rudderPivotsRef.current) pivot.rotation.x = rudderAngle;

    // 10. Bahan bakar
    const powerLoad = Math.abs(p.actualThrottle) + (Math.abs(p.bowActualThrust) + Math.abs(p.sternActualThrust)) * 0.16;
    p.fuelPct = Math.max(12, p.fuelPct - powerLoad * 0.0025 * dt);

    // 11. Daya apung 6 titik + heel lembut realistis
    const halfLen = SHIP_CONFIG.targetLength * 0.36;
    const halfBeam = SHIP_CONFIG.halfBeam;
    const sx = ship.position.x;
    const sz = ship.position.z;

    const hBowPort = sampleOceanHeight(sx + fwdX * halfLen + portX * halfBeam, sz + fwdZ * halfLen + portZ * halfBeam, t);
    const hBowStbd = sampleOceanHeight(sx + fwdX * halfLen - portX * halfBeam, sz + fwdZ * halfLen - portZ * halfBeam, t);
    const hMidPort = sampleOceanHeight(sx + portX * halfBeam, sz + portZ * halfBeam, t);
    const hMidStbd = sampleOceanHeight(sx - portX * halfBeam, sz - portZ * halfBeam, t);
    const hSternPort = sampleOceanHeight(sx - fwdX * halfLen + portX * halfBeam, sz - fwdZ * halfLen + portZ * halfBeam, t);
    const hSternStbd = sampleOceanHeight(sx - fwdX * halfLen - portX * halfBeam, sz - fwdZ * halfLen - portZ * halfBeam, t);

    const avgHeight = (hBowPort + hBowStbd + hMidPort + hMidStbd + hSternPort + hSternStbd) / 6;
    const avgBow = (hBowPort + hBowStbd) * 0.5;
    const avgStern = (hSternPort + hSternStbd) * 0.5;
    const avgPort = (hBowPort + hMidPort + hSternPort) / 3;
    const avgStbd = (hBowStbd + hMidStbd + hSternStbd) / 3;

    const rawPitch = Math.atan2(avgStern - avgBow, halfLen * 2) * buoy.pitchScale;
    const targetPitch = THREE.MathUtils.clamp(rawPitch + (b.sinking ? b.sinkDepth * 0.025 : 0), -buoy.maxPitchRad, buoy.maxPitchRad + 0.12);

    const waveRoll = Math.atan2(avgPort - avgStbd, halfBeam * 2) * buoy.rollScale;
    const turnRoll = THREE.MathUtils.clamp(centrifugalAccel * cfg.rollPerCentrifugalAccel, -cfg.maxTurnRollRad, cfg.maxTurnRollRad);
    const targetRoll = THREE.MathUtils.clamp(waveRoll + turnRoll + b.listAngle, -buoy.maxRollRad - 0.25, buoy.maxRollRad + 0.25);
    const targetHeave = avgHeight * buoy.heaveScale + SHIP_CONFIG.waterlineOffset - b.sinkDepth;

    p.heaveVel += ((targetHeave - p.heave) * buoy.heaveStiffness - p.heaveVel * buoy.heaveDamping) * dt;
    p.heave += p.heaveVel * dt;
    p.pitchVel += ((targetPitch - p.pitch) * buoy.pitchStiffness - p.pitchVel * buoy.pitchDamping) * dt;
    p.pitch += p.pitchVel * dt;
    p.rollVel += ((targetRoll - p.roll) * buoy.rollStiffness - p.rollVel * buoy.rollDamping) * dt;
    p.roll += p.rollVel * dt;

    ship.position.y = p.heave;
    ship.rotation.order = 'YXZ';
    ship.rotation.y = p.heading;
    ship.rotation.x = p.pitch;
    ship.rotation.z = p.roll;

    // 12. Telemetri HUD
    p.hudTimer += dt;
    if (p.hudTimer >= 0.08) {
      p.hudTimer = 0;
      const headingDeg = ((-THREE.MathUtils.radToDeg(p.heading) % 360) + 360) % 360;
      const sogUnits = Math.hypot(vx, vz);
      const stwUnits = Math.hypot(relWx, relWz);
      const sogKnots = sogUnits * SHIP_CONFIG.speedToKnots;
      const stwKnots = stwUnits * SHIP_CONFIG.speedToKnots;
      const cogDeg = sogUnits > 0.12 ? ((-THREE.MathUtils.radToDeg(Math.atan2(vx, vz)) % 360) + 360) % 360 : headingDeg;
      let driftAngleDeg = cogDeg - headingDeg;
      if (driftAngleDeg > 180) driftAngleDeg -= 360;
      if (driftAngleDeg < -180) driftAngleDeg += 360;

      const rotDegPerMin = -THREE.MathUtils.radToDeg(p.yawRate) * 60;
      const heelDeg = THREE.MathUtils.radToDeg(p.roll);
      const speedMs = sogUnits * unitToMs;
      const windDirDeg = ((THREE.MathUtils.radToDeg(windDirRad) % 360) + 360) % 360;
      const currentDirDeg = ((THREE.MathUtils.radToDeg(currentDirRad) % 360) + 360) % 360;
      const nowStr = new Date().toTimeString().slice(0, 8);

      setTelemetry({
        speedUnits: p.speed,
        speedKnots: stwKnots,
        sogKnots,
        speedMs,
        headingDeg,
        cogDeg,
        driftAngleDeg,
        rotDegPerMin,
        yawRateRad: p.yawRate,
        heelDeg,
        depthMeters,
        throttle: p.actualThrottle,
        rudder: p.rudderNormalized,
        rpm: Math.round(p.smoothedRpm),
        rpmMode,
        fuelPct: p.fuelPct,
        bowActualThrust: p.bowActualThrust,
        sternActualThrust: p.sternActualThrust,
        windSpeedMs,
        windDirDeg,
        currentSpeedKt: currentSpeedUnits * SHIP_CONFIG.speedToKnots,
        currentDirDeg,
        hullDamagePct: b.damagePct,
        sinking: b.sinking,
        scraping: b.scraping,
        posX: ship.position.x,
        posZ: ship.position.z,
        vxWorld: vx,
        vzWorld: vz,
        calc: {
          uMs: uWaterMs,
          vMs: vWaterMs,
          uwMs,
          vwMs,
          rhoWater: RHO_WATER,
          cdWaterSurge: CD_WATER_SURGE,
          areaWaterSurge: AREA_WATER_SURGE,
          cdWaterSway: CD_WATER_SWAY,
          areaWaterSway: AREA_WATER_SWAY,
          rhoAir: RHO_AIR,
          cdWindSurge: CD_WIND_SURGE,
          areaWindSurge: AREA_WIND_SURGE,
          cdWindSway: CD_WIND_SWAY,
          areaWindSway: AREA_WIND_SWAY,
          windLeverArmM: WIND_LEVER_ARM_M,
          kYawQuad: cfg.yawQuadDamping,
          kYawLin: cfg.yawLinearDamping,
          omegaZRad: p.yawRate,
          tauAirZ,
          fWaterSurgeKN: fWaterSurgeN / 1000,
          fWaterSwayKN: fWaterSwayN / 1000,
          fWindSurgeKN: fWindSurgeN / 1000,
          fWindSwayKN: fWindSwayN / 1000,
          tauWindKNm: tauWindNm / 1000,
          tauTotalKNm: (rudderTorque + thrusterTorque - dampingTorque) * 120,
          stwKn: stwKnots,
          sogKn: sogKnots,
          rotDegPerMin,
          driftAngleDeg,
          heelDeg,
          depthM: depthMeters,
          windSpeedMs,
          currentSpeedKt: currentSpeedUnits * SHIP_CONFIG.speedToKnots,
          currentDirDeg,
          timestamp: nowStr,
        },
      });
    }
  });

  return (
    <group ref={shipRef} name="container-ship-root">
      <group rotation={[0, normalization.autoYaw + SHIP_CONFIG.headingOffsetRad, 0]}>
        <group scale={normalization.scale}>
          <group position={normalization.offset}>
            <primitive object={scene} />
          </group>
        </group>
      </group>

      {damageMarks.map((m, idx) => (
        <mesh
          key={`${idx}-${m.lz.toFixed(1)}`}
          position={[m.lx, m.ly, m.lz]}
          rotation={[0, m.normalSignX > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
        >
          <planeGeometry args={[m.size * 1.4, m.size * 0.55]} />
          <meshStandardMaterial
            color={m.severity > 0.6 ? '#1c1917' : '#57534e'}
            roughness={0.95}
            metalness={0.25}
            transparent
            opacity={m.severity > 0.6 ? 0.92 : 0.72}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

useGLTF.preload(SHIP_CONFIG.modelPath);
