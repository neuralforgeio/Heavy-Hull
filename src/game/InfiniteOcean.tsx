import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { OCEAN_WAVES } from '../config/oceanConfig';
import { shipPhysicsBridge } from './shipPhysicsBridge';

const WAVE_GLSL_FUNC = /* glsl */ `
  uniform vec2 uWaveDirs[4];
  uniform float uWaveAmps[4];
  uniform float uWaveFreqs[4];
  uniform float uWaveSpeeds[4];

  uniform vec4 uPlayerHull;  // (x, z, heading, speed)
  uniform vec2 uPlayerDims;  // (halfLen, halfBeam)
  uniform vec4 uAiHull;      // (x, z, heading, speed)
  uniform vec2 uAiDims;      // (halfLen, halfBeam)

  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    for (int i = 0; i < 4; i++) {
      float phase = dot(p, uWaveDirs[i]) * uWaveFreqs[i] + t * uWaveSpeeds[i];
      h += sin(phase) * uWaveAmps[i];
    }
    return h;
  }

  float seaDepth(vec2 p) {
    float n1 = sin(p.x * 0.0022 + 0.6) * cos(p.y * 0.0026 - 0.3);
    float n2 = sin((p.x + p.y) * 0.0014 - 1.1) * 0.65;
    float n3 = cos((p.x * 0.0041 - p.y * 0.0033) + 0.8) * 0.35;
    float t = clamp(0.52 + (n1 + n2 + n3) * 0.28, 0.0, 1.0);
    return 18.0 + t * 74.0;
  }

  /**
   * Simulasi perpindahan air (displacement wave) akibat berat lambung kapal:
   * - Haluan mendorong air membentuk gundukan (bow wave).
   * - Badan kapal memicu riak melingkar keluar sesuai kecepatan & beban lambung.
   */
  vec2 hullDisplacement(vec2 p, vec4 hull, vec2 dims, float t) {
    vec2 rel = p - hull.xy;
    float quickDist = length(rel);
    if (quickDist > dims.x * 2.8) return vec2(0.0);

    float s = sin(hull.z);
    float c = cos(hull.z);
    // Konversi ke koordinat lokal kapal: localZ = maju (bow +), localX = port (+)
    float localZ = rel.x * s + rel.y * c;
    float localX = rel.x * c - rel.y * s;

    vec2 q = vec2(localX / (dims.y * 1.15), localZ / (dims.x * 1.05));
    float ed = length(q);
    float speedMag = clamp(abs(hull.w) / 14.0, 0.0, 1.2);

    // Depresi halus tepat di bawah beban lambung + gundukan air terdorong di sekelilingnya
    float sinkZone = exp(-ed * ed * 2.8) * -0.45;
    float ringWave = sin((ed - 1.0) * 8.5 - t * (3.2 + speedMag * 3.5)) * exp(-abs(ed - 1.18) * 1.9) * (0.16 + speedMag * 0.36);

    // Bow wave menonjol di depan haluan saat kapal melaju
    float bowZ = localZ - dims.x * 0.82;
    float bowMound = exp(-(bowZ * bowZ) / (dims.y * 3.4) - (localX * localX) / (dims.y * 3.0)) * speedMag * 0.65;

    // Buih / foam di sekitar garis air (waterline) & bow wave
    float foamMask = exp(-pow(ed - 1.02, 2.0) * 14.0) * (0.28 + speedMag * 0.55) + bowMound * 0.48;

    return vec2(sinkZone + ringWave + bowMound, clamp(foamMask, 0.0, 1.0));
  }
`;

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWaveHeight;
  varying float vHullFoam;

  ${WAVE_GLSL_FUNC}

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    float baseH = waveHeight(worldPosition.xz, uTime);
    vec2 dispP = hullDisplacement(worldPosition.xz, uPlayerHull, uPlayerDims, uTime);
    vec2 dispA = hullDisplacement(worldPosition.xz, uAiHull, uAiDims, uTime);
    float h = baseH + dispP.x + dispA.x;
    worldPosition.y += h;

    vWorldPos = worldPosition.xyz;
    vWaveHeight = h;
    vHullFoam = clamp(dispP.y + dispA.y, 0.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uShallowTint;
  uniform vec3 uMidTint;
  uniform vec3 uDeepTint;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying float vWaveHeight;
  varying float vHullFoam;

  ${WAVE_GLSL_FUNC}

  float waveDetailHeight(vec2 p, float t) {
    float base = waveHeight(p, t);
    float r1 = sin(p.x * 0.36 + p.y * 0.29 - t * 2.05) * 0.085;
    float r2 = cos(p.x * 0.25 - p.y * 0.41 + t * 1.75) * 0.062;
    float r3 = sin(p.x * 0.68 - p.y * 0.55 - t * 2.8) * 0.025;
    vec2 dispP = hullDisplacement(p, uPlayerHull, uPlayerDims, t);
    vec2 dispA = hullDisplacement(p, uAiHull, uAiDims, t);
    return base + r1 + r2 + r3 + dispP.x + dispA.x;
  }

  vec3 computeNormal(vec2 p, float t) {
    float eps = 0.48;
    float hL = waveDetailHeight(p - vec2(eps, 0.0), t);
    float hR = waveDetailHeight(p + vec2(eps, 0.0), t);
    float hD = waveDetailHeight(p - vec2(0.0, eps), t);
    float hU = waveDetailHeight(p + vec2(0.0, eps), t);
    return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
  }

  void main() {
    vec3 normal = computeNormal(vWorldPos.xz, uTime);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 sunDir = normalize(uSunDir);

    // Penyerapan warna air berbasis kedalaman nyata (Beer-Lambert):
    // semakin dalam => warna biru laut semakin gelap & pekat!
    float depth = seaDepth(vWorldPos.xz);
    float depthNorm = clamp((depth - 18.0) / 74.0, 0.0, 1.0);
    vec3 bodyColor = mix(uShallowTint, uMidTint, smoothstep(0.0, 0.48, depthNorm));
    bodyColor = mix(bodyColor, uDeepTint, smoothstep(0.42, 1.0, depthNorm));

    // Subsurface scattering ringan di puncak gelombang
    float sss = smoothstep(-0.6, 1.8, vWaveHeight) * (1.0 - depthNorm * 0.55);
    vec3 waterColor = mix(bodyColor, vec3(0.06, 0.46, 0.56), sss * 0.28);

    // Fresnel pantulan langit di sudut miring
    float ndotv = max(dot(viewDir, normal), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - ndotv, 4.2);
    vec3 color = mix(waterColor, uSkyColor, clamp(fresnel * 0.85, 0.0, 0.86));

    // Buih puncak ombak + buih displacement di sekitar lambung kedua kapal
    float crestFoam = smoothstep(1.2, 2.25, vWaveHeight) * 0.42;
    float totalFoam = clamp(crestFoam + vHullFoam * 0.72, 0.0, 0.92);
    color = mix(color, vec3(0.90, 0.96, 1.0), totalFoam);

    // Pantulan tajam matahari (glitter specular)
    vec3 halfVec = normalize(sunDir + viewDir);
    float specSharp = pow(max(dot(normal, halfVec), 0.0), 220.0);
    float specBroad = pow(max(dot(normal, halfVec), 0.0), 42.0);
    color += vec3(1.0, 0.96, 0.86) * (specSharp * 1.15 + specBroad * 0.14);

    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, dist);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
  }
