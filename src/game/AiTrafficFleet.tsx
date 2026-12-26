import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { sampleOceanHeight, sampleSeaDepth, sampleSeaState } from '../config/oceanConfig';
import { INDONESIAN_PORTS } from '../config/portsConfig';
import { SHIP_CONFIG } from '../config/shipConfig';
import { useGameStore } from '../store/useGameStore';
import type { RadioChatterEntry, TrafficShipTelemetry } from '../types/game';
import { worldToMaritimeCoords } from '../utils/geoCoords';
import { resolveAllWorldCollisions } from './collisionSolver';
import { KriGolokModel } from './KriGolokModel';
import { shipPhysicsBridge } from './shipPhysicsBridge';
import { computeEnvironmentAtTime, createBaseShipParams, stepShipPhysics } from './shipPhysicsCore';
import type { ShipMotionState } from './shipPhysicsCore';
import { TRAFFIC_CONTAINER_FLEET, VESSEL_MODEL_PATHS } from './trafficFleet';
import type { TrafficShipConfig } from './trafficFleet';

interface AiTrafficFleetProps {
  playerShipRef: React.RefObject<THREE.Group>;
}

interface FleetRuntime {
  cfg: TrafficShipConfig;
  body: ShipMotionState;
  waypointX: number;
  waypointZ: number;
  heave: number;
  heaveVel: number;
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  avoiding: boolean;
  rescuing: boolean;
  wakeAccum: number;
  wakeCursor: number;
}

const PATCHES_PER_SHIP = 20;
const TOTAL_WAKE_PATCHES = TRAFFIC_CONTAINER_FLEET.length * PATCHES_PER_SHIP;

const WAKE_VS = /* glsl */ `
  attribute float aAlpha;
  varying float vAlpha;
  varying vec2 vUv;
  void main() {
    vAlpha = aAlpha;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const WAKE_FS = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec2 vUv;
  void main() {
    float mask = texture2D(uMap, vUv).a;
    float a = mask * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(0.92, 0.97, 1.0, a);
  }
`;

function createSoftFoamTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.5, 'rgba(220,242,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function pickNewWaypoint(cfg: TrafficShipConfig, centerX: number, centerZ: number, idx: number): { x: number; z: number } {
  const angle = Math.random() * Math.PI * 2 + idx * 1.1;
  const r = cfg.orbitRadius * (0.65 + Math.random() * 0.55);
  return {
    x: centerX + Math.cos(angle) * r,
    z: centerZ + Math.sin(angle) * r,
  };
}

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Komponen pemuat satu kapal armada dengan model glTF CC0/CC-BY masing-masing
 * (Ferry Indonesia, Tanker Minyak, Tanker LNG, Tugboat, Kapal Kontainer).
 */
function TrafficVesselMesh({
  cfg,
  setRef,
}: {
  cfg: TrafficShipConfig;
  setRef: (el: THREE.Group | null) => void;
}) {
  if (cfg.modelKey === 'kri_golok') {
    return (
      <group
        name={`traffic-ship-${cfg.id}`}
        ref={setRef}
        position={[cfg.spawnOffsetX, -0.35, cfg.spawnOffsetZ]}
      >
        <KriGolokModel scale={cfg.targetLength / 26} />
      </group>
    );
  }
  return <TrafficGltfVesselMesh cfg={cfg} setRef={setRef} />;
}

