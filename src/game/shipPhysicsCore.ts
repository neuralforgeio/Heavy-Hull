import { sampleOceanOrbitalVelocity, sampleSeaDepth, sampleSeaState } from '../config/oceanConfig';
import { SHIP_CONFIG } from '../config/shipConfig';

/**
 * Mesin fisika kapal terpadu (murni & dapat di-unit-test).
 * Dipakai bersama oleh kapal pemain (`ContainerShip`) maupun kapal AI (`AiCarrierShip`)
 * sehingga hukum fisika (inersia, hambatan air, perairan dangkal, arus laut, angin samping,
 * kemudi SOLAS, torsi kemudi + prop-wash, dan bow/stern thruster Hukum III Newton)
 * berlaku identik untuk semua kapal.
 */

export interface ShipMotionState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  swaySpeed: number;
  yawRate: number;
  actualThrottle: number;
  rudderNormalized: number;
  bowActualThrust: number;
  sternActualThrust: number;
}

export interface ShipControlInputs {
  /** Perintah throttle (-1..+1) */
  throttleTarget: number;
  /** Perintah roda kemudi (-1 = kiri/port, +1 = kanan/starboard) */
  wheelTarget: number;
  /** Perintah bow thruster (-1 = kiri, +1 = kanan) */
  bowThrustTarget: number;
  /** Perintah stern thruster (-1 = kiri, +1 = kanan) */
  sternThrustTarget: number;
  /** Faktor pengurang tenaga saat lambung tenggelam (0.1..1.0) */
  sinkPowerFactor?: number;
  /** Apakah kemudi boleh tertahan tipis oleh arus silang */
  allowCurrentRudderHang?: boolean;
}

export interface ShipPhysicsParams {
  massTonnes: number;
  maxForwardSpeed: number;
  maxReverseSpeed: number;
  speedResponse: number;
  waterDrag: number;
  maxRudderAngleRad: number;
  solasRudderRate: number;
  yawInertia: number;
  rudderTorque: number;
  propWashFactor: number;
  yawLinearDamping: number;
  yawQuadDamping: number;
  thrusterSpoolRate: number;
  thrusterLateralAccel: number;
  thrusterYawTorque: number;
  swayDamping: number;
  swayCoupling: number;
  pivotOffsetAhead: number;
  rollPerCentrifugalAccel: number;
  maxTurnRollRad: number;
}

export interface EnvironmentSnapshot {
  windSpeedMs: number;
  windDirRad: number;
  currentSpeedUnits: number;
  currentDirRad: number;
}

export interface ShipPhysicsStepResult {
  vx: number;
  vz: number;
  fwdX: number;
  fwdZ: number;
  portX: number;
  portZ: number;
  currVx: number;
  currVz: number;
  windSpeedMs: number;
  windDirRad: number;
  surgeWind: number;
  crossWindOnPort: number;
  depthMeters: number;
  shallowFactor: number;
  rudderAngle: number;
  centrifugalAccel: number;
  rudderTorque: number;
  thrusterTorque: number;
  dampingTorque: number;
  rawTurnRollRad: number;
}

export function clampNum(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * clampNum(t, 0, 1);
}

export function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function computeEnvironmentAtTime(timeSec: number): EnvironmentSnapshot {
  const env = SHIP_CONFIG.physics.environment;
  return {
    windSpeedMs: env.windBaseSpeedMs + Math.sin(timeSec * 0.14) * 1.1,
    windDirRad: env.windDirRad + Math.sin(timeSec * 0.05) * 0.22,
    currentSpeedUnits: env.currentSpeedUnits,
    currentDirRad: env.currentDirRad,
  };
}

export function createBaseShipParams(massTonnes: number, overrides?: Partial<ShipPhysicsParams>): ShipPhysicsParams {
  const cfg = SHIP_CONFIG.physics;
  const massRatio = massTonnes / 65000;
  return {
    massTonnes,
    maxForwardSpeed: cfg.maxForwardSpeed,
    maxReverseSpeed: cfg.maxReverseSpeed,
    speedResponse: cfg.speedResponse,
    waterDrag: cfg.waterDrag,
    maxRudderAngleRad: cfg.maxRudderAngleRad,
    solasRudderRate: 0.135,
    yawInertia: cfg.yawInertia * Math.pow(massRatio, 0.85),
    rudderTorque: cfg.rudderTorque,
    propWashFactor: cfg.propWashFactor,
    yawLinearDamping: cfg.yawLinearDamping,
    yawQuadDamping: cfg.yawQuadDamping,
    thrusterSpoolRate: cfg.thrusterSpoolRate,
    thrusterLateralAccel: cfg.thrusterLateralAccel,
    thrusterYawTorque: cfg.thrusterYawTorque,
    swayDamping: cfg.swayDamping,
    swayCoupling: cfg.swayCoupling,
    pivotOffsetAhead: cfg.pivotOffsetAhead,
    rollPerCentrifugalAccel: cfg.rollPerCentrifugalAccel,
    maxTurnRollRad: cfg.maxTurnRollRad,
    ...overrides,
  };
}

