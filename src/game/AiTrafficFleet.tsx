import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { sampleOceanHeight, sampleSeaDepth } from '../config/oceanConfig';
import { SHIP_CONFIG } from '../config/shipConfig';
import { useGameStore } from '../store/useGameStore';
import type { TrafficShipTelemetry } from '../types/game';
import { shipPhysicsBridge } from './shipPhysicsBridge';
import { computeEnvironmentAtTime, createBaseShipParams, stepShipPhysics } from './shipPhysicsCore';
import type { ShipMotionState } from './shipPhysicsCore';
import { TRAFFIC_CONTAINER_FLEET } from './trafficFleet';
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
  wakeAccum: number;
  wakeCursor: number;
}

const PATCHES_PER_SHIP = 22;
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
  const r = cfg.orbitRadius * (0.62 + Math.random() * 0.55);
  return {
    x: centerX + Math.cos(angle) * r,
    z: centerZ + Math.sin(angle) * r,
  };
}

/**
 * Armada 5 kapal kontainer AI tambahan yang berbagi model `container_ship.glb` (clone ringan,
 * tanpa download ulang!), menggunakan fisika `stepShipPhysics` + bow/stern thruster +
 * daya apung 4-titik di atas ombak Gerstner + penghindaran tabrakan antar kapal.
 */