function TrafficGltfVesselMesh({
  cfg,
  setRef,
}: {
  cfg: TrafficShipConfig;
  setRef: (el: THREE.Group | null) => void;
}) {
  const { scene } = useGLTF(cfg.modelPath);

  const normalized = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const horizontalMax = Math.max(size.x, size.z, 0.001);
    const autoYaw = size.x > size.z ? Math.PI / 2 : 0;
    const scale = cfg.targetLength / horizontalMax;
    const clone = scene.clone(true);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.castShadow = false;
        m.receiveShadow = true;
      }
    });
    return {
      object: clone,
      scale,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
      autoYaw,
    };
  }, [scene, cfg.targetLength]);

  return (
    <group
      name={`traffic-ship-${cfg.id}`}
      ref={setRef}
      position={[cfg.spawnOffsetX, SHIP_CONFIG.waterlineOffset, cfg.spawnOffsetZ]}
    >
      <group rotation={[0, normalized.autoYaw + cfg.modelHeadingOffsetRad, 0]}>
        <group scale={normalized.scale}>
          <group position={normalized.offset}>
            <primitive object={normalized.object} />
          </group>
        </group>
      </group>
    </group>
  );
}

// Preload seluruh model CC0 agar kapal tampil mulus tanpa pop-in
Object.values(VESSEL_MODEL_PATHS).forEach((path) => useGLTF.preload(path));

/**
 * Armada 6 kapal Indonesia/Niaga (Ferry, Tanker Minyak, Tanker LNG, Tugboat, 2 Kontainer)
 * + Solver Kolisi N×N seluruh kapal & 5 dermaga
 * + Sistem Radio SOLAS (Mayday otomatis + koordinat LS/BT + penyelamatan AI)
 * + Lalu lintas komunikasi antar kapal & kapal-ke-pelabuhan secara hidup!
 */
