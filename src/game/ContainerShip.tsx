import { useEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sampleOceanHeight, sampleSeaDepth } from '../config/oceanConfig';
import { estimateTravelSeconds, findPortById, formatEtaLabel, getPortBerthTarget } from '../config/portsConfig';
import { getPlayerShipSpec } from '../config/playerShips';
import type { PlayerShipSpec } from '../config/playerShips';
import { SHIP_CONFIG } from '../config/shipConfig';
import { KriGolokModel } from './KriGolokModel';
import { computeSolasPassAsternRoute } from '../utils/solasRouting';
import type { TrafficTrack } from '../utils/solasRouting';
import { useShipControls } from '../hooks/useShipControls';
import { useGameStore } from '../store/useGameStore';
import { resetShipBridgeBody, shipPhysicsBridge } from './shipPhysicsBridge';
import { computeEnvironmentAtTime, createBaseShipParams, stepShipPhysics } from './shipPhysicsCore';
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


function PlayerGltfMesh({
  spec,
  propPivotsRef,
  rudderPivotsRef,
}: {
  spec: PlayerShipSpec;
  propPivotsRef: React.MutableRefObject<THREE.Group[]>;
  rudderPivotsRef: React.MutableRefObject<THREE.Group[]>;
}) {
  const { scene } = useGLTF(spec.modelPath!);
  const normalized = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const horizontalMax = Math.max(size.x, size.z, 0.001);
    const scale = spec.targetLength / horizontalMax;
    const autoYaw = size.x > size.z ? Math.PI / 2 : 0;
    const clone = scene.clone(true);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return {
      object: clone,
      scale,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
      autoYaw,
    };
  }, [scene, spec.targetLength]);

  useEffect(() => {
    const rigged = rigOriginalHullParts(normalized.object);
    propPivotsRef.current = rigged.propPivots;
    rudderPivotsRef.current = rigged.rudderPivots;
    return () => {
      rigged.cleanup();
      propPivotsRef.current = [];
      rudderPivotsRef.current = [];
    };
  }, [normalized.object, propPivotsRef, rudderPivotsRef]);

  return (
    <group rotation={[0, normalized.autoYaw + spec.headingOffsetRad, 0]}>
      <group scale={normalized.scale}>
        <group position={normalized.offset}>
          <primitive object={normalized.object} />
        </group>
      </group>
    </group>
  );
}

