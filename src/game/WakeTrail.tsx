import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sampleOceanHeight } from '../config/oceanConfig';
import { SHIP_CONFIG } from '../config/shipConfig';
import { useGameStore } from '../store/useGameStore';

interface WakePatch {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  life: number;
  maxLife: number;
  baseWidth: number;
  baseLength: number;
  growRate: number;
  baseOpacity: number;
  kind: 'wash' | 'arm' | 'spray';
}

const MAX_PATCHES = 340;

const WAKE_VERTEX_SHADER = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const WAKE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.005) discard;
    float mask = texture2D(uMap, vUv).a;
    float alpha = mask * vAlpha;
    if (alpha <= 0.01) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function createSoftFoamTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.42, 'rgba(235, 248, 255, 0.72)');
    grad.addColorStop(0.75, 'rgba(210, 238, 250, 0.28)');
    grad.addColorStop(1.0, 'rgba(210, 238, 250, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

interface WakeTrailProps {
  shipRef: React.RefObject<THREE.Group>;
}

/**
 * Sistem jejak permukaan air realistis:
 * - Kelvin V-wake + buih baling-baling + cipratan haluan
 * - Jejak semburan air Bow/Stern Thruster di sisi BERLAWANAN arah dorongan
 *   (contoh: dorong kanan/hijau => semburan & buih panjang keluar ke kiri/port!)
 */
export function WakeTrail({ shipRef }: WakeTrailProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const spawnCursor = useRef(0);
  const spawnAccum = useRef(0);
  const thrusterAccum = useRef(0);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const foamTexture = useMemo(() => createSoftFoamTexture(), []);
  const alphas = useMemo(() => new Float32Array(MAX_PATCHES), []);

  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
    return geo;
  }, [alphas]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: foamTexture },
          uColor: { value: new THREE.Color('#eef8ff') },
        },
        vertexShader: WAKE_VERTEX_SHADER,
        fragmentShader: WAKE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
      }),
    [foamTexture]
  );

  const patches = useMemo<WakePatch[]>(
    () =>
      Array.from({ length: MAX_PATCHES }, () => ({
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        heading: 0,
        life: 0,
        maxLife: 1,
        baseWidth: 1,
        baseLength: 1,
        growRate: 1,
        baseOpacity: 0,
        kind: 'wash',
      })),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      foamTexture.dispose();
    };
  }, [geometry, material, foamTexture]);

  const emitPatch = (patch: Omit<WakePatch, 'life'>) => {
    const target = patches[spawnCursor.current];
    spawnCursor.current = (spawnCursor.current + 1) % MAX_PATCHES;
    Object.assign(target, patch, { life: patch.maxLife });
  };

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const mesh = meshRef.current;
    const ship = shipRef.current;
    if (!mesh || !ship) return;

    const time = state.clock.getElapsedTime();
    const stateStore = useGameStore.getState();
    const tel = stateStore.telemetry;
    const speed = tel.speedUnits;
    const bowThrust = tel.bowActualThrust;
    const sternThrust = tel.sternActualThrust;
    const absSpeed = Math.abs(speed);
    const speedRatio = Math.min(1, absSpeed / SHIP_CONFIG.physics.maxForwardSpeed);

    // 1. Jejak semburan air Bow/Stern Thruster (kontinu, jelas terlihat di sisi berlawanan!)
    if (Math.abs(bowThrust) > 0.04 || Math.abs(sternThrust) > 0.04) {
      thrusterAccum.current += dt;
      const emitJet = (alongPos: number, thrust: number) => {
        if (Math.abs(thrust) <= 0.04) return;
        // thrust > 0 (dorong ke kanan) => jetSide = +1 (semburan & jejak keluar ke kiri/port!)
        const jetSide = thrust > 0 ? 1 : -1;
        const mag = Math.abs(thrust);
        const heading = ship.rotation.y;
        const fwdX = Math.sin(heading);
        const fwdZ = Math.cos(heading);
        const portX = Math.cos(heading);
        const portZ = -Math.sin(heading);
        const beam = SHIP_CONFIG.halfBeam * 0.96;
        const jetSpeed = 6.5 + mag * 10.5;

        emitPatch({
          x: ship.position.x + fwdX * alongPos + portX * (jetSide * beam),
          z: ship.position.z + fwdZ * alongPos + portZ * (jetSide * beam),
          vx: portX * (jetSide * jetSpeed) + (Math.random() - 0.5) * 0.8,
          vz: portZ * (jetSide * jetSpeed) + (Math.random() - 0.5) * 0.8,
          heading: heading + Math.PI / 2,
          maxLife: 1.4 + mag * 1.15,
          baseWidth: 2.0 + mag * 1.5,
          baseLength: 3.1 + mag * 2.8,
          growRate: 1.55,
          baseOpacity: 0.56 + mag * 0.34,
          kind: 'spray',
        });
      };

      while (thrusterAccum.current >= 0.055) {
        thrusterAccum.current -= 0.055;
        emitJet(SHIP_CONFIG.targetLength * 0.36, bowThrust);
        emitJet(-SHIP_CONFIG.targetLength * 0.36, sternThrust);
      }
    } else {
      thrusterAccum.current = 0;
    }

    // 2. Jejak laju utama kapal (baling-baling + V-wake)
    if (absSpeed > 0.35) {
      const interval = THREE.MathUtils.lerp(0.14, 0.055, speedRatio);
      spawnAccum.current += dt;

      while (spawnAccum.current >= interval) {
        spawnAccum.current -= interval;

        const heading = ship.rotation.y;
        const dirSign = speed >= 0 ? 1 : -1;
        const fwdX = Math.sin(heading);
        const fwdZ = Math.cos(heading);
        const portX = Math.cos(heading);
        const portZ = -Math.sin(heading);

        const sternDist = -dirSign * (SHIP_CONFIG.targetLength * 0.48);
        const bowDist = dirSign * (SHIP_CONFIG.targetLength * 0.39);
        const beam = SHIP_CONFIG.halfBeam;

        emitPatch({
          x: ship.position.x + fwdX * sternDist,
          z: ship.position.z + fwdZ * sternDist,
          vx: (Math.random() - 0.5) * 0.25,
          vz: (Math.random() - 0.5) * 0.25,
          heading,
          maxLife: 4.5 + speedRatio * 2.8,
          baseWidth: 2.8 + speedRatio * 2.4,
          baseLength: 4.6 + speedRatio * 3.8,
          growRate: 1.85,
          baseOpacity: 0.28 + speedRatio * 0.32,
          kind: 'wash',
        });

        const driftSpeed = 1.05 + speedRatio * 2.15;
        const armAngleOffset = dirSign * 0.36;

        emitPatch({
          x: ship.position.x + fwdX * bowDist + portX * (beam * 0.85),
          z: ship.position.z + fwdZ * bowDist + portZ * (beam * 0.85),
          vx: portX * driftSpeed,
          vz: portZ * driftSpeed,
          heading: heading + armAngleOffset,
          maxLife: 4.0 + speedRatio * 2.4,
          baseWidth: 1.2 + speedRatio * 0.9,
          baseLength: 4.2 + speedRatio * 3.0,
          growRate: 1.45,
          baseOpacity: 0.24 + speedRatio * 0.32,
          kind: 'arm',
        });

        emitPatch({
          x: ship.position.x + fwdX * bowDist - portX * (beam * 0.85),
          z: ship.position.z + fwdZ * bowDist - portZ * (beam * 0.85),
          vx: -portX * driftSpeed,
          vz: -portZ * driftSpeed,
          heading: heading - armAngleOffset,
          maxLife: 4.0 + speedRatio * 2.4,
          baseWidth: 1.2 + speedRatio * 0.9,
          baseLength: 4.2 + speedRatio * 3.0,
          growRate: 1.45,
          baseOpacity: 0.24 + speedRatio * 0.32,
          kind: 'arm',
        });

        if (speedRatio > 0.28) {
          emitPatch({
            x: ship.position.x + fwdX * (bowDist * 1.12),
            z: ship.position.z + fwdZ * (bowDist * 1.12),
            vx: fwdX * (speed * 0.2) + (Math.random() - 0.5) * 0.6,
            vz: fwdZ * (speed * 0.2) + (Math.random() - 0.5) * 0.6,
            heading,
            maxLife: 1.0 + speedRatio * 0.6,
            baseWidth: 1.9 + speedRatio * 1.2,
            baseLength: 2.3 + speedRatio * 1.6,
            growRate: 1.15,
            baseOpacity: 0.22 + speedRatio * 0.22,
            kind: 'spray',
          });
        }
      }
    }

    const alphaAttr = geometry.getAttribute('aAlpha') as THREE.InstancedBufferAttribute;

    for (let i = 0; i < MAX_PATCHES; i++) {
      const p = patches[i];
      if (p.life <= 0) {
        alphas[i] = 0;
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      p.life -= dt;
      const age = 1 - Math.max(0, p.life) / p.maxLife;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const damping = p.kind === 'spray' ? 0.55 : 0.35;
      p.vx *= Math.max(0, 1 - damping * dt);
      p.vz *= Math.max(0, 1 - damping * dt);

      const waveY = sampleOceanHeight(p.x, p.z, time) + (p.kind === 'spray' ? 0.14 : 0.08);
      const scaleW = p.baseWidth * (1 + age * p.growRate);
      const scaleL = p.baseLength * (1 + age * p.growRate * 0.72);

      dummy.position.set(p.x, waveY, p.z);
      dummy.rotation.set(0, p.heading, 0);
      dummy.scale.set(scaleW, 1, scaleL);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const fadeIn = Math.min(1, age * 6.5);
      const fadeOut = Math.pow(1 - age, p.kind === 'spray' ? 1.15 : 1.4);
      alphas[i] = p.baseOpacity * fadeIn * fadeOut;
    }

    mesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, MAX_PATCHES]}
      frustumCulled={false}
      renderOrder={1}
    />
  );
}
