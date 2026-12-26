import assert from 'node:assert/strict';
import test from 'node:test';
import { worldToMaritimeCoords } from './geoCoords';

test('worldToMaritimeCoords menghasilkan format LS/BT Indonesia & pelabuhan terdekat', () => {
  const c = worldToMaritimeCoords(-290, 360);
  assert.match(c.latLabel, /LS|LU/);
  assert.match(c.lonLabel, /BT|BB/);
  assert.equal(c.nearestPortName, 'Pelabuhan Tanjung Priok');
  assert.ok(Number(c.nearestPortKm) < 0.05);
  assert.match(c.speechLabel, /derajat/);
});