export function AiTrafficFleet({ playerShipRef }: AiTrafficFleetProps) {
  const setAiFleet = useGameStore((s) => s.setAiFleet);
  const resetCount = useGameStore((s) => s.resetCount);

  const shipRefs = useRef<Array<THREE.Group | null>>([]);
  const wakeMeshRef = useRef<THREE.InstancedMesh>(null);
  const hudTimerRef = useRef(0);
  const chatterTimerRef = useRef(18);
  const chatterIndexRef = useRef(0);
  const lastSeaLabelRef = useRef('');

  const fleetRef = useRef<FleetRuntime[]>(
    TRAFFIC_CONTAINER_FLEET.map((cfg, idx) => {
      const wp = pickNewWaypoint(cfg, 0, 0, idx);
      return {
        cfg,
        body: {
          x: cfg.spawnOffsetX,
          z: cfg.spawnOffsetZ,
          heading: cfg.initialHeadingRad,
          speed: cfg.cruiseThrottle * 7.2,
          swaySpeed: 0,
          yawRate: 0,
          rudderNormalized: 0,
          actualThrottle: cfg.cruiseThrottle,
          bowActualThrust: 0,
          sternActualThrust: 0,
        },
        waypointX: wp.x,
        waypointZ: wp.z,
        heave: SHIP_CONFIG.waterlineOffset,
        heaveVel: 0,
        pitch: 0,
        pitchVel: 0,
        roll: 0,
        rollVel: 0,
        avoiding: false,
        rescuing: false,
        wakeAccum: 0,
        wakeCursor: 0,
      };
    })
  );

  // Reset posisi & kerusakan saat pemain menekan tombol Reset
  useEffect(() => {
    if (resetCount === 0) return;
    const p = shipPhysicsBridge.player;
    shipPhysicsBridge.maydayFiredIds.clear();
    shipPhysicsBridge.spawnGraceTimer = 2.6;
    fleetRef.current.forEach((item, idx) => {
      item.body.x = p.x + item.cfg.spawnOffsetX;
      item.body.z = p.z + item.cfg.spawnOffsetZ;
      item.body.heading = item.cfg.initialHeadingRad;
      item.body.speed = item.cfg.cruiseThrottle * 7.2;
      item.body.swaySpeed = 0;
      item.body.yawRate = 0;
      item.body.actualThrottle = item.cfg.cruiseThrottle;
      item.body.bowActualThrust = 0;
      item.body.sternActualThrust = 0;
      item.avoiding = false;
      item.rescuing = false;
      const wp = pickNewWaypoint(item.cfg, p.x, p.z, idx);
      item.waypointX = wp.x;
      item.waypointZ = wp.z;
      const fb = shipPhysicsBridge.fleet[idx];
      if (fb) {
        fb.x = item.body.x;
        fb.z = item.body.z;
        fb.heading = item.body.heading;
        fb.damagePct = 0;
        fb.sinkDepth = 0;
        fb.listAngle = 0;
        fb.sinking = false;
        fb.scraping = false;
        fb.impulseX = 0;
        fb.impulseZ = 0;
        fb.impulseYaw = 0;
        fb.impulseRoll = 0;
        fb.marks.length = 0;
      }
    });
  }, [resetCount]);

  // Wake instanced mesh bersama seluruh 6 kapal armada
  const foamTex = useMemo(() => createSoftFoamTexture(), []);
  const wakeAlphas = useMemo(() => new Float32Array(TOTAL_WAKE_PATCHES), []);
  const wakePatches = useMemo(
    () =>
      Array.from({ length: TOTAL_WAKE_PATCHES }, () => ({
        x: 0,
        z: 0,
        heading: 0,
        life: 0,
        maxLife: 1,
        w: 1,
        l: 1,
      })),
    []
  );
  const wakeGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(wakeAlphas, 1));
    return g;
  }, [wakeAlphas]);
  const wakeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: foamTex } },
        vertexShader: WAKE_VS,
        fragmentShader: WAKE_FS,
        transparent: true,
        depthWrite: false,
      }),
    [foamTex]
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    return () => {
      wakeGeo.dispose();
      wakeMat.dispose();
      foamTex.dispose();
    };
  }, [wakeGeo, wakeMat, foamTex]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.getElapsedTime();
    const env = computeEnvironmentAtTime(t);
    const seaState = sampleSeaState(t);
    const gs = useGameStore.getState();

    if (seaState.label !== lastSeaLabelRef.current) {
      lastSeaLabelRef.current = seaState.label;
      gs.setSeaStateLabel(seaState.label);
    }

    const player = playerShipRef.current;
    const px = player ? player.position.x : shipPhysicsBridge.player.x;
    const pz = player ? player.position.z : shipPhysicsBridge.player.z;
    const aiBody = shipPhysicsBridge.ai;
    const items = fleetRef.current;
    const activeMayday = gs.maydayAlert;

    // 1. Step fisika tiap kapal armada (hukum fisika identik dengan pemain!)
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const cfg = item.cfg;
      const b = item.body;
      const fb = shipPhysicsBridge.fleet[i];
      const group = shipRefs.current[i];

      // Terapkan impuls tabrakan dari frame sebelumnya
      if (fb) {
        if (Math.abs(fb.impulseX) > 0.001 || Math.abs(fb.impulseZ) > 0.001) {
          const fx0 = Math.sin(b.heading);
          const fz0 = Math.cos(b.heading);
          const portX0 = Math.cos(b.heading);
          const portZ0 = -Math.sin(b.heading);
          b.speed += fb.impulseX * fx0 + fb.impulseZ * fz0;
          b.swaySpeed += fb.impulseX * portX0 + fb.impulseZ * portZ0;
          fb.impulseX = 0;
          fb.impulseZ = 0;
        }
        if (Math.abs(fb.impulseYaw) > 0.0001) {
          b.yawRate += fb.impulseYaw;
          fb.impulseYaw = 0;
        }
        if (Math.abs(fb.impulseRoll) > 0.0001) {
          item.rollVel += fb.impulseRoll * 1.4;
          fb.impulseRoll = 0;
        }
      }

      const isSinking = Boolean(fb?.sinking);
      if (isSinking && fb) {
        fb.sinkDepth = Math.min(8.5, fb.sinkDepth + dt * 0.24);
      }

      // Prioritas SOLAS: jika ada Mayday aktif & kapal ini bukan korban, wajib meluncur menolong!
      const shouldRescue =
        !isSinking &&
        Boolean(activeMayday && activeMayday.active && activeMayday.vesselId !== cfg.id);
      item.rescuing = shouldRescue;

      if (shouldRescue && activeMayday) {
        item.waypointX = activeMayday.posX + (i % 2 === 0 ? 45 : -45);
        item.waypointZ = activeMayday.posZ + (i % 3 === 0 ? 42 : -36);
      } else {
        const distPlayer = Math.hypot(b.x - px, b.z - pz);
        const distWp = Math.hypot(b.x - item.waypointX, b.z - item.waypointZ);
        if (distWp < 58 || distPlayer > cfg.orbitRadius * 2.2) {
          const wp = pickNewWaypoint(cfg, px, pz, i);
          item.waypointX = wp.x;
          item.waypointZ = wp.z;
        }
      }

      const distWp = Math.hypot(b.x - item.waypointX, b.z - item.waypointZ);
      let desiredX = (item.waypointX - b.x) / Math.max(1, distWp);
      let desiredZ = (item.waypointZ - b.z) / Math.max(1, distWp);
      let avoid = false;
      let throttleTarget = shouldRescue ? Math.min(0.75, cfg.cruiseThrottle + 0.22) : cfg.cruiseThrottle;
      let bowThrust = 0;
      let sternThrust = 0;

      // Perintah pengawalan khusus untuk kapal TNI AL KRI Golok (688)!
      const kriOrder = cfg.id === 'kri-golok' ? gs.kriGolokOrder : 'patrol';
      if (cfg.id === 'kri-golok' && !isSinking && !shouldRescue && kriOrder !== 'patrol') {
        const pH = shipPhysicsBridge.player.heading;
        const pFwdX = Math.sin(pH);
        const pFwdZ = Math.cos(pH);
        const pPortX = Math.cos(pH);
        const pPortZ = -Math.sin(pH);
        if (kriOrder === 'escort_port') {
          item.waypointX = px + pPortX * 56;
          item.waypointZ = pz + pPortZ * 56;
          throttleTarget = Math.min(0.65, Math.max(0.25, Math.abs(shipPhysicsBridge.player.speed) / 14));
        } else if (kriOrder === 'escort_starboard') {
          item.waypointX = px - pPortX * 56;
          item.waypointZ = pz - pPortZ * 56;
          throttleTarget = Math.min(0.65, Math.max(0.25, Math.abs(shipPhysicsBridge.player.speed) / 14));
        } else if (kriOrder === 'escort_ahead') {
          item.waypointX = px + pFwdX * 82;
          item.waypointZ = pz + pFwdZ * 82;
          throttleTarget = Math.min(0.68, Math.max(0.28, Math.abs(shipPhysicsBridge.player.speed) / 13));
        } else if (kriOrder === 'keep_clear') {
          const ax = b.x - px;
          const az = b.z - pz;
          const al = Math.max(1, Math.hypot(ax, az));
          item.waypointX = px + (ax / al) * 235;
          item.waypointZ = pz + (az / al) * 235;
        }
        desiredX = (item.waypointX - b.x) / Math.max(1, Math.hypot(item.waypointX - b.x, item.waypointZ - b.z));
        desiredZ = (item.waypointZ - b.z) / Math.max(1, Math.hypot(item.waypointX - b.x, item.waypointZ - b.z));
      }

      const addRepulsion = (ox: number, oz: number, safeDist: number, strength: number) => {
        const dx = b.x - ox;
        const dz = b.z - oz;
        const d = Math.hypot(dx, dz);
        if (d < safeDist && d > 0.01) {
          const factor = Math.pow(1 - d / safeDist, 1.35) * strength;
          desiredX += (dx / d) * factor;
          desiredZ += (dz / d) * factor;
          if (d < safeDist * 0.68) {
            avoid = true;
            throttleTarget = Math.min(throttleTarget, 0.20);
          }
        }
      };

      const isEscortingPlayer = cfg.id === 'kri-golok' && (kriOrder === 'escort_port' || kriOrder === 'escort_starboard' || kriOrder === 'escort_ahead');
      if (!isEscortingPlayer && (!shouldRescue || activeMayday?.vesselId !== 'player')) {
        addRepulsion(px, pz, 118, 1.65);
      }
      if (!shouldRescue || activeMayday?.vesselId !== 'ai-uss') {
        addRepulsion(aiBody.x, aiBody.z, 130, 1.55);
      }
      for (let j = 0; j < items.length; j++) {
        if (j === i) continue;
        addRepulsion(items[j].body.x, items[j].body.z, 108, 1.35);
      }
      for (const port of INDONESIAN_PORTS) {
        addRepulsion(port.x, port.z, port.landRadius + 82, 2.2);
      }

      if (isSinking) {
        throttleTarget = 0;
      }

      const desiredHeading = Math.atan2(desiredX, desiredZ);
      const err = normalizeAngleDiff(desiredHeading, b.heading);
      // Batasi laju belok kemudi & thruster agar SAMA REALISTISnya seperti kapal pemain (tidak bisa berbelok tajam instan!)
      const rawWheel = THREE.MathUtils.clamp(-err / 1.15, -0.78, 0.78);
      const maxRudderStep = 0.26 * dt;
      const wheelTarget = THREE.MathUtils.clamp(
        rawWheel,
        b.rudderNormalized - maxRudderStep,
        b.rudderNormalized + maxRudderStep
      );

      if (!isSinking && Math.abs(b.speed) < 3.2 && (avoid || Math.abs(err) > 0.62)) {
        const turnSign = err >= 0 ? -1 : 1;
        bowThrust = turnSign * Math.min(0.42, Math.abs(err) * 0.45);
        sternThrust = -turnSign * Math.min(0.32, Math.abs(err) * 0.35);
      }
      item.avoiding = avoid;

      const params = createBaseShipParams(cfg.massTonnes, {
        maxForwardSpeed: cfg.modelKey === 'tugboat' ? 15.2 : 13.6,
        maxReverseSpeed: 4.5,
        thrusterLateralAccel: cfg.modelKey === 'tugboat' ? 2.1 : 1.24,
        thrusterYawTorque: cfg.modelKey === 'tugboat' ? 1.45 : cfg.modelKey === 'kri_golok' ? 1.55 : 0.92,
        rudderTorque: cfg.modelKey === 'kri_golok' ? 1.18 : 0.78,
      });

      const sinkFactor = fb?.sinking ? Math.max(0.08, 1 - fb.sinkDepth / 5.5) : 1;
      const step = stepShipPhysics(
        b,
        {
          throttleTarget,
          wheelTarget,
          bowThrustTarget: bowThrust,
          sternThrustTarget: sternThrust,
          sinkPowerFactor: sinkFactor,
          allowCurrentRudderHang: false,
        },
        params,
        env,
        dt,
        t,
        sampleSeaDepth(b.x, b.z)
      );

      if (fb) {
        fb.x = b.x;
        fb.z = b.z;
        fb.vx = step.vx;
        fb.vz = step.vz;
        fb.heading = b.heading;
        fb.yawRate = b.yawRate;
        fb.speed = b.speed;
        fb.swaySpeed = b.swaySpeed;
        fb.bowActualThrust = b.bowActualThrust;
        fb.sternActualThrust = b.sternActualThrust;
      }

      // Daya apung 4-titik di atas ombak Gerstner real-time
      const fwdX = Math.sin(b.heading);
      const fwdZ = Math.cos(b.heading);
      const portX = Math.cos(b.heading);
      const portZ = -Math.sin(b.heading);
      const halfLen = cfg.targetLength * 0.36;
      const halfBeam = cfg.halfBeam;

      const hBowP = sampleOceanHeight(b.x + fwdX * halfLen + portX * halfBeam, b.z + fwdZ * halfLen + portZ * halfBeam, t);
      const hBowS = sampleOceanHeight(b.x + fwdX * halfLen - portX * halfBeam, b.z + fwdZ * halfLen - portZ * halfBeam, t);
      const hStnP = sampleOceanHeight(b.x - fwdX * halfLen + portX * halfBeam, b.z - fwdZ * halfLen + portZ * halfBeam, t);
      const hStnS = sampleOceanHeight(b.x - fwdX * halfLen - portX * halfBeam, b.z - fwdZ * halfLen - portZ * halfBeam, t);

      const avgH = (hBowP + hBowS + hStnP + hStnS) * 0.25;
      const avgBow = (hBowP + hBowS) * 0.5;
      const avgStn = (hStnP + hStnS) * 0.5;
      const avgPort = (hBowP + hStnP) * 0.5;
      const avgStbd = (hBowS + hStnS) * 0.5;

      const sinkDepth = fb?.sinkDepth ?? 0;
      const listAngle = fb?.listAngle ?? 0;
      const targetHeave = SHIP_CONFIG.waterlineOffset + avgH * 0.85 - sinkDepth;
      const targetPitch = THREE.MathUtils.clamp(
        Math.atan2(avgStn - avgBow, halfLen * 2) * 0.85 + (isSinking ? sinkDepth * 0.025 : 0),
        -0.14,
        0.22
      );
      const targetRoll = THREE.MathUtils.clamp(
        Math.atan2(avgPort - avgStbd, halfBeam * 2) * 0.72 + step.rawTurnRollRad + listAngle,
        -0.30,
        0.30
      );

      item.heaveVel += ((targetHeave - item.heave) * 12 - item.heaveVel * 4.8) * dt;
      item.heave += item.heaveVel * dt;
      item.pitchVel += ((targetPitch - item.pitch) * 10 - item.pitchVel * 4.4) * dt;
      item.pitch += item.pitchVel * dt;
      item.rollVel += ((targetRoll - item.roll) * 8.5 - item.rollVel * 4.0) * dt;
      item.roll += item.rollVel * dt;

      if (group) {
        group.position.set(b.x, item.heave, b.z);
        group.rotation.order = 'YXZ';
        group.rotation.set(item.pitch, b.heading, item.roll);
      }

      // Buih jejak buritan
      item.wakeAccum += dt;
      if (item.wakeAccum >= 0.24 && Math.abs(b.speed) > 0.6 && !isSinking) {
        item.wakeAccum = 0;
        const slot = i * PATCHES_PER_SHIP + item.wakeCursor;
        item.wakeCursor = (item.wakeCursor + 1) % PATCHES_PER_SHIP;
        const wp = wakePatches[slot];
        wp.x = b.x - fwdX * (cfg.targetLength * 0.48);
        wp.z = b.z - fwdZ * (cfg.targetLength * 0.48);
        wp.heading = b.heading;
        wp.life = 5.0;
        wp.maxLife = 5.0;
        wp.w = Math.max(2.6, cfg.halfBeam * 1.12);
        wp.l = Math.max(4.4, cfg.targetLength * 0.16);
      }
    }

    // 2. RESOLVER KOLISI N×N SELURUH KAPAL (Pemain, AI-USS, 6 Armada) + 5 Dermaga!
    if (shipPhysicsBridge.spawnGraceTimer > 0) {
      shipPhysicsBridge.spawnGraceTimer = Math.max(0, shipPhysicsBridge.spawnGraceTimer - dt);
    } else {
      const allBodies = [shipPhysicsBridge.player, shipPhysicsBridge.ai, ...shipPhysicsBridge.fleet];
      const events = resolveAllWorldCollisions(allBodies, dt, INDONESIAN_PORTS);

      for (const ev of events) {
        if (ev.severe || ev.approachSpeed > 0.6) {
          shipPhysicsBridge.lastContactX = ev.contactX;
          shipPhysicsBridge.lastContactZ = ev.contactZ;
          shipPhysicsBridge.lastContactTimer = 0.45;
          shipPhysicsBridge.lastContactSeverity = ev.severe ? 1 : 0.45;
          shipPhysicsBridge.lastContactVesselA = ev.bodyA.name;
          shipPhysicsBridge.lastContactVesselB = ev.bodyB?.name ?? ev.port?.name ?? '';
        }

        // Siaran darurat SOLAS MAYDAY otomatis jika ada kapal BARU tenggelam!
        for (const sinkId of ev.newlySinkingIds) {
          if (shipPhysicsBridge.maydayFiredIds.has(sinkId)) continue;
          shipPhysicsBridge.maydayFiredIds.add(sinkId);
          const victim = allBodies.find((body) => body.id === sinkId);
          if (!victim) continue;
          const coords = worldToMaritimeCoords(victim.x, victim.z);
          const displayText =
            `MAYDAY MAYDAY MAYDAY! Di sini ${victim.name} (IMO ${victim.imoNumber}). ` +
            `Lambung rusak berat dan kapal mulai tenggelam di posisi ${coords.latLabel}, ${coords.lonLabel}, ` +
            `sekitar ${coords.nearestPortKm} km dari ${coords.nearestPortName}. Semua kapal di dekat sini mohon segera datang menolong! Ganti.`;
          const speechText =
            `Maydei, Maydei, Maydei! Di sini ${victim.name}, I M O ${victim.imoNumber}. ` +
            `Kapal kami mulai tenggelam di koordinat ${coords.speechLabel}, ` +
            `sekitar ${coords.nearestPortKm.replace('.', ' koma ')} kilometer dari ${coords.nearestPortName}. ` +
            `Seluruh kapal di sekitar harap segera menuju lokasi untuk penyelamatan!`;

          gs.setMaydayAlert({
            id: Date.now(),
            vesselId: victim.id,
            vesselName: victim.name,
            imoNumber: victim.imoNumber,
            latLabel: coords.latLabel,
            lonLabel: coords.lonLabel,
            nearestPortName: coords.nearestPortName,
            nearestPortKm: coords.nearestPortKm,
            posX: victim.x,
            posZ: victim.z,
            displayText,
            speechText,
            active: true,
          });
          gs.appendRadioChatter({
            id: Date.now() + 1,
            fromId: victim.id,
            fromName: victim.name,
            fromImo: victim.imoNumber,
            toName: 'SEMUA STASIUN (SOLAS)',
            channel: 'CH 16',
            text: displayText,
            time: nowTimeStr(),
            kind: 'mayday',
          });
          gs.setIncomingCall({
            id: Date.now() + 2,
            vesselId: victim.id === 'player' ? 'km-baruna' : victim.id,
            reason: 'mayday',
            text: displayText,
            urgent: true,
          });
        }
      }
    }

    // 3. Komunikasi hidup antar kapal AI & kapal ke pelabuhan (CH 16 monitoring feed)
    if (gs.screen === 'playing') {
      chatterTimerRef.current -= dt;
      if (chatterTimerRef.current <= 0) {
        chatterTimerRef.current = 26 + Math.random() * 14;
        const idx = chatterIndexRef.current % 6;
        chatterIndexRef.current++;
        const shipA = TRAFFIC_CONTAINER_FLEET[idx % TRAFFIC_CONTAINER_FLEET.length];
        const shipB = TRAFFIC_CONTAINER_FLEET[(idx + 2) % TRAFFIC_CONTAINER_FLEET.length];
        const port = INDONESIAN_PORTS[idx % INDONESIAN_PORTS.length];
        const entry: RadioChatterEntry =
          idx % 2 === 0
            ? {
                id: Date.now(),
                fromId: shipA.id,
                fromName: shipA.name,
                fromImo: shipA.imoNumber,
                toName: port.name,
                channel: port.workingChannel,
                text: `${port.name}, di sini ${shipA.name} IMO ${shipA.imoNumber}. Mohon laporan antrean sandar dermaga nomor ${port.berthNumber}. Ganti.`,
                time: nowTimeStr(),
                kind: 'port',
                voiceStyle: shipA.voiceStyle,
              }
            : {
                id: Date.now(),
                fromId: shipA.id,
                fromName: shipA.name,
                fromImo: shipA.imoNumber,
                toName: shipB.name,
                channel: shipB.workingChannel,
                text: `${shipB.name} IMO ${shipB.imoNumber}, kami menjaga alur aman sesuai aturan SOLAS. Silakan lanjutkan papasan sisi kiri. Ganti.`,
                time: nowTimeStr(),
                kind: 'chatter',
                voiceStyle: shipA.voiceStyle,
              };
        gs.appendRadioChatter(entry);
      }
    }

    // 4. Perbarui instanced wake semua 6 kapal
    const wakeMesh = wakeMeshRef.current;
    if (wakeMesh) {
      const alphaAttr = wakeGeo.getAttribute('aAlpha') as THREE.InstancedBufferAttribute;
      for (let k = 0; k < TOTAL_WAKE_PATCHES; k++) {
        const wp = wakePatches[k];
        if (wp.life <= 0) {
          wakeAlphas[k] = 0;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          wakeMesh.setMatrixAt(k, dummy.matrix);
          continue;
        }
        wp.life -= dt;
        const age = 1 - Math.max(0, wp.life) / wp.maxLife;
        const wy = sampleOceanHeight(wp.x, wp.z, t) + 0.08;
        dummy.position.set(wp.x, wy, wp.z);
        dummy.rotation.set(0, wp.heading, 0);
        dummy.scale.set(wp.w * (1 + age * 1.35), 1, wp.l * (1 + age * 1.15));
        dummy.updateMatrix();
        wakeMesh.setMatrixAt(k, dummy.matrix);
        wakeAlphas[k] = 0.28 * Math.sin(Math.min(1, age * 4) * Math.PI * 0.5) * Math.pow(1 - age, 1.3);
      }
      wakeMesh.instanceMatrix.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }

    // 5. Publish telemetri armada ke Radar (~6 Hz)
    hudTimerRef.current += dt;
    if (hudTimerRef.current >= 0.16) {
      hudTimerRef.current = 0;
      const telemetry: TrafficShipTelemetry[] = items.map((item, idx) => {
        const dx = item.body.x - px;
        const dz = item.body.z - pz;
        const distanceMeters = Math.hypot(dx, dz) * GAME_CONFIG.worldMetersPerUnit;
        const bearingDeg = ((-THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) % 360) + 360) % 360;
        const headingDeg = ((-THREE.MathUtils.radToDeg(item.body.heading) % 360) + 360) % 360;
        const fb = shipPhysicsBridge.fleet[idx];
        return {
          id: item.cfg.id,
          name: item.cfg.name,
          htNumber: item.cfg.htNumber,
          imoNumber: item.cfg.imoNumber,
          modelType: item.cfg.vesselTypeLabel,
          posX: item.body.x,
          posZ: item.body.z,
          headingDeg,
          speedKnots: Math.hypot(item.body.speed, item.body.swaySpeed) * SHIP_CONFIG.speedToKnots,
          distanceMeters,
          bearingDeg,
          color: item.cfg.radarColor,
          avoiding: item.avoiding,
          hullDamagePct: fb?.damagePct ?? 0,
          sinking: Boolean(fb?.sinking),
          rescuing: item.rescuing,
        };
      });
      setAiFleet(telemetry);
    }
  });

  return (
    <>
      {TRAFFIC_CONTAINER_FLEET.map((cfg, idx) => (
        <TrafficVesselMesh
          key={cfg.id}
          cfg={cfg}
          setRef={(el) => {
            shipRefs.current[idx] = el;
          }}
        />
      ))}
      <instancedMesh
        ref={wakeMeshRef}
        args={[wakeGeo, wakeMat, TOTAL_WAKE_PATCHES]}
        frustumCulled={false}
        renderOrder={1}
      />
    </>
  );
}
