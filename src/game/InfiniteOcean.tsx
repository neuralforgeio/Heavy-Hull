import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { OCEAN_WAVES } from '../config/oceanConfig';
import { useGameStore } from '../store/useGameStore';
import { shipPhysicsBridge } from './shipPhysicsBridge';
import { TRAFFIC_CONTAINER_FLEET } from './trafficFleet';

const WAVE_COUNT = 8;
const FLEET_COUNT = TRAFFIC_CONTAINER_FLEET.length; // 5 kapal kontainer AI

const COMMON_GLSL = /* glsl */ `
  uniform vec2 uWaveDirs[${WAVE_COUNT}];
  uniform float uWaveAmps[${WAVE_COUNT}];
  uniform float uWaveFreqs[${WAVE_COUNT}];
  uniform float uWaveSpeeds[${WAVE_COUNT}];
  uniform float uWaveSteep[${WAVE_COUNT}];
  uniform float uWavePhases[${WAVE_COUNT}];
  uniform vec4 uPlayerHull;
  uniform vec2 uPlayerDims;
  uniform vec4 uAiHull;
  uniform vec2 uAiDims;
  uniform vec4 uFleetHulls[${FLEET_COUNT}];
  uniform vec2 uFleetDims[${FLEET_COUNT}];

  float seaDepth(vec2 p) {
    float n1 = sin(p.x * 0.0022 + 0.6) * cos(p.y * 0.0026 - 0.3);
    float n2 = sin((p.x + p.y) * 0.0014 - 1.1) * 0.65;
    float n3 = cos((p.x * 0.0041 - p.y * 0.0033) + 0.8) * 0.35;
    float t = clamp(0.52 + (n1 + n2 + n3) * 0.28, 0.0, 1.0);
    return 18.0 + t * 74.0;
  }

  /**
   * Perpindahan ombak Gerstner / Trochoidal 8-komponen dengan normal analitis
   * dan nilai Jacobian untuk membentuk whitecap/buih pada puncak ombak curam.
   */
  void evalGerstner(
    vec2 p,
    float t,
    int waveLimit,
    out vec3 disp,
    out vec3 normal,
    out float crestFoam
  ) {
    disp = vec3(0.0);
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    float jacobian = 0.0;

    for (int i = 0; i < ${WAVE_COUNT}; i++) {
      if (i >= waveLimit) break;
      vec2 d = uWaveDirs[i];
      float k = uWaveFreqs[i];
      float a = uWaveAmps[i];
      float qa = uWaveSteep[i];
      float phase = dot(p, d) * k + t * uWaveSpeeds[i] + uWavePhases[i];
      float c = cos(phase);
      float s = sin(phase);

      disp.x += d.x * qa * c;
      disp.y += a * s;
      disp.z += d.y * qa * c;

      float kqaS = k * qa * s;
      float kaC = k * a * c;

      tangent.x -= d.x * d.x * kqaS;
      tangent.y += d.x * kaC;
      tangent.z -= d.x * d.y * kqaS;

      binormal.x -= d.x * d.y * kqaS;
      binormal.y += d.y * kaC;
      binormal.z -= d.y * d.y * kqaS;

      jacobian += kqaS;
    }

    normal = normalize(cross(binormal, tangent));
    crestFoam = clamp((jacobian - 0.14) * 1.65, 0.0, 1.0);
  }

  /**
   * Interaksi lambung-air (bow mound, Kelvin V-wake, depresi lambung, dan buih garis air).
   */
  vec2 hullDisplacement(vec2 p, vec4 hull, vec2 dims, float t) {
    vec2 rel = p - hull.xy;
    float quickDist = length(rel);
    if (quickDist > dims.x * 3.1) return vec2(0.0);

    float s = sin(hull.z);
    float c = cos(hull.z);
    float localZ = rel.x * s + rel.y * c;
    float localX = rel.x * c - rel.y * s;

    vec2 q = vec2(localX / (dims.y * 1.15), localZ / (dims.x * 1.05));
    float ed = length(q);
    float speedMag = clamp(abs(hull.w) / 14.0, 0.0, 1.25);

    float sinkZone = exp(-ed * ed * 2.9) * -0.44;
    float ringWave = sin((ed - 1.0) * 9.2 - t * (3.1 + speedMag * 3.6))
      * exp(-abs(ed - 1.16) * 2.0)
      * (0.14 + speedMag * 0.34);

    // Bow wave (gelombang haluan menonjol)
    float bowZ = localZ - dims.x * 0.84;
    float bowMound = exp(-(bowZ * bowZ) / (dims.y * 3.6) - (localX * localX) / (dims.y * 3.1))
      * speedMag * 0.72;

    // Lengan gelombang Kelvin V-wake di belakang haluan
    float kelvinFoam = 0.0;
    float behindBow = dims.x * 0.75 - localZ;
    if (behindBow > 0.0 && behindBow < dims.x * 3.0) {
      float wakeSpread = dims.y * 0.82 + behindBow * 0.31;
      float edgeDist = abs(abs(localX) - wakeSpread);
      float arm = exp(-(edgeDist * edgeDist) / 4.2) * exp(-behindBow / (dims.x * 1.85));
      kelvinFoam = arm * speedMag * 0.85;
    }

    float waterlineFoam = exp(-pow(ed - 1.01, 2.0) * 16.0) * (0.30 + speedMag * 0.56);
    float foamMask = clamp(waterlineFoam + bowMound * 0.55 + kelvinFoam, 0.0, 1.0);
    return vec2(sinkZone + ringWave + bowMound, foamMask);
  }
`;

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform int uWaveLimit;
  varying vec3 vWorldPos;
  varying vec3 vBaseNormal;
  varying float vWaveHeight;
  varying float vCrestFoam;
  varying float vHullFoam;
  varying vec2 vOrigXZ;

  ${COMMON_GLSL}

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vOrigXZ = worldPosition.xz;

    vec3 disp;
    vec3 gNormal;
    float crest;
    evalGerstner(worldPosition.xz, uTime, uWaveLimit, disp, gNormal, crest);

    vec2 dispP = hullDisplacement(worldPosition.xz, uPlayerHull, uPlayerDims, uTime);
    vec2 dispA = hullDisplacement(worldPosition.xz, uAiHull, uAiDims, uTime);
    float hullH = dispP.x + dispA.x;
    float hullF = dispP.y + dispA.y;

    for (int i = 0; i < ${FLEET_COUNT}; i++) {
      vec2 df = hullDisplacement(worldPosition.xz, uFleetHulls[i], uFleetDims[i], uTime);
      hullH += df.x;
      hullF += df.y;
    }

    worldPosition.xyz += disp;
    worldPosition.y += hullH;

    vWorldPos = worldPosition.xyz;
    vBaseNormal = gNormal;
    vWaveHeight = worldPosition.y;
    vCrestFoam = crest;
    vHullFoam = clamp(hullF, 0.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform int uUltra;
  uniform vec3 uSunDir;
  uniform vec3 uShallowTint;
  uniform vec3 uMidTint;
  uniform vec3 uDeepTint;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec3 vBaseNormal;
  varying float vWaveHeight;
  varying float vCrestFoam;
  varying float vHullFoam;
  varying vec2 vOrigXZ;

  ${COMMON_GLSL}

  // Hash & Value Noise cepat untuk detail riak mikro dan pola renda buih laut (FBM)
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      val += amp * vnoise(p);
      p = rot * p * 2.04 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return val;
  }

  float microRippleHeight(vec2 p, float t) {
    vec2 uv1 = p * 0.24 + vec2(t * 0.48, -t * 0.31);
    vec2 uv2 = p * 0.46 + vec2(-t * 0.62, t * 0.41);
    float h = vnoise(uv1) * 0.62 + vnoise(uv2) * 0.38;
    if (uUltra == 1) {
      vec2 uv3 = p * 0.96 + vec2(t * 0.95, t * 0.58);
      vec2 uv4 = p * 1.92 + vec2(-t * 1.25, -t * 0.86);
      h += vnoise(uv3) * 0.24 + vnoise(uv4) * 0.12;
    }
    return h;
  }

  vec3 computeOceanNormal(vec2 p, float t, float camDist) {
    // Redam amplitudo riak mikro pada jarak jauh untuk mencegah shimmer/aliasing
    float distFade = 1.0 - smoothstep(65.0, 480.0, camDist);
    float eps = uUltra == 1 ? 0.28 : 0.46;
    float hC = microRippleHeight(p, t);
    float hX = microRippleHeight(p + vec2(eps, 0.0), t);
    float hZ = microRippleHeight(p + vec2(0.0, eps), t);
    float strength = (uUltra == 1 ? 0.28 : 0.18) * (0.28 + 0.72 * distFade);
    vec3 microN = normalize(vec3((hC - hX) * strength / eps, 1.0, (hC - hZ) * strength / eps));

    // Gabungkan normal Gerstner analitis dengan riak mikro
    vec3 baseN = normalize(vBaseNormal);
    return normalize(vec3(baseN.x + microN.x * 0.72, baseN.y, baseN.z + microN.z * 0.72));
  }

  // Warna pantulan langit realistis + halo matahari + kilatan awan halus
  vec3 sampleSkyReflection(vec3 reflDir, vec3 sunDir) {
    float elev = clamp(reflDir.y, 0.0, 1.0);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(elev, 0.52));
    // Pita kabut hangat tipis dekat cakrawala
    float horizonGlow = exp(-elev * 9.0);
    sky = mix(sky, vec3(0.86, 0.91, 0.95), horizonGlow * 0.45);
    // Halo matahari di refleksi langit
    float sunDot = max(dot(reflDir, sunDir), 0.0);
    sky += uSunColor * (pow(sunDot, 22.0) * 0.26 + pow(sunDot, 240.0) * 1.45);
    // Awan tipis prosedural
    if (uUltra == 1 && reflDir.y > 0.04) {
      vec2 cloudUv = reflDir.xz / (reflDir.y + 0.22) * 1.35 + vec2(uTime * 0.008, -uTime * 0.005);
      float cMask = smoothstep(0.56, 0.84, fbm(cloudUv));
      sky = mix(sky, vec3(0.96, 0.97, 0.99), cMask * 0.28 * smoothstep(0.04, 0.28, reflDir.y));
    }
    return sky;
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 viewDir = viewVec / max(camDist, 0.001);
    vec3 sunDir = normalize(uSunDir);

    vec3 normal = computeOceanNormal(vWorldPos.xz, uTime, camDist);
    vec3 reflDir = reflect(-viewDir, normal);
    reflDir.y = max(reflDir.y, 0.02);

    // 1. Penyerapan cahaya Beer-Lambert berbasis kedalaman laut nyata
    float depth = seaDepth(vWorldPos.xz);
    float depthNorm = clamp((depth - 18.0) / 74.0, 0.0, 1.0);
    vec3 bodyColor = mix(uShallowTint, uMidTint, smoothstep(0.0, 0.45, depthNorm));
    bodyColor = mix(bodyColor, uDeepTint, smoothstep(0.40, 1.0, depthNorm));

    // Efek gelap di lembah ombak agar kedalaman gelombang 3D terasa dramatis
    float troughShade = smoothstep(-1.9, 1.4, vWaveHeight);
    bodyColor *= mix(0.68, 1.12, troughShade);

    // 2. Subsurface Scattering (SSS): cahaya matahari menembus tipisnya puncak ombak warna toska-zamrud
    float sssAngle = pow(clamp(dot(viewDir, -sunDir + normal * 0.45), 0.0, 1.0), 3.2);
    float sssHeight = smoothstep(-0.35, 1.75, vWaveHeight);
    float sssTerm = (sssAngle * 0.72 + 0.28) * sssHeight * (1.0 - depthNorm * 0.48);
    vec3 sssTint = vec3(0.05, 0.54, 0.62);
    vec3 waterColor = mix(bodyColor, sssTint, clamp(sssTerm * 0.55, 0.0, 0.62));

    // 3. Schlick Fresnel fisik (F0 = 0.02 untuk air laut IOR 1.333)
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 4.6);
    vec3 skyRefl = sampleSkyReflection(reflDir, sunDir);
    vec3 color = mix(waterColor, skyRefl, clamp(fresnel * 0.92, 0.0, 0.94));

    // 4. Specular matahari dual-lobe (kilatan tajam + jalur glitter lebar di puncak riak)
    vec3 halfVec = normalize(sunDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float specSharp = pow(ndoth, 520.0);
    float specGlint = pow(ndoth, 110.0);
    float specBroad = pow(ndoth, 24.0);
    float glitterNoise = uUltra == 1
      ? smoothstep(0.42, 0.92, vnoise(vWorldPos.xz * 1.45 + vec2(uTime * 1.8, -uTime * 1.2)))
      : 0.75;
    color += uSunColor * (
      specSharp * (1.85 + glitterNoise * 1.45) +
      specGlint * 0.48 +
      specBroad * 0.075
    );

    // 5. Whitecap / breaking crest foam bertekstur renda FBM + buih sekitar lambung semua kapal
    float foamNoise1 = fbm(vWorldPos.xz * 0.22 + vec2(uTime * 0.14, -uTime * 0.09));
    float foamNoise2 = vnoise(vWorldPos.xz * 0.85 - vec2(uTime * 0.26, uTime * 0.18));
    float lacyPattern = smoothstep(0.32, 0.78, foamNoise1 * 0.7 + foamNoise2 * 0.3);

    float waveFoamRaw = smoothstep(0.18, 0.85, vCrestFoam) * smoothstep(0.25, 1.55, vWaveHeight);
    float crestWhitecap = waveFoamRaw * (0.42 + 0.78 * lacyPattern);
    // Buih lambung tetap pekat di waterline namun menyebar berpola renda di Kelvin wake
    float hullFoamTextured = vHullFoam * (0.55 + 0.55 * foamNoise2);
    float totalFoam = clamp(crestWhitecap + hullFoamTextured * 0.92, 0.0, 0.94);

    // Pencahayaan difus lembut pada buih putih agar menyatu dengan cahaya matahari
    float foamLight = 0.72 + 0.28 * clamp(dot(normal, sunDir), 0.0, 1.0);
    vec3 foamColor = vec3(0.92, 0.96, 0.99) * foamLight;
    color = mix(color, foamColor, totalFoam);

    // 6. Kabut perspektif atmosfer menyatu halus dengan cakrawala langit
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
  }
