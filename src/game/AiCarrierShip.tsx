import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { sampleOceanHeight, sampleSeaDepth } from '../config/oceanConfig';
import { AI_SHIP_CONFIG } from '../config/shipConfig';
import { useGameStore } from '../store/useGameStore';
import { computeAiHelmCommand } from './aiHelmController';
import { evaluateCollisionWarning, pickCollisionMessage } from './collisionWarning';
import { resetShipBridgeBody, shipPhysicsBridge } from './shipPhysicsBridge';
import type { HullDamageMark } from './shipPhysicsBridge';
import {
  computeEnvironmentAtTime,
  createBaseShipParams,
  stepShipPhysics,
  wrapAngleRad,
} from './shipPhysicsCore';

interface AiCarrierShipProps {
  playerShipRef: React.RefObject<THREE.Group>;
}

const MAX_WAKE_PATCHES = 130;
const MAX_THRUSTER_JETS = 120;

const WAKE_VS = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const WAKE_FS = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.005) discard;
    float a = texture2D(uMap, vUv).a * vAlpha;
    if (a <= 0.01) discard;
    gl_FragColor = vec4(0.92, 0.97, 1.0, a);
  }
`;

function createFoamTex(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.5, 'rgba(225,244,255,0.48)');
    g.addColorStop(1, 'rgba(210,238,250,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function pickInitialSpawn(px = 0, pz = 0) {
  const angle = (0.42 + Math.random() * 1.2) * (Math.random() > 0.5 ? 1 : -1);
  const dist =
    AI_SHIP_CONFIG.spawnMinDist +
    Math.random() * (AI_SHIP_CONFIG.spawnMaxDist - AI_SHIP_CONFIG.spawnMinDist);
  const x = px + Math.sin(angle) * dist;
  const z = pz + Math.cos(angle) * dist;
  const heading = wrapAngleRad(angle + Math.PI * 0.55);
  return { x, z, heading };
}

const AI_PHYSICS_PARAMS = createBaseShipParams(AI_SHIP_CONFIG.massTonnes, {
  maxForwardSpeed: AI_SHIP_CONFIG.maxForwardSpeed,
  maxReverseSpeed: AI_SHIP_CONFIG.maxReverseSpeed,
  thrusterSpoolRate: AI_SHIP_CONFIG.thrusterSpoolRate,
  thrusterLateralAccel: AI_SHIP_CONFIG.thrusterLateralAccel,
  thrusterYawTorque: AI_SHIP_CONFIG.thrusterYawTorque,
  solasRudderRate: 0.16,
});

/**
 * Kapal induk otonom AI (`AI-USS` / USS Enterprise CVN-65, HT #2406):
 * - Memakai mesin fisika maritim `stepShipPhysics` yang SAMA persis dengan pemain
 *   (inersia, arus laut, angin samping, perairan dangkal, kemudi SOLAS, dan Bow/Stern Thruster).
 * - Saat mendekat untuk membantu (`assist` / `escort`), aktifkan Bow & Stern Thruster
 *   dan TIDAK membunyikan klakson (horn).
 * - Mendeteksi potensi tabrakan berbasis CPA/TCPA:
 *   - Minta maaf lewat Radio HT jika AI yang akan menabrak.
 *   - Marah/memperingatkan tegas lewat Radio HT jika pemain yang akan menabrak AI.
 */
export function AiCarrierShip({ playerShipRef }: AiCarrierShipProps) {
  const aiRef = useRef<THREE.Group>(null);
  const wakeMeshRef = useRef<THREE.InstancedMesh>(null);
  const jetMeshRef = useRef<THREE.InstancedMesh>(null);
  const { scene } = useGLTF(AI_SHIP_CONFIG.modelPath);
  const setAiShip = useGameStore((s) => s.setAiShip);
  const resetCount = useGameStore((s) => s.resetCount);
  const [damageMarks, setDamageMarks] = useState<HullDamageMark[]>([]);

  const initialSpawn = useMemo(() => pickInitialSpawn(), []);
  const aiStateRef = useRef({
    x: initialSpawn.x,
    z: initialSpawn.z,
    heading: initialSpawn.heading,
    speed: AI_SHIP_CONFIG.cruiseSpeed * 0.85,
    swaySpeed: 0,
    yawRate: 0,
    actualThrottle: AI_SHIP_CONFIG.cruiseThrottle * 0.85,
    rudderNormalized: 0,
    bowActualThrust: 0,
    sternActualThrust: 0,
    waypointX: initialSpawn.x + Math.sin(initialSpawn.heading) * 180,
    waypointZ: initialSpawn.z + Math.cos(initialSpawn.heading) * 180,
    waypointTimer: 22,
    avoiding: false,
    avoidTurnSign: 1,
    hudTimer: 0,
    heave: AI_SHIP_CONFIG.waterlineOffset,
    heaveVel: 0,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    wakeCursor: 0,
    wakeAccum: 0,
    jetCursor: 0,
    jetAccum: 0,
    lastMarkCount: 0,
    hornTimer: 0,
    hornOn: false,
    randomCallTimer: 52 + Math.random() * 44,
    collisionRadioCooldown: 0,
    collisionMsgSeed: 0,
    stopCheckCooldown: 0,
    playerWasFast: false,
    closeGapOffset: 24.5, // ~15-20m celah aman antar lambung (halfBeam p 4.1 + ai 8.2 + celah)
    assisting: false,
    usingThrusters: false,
  });

  useLayoutEffect(() => {
    const a = aiStateRef.current;
    shipPhysicsBridge.ai.x = a.x;
    shipPhysicsBridge.ai.z = a.z;
    shipPhysicsBridge.ai.heading = a.heading;
    shipPhysicsBridge.ai.vx = Math.sin(a.heading) * a.speed;
    shipPhysicsBridge.ai.vz = Math.cos(a.heading) * a.speed;
    shipPhysicsBridge.ai.speed = a.speed;
    shipPhysicsBridge.ai.swaySpeed = 0;
    shipPhysicsBridge.ai.bowActualThrust = 0;
    shipPhysicsBridge.ai.sternActualThrust = 0;
    shipPhysicsBridge.spawnGraceTimer = 2.2;
    shipPhysicsBridge.aiHornActive = false;
    shipPhysicsBridge.aiAssisting = false;
  }, []);

  useEffect(() => {
    if (resetCount === 0) return;
    const px = shipPhysicsBridge.player.x;
    const pz = shipPhysicsBridge.player.z;
    const sp = pickInitialSpawn(px, pz);
    const a = aiStateRef.current;
    a.x = sp.x;
    a.z = sp.z;
    a.heading = sp.heading;
    a.speed = AI_SHIP_CONFIG.cruiseSpeed * 0.85;
    a.swaySpeed = 0;
    a.yawRate = 0;
    a.actualThrottle = AI_SHIP_CONFIG.cruiseThrottle * 0.85;
    a.rudderNormalized = 0;
    a.bowActualThrust = 0;
    a.sternActualThrust = 0;
    a.waypointX = sp.x + Math.sin(sp.heading) * 180;
    a.waypointZ = sp.z + Math.cos(sp.heading) * 180;
    a.waypointTimer = 22;
    a.avoiding = false;
    a.assisting = false;
    a.usingThrusters = false;
    a.heave = AI_SHIP_CONFIG.waterlineOffset;
    a.heaveVel = 0;
    a.pitch = 0;
    a.pitchVel = 0;
    a.roll = 0;
    a.rollVel = 0;
    a.lastMarkCount = 0;
    a.hornTimer = 0;
    a.hornOn = false;
    a.collisionRadioCooldown = 0;
    shipPhysicsBridge.ai.x = sp.x;
    shipPhysicsBridge.ai.z = sp.z;
    shipPhysicsBridge.ai.heading = sp.heading;
    shipPhysicsBridge.ai.vx = Math.sin(sp.heading) * a.speed;
    shipPhysicsBridge.ai.vz = Math.cos(sp.heading) * a.speed;
    shipPhysicsBridge.ai.speed = a.speed;
    resetShipBridgeBody(shipPhysicsBridge.ai);
    setDamageMarks([]);
  }, [resetCount]);

  const normalization = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const horizontalMax = Math.max(size.x, size.z, 0.001);
    const scale = AI_SHIP_CONFIG.targetLength / horizontalMax;
    return {
      scale,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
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
  }, [scene]);

  const foamTex = useMemo(() => createFoamTex(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const wakeAlphas = useMemo(() => new Float32Array(MAX_WAKE_PATCHES), []);
  const jetAlphas = useMemo(() => new Float32Array(MAX_THRUSTER_JETS), []);

  const wakeGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(wakeAlphas, 1));
    return g;
  }, [wakeAlphas]);

  const jetGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(jetAlphas, 1));
    return g;
  }, [jetAlphas]);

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

  const wakePatches = useMemo(
    () =>
      Array.from({ length: MAX_WAKE_PATCHES }, () => ({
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

  const jetPatches = useMemo(
    () =>
      Array.from({ length: MAX_THRUSTER_JETS }, () => ({
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
      })),
    []
  );

  useEffect(() => {
    return () => {
      wakeGeo.dispose();
      jetGeo.dispose();
      wakeMat.dispose();
      foamTex.dispose();
    };
  }, [wakeGeo, jetGeo, wakeMat, foamTex]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ship = aiRef.current;
    if (!ship) return;
    const a = aiStateRef.current;
    const b = shipPhysicsBridge.ai;
    const playerBody = shipPhysicsBridge.player;
    const t = state.clock.getElapsedTime();
    const player = playerShipRef.current;
    const px = player ? player.position.x : playerBody.x;
    const pz = player ? player.position.z : playerBody.z;

    // 1. Sinkronisasi impuls benturan dari resolver tabrakan
    if (b.scraping) {
      a.x = b.x;
      a.z = b.z;
    }
    if (Math.abs(b.impulseX) > 0.001 || Math.abs(b.impulseZ) > 0.001) {
      const fwd0x = Math.sin(a.heading);
      const fwd0z = Math.cos(a.heading);
      const port0x = Math.cos(a.heading);
      const port0z = -Math.sin(a.heading);
      a.speed += b.impulseX * fwd0x + b.impulseZ * fwd0z;
      a.swaySpeed += b.impulseX * port0x + b.impulseZ * port0z;
      b.impulseX = 0;
      b.impulseZ = 0;
    }
    if (Math.abs(b.impulseYaw) > 0.0001) {
      a.yawRate += b.impulseYaw;
      b.impulseYaw = 0;
    }
    if (b.marks.length !== a.lastMarkCount) {
      a.lastMarkCount = b.marks.length;
      setDamageMarks([...b.marks]);
    }
    const sinkPowerFactor = b.sinking ? Math.max(0.12, 1 - b.sinkDepth / 5.5) : 1;
    if (b.sinking) {
      b.sinkDepth = Math.min(7.5, b.sinkDepth + dt * 0.36);
    }

    // 2. Evaluasi order Radio HT & status bantuan (merapat jika diminta / pemain berhenti mendadak)
    const gs = useGameStore.getState();
    const aiOrder = gs.aiOrder;
    const distToWp = Math.hypot(a.waypointX - a.x, a.waypointZ - a.z);
    const distToPlayer = Math.hypot(px - a.x, pz - a.z);
    const playerKnots = Math.abs(playerBody.speed) * 1.35;
    const isEscorting =
      aiOrder === 'escort_port' || aiOrder === 'escort_starboard' || aiOrder === 'escort_ahead';

    if (playerKnots >= 4.2) a.playerWasFast = true;
    a.stopCheckCooldown = Math.max(0, a.stopCheckCooldown - dt);
    const playerSuddenStop = isEscorting && a.playerWasFast && playerKnots < 1.8;

    if (playerSuddenStop && a.stopCheckCooldown <= 0) {
      a.playerWasFast = false;
      a.stopCheckCooldown = 36;
      a.closeGapOffset = 22.5 + Math.random() * 4.5; // celah aman lambung-ke-lambung ~15-20m
      gs.setAiCloseEscort(true);
      if (!gs.incomingCall) {
        gs.setIncomingCall({
          id: Date.now(),
          vesselId: 'ai-uss',
          reason: 'sudden_stop',
          text: 'Container Voyage, di sini AI-USS nomor dua empat nol enam. Kami melihat Anda berhenti mendadak, kami merapat memakai thruster untuk memantau. Apakah semua aman? Ganti.',
        });
      }
    } else if (playerKnots >= 3.2 && gs.aiCloseEscort) {
      gs.setAiCloseEscort(false);
    }

    // Prioritas SOLAS: jika ada kapal lain tenggelam (Mayday), AI-USS wajib meluncur menolong!
    const activeMayday = gs.maydayAlert;
    const isRescuingMayday = Boolean(activeMayday && activeMayday.active && activeMayday.vesselId !== 'ai-uss');
    // Perbarui waypoint patroli / keep_clear / rescue (AI-USS tidak pernah bersandar di dermaga)
    if (isRescuingMayday && activeMayday) {
      a.waypointX = activeMayday.posX + 55;
      a.waypointZ = activeMayday.posZ + 35;
    } else if (aiOrder === 'keep_clear') {
      const awayX = a.x - px;
      const awayZ = a.z - pz;
      const awayLen = Math.max(1, Math.hypot(awayX, awayZ));
      a.waypointX = px + (awayX / awayLen) * 245;
      a.waypointZ = pz + (awayZ / awayLen) * 245;
    } else if (!isEscorting) {
      a.waypointTimer -= dt;
      if (distToWp < 48 || a.waypointTimer <= 0 || distToPlayer > AI_SHIP_CONFIG.patrolRadius * 1.2) {
        const wpAngle = Math.random() * Math.PI * 2;
        const wpDist =
          AI_SHIP_CONFIG.avoidanceRadius * 1.25 +
          Math.random() * (AI_SHIP_CONFIG.patrolRadius - AI_SHIP_CONFIG.avoidanceRadius);
        a.waypointX = px + Math.sin(wpAngle) * wpDist;
        a.waypointZ = pz + Math.cos(wpAngle) * wpDist;
        a.waypointTimer = 20 + Math.random() * 14;
      }
    }

    // 3. Hitung perintah Autopilot nyata (Throttle + Kemudi + Bow/Stern Thruster!)
    const effectiveOrder = aiOrder === 'rescue' || isRescuingMayday ? 'patrol' : aiOrder;
    const helm = computeAiHelmCommand({
      order: effectiveOrder,
      aiX: a.x,
      aiZ: a.z,
      aiHeading: a.heading,
      aiSpeed: a.speed,
      aiSwaySpeed: a.swaySpeed,
      aiYawRate: a.yawRate,
      playerX: px,
      playerZ: pz,
      playerHeading: playerBody.heading,
      playerSpeed: playerBody.speed,
      waypointX: a.waypointX,
      waypointZ: a.waypointZ,
      avoiding: a.avoiding,
      avoidTurnSign: a.avoidTurnSign,
      isAssisting: gs.aiCloseEscort,
      sinking: b.sinking,
      avoidanceRadius: AI_SHIP_CONFIG.avoidanceRadius,
      cruiseThrottle: AI_SHIP_CONFIG.cruiseThrottle,
      assistSideGap: a.closeGapOffset,
    });
    a.avoiding = helm.avoiding;
    a.avoidTurnSign = helm.avoidTurnSign;
    a.assisting = helm.isAssisting;
    a.usingThrusters = helm.usingThrusters;
    shipPhysicsBridge.aiAssisting = helm.suppressHorn;

    // 4. Jalankan MESIN FISIKA TERPADU yang SAMA persis dengan pemain!
    const envNow = computeEnvironmentAtTime(t);
    const motion = {
      x: a.x,
      z: a.z,
      heading: a.heading,
      speed: a.speed,
      swaySpeed: a.swaySpeed,
      yawRate: a.yawRate,
      actualThrottle: a.actualThrottle,
      rudderNormalized: a.rudderNormalized,
      bowActualThrust: a.bowActualThrust,
      sternActualThrust: a.sternActualThrust,
    };
    const step = stepShipPhysics(
      motion,
      {
        throttleTarget: helm.throttleTarget,
        wheelTarget: helm.wheelTarget,
        bowThrustTarget: helm.bowThrustTarget,
        sternThrustTarget: helm.sternThrustTarget,
        sinkPowerFactor,
        allowCurrentRudderHang: false,
      },
      AI_PHYSICS_PARAMS,
      envNow,
      dt,
      t,
      sampleSeaDepth(a.x, a.z)
    );

    a.x = motion.x;
    a.z = motion.z;
    a.heading = motion.heading;
    a.speed = motion.speed;
    a.swaySpeed = motion.swaySpeed;
    a.yawRate = motion.yawRate;
    a.actualThrottle = motion.actualThrottle;
    a.rudderNormalized = motion.rudderNormalized;
    a.bowActualThrust = motion.bowActualThrust;
    a.sternActualThrust = motion.sternActualThrust;

    const { vx, vz, fwdX, fwdZ, portX, portZ } = step;

    // Publikasikan state AI ke physics bridge
    b.x = a.x;
    b.z = a.z;
    b.vx = vx;
    b.vz = vz;
    b.heading = a.heading;
    b.yawRate = a.yawRate;
    b.speed = a.speed;
    b.swaySpeed = a.swaySpeed;
    b.bowActualThrust = a.bowActualThrust;
    b.sternActualThrust = a.sternActualThrust;

    // 5. Deteksi peringatan tabrakan CPA/TCPA => Minta maaf vs Marah lewat Radio HT!
    a.collisionRadioCooldown = Math.max(0, a.collisionRadioCooldown - dt);
    if (gs.screen === 'playing' && !b.sinking && shipPhysicsBridge.spawnGraceTimer <= 0) {
      const col = evaluateCollisionWarning(
        {
          x: px,
          z: pz,
          vx: playerBody.vx,
          vz: playerBody.vz,
          halfLen: playerBody.halfLen,
          halfBeam: playerBody.halfBeam,
        },
        {
          x: a.x,
          z: a.z,
          vx,
          vz,
          halfLen: b.halfLen,
          halfBeam: b.halfBeam,
        },
        { isAssisting: helm.suppressHorn || isEscorting || gs.aiCloseEscort }
      );

      if (helm.suppressHorn || isEscorting || gs.aiCloseEscort) {
        if (gs.incomingCall?.vesselId === 'ai-uss' && gs.incomingCall.reason === 'collision_apology') {
          gs.setIncomingCall(null);
        }
      }
      if (col.risk && col.fault !== 'none' && a.collisionRadioCooldown <= 0) {
        a.collisionRadioCooldown = 24;
        const msg = pickCollisionMessage(col.fault, a.collisionMsgSeed++);
        gs.setIncomingCall({
          id: Date.now(),
          vesselId: 'ai-uss',
          reason: col.fault === 'ai_at_fault' ? 'collision_apology' : 'collision_angry',
          text: msg,
          urgent: true,
        });
      }
    }

    // Panggilan radio acak jarang (tidak ganggu saat ada panggilan masuk atau tabrakan)
    if (gs.screen === 'playing' && !gs.radioOpen && !gs.incomingCall && !b.sinking && !helm.suppressHorn) {
      a.randomCallTimer -= dt;
      if (a.randomCallTimer <= 0) {
        a.randomCallTimer = 62 + Math.random() * 50;
        const picks: Array<{ reason: 'random_pass' | 'random_overtake' | 'random_greet'; text: string }> = [
          {
            reason: 'random_pass',
            text: 'Container Voyage, di sini AI-USS di kanal nol enam. Mohon konfirmasi rencana papasan lambung kiri ketemu lambung kiri. Ganti.',
          },
          {
            reason: 'random_overtake',
            text: 'Container Voyage, di sini AI-USS. Meminta izin menyalip dari sisi kanan kapal Anda dengan jarak aman. Ganti.',
          },
          {
            reason: 'random_greet',
            text: 'Container Voyage, di sini AI-USS. Bagaimana kondisi mesin dan cuaca di anjungan Anda? Ganti.',
          },
        ];
        const chosen = picks[Math.floor(Math.random() * picks.length)];
        gs.setIncomingCall({ id: Date.now(), vesselId: 'ai-uss', reason: chosen.reason, text: chosen.text });
      }
    }

    // 6. Daya apung 6-titik sinkron ombak laut
    const halfLen = AI_SHIP_CONFIG.targetLength * 0.36;
    const halfBeam = AI_SHIP_CONFIG.halfBeam * 0.72;
    const hBowP = sampleOceanHeight(a.x + fwdX * halfLen + portX * halfBeam, a.z + fwdZ * halfLen + portZ * halfBeam, t);
    const hBowS = sampleOceanHeight(a.x + fwdX * halfLen - portX * halfBeam, a.z + fwdZ * halfLen - portZ * halfBeam, t);
    const hSternP = sampleOceanHeight(a.x - fwdX * halfLen + portX * halfBeam, a.z - fwdZ * halfLen + portZ * halfBeam, t);
    const hSternS = sampleOceanHeight(a.x - fwdX * halfLen - portX * halfBeam, a.z - fwdZ * halfLen - portZ * halfBeam, t);
    const avgH = (hBowP + hBowS + hSternP + hSternS) * 0.25;
    const avgBow = (hBowP + hBowS) * 0.5;
    const avgStern = (hSternP + hSternS) * 0.5;
    const avgPort = (hBowP + hSternP) * 0.5;
    const avgStbd = (hBowS + hSternS) * 0.5;
    const targetHeave = avgH * 0.72 + AI_SHIP_CONFIG.waterlineOffset - b.sinkDepth;
    const targetPitch = THREE.MathUtils.clamp(Math.atan2(avgStern - avgBow, halfLen * 2) * 0.85, -0.1, 0.1);
    const targetRoll = THREE.MathUtils.clamp(
      Math.atan2(avgPort - avgStbd, halfBeam * 2) * 0.75 + step.rawTurnRollRad + b.listAngle,
      -0.26,
      0.26
    );
    a.heaveVel += ((targetHeave - a.heave) * 12 - a.heaveVel * 4.6) * dt;
    a.heave += a.heaveVel * dt;
    a.pitchVel += ((targetPitch - a.pitch) * 10 - a.pitchVel * 4.2) * dt;
    a.pitch += a.pitchVel * dt;
    a.rollVel += ((targetRoll - a.roll) * 8 - a.rollVel * 3.8) * dt;
    a.roll += a.rollVel * dt;

    ship.position.set(a.x, a.heave, a.z);
    ship.rotation.order = 'YXZ';
    ship.rotation.set(a.pitch, a.heading, a.roll);

    // 7. Jejak buih buritan AI
    const wakeMesh = wakeMeshRef.current;
    if (wakeMesh) {
      a.wakeAccum += dt;
      if (a.wakeAccum >= 0.14 && Math.abs(a.speed) > 0.5) {
        a.wakeAccum = 0;
        const p = wakePatches[a.wakeCursor];
        a.wakeCursor = (a.wakeCursor + 1) % MAX_WAKE_PATCHES;
        p.x = a.x - fwdX * (AI_SHIP_CONFIG.targetLength * 0.48);
        p.z = a.z - fwdZ * (AI_SHIP_CONFIG.targetLength * 0.48);
        p.heading = a.heading;
        p.life = 5.8;
        p.maxLife = 5.8;
        p.w = 6.2;
        p.l = 8.5;
      }
      const alphaAttr = wakeGeo.getAttribute('aAlpha') as THREE.InstancedBufferAttribute;
      for (let i = 0; i < MAX_WAKE_PATCHES; i++) {
        const wp = wakePatches[i];
        if (wp.life <= 0) {
          wakeAlphas[i] = 0;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          wakeMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        wp.life -= dt;
        const age = 1 - Math.max(0, wp.life) / wp.maxLife;
        const wy = sampleOceanHeight(wp.x, wp.z, t) + 0.08;
        dummy.position.set(wp.x, wy, wp.z);
        dummy.rotation.set(0, wp.heading, 0);
        dummy.scale.set(wp.w * (1 + age * 1.4), 1, wp.l * (1 + age * 1.2));
        dummy.updateMatrix();
        wakeMesh.setMatrixAt(i, dummy.matrix);
        wakeAlphas[i] = 0.34 * Math.sin(Math.min(1, age * 4) * Math.PI * 0.5) * Math.pow(1 - age, 1.3);
      }
      wakeMesh.instanceMatrix.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }

    // 7b. Semprotan buih visual Bow & Stern Thruster AI-USS!
    const jetMesh = jetMeshRef.current;
    if (jetMesh) {
      const emitAiJet = (longOffset: number, thrust: number) => {
        if (Math.abs(thrust) < 0.05) return;
        // Hukum III Newton: thrust positif (+X starboard push) menyembur ke kiri (+port) atau sebaliknya
        const jetDir = thrust > 0 ? 1 : -1;
        const sideOffset = jetDir * (AI_SHIP_CONFIG.halfBeam * 0.92);
        const jp = jetPatches[a.jetCursor];
        a.jetCursor = (a.jetCursor + 1) % MAX_THRUSTER_JETS;
        jp.x = a.x + fwdX * longOffset + portX * sideOffset;
        jp.z = a.z + fwdZ * longOffset + portZ * sideOffset;
        const jetSpeed = 6.5 + Math.abs(thrust) * 11.5;
        jp.vx = portX * jetDir * jetSpeed;
        jp.vz = portZ * jetDir * jetSpeed;
        jp.life = 1.65;
        jp.maxLife = 1.65;
        jp.size = 2.6 + Math.abs(thrust) * 3.4;
      };

      if (Math.abs(a.bowActualThrust) > 0.05 || Math.abs(a.sternActualThrust) > 0.05) {
        a.jetAccum += dt;
        while (a.jetAccum >= 0.06) {
          a.jetAccum -= 0.06;
          emitAiJet(AI_SHIP_CONFIG.targetLength * 0.34, a.bowActualThrust);
          emitAiJet(-AI_SHIP_CONFIG.targetLength * 0.34, a.sternActualThrust);
        }
      } else {
        a.jetAccum = 0;
      }

      const jAlphaAttr = jetGeo.getAttribute('aAlpha') as THREE.InstancedBufferAttribute;
      for (let i = 0; i < MAX_THRUSTER_JETS; i++) {
        const jp = jetPatches[i];
        if (jp.life <= 0) {
          jetAlphas[i] = 0;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          jetMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        jp.life -= dt;
        jp.x += jp.vx * dt;
        jp.z += jp.vz * dt;
        jp.vx *= Math.max(0, 1 - dt * 1.4);
        jp.vz *= Math.max(0, 1 - dt * 1.4);
        const age = 1 - Math.max(0, jp.life) / jp.maxLife;
        const jy = sampleOceanHeight(jp.x, jp.z, t) + 0.14;
        const s = jp.size * (1 + age * 1.35);
        dummy.position.set(jp.x, jy, jp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s, 1, s);
        dummy.updateMatrix();
        jetMesh.setMatrixAt(i, dummy.matrix);
        jetAlphas[i] = 0.56 * Math.pow(1 - age, 1.15);
      }
      jetMesh.instanceMatrix.needsUpdate = true;
      jAlphaAttr.needsUpdate = true;
    }

    // 8. Klakson peringatan AI-USS (MATI TOTAL bila sedang mendekat untuk membantu!)
    const aiCamDist = state.camera.position.distanceTo(ship.position);
    shipPhysicsBridge.aiHornDistance = aiCamDist;
    if (helm.suppressHorn) {
      a.hornOn = false;
      shipPhysicsBridge.aiHornActive = false;
    } else {
      const dangerDist = 62;
      const clearDist = 72;
      const closingVel =
        ((playerBody.vx - vx) * (a.x - px) + (playerBody.vz - vz) * (a.z - pz)) /
        Math.max(1, distToPlayer);
      const isImminent = distToPlayer < dangerDist && closingVel > 0.45;
      if (distToPlayer > clearDist) {
        a.hornOn = false;
        a.hornTimer = Math.max(0, a.hornTimer - dt);
        shipPhysicsBridge.aiHornActive = false;
      } else if (a.hornOn) {
        a.hornTimer -= dt;
        if (a.hornTimer <= 0) {
          a.hornOn = false;
          a.hornTimer = 11.5;
        }
        shipPhysicsBridge.aiHornActive = a.hornOn;
      } else {
        a.hornTimer = Math.max(0, a.hornTimer - dt);
        if (isImminent && a.hornTimer <= 0) {
          a.hornOn = true;
          a.hornTimer = 2.6;
          shipPhysicsBridge.aiHornActive = true;
        } else {
          shipPhysicsBridge.aiHornActive = false;
        }
      }
    }

    // 9. Telemetri AI-USS ke radar & store
    a.hudTimer += dt;
    if (a.hudTimer >= 0.12) {
      a.hudTimer = 0;
      const dx = a.x - px;
      const dz = a.z - pz;
      const distanceMeters = Math.hypot(dx, dz) * GAME_CONFIG.worldMetersPerUnit;
      const bearingDeg = ((-THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) % 360) + 360) % 360;
      const headingDeg = ((-THREE.MathUtils.radToDeg(a.heading) % 360) + 360) % 360;
      setAiShip({
        name: AI_SHIP_CONFIG.name,
        htNumber: AI_SHIP_CONFIG.htNumber,
        imoNumber: AI_SHIP_CONFIG.imoNumber,
        posX: a.x,
        posZ: a.z,
        headingDeg,
        speedKnots: Math.hypot(vx, vz) * AI_SHIP_CONFIG.speedToKnots,
        distanceMeters,
        bearingDeg,
        avoiding: a.avoiding,
        assisting: a.assisting,
        usingThrusters: a.usingThrusters,
        bowActualThrust: a.bowActualThrust,
        sternActualThrust: a.sternActualThrust,
        hullDamagePct: b.damagePct,
        sinking: b.sinking,
      });
    }
  });

  return (
    <>
      <group
        ref={aiRef}
        name="ai-uss-carrier-root"
        position={[initialSpawn.x, AI_SHIP_CONFIG.waterlineOffset, initialSpawn.z]}
      >
        <group rotation={[0, AI_SHIP_CONFIG.headingOffsetRad, 0]}>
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
            <planeGeometry args={[m.size * 1.5, m.size * 0.6]} />
            <meshStandardMaterial
              color={m.severity > 0.6 ? '#1c1917' : '#57534e'}
              roughness={0.95}
              transparent
              opacity={m.severity > 0.6 ? 0.92 : 0.72}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
      <instancedMesh
        ref={wakeMeshRef}
        args={[wakeGeo, wakeMat, MAX_WAKE_PATCHES]}
        frustumCulled={false}
        renderOrder={1}
      />
      <instancedMesh
        ref={jetMeshRef}
        args={[jetGeo, wakeMat, MAX_THRUSTER_JETS]}
        frustumCulled={false}
        renderOrder={2}
      />
    </>
  );
}

useGLTF.preload(AI_SHIP_CONFIG.modelPath);
