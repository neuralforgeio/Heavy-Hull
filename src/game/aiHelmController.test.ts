import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAiHelmCommand } from './aiHelmController';

test('AI uses bow/stern thrusters and suppresses horn when closing to assist stopped player', () => {
  const out = computeAiHelmCommand({
    order: 'escort_port',
    aiX: 70,
    aiZ: 2,
    aiHeading: 0,
    aiSpeed: 0,
    aiSwaySpeed: 0,
    aiYawRate: 0,
    playerX: 0,
    playerZ: 0,
    playerHeading: 0,
    playerSpeed: 0,
    waypointX: 0,
    waypointZ: 0,
    avoiding: false,
    avoidTurnSign: 1,
    isAssisting: true,
    sinking: false,
    avoidanceRadius: 148,
    cruiseThrottle: 0.54,
    assistSideGap: 25,
  });

  assert.equal(out.isAssisting, true);
  assert.equal(out.suppressHorn, true, 'horn MUST be suppressed when AI approaches to assist');
  assert.equal(out.usingThrusters, true, 'AI must activate bow/stern thrusters to slide sideways');
  // Player port side is +X=25, AI is at +X=70 => AI needs to push toward -X (starboard) => positive bow+stern thrust!
  assert.ok(out.bowThrustTarget + out.sternThrustTarget > 0.2, 'thrusters must push AI closer toward port station');
});

test('AI closes beside stopped player smoothly without circling away forever', () => {
  const out = computeAiHelmCommand({
    order: 'escort_starboard',
    aiX: -95,
    aiZ: 5,
    aiHeading: 0.4,
    aiSpeed: 3.0,
    aiSwaySpeed: 0,
    aiYawRate: 0,
    playerX: 0,
    playerZ: 0,
    playerHeading: 0,
    playerSpeed: 0,
    waypointX: 0,
    waypointZ: 0,
    avoiding: false,
    avoidTurnSign: 1,
    isAssisting: true,
    sinking: false,
    avoidanceRadius: 148,
    cruiseThrottle: 0.54,
    assistSideGap: 25,
  });

  assert.equal(out.avoiding, false, 'AI must not enter avoidance loop when assisting player');
  assert.equal(out.suppressHorn, true);
  assert.equal(out.usingThrusters, true);
});

test('AI allows warning horn during normal patrol', () => {
  const out = computeAiHelmCommand({
    order: 'patrol',
    aiX: 250,
    aiZ: 200,
    aiHeading: 0,
    aiSpeed: 6,
    aiSwaySpeed: 0,
    aiYawRate: 0,
    playerX: 0,
    playerZ: 0,
    playerHeading: 0,
    playerSpeed: 0,
    waypointX: 300,
    waypointZ: 300,
    avoiding: false,
    avoidTurnSign: 1,
    isAssisting: false,
    sinking: false,
    avoidanceRadius: 148,
    cruiseThrottle: 0.54,
    assistSideGap: 25,
  });

  assert.equal(out.suppressHorn, false);
  assert.equal(out.isAssisting, false);
});