`;

interface InfiniteOceanProps {
  shipRef: React.RefObject<THREE.Group>;
}

/**
 * Permukaan laut ULTRA realistis dengan:
 * - 8 gelombang Gerstner / Trochoidal tersinkronisasi 100% dengan fisika daya apung kapal (CPU)
 * - Normal analitis + multi-octave animated micro-ripple normal detail
 * - Beer-Lambert depth absorption + Turquoise Subsurface Scattering (SSS)
 * - Schlick Fresnel sky/cloud/sun-halo reflection & dual-lobe GGX sun glitter path
 * - FBM lacy whitecap foam + Kelvin V-wake & bow waves untuk pemain, AI-USS, & 5 kapal kontainer
 */
export function InfiniteOcean({ shipRef }: InfiniteOceanProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const oceanQuality = useGameStore((s) => s.oceanQuality);
  const isUltra = oceanQuality === 'ultra';
  const segments = isUltra ? 220 : 140;

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaveLimit: { value: isUltra ? 8 : 4 },
      uUltra: { value: isUltra ? 1 : 0 },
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
      uWaveSteep: {
        value: OCEAN_WAVES.map((w) => w.steepness),
      },
      uWavePhases: {
        value: OCEAN_WAVES.map((w) => w.phaseOffset),
      },
      uPlayerHull: { value: new THREE.Vector4(0, 0, 0, 0) },
      uPlayerDims: { value: new THREE.Vector2(24, 4.1) },
      uAiHull: { value: new THREE.Vector4(240, 180, 0, 0) },
      uAiDims: { value: new THREE.Vector2(31, 8.2) },
      uFleetHulls: {
        value: TRAFFIC_CONTAINER_FLEET.map(
          (cfg) => new THREE.Vector4(cfg.spawnOffsetX, cfg.spawnOffsetZ, cfg.initialHeadingRad, 0)
        ),
      },
      uFleetDims: {
        value: TRAFFIC_CONTAINER_FLEET.map(
          (cfg) => new THREE.Vector2(cfg.targetLength * 0.5, cfg.halfBeam)
        ),
      },
      uSunDir: { value: new THREE.Vector3(120, 95, 160).normalize() },
      uShallowTint: { value: new THREE.Color('#0c7386') },
      uMidTint: { value: new THREE.Color('#053c5c') },
      uDeepTint: { value: new THREE.Color('#011324') },
      uSkyZenith: { value: new THREE.Color('#2d6da3') },
      uSkyHorizon: { value: new THREE.Color('#c2daea') },
      uSunColor: { value: new THREE.Color('#fff4d8') },
      uFogColor: { value: new THREE.Color(GAME_CONFIG.ocean.fogColor) },
      uFogNear: { value: GAME_CONFIG.ocean.fogNear },
      uFogFar: { value: GAME_CONFIG.ocean.fogFar },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useFrame((state) => {
    uniforms.uTime.value = state.clock.getElapsedTime();
    uniforms.uWaveLimit.value = isUltra ? 8 : 4;
    uniforms.uUltra.value = isUltra ? 1 : 0;

    const p = shipPhysicsBridge.player;
    const a = shipPhysicsBridge.ai;
    uniforms.uPlayerHull.value.set(p.x, p.z, p.heading, p.speed);
    uniforms.uAiHull.value.set(a.x, a.z, a.heading, a.speed);

    const fleet = shipPhysicsBridge.fleet;
    for (let i = 0; i < FLEET_COUNT; i++) {
      const fb = fleet[i];
      if (fb) {
        uniforms.uFleetHulls.value[i].set(fb.x, fb.z, fb.heading, fb.speed);
      }
    }

    if (meshRef.current && shipRef.current) {
      meshRef.current.position.x = shipRef.current.position.x;
      meshRef.current.position.z = shipRef.current.position.z;
    }
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
      <planeGeometry
        key={`ocean-geo-${segments}`}
        args={[GAME_CONFIG.ocean.size, GAME_CONFIG.ocean.size, segments, segments]}
      />
      <shaderMaterial
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
      />
    </mesh>
  );
}