export function AiTrafficFleet({ playerShipRef }: AiTrafficFleetProps) {
  const { scene } = useGLTF(SHIP_CONFIG.modelPath);
  const setAiFleet = useGameStore((s) => s.setAiFleet);
  const resetCount = useGameStore((s) => s.resetCount);

  const shipRefs = useRef<Array<THREE.Group | null>>([]);
  const wakeMeshRef = useRef<THREE.InstancedMesh>(null);
  const hudTimerRef = useRef(0);

  // Hitung normalisasi dasar satu kali dari model sumber
  const baseNorm = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const horizontalMax = Math.max(size.x, size.z, 0.001);
    const autoYaw = size.x > size.z ? Math.PI / 2 : 0;
    return {
      horizontalMax,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
      autoYaw,
    };
  }, [scene]);

  // Clone hierarchy ringan (berbagi BufferGeometry & Material GPU!)
  const clonedScenes = useMemo(() => {
    return TRAFFIC_CONTAINER_FLEET.map((cfg) => {
      const clone = scene.clone(true);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.castShadow = false;
          m.receiveShadow = true;
        }
      });
      return {
        cfg,
        object: clone,
        scale: cfg.targetLength / baseNorm.horizontalMax,
      };
    });
  }, [scene, baseNorm]);

  const fleetRef = useRef<FleetRuntime[]>(
    TRAFFIC_CONTAINER_FLEET.map((cfg, idx) => {
      const wp = pickNewWaypoint(cfg, 0, 0, idx);
      return {
        cfg,
        body: {
          x: cfg.spawnOffsetX,
          z: cfg.spawnOffsetZ,
          heading: cfg.initialHeadingRad,
          speed: cfg.cruiseThrottle * 7.5,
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
        wakeAccum: 0,
        wakeCursor: 0,
      };
    })
  );

  // Reset posisi saat pemain menekan tombol Reset
  useEffect(() => {
    if (resetCount === 0) return;
    const p = shipPhysicsBridge.player;
    fleetRef.current.forEach((item, idx) => {
      item.body.x = p.x + item.cfg.spawnOffsetX;
      item.body.z = p.z + item.cfg.spawnOffsetZ;
      item.body.heading = item.cfg.initialHeadingRad;
      item.body.speed = item.cfg.cruiseThrottle * 7.5;
      item.body.swaySpeed = 0;
      item.body.yawRate = 0;
      item.body.actualThrottle = item.cfg.cruiseThrottle;
      item.body.bowActualThrust = 0;
      item.body.sternActualThrust = 0;
      item.avoiding = false;
      const wp = pickNewWaypoint(item.cfg, p.x, p.z, idx);
      item.waypointX = wp.x;
      item.waypointZ = wp.z;
    });
  }, [resetCount]);

  // Wake instanced mesh bersama seluruh 5 kapal kontainer AI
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
    const player = playerShipRef.current;
    const px = player ? player.position.x : shipPhysicsBridge.player.x;
    const pz = player ? player.position.z : shipPhysicsBridge.player.z;
    const aiBody = shipPhysicsBridge.ai;
    const items = fleetRef.current;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const cfg = item.cfg;
      const b = item.body;
      const group = shipRefs.current[i];

      // Pilih waypoint baru bila sudah dekat atau terlalu jauh dari pemain
      const distPlayer = Math.hypot(b.x - px, b.z - pz);
      const distWp = Math.hypot(item.waypointX - b.x, item.waypointZ - b.z);
      if (distWp < 38 || distPlayer > cfg.orbitRadius * 1.95) {
        const nextWp = pickNewWaypoint(cfg, px, pz, i);
        item.waypointX = nextWp.x;
        item.waypointZ = nextWp.z;
      }

      // Hitung vektor kemudi menuju waypoint + vektor hindar rintangan (pemain, AI-USS, & sesama kontainer)
      let desiredX = (item.waypointX - b.x) / Math.max(1, distWp);
      let desiredZ = (item.waypointZ - b.z) / Math.max(1, distWp);
      let avoid = false;
      let throttleTarget = cfg.cruiseThrottle;
      let bowThrust = 0;
      let sternThrust = 0;

      const addRepulsion = (ox: number, oz: number, safeDist: number, strength: number) => {
        const dx = b.x - ox;
        const dz = b.z - oz;
        const d = Math.hypot(dx, dz);
        if (d < safeDist && d > 0.01) {
          const factor = (1 - d / safeDist) * strength;
          desiredX += (dx / d) * factor;
          desiredZ += (dz / d) * factor;
          if (d < safeDist * 0.72) {
            avoid = true;
            throttleTarget = Math.min(throttleTarget, 0.24);
          }
        }
      };

      addRepulsion(px, pz, 118, 3.4);
      addRepulsion(aiBody.x, aiBody.z, 128, 3.2);
      for (let j = 0; j < items.length; j++) {
        if (j === i) continue;
        addRepulsion(items[j].body.x, items[j].body.z, 108, 2.8);
      }

      const desiredHeading = Math.atan2(desiredX, desiredZ);
      const err = normalizeAngleDiff(desiredHeading, b.heading);
      const wheelTarget = THREE.MathUtils.clamp(-err / 0.65, -1, 1);

      // Gunakan bow/stern thruster otomatis saat belok tajam atau menghindari tabrakan
      if (avoid || Math.abs(err) > 0.55) {
        const turnSign = err >= 0 ? -1 : 1; // thruster + mendorong haluan ke kiri/kanan sesuai torsi
        bowThrust = turnSign * Math.min(0.85, Math.abs(err) * 0.85);
        sternThrust = -turnSign * Math.min(0.65, Math.abs(err) * 0.65);
      }

      item.avoiding = avoid;

      // Jalankan mesin fisika kapal yang SAMA dengan pemain & AI-USS!
      const params = createBaseShipParams(cfg.massTonnes, {
        maxForwardSpeed: 13.8,
        maxReverseSpeed: 4.5,
        thrusterLateralAccel: 1.22,
        thrusterYawTorque: 1.5,
      });

      const step = stepShipPhysics(
        b,
        {
          throttleTarget,
          wheelTarget,
          bowThrustTarget: bowThrust,
          sternThrustTarget: sternThrust,
          sinkPowerFactor: 1,
          allowCurrentRudderHang: false,
        },
        params,
        env,
        dt,
        t,
        sampleSeaDepth(b.x, b.z)
      );

      // Sinkronkan ke jembatan fisika bersama (agar shader laut memunculkan gelombang haluan tiap kapal!)
      const bridgeBody = shipPhysicsBridge.fleet[i];
      if (bridgeBody) {
        bridgeBody.x = b.x;
        bridgeBody.z = b.z;
        bridgeBody.vx = step.vx;
        bridgeBody.vz = step.vz;
        bridgeBody.heading = b.heading;
        bridgeBody.yawRate = b.yawRate;
        bridgeBody.speed = b.speed;
        bridgeBody.swaySpeed = b.swaySpeed;
        bridgeBody.bowActualThrust = b.bowActualThrust;
        bridgeBody.sternActualThrust = b.sternActualThrust;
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

      const targetHeave = SHIP_CONFIG.waterlineOffset + avgH * 0.85;
      const targetPitch = THREE.MathUtils.clamp(Math.atan2(avgStn - avgBow, halfLen * 2) * 0.85, -0.11, 0.11);
      const targetRoll = THREE.MathUtils.clamp(
        Math.atan2(avgPort - avgStbd, halfBeam * 2) * 0.72 + step.rawTurnRollRad,
        -0.14,
        0.14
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

      // Tambah buih jejak buritan
      item.wakeAccum += dt;
      if (item.wakeAccum >= 0.24 && Math.abs(b.speed) > 0.6) {
        item.wakeAccum = 0;
        const slot = i * PATCHES_PER_SHIP + item.wakeCursor;
        item.wakeCursor = (item.wakeCursor + 1) % PATCHES_PER_SHIP;
        const wp = wakePatches[slot];
        wp.x = b.x - fwdX * (cfg.targetLength * 0.48);
        wp.z = b.z - fwdZ * (cfg.targetLength * 0.48);
        wp.heading = b.heading;
        wp.life = 5.2;
        wp.maxLife = 5.2;
        wp.w = 4.6;
        wp.l = 7.2;
      }
    }

    // Perbarui instanced wake semua 5 kapal kontainer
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

    // Publish telemetri armada ke radar (~6 Hz agar ringan!)
    hudTimerRef.current += dt;
    if (hudTimerRef.current >= 0.16) {
      hudTimerRef.current = 0;
      const telemetry: TrafficShipTelemetry[] = items.map((item) => {
        const dx = item.body.x - px;
        const dz = item.body.z - pz;
        const distanceMeters = Math.hypot(dx, dz) * GAME_CONFIG.worldMetersPerUnit;
        const bearingDeg = ((-THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) % 360) + 360) % 360;
        const headingDeg = ((-THREE.MathUtils.radToDeg(item.body.heading) % 360) + 360) % 360;
        return {
          id: item.cfg.id,
          name: item.cfg.name,
          htNumber: item.cfg.htNumber,
          posX: item.body.x,
          posZ: item.body.z,
          headingDeg,
          speedKnots: Math.hypot(item.body.speed, item.body.swaySpeed) * SHIP_CONFIG.speedToKnots,
          distanceMeters,
          bearingDeg,
          color: item.cfg.radarColor,
          avoiding: item.avoiding,
        };
      });
      setAiFleet(telemetry);
    }
  });

  return (
    <>
      {clonedScenes.map(({ cfg, object, scale }, idx) => (
        <group
          key={cfg.id}
          name={`traffic-ship-${cfg.id}`}
          ref={(el) => {
            shipRefs.current[idx] = el;
          }}
          position={[cfg.spawnOffsetX, SHIP_CONFIG.waterlineOffset, cfg.spawnOffsetZ]}
        >
          <group rotation={[0, baseNorm.autoYaw + SHIP_CONFIG.headingOffsetRad, 0]}>
            <group scale={scale}>
              <group position={baseNorm.offset}>
                <primitive object={object} />
              </group>
            </group>
          </group>
        </group>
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