`;

interface InfiniteOceanProps {
  shipRef: React.RefObject<THREE.Group>;
}

/**
 * Permukaan laut realistis dengan:
 * - Penyerapan warna berbasis kedalaman (dangkal toska jernih → laut dalam biru gelap pekat)
 * - Simulasi displacement / bow wave di sekeliling lambung pemain dan kapal induk AI-USS
 * - Fresnel reflection, subsurface crest scattering, dan whitecap foam.
 */
export function InfiniteOcean({ shipRef }: InfiniteOceanProps) {
  const meshRef = useRef<THREE.Mesh>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaveDirs: {
        value: OCEAN_WAVES.map((w) => new THREE.Vector2(w.dirX, w.dirZ)),
      },
      uWaveAmps: {
        value: OCEAN_WAVES.map((w) => w.amplitude),
      },
      uWaveFreqs: {
        value: OCEAN_WAVES.map((w) => w.frequency),
      },
      uWaveSpeeds: {
        value: OCEAN_WAVES.map((w) => w.speed),
      },
      uPlayerHull: { value: new THREE.Vector4(0, 0, 0, 0) },
      uPlayerDims: { value: new THREE.Vector2(24, 4.1) },
      uAiHull: { value: new THREE.Vector4(200, 120, 0, 0) },
      uAiDims: { value: new THREE.Vector2(31, 8.2) },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, 0.68).normalize() },
      uShallowTint: { value: new THREE.Color('#137387') }, // toska dangkal
      uMidTint: { value: new THREE.Color('#074263') },     // biru sedang
      uDeepTint: { value: new THREE.Color('#02192b') },    // biru laut dalam pekat
      uSkyColor: { value: new THREE.Color('#9fc4db') },
      uFogColor: { value: new THREE.Color(GAME_CONFIG.ocean.fogColor) },
      uFogNear: { value: GAME_CONFIG.ocean.fogNear },
      uFogFar: { value: GAME_CONFIG.ocean.fogFar },
    }),
    []
  );

  useFrame((state) => {
    uniforms.uTime.value = state.clock.getElapsedTime();

    const p = shipPhysicsBridge.player;
    const a = shipPhysicsBridge.ai;
    uniforms.uPlayerHull.value.set(p.x, p.z, p.heading, p.speed);
    uniforms.uAiHull.value.set(a.x, a.z, a.heading, a.speed);

    if (meshRef.current && shipRef.current) {
      meshRef.current.position.x = shipRef.current.position.x;
      meshRef.current.position.z = shipRef.current.position.z;
    }
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
      <planeGeometry
        args={[
          GAME_CONFIG.ocean.size,
          GAME_CONFIG.ocean.size,
          GAME_CONFIG.ocean.segments,
          GAME_CONFIG.ocean.segments,
        ]}
      />
      <shaderMaterial
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
      />
    </mesh>
  );
}
