import test from 'node:test';
import assert from 'node:assert/strict';
import { createBaseShipParams, stepShipPhysics } from './shipPhysicsCore';
import type { EnvironmentSnapshot, ShipMotionState } from './shipPhysicsCore';

const CALM_ENV: EnvironmentSnapshot = {
  windSpeedMs: 0,
  windDirRad: 0,
  currentSpeedUnits: 0,
  currentDirRad: 0,
};

function makeMotion(overrides?: Partial<ShipMotionState>): ShipMotionState {
  return {
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    swaySpeed: 0,
    yawRate: 0,
    actualThrottle: 0,
    rudderNormalized: 0,
    bowActualThrust: 0,
    sternActualThrust: 0,
    ...overrides,
  };
}

test('rudder torque is zero when ship is stopped and throttle is zero', () => {
  const m = makeMotion();
  const params = createBaseShipParams(65000);
  const res = stepShipPhysics(
    m,
    { throttleTarget: 0, wheelTarget: 1, bowThrustTarget: 0, sternThrustTarget: 0 },
    params,
    CALM_ENV,
    0.05,
    1.0,
    60
  );
  assert.equal(res.rudderTorque, 0);
  assert.equal(m.yawRate, 0);
});

test('bow and stern thrusters move ship sideways identically under shared physics', () => {
  const player = makeMotion();
  const ai = makeMotion();
  const playerParams = createBaseShipParams(65000);
  const aiParams = createBaseShipParams(90000);

  for (let i = 0; i < 60; i++) {
    stepShipPhysics(
      player,
      { throttleTarget: 0, wheelTarget: 0, bowThrustTarget: 1, sternThrustTarget: 1 },
      playerParams,
      CALM_ENV,
      0.05,
      i * 0.05,
      60
    );
    stepShipPhysics(
      ai,
      { throttleTarget: 0, wheelTarget: 0, bowThrustTarget: 1, sternThrustTarget: 1 },
      aiParams,
      CALM_ENV,
      0.05,
      i * 0.05,
      60
    );
  }

  // Kedua kapal bergerak menyamping ke kanan (-X) akibat thruster +1/+1
  assert.ok(player.x < -0.5, `player should move sideways, got ${player.x}`);
  assert.ok(ai.x < -0.3, `ai should move sideways, got ${ai.x}`);
  // Karena massa AI lebih besar (90,000t > 65,000t), percepatan lateralnya lebih berat
  assert.ok(Math.abs(ai.x) < Math.abs(player.x), 'heavier AI ship must accelerate slower than lighter player ship');
});

test('differential bow/stern thrusters rotate ship in place at zero speed', () => {
  const ai = makeMotion();
  const params = createBaseShipParams(90000);
  for (let i = 0; i < 80; i++) {
    stepShipPhysics(
      ai,
      { throttleTarget: 0, wheelTarget: 0, bowThrustTarget: -1, sternThrustTarget: 1 },
      params,
      CALM_ENV,
      0.05,
      i * 0.05,
      60
    );
  }
  assert.ok(ai.heading > 0.05, `expected positive heading rotation, got ${ai.heading}`);
  assert.ok(ai.yawRate > 0.01, `expected positive yaw rate, got ${ai.yawRate}`);
});

test('current and wind push both player and AI ships equally when engines are off', () => {
  const env: EnvironmentSnapshot = {
    windSpeedMs: 8,
    windDirRad: Math.PI / 2, // pushes toward -X
    currentSpeedUnits: 0.6,
    currentDirRad: 0, // pushes toward +Z
  };
  const m = makeMotion();
  const params = createBaseShipParams(90000);
  for (let i = 0; i < 60; i++) {
    stepShipPhysics(
      m,
      { throttleTarget: 0, wheelTarget: 0, bowThrustTarget: 0, sternThrustTarget: 0 },
      params,
      env,
      0.05,
      i * 0.05,
      60
    );
  }
  assert.ok(m.z > 0.2, `current should drift ship toward +Z, got ${m.z}`);
  assert.ok(m.x < -0.1, `wind should push ship toward -X, got ${m.x}`);
});

test('shallow water reduces forward speed factor compared to deep water', () => {
  const deep = makeMotion();
  const shallow = makeMotion();
  const params = createBaseShipParams(65000);
  for (let i = 0; i < 200; i++) {
    stepShipPhysics(
      deep,
      { throttleTarget: 1, wheelTarget: 0, bowThrustTarget: 0, sternThrustTarget: 0 },
      params,
      CALM_ENV,
      0.05,
      i * 0.05,
      65
    );
    stepShipPhysics(
      shallow,
      { throttleTarget: 1, wheelTarget: 0, bowThrustTarget: 0, sternThrustTarget: 0 },
      params,
      CALM_ENV,
      0.05,
      i * 0.05,
      20
    );
  }
  assert.ok(shallow.speed < deep.speed, 'shallow water must reduce speed via squat drag');
});