export function ContainerShip({ shipRef }: ContainerShipProps) {
  const selectedShipId = useGameStore((s) => s.selectedPlayerShipId);
  const shipSpec = useMemo(() => getPlayerShipSpec(selectedShipId), [selectedShipId]);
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
    void sinkPowerFactor;
    // actualThrottle diupdate di stepShipPhysics

    // 2. Kontrol keyboard Q/E (BOW) & F/G (STERN)
    const bowKeyDelta = (kb.bowRight ? 1 : 0) - (kb.bowLeft ? 1 : 0);
    const sternKeyDelta = (kb.sternRight ? 1 : 0) - (kb.sternLeft ? 1 : 0);
    if (bowKeyDelta !== 0) store.nudgeBowThrust(bowKeyDelta * cfg.thrusterKeyRate * dt);
    if (sternKeyDelta !== 0) store.nudgeSternThrust(sternKeyDelta * cfg.thrusterKeyRate * dt);
    const latestStore = useGameStore.getState();

    // 3. Kemudi keyboard (A/D) / hold-position SOLAS
    const kbRudder = (kb.left ? 1 : 0) - (kb.right ? 1 : 0);
    if (kbRudder !== 0) {
      store.setWheelTarget(THREE.MathUtils.clamp(latestStore.wheelTarget + kbRudder * 0.42 * dt, -1, 1));
    } else if (latestStore.routePortId && !latestStore.wheelDragging && !b.sinking) {
      // Sistem Rute Radar SOLAS/COLREGs:
      // Garis putus-putus ke pelabuhan + otomatis belok sedikit KE KANAN jika kapal AI memotong jalur!
      const destPort = findPortById(latestStore.routePortId);
      if (destPort) {
        const berth = getPortBerthTarget(destPort);
        const tracks: TrafficTrack[] = [
          {
            id: 'ai-uss',
            name: shipPhysicsBridge.ai.name,
            x: shipPhysicsBridge.ai.x,
            z: shipPhysicsBridge.ai.z,
            vx: shipPhysicsBridge.ai.vx,
            vz: shipPhysicsBridge.ai.vz,
            headingRad: shipPhysicsBridge.ai.heading,
            halfLen: shipPhysicsBridge.ai.halfLen,
          },
          ...shipPhysicsBridge.fleet.map((fb) => ({
            id: fb.id,
            name: fb.name,
            x: fb.x,
            z: fb.z,
            vx: fb.vx,
            vz: fb.vz,
            headingRad: fb.heading,
            halfLen: fb.halfLen,
          })),
        ];
        const sol = computeSolasPassAsternRoute({
          playerX: ship.position.x,
          playerZ: ship.position.z,
          playerSpeed: Math.abs(p.speed),
          targetX: berth.x,
          targetZ: berth.z,
          traffic: tracks,
        });
        const distUnits = sol.distanceUnits;
        if (distUnits < 28) {
          // Sudah tiba di depan dermaga tujuan!
          store.setRouteStatus({
            portId: destPort.id,
            portName: destPort.name,
            berthNumber: destPort.berthNumber,
            distanceKm: (distUnits * 0.004).toFixed(2),
            etaLabel: 'Tiba',
            avoiding: false,
            starboardDeflectionDeg: 0,
            threatName: null,
            tcpaSec: null,
            detourX: null,
            detourZ: null,
          });
          if (latestStore.routeAutopilot && latestStore.throttleTarget > 0) {
            store.setThrottleTarget(0);
          }
        } else {
          const etaSec = estimateTravelSeconds(ship.position.x, ship.position.z, berth.x, berth.z, Math.max(8, Math.abs(p.speed) || 15.5));
          // Throttle status update ringan (~5 Hz)
          if (Math.floor(t * 5) !== Math.floor((t - dt) * 5)) {
            store.setRouteStatus({
              portId: destPort.id,
              portName: destPort.name,
              berthNumber: destPort.berthNumber,
              distanceKm: ((distUnits * 4) / 1000).toFixed(2),
              etaLabel: formatEtaLabel(etaSec),
              avoiding: sol.avoiding,
              starboardDeflectionDeg: sol.starboardDeflectionDeg,
              threatName: sol.threatName,
              tcpaSec: sol.tcpaSec,
              detourX: sol.detourWaypointX,
              detourZ: sol.detourWaypointZ,
            });
          }
          if (latestStore.routeAutopilot) {
            let err = sol.steeredHeadingRad - p.heading;
            while (err > Math.PI) err -= Math.PI * 2;
            while (err < -Math.PI) err += Math.PI * 2;
            // Konvensi: wheelTarget positif = belok kiri (+heading), negatif = belok kanan (-heading)
            const desiredWheel = THREE.MathUtils.clamp(-err / 0.55, -0.78, 0.78);
            store.setWheelTarget(THREE.MathUtils.lerp(latestStore.wheelTarget, desiredWheel, Math.min(1, dt * 3.5)));
          }
        }
      }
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

    // 4. Jalankan mesin fisika kapal terpadu (identik antara Player & AI)
    const playerParams = createBaseShipParams(shipSpec.massTonnes, { maxForwardSpeed: shipSpec.maxForwardSpeed, maxReverseSpeed: shipSpec.maxReverseSpeed });
    const envNow = computeEnvironmentAtTime(t);
    const motion = {
      x: ship.position.x,
      z: ship.position.z,
      heading: p.heading,
      speed: p.speed,
      swaySpeed: p.swaySpeed,
      yawRate: p.yawRate,
      actualThrottle: p.actualThrottle,
      rudderNormalized: p.rudderNormalized,
      bowActualThrust: p.bowActualThrust,
      sternActualThrust: p.sternActualThrust,
    };
    const step = stepShipPhysics(
      motion,
      {
        throttleTarget: rawTargetThrottle,
        wheelTarget: useGameStore.getState().wheelTarget,
        bowThrustTarget: latestStore.bowThrust,
        sternThrustTarget: latestStore.sternThrust,
        sinkPowerFactor,
        allowCurrentRudderHang: true,
      },
      playerParams,
      envNow,
      dt,
      t,
      sampleSeaDepth(ship.position.x, ship.position.z)
    );
    ship.position.x = motion.x;
    ship.position.z = motion.z;
    p.heading = motion.heading;
    p.speed = motion.speed;
    p.swaySpeed = motion.swaySpeed;
    p.yawRate = motion.yawRate;
    p.actualThrottle = motion.actualThrottle;
    p.rudderNormalized = motion.rudderNormalized;
    p.bowActualThrust = motion.bowActualThrust;
    p.sternActualThrust = motion.sternActualThrust;

    const {
      vx,
      vz,
      fwdX,
      fwdZ,
      portX,
      portZ,
      currVx,
      currVz,
      windSpeedMs,
      windDirRad,
      surgeWind,
      crossWindOnPort,
      depthMeters,
      rudderAngle,
      centrifugalAccel,
      rudderTorque,
      thrusterTorque,
      dampingTorque,
    } = step;
    const currentSpeedUnits = envNow.currentSpeedUnits;
    const currentDirRad = envNow.currentDirRad;

    b.x = ship.position.x;
    b.z = ship.position.z;
    b.vx = vx;
    b.vz = vz;
    b.heading = p.heading;
    b.yawRate = p.yawRate;
    b.speed = p.speed;
    b.swaySpeed = p.swaySpeed;
    b.bowActualThrust = p.bowActualThrust;
    b.sternActualThrust = p.sternActualThrust;
    // Kolisi N×N seluruh kapal + 5 daratan/dermaga ditangani oleh resolveAllWorldCollisions di AiTrafficFleet.tsx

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
    p.smoothedRpm = THREE.MathUtils.lerp(p.smoothedRpm, targetRpm, 1 - Math.exp(-1.8 * dt));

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

    // 2 sub-langkah semi-implicit Euler agar gerak naik-turun & oleng kapal super mulus tanpa getaran
    const subDt = dt * 0.5;
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      p.heaveVel += ((targetHeave - p.heave) * buoy.heaveStiffness - p.heaveVel * buoy.heaveDamping) * subDt;
      p.heave += p.heaveVel * subDt;
      p.pitchVel += ((targetPitch - p.pitch) * buoy.pitchStiffness - p.pitchVel * buoy.pitchDamping) * subDt;
      p.pitch += p.pitchVel * subDt;
      p.rollVel += ((targetRoll - p.roll) * buoy.rollStiffness - p.rollVel * buoy.rollDamping) * subDt;
      p.roll += p.rollVel * subDt;
    }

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
      {shipSpec.modelPath ? (
        <PlayerGltfMesh spec={shipSpec} propPivotsRef={propPivotsRef} rudderPivotsRef={rudderPivotsRef} />
      ) : (
        <KriGolokModel scale={shipSpec.targetLength / 26} />
      )}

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
