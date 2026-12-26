import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCollisionWarning, pickCollisionMessage } from './collisionWarning';

test('AI apologizes when AI is moving toward a stopped player', () => {
  const res = evaluateCollisionWarning(
    { x: 0, z: 0, vx: 0, vz: 0, halfLen: 22, halfBeam: 4.1 },
    { x: 0, z: 80, vx: 0, vz: -7, halfLen: 29, halfBeam: 7.6 }
  );
  assert.equal(res.risk, true);
  assert.equal(res.fault, 'ai_at_fault');
  const msg = pickCollisionMessage('ai_at_fault', 0);
  assert.match(msg, /maaf/i);
});

test('AI gets angry when player speeds straight toward a stopped AI ship', () => {
  const res = evaluateCollisionWarning(
    { x: 0, z: 0, vx: 0, vz: 10, halfLen: 22, halfBeam: 4.1 },
    { x: 0, z: 80, vx: 0, vz: 0, halfLen: 29, halfBeam: 7.6 }
  );
  assert.equal(res.risk, true);
  assert.equal(res.fault, 'player_at_fault');
  const msg = pickCollisionMessage('player_at_fault', 0);
  assert.match(msg, /hei|peringatan|apa-apaan/i);
});

test('no collision warning when ships are moving apart', () => {
  const res = evaluateCollisionWarning(
    { x: 0, z: 0, vx: 0, vz: -5, halfLen: 22, halfBeam: 4.1 },
    { x: 0, z: 80, vx: 0, vz: 5, halfLen: 29, halfBeam: 7.6 }
  );
  assert.equal(res.risk, false);
  assert.equal(res.fault, 'none');
});

test('no false collision alarm when AI gently approaches to assist', () => {
  const res = evaluateCollisionWarning(
    { x: 0, z: 0, vx: 0, vz: 0, halfLen: 22, halfBeam: 4.1 },
    { x: 55, z: 0, vx: -2.2, vz: 0, halfLen: 29, halfBeam: 7.6 },
    { isAssisting: true }
  );
  assert.equal(res.risk, false);
  assert.equal(res.fault, 'none');
});

test('AI never apologizes while assisting even at close range and fast closing speed', () => {
  const res = evaluateCollisionWarning(
    { x: 0, z: 0, vx: 0, vz: 0, halfLen: 22, halfBeam: 4.1 },
    { x: 28, z: 0, vx: -8.5, vz: 0, halfLen: 29, halfBeam: 7.6 },
    { isAssisting: true }
  );
  assert.equal(res.risk, false);
  assert.equal(res.fault, 'none');
});
