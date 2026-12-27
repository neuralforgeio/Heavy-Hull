import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { OCEAN_WAVES, sampleSeaState } from '../config/oceanConfig';
import { useGameStore } from '../store/useGameStore';
import { shipPhysicsBridge } from './shipPhysicsBridge';
import { TRAFFIC_CONTAINER_FLEET } from './trafficFleet';

const WAVE_COUNT = 8;
const FLEET_COUNT = TRAFFIC_CONTAINER_FLEET.length;

const COMMON_GLSL = /* glsl */ `
  uniform float uSeaScale;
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
      float a = uWaveAmps[i] * uSeaScale;
      float qa = uWaveSteep[i] * uSeaScale;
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
    crestFoam = clamp((jacobian - 0.12) * 1.55, 0.0, 1.0);
  }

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

    // Bebas cekungan (sinkZone negatif dihapus!) — hanya riak haluan lembut + busa V Kelvin yang halus!
    float bowZ = localZ - dims.x * 0.86;
    float bowMound = exp(-(bowZ * bowZ) / (dims.y * 9.5) - (localX * localX) / (dims.y * 7.8))
      * speedMag * 0.24;

    float wakeRidge = 0.0;
    float kelvinFoam = 0.0;
    float behindBow = dims.x * 0.78 - localZ;
    if (behindBow > 0.0 && behindBow < dims.x * 3.4) {
      float wakeSpread = dims.y * 0.84 + behindBow * 0.30;
      float edgeDist = abs(abs(localX) - wakeSpread);
      float arm = exp(-(edgeDist * edgeDist) / 5.4) * exp(-behindBow / (dims.x * 2.0));
      kelvinFoam = arm * speedMag * 0.88;
      wakeRidge = arm * speedMag * 0.08;
    }

    float waterlineFoam = exp(-pow(ed - 1.04, 2.0) * 10.5) * (0.24 + speedMag * 0.52);
    float foamMask = clamp(waterlineFoam + bowMound * 1.1 + kelvinFoam, 0.0, 1.0);
    return vec2(bowMound + wakeRidge, foamMask);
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

  ${COMMON_GLSL}

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);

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

  ${COMMON_GLSL}

  // 2D Simplex Noise (Ashima Arts) — kisi segitiga halus tanpa artefak kotak-kotak sama sekali!
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(
      0.211324865405187,  // (3.0 - sqrt(3.0)) / 6.0
      0.366025403784439,  // 0.5 * (sqrt(3.0) - 1.0)
     -0.577350269189626,  // -1.0 + 2.0 * C.x
      0.024390243902439   // 1.0 / 41.0
    );
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  float simplexFbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      val += amp * (0.5 + 0.5 * snoise(p));
      p = rot * p * 2.07 + vec2(13.7, 29.3);
      amp *= 0.5;
    }
    return val;
  }

  /**
   * Normal riak kapiler ANALITIS murni (turunan sinus terotasi di sudut irasional):
   * Secara matematis 100% halus (C∞) tanpa kisi / kotak-kotak di sudut mana pun!
   */
  vec3 computeAnalyticalRippleGrad(vec2 p, float t, float camDist) {
    float distFade = 1.0 - smoothstep(80.0, 560.0, camDist);
    float scale = (0.35 + 0.65 * distFade) * (0.55 + 0.45 * uSeaScale);
    vec2 grad = vec2(0.0);

    // 6 gelombang kapiler terotasi (standar) + 2 mikro-riak cepat (ultra)
    const vec2 dirs[8] = vec2[8](
      vec2( 0.932,  0.362),
      vec2( 0.371,  0.928),
      vec2(-0.487,  0.873),
      vec2(-0.952,  0.306),
      vec2(-0.825, -0.565),
      vec2( 0.211, -0.977),
      vec2( 0.742, -0.670),
      vec2(-0.629, -0.777)
    );
    const float freqs[8]  = float[8](0.29, 0.43, 0.67, 0.98, 1.41, 2.05, 2.93, 4.17);
    const float speeds[8] = float[8](1.52, 1.89, 2.34, 2.86, 3.45, 4.12, 4.91, 5.83);
    const float amps[8]   = float[8](0.12, 0.088, 0.062, 0.044, 0.029, 0.020, 0.013, 0.0085);

    int count = uUltra == 1 ? 8 : 5;
    for (int i = 0; i < 8; i++) {
      if (i >= count) break;
      vec2 d = dirs[i];
      float k = freqs[i];
      float phase = dot(p, d) * k + t * speeds[i];
      float dh = cos(phase) * amps[i] * k;
      grad += d * dh;
    }

    // Sentuhan simplex noise sangat lembut untuk memecah simetri gelombang
    float warp = snoise(p * 0.14 + vec2(t * 0.12, -t * 0.09)) * 0.032;
    grad *= scale;
    grad += vec2(warp, -warp * 0.7) * distFade;

    return vec3(-grad.x, 1.0, -grad.y);
  }

  vec3 sampleSkyReflection(vec3 reflDir, vec3 sunDir) {
    float elev = clamp(reflDir.y, 0.0, 1.0);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(elev, 0.54));
    float horizonGlow = exp(-elev * 9.0);
    sky = mix(sky, vec3(0.86, 0.92, 0.96), horizonGlow * 0.45);
    float sunDot = max(dot(reflDir, sunDir), 0.0);
    sky += uSunColor * (pow(sunDot, 22.0) * 0.25 + pow(sunDot, 240.0) * 1.4);
    if (uUltra == 1 && reflDir.y > 0.04) {
      vec2 cloudUv = reflDir.xz / (reflDir.y + 0.22) * 1.35 + vec2(uTime * 0.007, -uTime * 0.004);
      float cMask = smoothstep(0.54, 0.82, simplexFbm(cloudUv));
      sky = mix(sky, vec3(0.96, 0.98, 1.0), cMask * 0.26 * smoothstep(0.04, 0.28, reflDir.y));
    }
    return sky;
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 viewDir = viewVec / max(camDist, 0.001);
    vec3 sunDir = normalize(uSunDir);

    vec3 baseN = normalize(vBaseNormal);
    vec3 rippleN = normalize(computeAnalyticalRippleGrad(vWorldPos.xz, uTime, camDist));
    vec3 normal = normalize(vec3(baseN.x + rippleN.x * 0.82, baseN.y, baseN.z + rippleN.z * 0.82));

    vec3 reflDir = reflect(-viewDir, normal);
    reflDir.y = max(reflDir.y, 0.02);

    // 1. Beer-Lambert depth absorption
    float depth = seaDepth(vWorldPos.xz);
    float depthNorm = clamp((depth - 18.0) / 74.0, 0.0, 1.0);
    vec3 bodyColor = mix(uShallowTint, uMidTint, smoothstep(0.0, 0.45, depthNorm));
    bodyColor = mix(bodyColor, uDeepTint, smoothstep(0.40, 1.0, depthNorm));

    float troughShade = smoothstep(-2.2, 1.6, vWaveHeight);
    bodyColor *= mix(0.76, 1.12, troughShade);

    // 2. Subsurface Scattering (SSS) toska-zamrud pada puncak gelombang
    float sssAngle = pow(clamp(dot(viewDir, -sunDir + normal * 0.45), 0.0, 1.0), 3.0);
    float sssHeight = smoothstep(-0.35, 1.8, vWaveHeight);
    float sssTerm = (sssAngle * 0.72 + 0.28) * sssHeight * (1.0 - depthNorm * 0.48);
    vec3 waterColor = mix(bodyColor, vec3(0.05, 0.56, 0.64), clamp(sssTerm * 0.56, 0.0, 0.62));

    // 3. Schlick Fresnel fisik
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 4.5);
    vec3 skyRefl = sampleSkyReflection(reflDir, sunDir);
    vec3 color = mix(waterColor, skyRefl, clamp(fresnel * 0.92, 0.0, 0.94));

    // 4. Specular matahari dual-lobe (smooth tanpa pola kotak!)
    vec3 halfVec = normalize(sunDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float specSharp = pow(ndoth, 420.0);
    float specGlint = pow(ndoth, 96.0);
    float specBroad = pow(ndoth, 22.0);
    color += uSunColor * (specSharp * 2.1 + specGlint * 0.52 + specBroad * 0.08);

    // 5. Whitecap / breaking crest foam memakai Simplex FBM (bebas kotak-kotak!)
    float foamN1 = simplexFbm(vWorldPos.xz * 0.21 + vec2(uTime * 0.13, -uTime * 0.08));
    float foamN2 = 0.5 + 0.5 * snoise(vWorldPos.xz * 0.78 - vec2(uTime * 0.24, uTime * 0.17));
    float lacyPattern = smoothstep(0.35, 0.80, foamN1 * 0.68 + foamN2 * 0.32);

    float waveFoamRaw = smoothstep(0.16, 0.82, vCrestFoam) * smoothstep(0.22, 1.6, vWaveHeight) * clamp(uSeaScale, 0.35, 1.35);
    float crestWhitecap = waveFoamRaw * (0.42 + 0.78 * lacyPattern);
    float hullFoamTextured = vHullFoam * (0.58 + 0.48 * foamN2);
    float totalFoam = clamp(crestWhitecap + hullFoamTextured * 0.92, 0.0, 0.94);

    float foamLight = 0.72 + 0.28 * clamp(dot(normal, sunDir), 0.0, 1.0);
    color = mix(color, vec3(0.92, 0.96, 0.99) * foamLight, totalFoam);

    // 6. Kabut cakrawala
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
  }
`;

interface InfiniteOceanProps {
  shipRef: React.RefObject<THREE.Group>;
}

export function InfiniteOcean({ shipRef }: InfiniteOceanProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const oceanQuality = useGameStore((s) => s.oceanQuality);
  const isUltra = oceanQuality === 'ultra';
  const segments = isUltra ? 240 : 168;

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSeaScale: { value: 1.0 },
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
    const t = state.clock.getElapsedTime();
    uniforms.uTime.value = t;
    uniforms.uSeaScale.value = sampleSeaState(t).waveScale;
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
      const cell = GAME_CONFIG.ocean.size / segments;
      meshRef.current.position.x = Math.round(shipRef.current.position.x / cell) * cell;
      meshRef.current.position.z = Math.round(shipRef.current.position.z / cell) * cell;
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
