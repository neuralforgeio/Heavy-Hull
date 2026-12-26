import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { sampleOceanHeight } from '../config/oceanConfig';
import { AI_SHIP_CONFIG } from '../config/shipConfig';
import { useGameStore } from '../store/useGameStore';
import { resetShipBridgeBody, shipPhysicsBridge } from './shipPhysicsBridge';
import type { HullDamageMark } from './shipPhysicsBridge';

interface AiCarrierShipProps {
  playerShipRef: React.RefObject<THREE.Group>;
}

const MAX_WAKE_PATCHES = 120;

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

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function pickInitialSpawn(px = 0, pz = 0) {
  const angle = (0.42 + Math.random() * 1.2) * (Math.random() > 0.5 ? 1 : -1);
  const dist = AI_SHIP_CONFIG.spawnMinDist + Math.random() * (AI_SHIP_CONFIG.spawnMaxDist - AI_SHIP_CONFIG.spawnMinDist);
  const x = px + Math.sin(angle) * dist;
  const z = pz + Math.cos(angle) * dist;
  // Mulai melaju tangensial menjauh agar tidak pernah mengarah lurus menabrak pemain saat start
  const heading = wrapAngleRad(angle + Math.PI * 0.55);
  return { x, z, heading };
}

/**
 * Kapal induk otonom AI (`AI-USS` / USS Enterprise CVN-65):
 * - Selalu melaju mulus ke depan dengan rute patroli acak di sekitar pemain.
 * - Mengunci arah belok penghindaran (avoidTurnSign) agar TIDAK PERNAH berputar di tempat.
 * - Terhubung ke `shipPhysicsBridge` sehingga bisa terpental, tergores, rusak, dan tenggelam jika ditabrak.
 */
