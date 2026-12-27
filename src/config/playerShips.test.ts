import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_SHIPS } from './playerShips';

test('every playable ship has valid finite bridgeEyeLocal outside deck zero and KRI Golok clears bridge glass', () => {
  for (const ship of PLAYER_SHIPS) {
    const [x, y, z] = ship.bridgeEyeLocal;
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    assert.ok(y >= 4.0, `${ship.id} bridge eye too low: ${y}`);
    assert.ok(Math.abs(z) <= ship.targetLength * 0.5, `${ship.id} bridge eye outside hull length`);
  }
  const golok = PLAYER_SHIPS.find((s) => s.id === 'kri-golok');
  assert.ok(golok && golok.bridgeEyeLocal[2] > 2.1, 'KRI Golok camera must sit forward of window glass (z > 2.1)');
  assert.ok(golok && golok.bridgeEyeLocal[1] > 5.5, 'KRI Golok camera must align with front window glass (y > 5.5)');
});