/**
 * Memajukan state gerak kapal sebesar `dt` detik dengan hukum fisika maritim seragam.
 * Memutasi `state` di tempat untuk menghindari alokasi objek berlebih di loop 60fps.
 */
export function stepShipPhysics(
  state: ShipMotionState,
  input: ShipControlInputs,
  params: ShipPhysicsParams,
  env: EnvironmentSnapshot,
  dt: number,
  timeSec: number,
  depthOverrideMeters?: number
): ShipPhysicsStepResult {
  const envCfg = SHIP_CONFIG.physics.environment;
  const sinkPower = clampNum(input.sinkPowerFactor ?? 1, 0.1, 1);

  const clampedThrottle = clampNum(input.throttleTarget, -1, 1);
  const targetThrottle = clampedThrottle * sinkPower;
  state.actualThrottle = lerpNum(state.actualThrottle, targetThrottle, dt * 0.65);

  const bowCmd = clampNum(input.bowThrustTarget, -1, 1) * sinkPower;
  const sternCmd = clampNum(input.sternThrustTarget, -1, 1) * sinkPower;
  const thrustAlpha = 1 - Math.exp(-params.thrusterSpoolRate * dt);
  state.bowActualThrust = lerpNum(state.bowActualThrust, bowCmd, thrustAlpha);
  state.sternActualThrust = lerpNum(state.sternActualThrust, sternCmd, thrustAlpha);
  if (Math.abs(bowCmd) < 0.001 && Math.abs(state.bowActualThrust) < 0.004) state.bowActualThrust = 0;
  if (Math.abs(sternCmd) < 0.001 && Math.abs(state.sternActualThrust) < 0.004) state.sternActualThrust = 0;

  // Faktor perairan dangkal (squat / bank drag)
  const depthMeters = depthOverrideMeters ?? sampleSeaDepth(state.x, state.z);
  const shallowFactor = depthMeters < 32 ? clampNum(0.78 + ((depthMeters - 18) / 14) * 0.22, 0.72, 1.0) : 1.0;

  // Massa kapal lebih besar => akselerasi lebih lambat secara realistis
  const massScale = 65000 / Math.max(1000, params.massTonnes);

  // Kecepatan surge (maju/mundur)
  const seaState = sampleSeaState(timeSec);
  const waveSpeedFactor = seaState.speedMultiplier;
  const targetSpeed =
    state.actualThrottle >= 0
      ? state.actualThrottle * params.maxForwardSpeed * shallowFactor * waveSpeedFactor
      : state.actualThrottle * params.maxReverseSpeed * shallowFactor * waveSpeedFactor;

  if (Math.abs(targetThrottle) > 0.015) {
    const accelResp = params.speedResponse * Math.pow(massScale, 0.35);
    const speedAlpha = 1 - Math.exp(-accelResp * dt);
    state.speed = lerpNum(state.speed, targetSpeed, speedAlpha);
  } else {
    const dragFactor = Math.exp(-params.waterDrag * Math.pow(massScale, 0.25) * dt);
    state.speed *= dragFactor;
    if (Math.abs(state.speed) < 0.025) state.speed = 0;
  }

  // Vektor sumbu lokal kapal (+Z = haluan, +X = kiri/port)
  const fwdX = Math.sin(state.heading);
  const fwdZ = Math.cos(state.heading);
  const portX = Math.cos(state.heading);
  const portZ = -Math.sin(state.heading);

  // Arus laut & angin
  const currVx = Math.sin(env.currentDirRad) * env.currentSpeedUnits;
  const currVz = Math.cos(env.currentDirRad) * env.currentSpeedUnits;
  const windPushX = -Math.sin(env.windDirRad) * env.windSpeedMs;
  const windPushZ = -Math.cos(env.windDirRad) * env.windSpeedMs;
  const crossWindOnPort = windPushX * portX + windPushZ * portZ;
  const surgeWind = windPushX * fwdX + windPushZ * fwdZ;

  // Dinamika daun kemudi SOLAS dengan beban arus silang
  const desiredRudder = clampNum(input.wheelTarget, -1, 1);
  const crossCurr = Math.sin(env.currentDirRad) * portX + Math.cos(env.currentDirRad) * portZ;
  const currLoad = Math.min(1, Math.abs(crossCurr) * env.currentSpeedUnits * 2.1);
  const isReturning = Math.abs(desiredRudder) < Math.abs(state.rudderNormalized);
  const currentPenalty = isReturning ? 1 - currLoad * 0.45 : 1;
  const maxStep = Math.max(0.05, params.solasRudderRate * currentPenalty) * dt;

  let effectiveDesired = desiredRudder;
  if (
    input.allowCurrentRudderHang !== false &&
    Math.abs(desiredRudder) < 0.005 &&
    currLoad > 0.35 &&
    Math.abs(state.speed) > 0.6
  ) {
    const hangSign = crossCurr >= 0 ? 1 : -1;
    const hangMag = 0.012 + Math.abs(Math.sin(timeSec * 0.65)) * 0.018 * currLoad;
    effectiveDesired = hangSign * hangMag;
  }

  state.rudderNormalized = clampNum(
    state.rudderNormalized + clampNum(effectiveDesired - state.rudderNormalized, -maxStep, maxStep),
    -1,
    1
  );

  // Torsi kemudi + prop-wash (torsi kemudi = 0 jika kecepatan = 0 & mesin mati!)
  const effectiveRudder = Math.abs(state.rudderNormalized) < 0.015 ? 0 : state.rudderNormalized;
  const rudderAngle = effectiveRudder * params.maxRudderAngleRad;
  const propWashFlow = Math.abs(state.actualThrottle) * params.propWashFactor;
  const absFlow = Math.abs(state.speed) + propWashFlow;
  const flowDir = Math.abs(state.speed) > 0.08 ? (state.speed >= 0 ? 1 : -1) : state.actualThrottle >= 0 ? 1 : -1;

  const rudderTorque =
    absFlow > 0.02
      ? params.rudderTorque * shallowFactor * absFlow * Math.sin(rudderAngle) * flowDir
      : 0;

  // Torsi putar Bow & Stern Thruster (bekerja bahkan pada kecepatan 0 knot!)
  const thrusterNetYaw = state.sternActualThrust - state.bowActualThrust;
  const thrusterTorque = thrusterNetYaw * params.thrusterYawTorque;
  const isCourseKeeping = effectiveRudder === 0 && Math.abs(thrusterNetYaw) < 0.03;
  const extraCenterDamping = isCourseKeeping ? 14.0 * state.yawRate : 0;
  const dampingTorque =
    params.yawLinearDamping * state.yawRate +
    params.yawQuadDamping * state.yawRate * Math.abs(state.yawRate) +
    extraCenterDamping;

  const yawAccel = (rudderTorque + thrusterTorque - dampingTorque) / params.yawInertia;
  state.yawRate = clampNum(state.yawRate + yawAccel * dt, -0.14, 0.14);
  if (isCourseKeeping && Math.abs(state.yawRate) < 0.0012) {
    state.yawRate = 0;
  }

  const prevHeading = state.heading;
  state.heading += state.yawRate * dt;
  const dHeading = state.heading - prevHeading;

  // Drift / sway lateral (sentrifugal + Bow/Stern Thruster Hukum III Newton + leeway angin)
  const centrifugalAccel = state.speed * state.yawRate;
  const thrusterLateralAccel =
    -(state.bowActualThrust + state.sternActualThrust) * params.thrusterLateralAccel * massScale;
  const windLateralAccel = crossWindOnPort * envCfg.windLeewayFactor * massScale;
  const swayAccel = -centrifugalAccel * params.swayCoupling + thrusterLateralAccel + windLateralAccel;
  state.swaySpeed += (swayAccel - params.swayDamping * state.swaySpeed) * dt;

  // Arus laut ikut menghanyutkan kapal (lebih kecil saat kapal benar-benar diam berlabuh/tertahan)
  const hasMotion =
    Math.abs(state.speed) > 0.01 ||
    Math.abs(state.bowActualThrust) > 0.01 ||
    Math.abs(state.sternActualThrust) > 0.01;
  const currFactor = hasMotion ? 1.0 : 0.35;

  const orbital = sampleOceanOrbitalVelocity(state.x, state.z, timeSec);
  const orbitalGain = env.windSpeedMs > 0.05 || env.currentSpeedUnits > 0.02 ? 0.085 : 0.0;
  const vx = fwdX * state.speed + portX * state.swaySpeed + currVx * currFactor + orbital.vx * orbitalGain;
  const vz = fwdZ * state.speed + portZ * state.swaySpeed + currVz * currFactor + orbital.vz * orbitalGain;

  const pivotDrift = -dHeading * params.pivotOffsetAhead;
  state.x += vx * dt + portX * pivotDrift;
  state.z += vz * dt + portZ * pivotDrift;
  // Batas peta laut 500 km x 500 km (±250 km = ±62.500 unit dunia)
  const WORLD_HALF_LIMIT = 62500;
  if (state.x > WORLD_HALF_LIMIT) { state.x = WORLD_HALF_LIMIT; state.speed *= 0.85; }
  if (state.x < -WORLD_HALF_LIMIT) { state.x = -WORLD_HALF_LIMIT; state.speed *= 0.85; }
  if (state.z > WORLD_HALF_LIMIT) { state.z = WORLD_HALF_LIMIT; state.speed *= 0.85; }
  if (state.z < -WORLD_HALF_LIMIT) { state.z = -WORLD_HALF_LIMIT; state.speed *= 0.85; }

  const rawTurnRollRad = clampNum(
    centrifugalAccel * params.rollPerCentrifugalAccel,
    -params.maxTurnRollRad,
    params.maxTurnRollRad
  );

  return {
    vx,
    vz,
    fwdX,
    fwdZ,
    portX,
    portZ,
    currVx,
    currVz,
    windSpeedMs: env.windSpeedMs,
    windDirRad: env.windDirRad,
    surgeWind,
    crossWindOnPort,
    depthMeters,
    shallowFactor,
    rudderAngle,
    centrifugalAccel,
    rudderTorque,
    thrusterTorque,
    dampingTorque,
    rawTurnRollRad,
  };
}