export function AiCarrierShip({ playerShipRef }: AiCarrierShipProps) {
  const aiRef = useRef<THREE.Group>(null);
  const wakeMeshRef = useRef<THREE.InstancedMesh>(null);
  const { scene } = useGLTF(AI_SHIP_CONFIG.modelPath);
  const setAiShip = useGameStore((s) => s.setAiShip);
  const resetCount = useGameStore((s) => s.resetCount);
  const [damageMarks, setDamageMarks] = useState<HullDamageMark[]>([]);

  const initialSpawn = useMemo(() => pickInitialSpawn(), []);

  const aiStateRef = useRef({
    x: initialSpawn.x,
    z: initialSpawn.z,
    heading: initialSpawn.heading,
    speed: AI_SHIP_CONFIG.cruiseSpeed * 0.9,
    yawRate: 0,
    waypointX: initialSpawn.x + Math.sin(initialSpawn.heading) * 180,
    waypointZ: initialSpawn.z + Math.cos(initialSpawn.heading) * 180,
    waypointTimer: 22,
    avoiding: false,
    avoidTurnSign: 1, // terkunci selama fase penghindaran agar tidak bolak-balik berputar
    hudTimer: 0,
    heave: AI_SHIP_CONFIG.waterlineOffset,
    heaveVel: 0,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    wakeCursor: 0,
    wakeAccum: 0,
    lastMarkCount: 0,
    hornTimer: 0,
    hornOn: false,
    randomCallTimer: 48 + Math.random() * 42,
    stopCheckCooldown: 0,
    playerWasFast: false,
    closeGapOffset: 15.5, // ~10–20m celah lambung aman (halfBeam p + ai + 3..5u)
  });

  // Sinkronkan posisi spawn awal AI-USS ke physics bridge SEBELUM frame pertama agar tidak pernah tabrakan di (0,0)
  useLayoutEffect(() => {
    const a = aiStateRef.current;
    shipPhysicsBridge.ai.x = a.x;
    shipPhysicsBridge.ai.z = a.z;
    shipPhysicsBridge.ai.heading = a.heading;
    shipPhysicsBridge.ai.vx = Math.sin(a.heading) * a.speed;
    shipPhysicsBridge.ai.vz = Math.cos(a.heading) * a.speed;
    shipPhysicsBridge.ai.speed = a.speed;
    shipPhysicsBridge.spawnGraceTimer = 2.2;
    shipPhysicsBridge.aiHornActive = false;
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
    a.speed = AI_SHIP_CONFIG.cruiseSpeed * 0.9;
    a.yawRate = 0;
    a.waypointX = sp.x + Math.sin(sp.heading) * 180;
    a.waypointZ = sp.z + Math.cos(sp.heading) * 180;
    a.waypointTimer = 22;
    a.avoiding = false;
    a.heave = AI_SHIP_CONFIG.waterlineOffset;
    a.heaveVel = 0;
    a.pitch = 0;
    a.pitchVel = 0;
    a.roll = 0;
    a.rollVel = 0;
    a.lastMarkCount = 0;
    a.hornTimer = 0;
    a.hornOn = false;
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
  const alphas = useMemo(() => new Float32Array(MAX_WAKE_PATCHES), []);
  const wakeGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
    return g;
  }, [alphas]);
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

  useEffect(() => {
    return () => {
      wakeGeo.dispose();
      wakeMat.dispose();
      foamTex.dispose();
    };
  }, [wakeGeo, wakeMat, foamTex]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ship = aiRef.current;
    if (!ship) return;

    const a = aiStateRef.current;
    const b = shipPhysicsBridge.ai;
    const t = state.clock.getElapsedTime();
    const player = playerShipRef.current;
    const px = player ? player.position.x : 0;
    const pz = player ? player.position.z : 0;

    // Sinkronisasi pemisahan kolisi & impuls dari ContainerShip
    if (b.scraping) {
      a.x = b.x;
      a.z = b.z;
    }
    if (Math.abs(b.impulseX) > 0.001 || Math.abs(b.impulseZ) > 0.001) {
      a.x += b.impulseX * dt * 2.5;
      a.z += b.impulseZ * dt * 2.5;
      const fwd0x = Math.sin(a.heading);
      const fwd0z = Math.cos(a.heading);
      a.speed = THREE.MathUtils.clamp(a.speed + (b.impulseX * fwd0x + b.impulseZ * fwd0z) * 0.5, 0, AI_SHIP_CONFIG.cruiseSpeed * 1.1);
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

    if (b.sinking) {
      b.sinkDepth = Math.min(7.5, b.sinkDepth + dt * 0.36);
    }

    // 1. Tentukan waypoint sesuai perintah Radio HT (patrol / kawal kiri / kanan / depan / jaga jarak)
    const aiOrder = useGameStore.getState().aiOrder;
    const distToWp = Math.hypot(a.waypointX - a.x, a.waypointZ - a.z);
    const distToPlayer = Math.hypot(px - a.x, pz - a.z);
    const pHead = shipPhysicsBridge.player.heading;
    const pFwdX = Math.sin(pHead);
    const pFwdZ = Math.cos(pHead);
    const pPortX = Math.cos(pHead);
    const pPortZ = -Math.sin(pHead);

    const playerKnots = Math.abs(shipPhysicsBridge.player.speed) * 1.35;
    const isEscorting = aiOrder === 'escort_port' || aiOrder === 'escort_starboard' || aiOrder === 'escort_ahead';
    if (playerKnots >= 4.2) a.playerWasFast = true;
    a.stopCheckCooldown = Math.max(0, a.stopCheckCooldown - dt);

    const playerSuddenStop = isEscorting && a.playerWasFast && playerKnots < 1.8;
    const sideDist = playerSuddenStop ? a.closeGapOffset : 88;
    if (playerSuddenStop && a.stopCheckCooldown <= 0) {
      a.playerWasFast = false;
      a.stopCheckCooldown = 36;
      a.closeGapOffset = 14.8 + Math.random() * 2.8; // 10–20m celah aman antar lambung
      useGameStore.getState().setAiCloseEscort(true);
      useGameStore.getState().setIncomingCall({
        id: Date.now(),
        reason: 'sudden_stop',
        text: 'Container Voyage, di sini AI-USS. Kami melihat Anda berhenti mendadak, kami merapat untuk memantau. Apakah semua aman? Ganti.',
      });
    } else if (playerKnots >= 3.2 && useGameStore.getState().aiCloseEscort) {
      useGameStore.getState().setAiCloseEscort(false);
    }

    if (aiOrder === 'escort_port') {
      a.waypointX = px + pPortX * sideDist + pFwdX * (playerSuddenStop ? 4 : 26);
      a.waypointZ = pz + pPortZ * sideDist + pFwdZ * (playerSuddenStop ? 4 : 26);
    } else if (aiOrder === 'escort_starboard') {
      a.waypointX = px - pPortX * sideDist + pFwdX * (playerSuddenStop ? 4 : 26);
      a.waypointZ = pz - pPortZ * sideDist + pFwdZ * (playerSuddenStop ? 4 : 26);
    } else if (aiOrder === 'escort_ahead') {
      a.waypointX = px + pFwdX * (playerSuddenStop ? 68 : 125);
      a.waypointZ = pz + pFwdZ * (playerSuddenStop ? 68 : 125);
    }

    // Panggilan radio acak yang jarang (bila sedang bermain & tidak spam)
    const gs = useGameStore.getState();
    if (gs.screen === 'playing' && !gs.radioOpen && !gs.incomingCall && !b.sinking) {
      a.randomCallTimer -= dt;
      if (a.randomCallTimer <= 0) {
        a.randomCallTimer = 58 + Math.random() * 52; // jarang & tidak terus-terusan
        const picks: Array<{ reason: 'random_pass' | 'random_overtake' | 'random_greet'; text: string }> = [
          {
            reason: 'random_pass',
            text: 'Container Voyage, di sini AI-USS di kanal 16. Mohon konfirmasi rencana papasan lambung kiri ketemu lambung kiri. Ganti.',
          },
          {
            reason: 'random_overtake',
            text: 'Container Voyage, di sini AI-USS. Meminta izin menyalip dari sisi kanan kapal Anda dengan jarak aman. Ganti.',
          },
          {
            reason: 'random_greet',
            text: 'Container Voyage, di sini AI-USS. Sekadar memeriksa kabar pelayaran Anda, bagaimana kondisi mesin dan cuaca di anjungan? Ganti.',
          },
        ];
        const chosen = picks[Math.floor(Math.random() * picks.length)];
        gs.setIncomingCall({ id: Date.now(), reason: chosen.reason, text: chosen.text });
      }
    } else if (aiOrder === 'keep_clear') {
      const awayX = a.x - px;
      const awayZ = a.z - pz;
      const awayLen = Math.max(1, Math.hypot(awayX, awayZ));
      a.waypointX = px + (awayX / awayLen) * 245;
      a.waypointZ = pz + (awayZ / awayLen) * 245;
    } else {
      a.waypointTimer -= dt;
      if (distToWp < 48 || a.waypointTimer <= 0 || distToPlayer > AI_SHIP_CONFIG.patrolRadius * 1.2) {
        const wpAngle = Math.random() * Math.PI * 2;
        const wpDist = AI_SHIP_CONFIG.avoidanceRadius * 1.25 + Math.random() * (AI_SHIP_CONFIG.patrolRadius - AI_SHIP_CONFIG.avoidanceRadius);
        a.waypointX = px + Math.sin(wpAngle) * wpDist;
        a.waypointZ = pz + Math.cos(wpAngle) * wpDist;
        a.waypointTimer = 20 + Math.random() * 14;
      }
    }

    // 2. Penghindaran tabrakan dengan arah belok TERKUNCI (tidak berputar di tempat!)
    const desiredHeadingWp = Math.atan2(a.waypointX - a.x, a.waypointZ - a.z);
    let desiredHeading = desiredHeadingWp;
    let targetSpeed: number = b.sinking ? 1.2 : AI_SHIP_CONFIG.cruiseSpeed;

    const toPlayerX = px - a.x;
    const toPlayerZ = pz - a.z;
    const headingToPlayer = Math.atan2(toPlayerX, toPlayerZ);
    const relToPlayer = Math.abs(wrapAngleRad(headingToPlayer - a.heading));

    const needsAvoid = distToPlayer < AI_SHIP_CONFIG.avoidanceRadius && relToPlayer < Math.PI * 0.58;
    if (needsAvoid) {
      if (!a.avoiding) {
        a.avoiding = true;
        const fwdX0 = Math.sin(a.heading);
        const fwdZ0 = Math.cos(a.heading);
        const cross = fwdX0 * toPlayerZ - fwdZ0 * toPlayerX;
        // Kunci arah belok selama bermanuver menghindar
        a.avoidTurnSign = cross >= 0 ? -1 : 1;
      }
      // Belok menjauh sambil TETAP MELAJU ke depan
      desiredHeading = wrapAngleRad(a.heading + a.avoidTurnSign * 0.92);
      targetSpeed = b.sinking ? 1.0 : AI_SHIP_CONFIG.avoidSpeed;
    } else if (distToPlayer > AI_SHIP_CONFIG.avoidanceRadius * 1.15 || relToPlayer >= Math.PI * 0.68) {
      // Hysteresis: lepas mode avoiding hanya setelah benar-benar aman melewati pemain
      a.avoiding = false;
    }

    // 3. Kontrol kemudi & laju maju halus kapal induk
    const headingError = wrapAngleRad(desiredHeading - a.heading);
    const targetYawRate = THREE.MathUtils.clamp(
      headingError * AI_SHIP_CONFIG.turnResponsiveness,
      -AI_SHIP_CONFIG.maxYawRate,
      AI_SHIP_CONFIG.maxYawRate
    );
    a.yawRate = THREE.MathUtils.lerp(a.yawRate, targetYawRate, dt * 1.2);
    a.heading = wrapAngleRad(a.heading + a.yawRate * dt);
    a.speed = THREE.MathUtils.lerp(a.speed, targetSpeed, dt * 0.45);

    const fwdX = Math.sin(a.heading);
    const fwdZ = Math.cos(a.heading);
    const portX = Math.cos(a.heading);
    const portZ = -Math.sin(a.heading);

    const vx = fwdX * a.speed;
    const vz = fwdZ * a.speed;
    a.x += vx * dt;
    a.z += vz * dt;

    // Publikasikan state ke bridge kolisi & shader air
    b.x = a.x;
    b.z = a.z;
    b.vx = vx;
    b.vz = vz;
    b.heading = a.heading;
    b.yawRate = a.yawRate;
    b.speed = a.speed;

    // 4. Daya apung 6-titik sinkron dengan ombak laut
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
    const targetRoll = THREE.MathUtils.clamp(Math.atan2(avgPort - avgStbd, halfBeam * 2) * 0.75 + b.listAngle, -0.26, 0.26);

    a.heaveVel += ((targetHeave - a.heave) * 12 - a.heaveVel * 4.6) * dt;
    a.heave += a.heaveVel * dt;
    a.pitchVel += ((targetPitch - a.pitch) * 10 - a.pitchVel * 4.2) * dt;
    a.pitch += a.pitchVel * dt;
    a.rollVel += ((targetRoll - a.roll) * 8 - a.rollVel * 3.8) * dt;
    a.roll += a.rollVel * dt;

    ship.position.set(a.x, a.heave, a.z);
    ship.rotation.order = 'YXZ';
    ship.rotation.set(a.pitch, a.heading, a.roll);

    // 5. Jejak buih kapal induk
    const wakeMesh = wakeMeshRef.current;
    if (wakeMesh) {
      a.wakeAccum += dt;
      if (a.wakeAccum >= 0.14 && a.speed > 0.5) {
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
          alphas[i] = 0;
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
        alphas[i] = 0.34 * Math.sin(Math.min(1, age * 4) * Math.PI * 0.5) * Math.pow(1 - age, 1.3);
      }
      wakeMesh.instanceMatrix.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }

    // 5b. Klakson peringatan AI-USS (anti-spam: HANYA berbunyi bila hampir tabrakan ~<20m antar lambung)
    const aiCamDist = state.camera.position.distanceTo(ship.position);
    shipPhysicsBridge.aiHornDistance = aiCamDist;
    const dangerDist = 62; // ~20m celah aman antar lambung
    const clearDist = 72;
    const closingVel =
      ((shipPhysicsBridge.player.vx - Math.sin(a.heading) * a.speed) * (a.x - px) +
        (shipPhysicsBridge.player.vz - Math.cos(a.heading) * a.speed) * (a.z - pz)) /
      Math.max(1, distToPlayer);
    const isImminent = distToPlayer < dangerDist && closingVel > 0.3;

    if (distToPlayer > clearDist) {
      a.hornOn = false;
      a.hornTimer = Math.max(0, a.hornTimer - dt);
      shipPhysicsBridge.aiHornActive = false;
    } else if (a.hornOn) {
      a.hornTimer -= dt;
      if (a.hornTimer <= 0) {
        a.hornOn = false;
        a.hornTimer = 11.5; // cooldown agar tidak spam saat mengawal berdekatan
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

    // 6. Telemetri AI-USS ke radar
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
        posX: a.x,
        posZ: a.z,
        headingDeg,
        speedKnots: a.speed * AI_SHIP_CONFIG.speedToKnots,
        distanceMeters,
        bearingDeg,
        avoiding: a.avoiding,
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
    </>
  );
}

useGLTF.preload(AI_SHIP_CONFIG.modelPath);
