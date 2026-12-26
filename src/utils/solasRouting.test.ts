import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateTravelSeconds, INDONESIAN_PORTS, PLAYER_CRUISE_SPEED_UNITS } from '../config/portsConfig';
import { computeCpa, computeSolasPassAsternRoute } from './solasRouting';

test('jarak antar pelabuhan berurutan sekitar 5 menit (Port 1 → Port 3 ≈ 10 menit)', () => {
  const p = INDONESIAN_PORTS;
  assert.equal(p.length, 5);
  for (let i = 0; i < 4; i++) {
    const sec = estimateTravelSeconds(p[i].x, p[i].z, p[i + 1].x, p[i + 1].z, PLAYER_CRUISE_SPEED_UNITS);
    assert.ok(sec >= 290 && sec <= 310, `Port ${i + 1} → ${i + 2} harus ~300 dtk, aktual ${sec.toFixed(1)}`);
  }
  const p1ToP3 = estimateTravelSeconds(p[0].x, p[0].z, p[2].x, p[2].z, PLAYER_CRUISE_SPEED_UNITS);
  assert.ok(p1ToP3 >= 580 && p1ToP3 <= 620, `Port 1 → Port 3 harus ~600 dtk, aktual ${p1ToP3.toFixed(1)}`);
});

test('computeCpa memprediksi titik tabrakan dua jalur yang bersilangan', () => {
  const res = computeCpa(0, 0, 0, 10, 150, 150, -10, 0);
  assert.ok(res.tcpaSec > 10 && res.tcpaSec < 20);
  assert.ok(res.cpaDist < 5);
});

test('computeSolasPassAsternRoute membelokkan haluan sedikit ke KANAN ketika kapal AI memotong', () => {
  const sol = computeSolasPassAsternRoute({
    playerX: 0,
    playerZ: 0,
    playerSpeed: 12,
    targetX: 0,
    targetZ: 1000,
    traffic: [
      {
        id: 'ai-cross',
        name: 'MV Nusantara',
        x: 160,
        z: 180,
        vx: -10,
        vz: 0,
        headingRad: -Math.PI / 2,
        halfLen: 23,
      },
    ],
  });
  assert.equal(sol.avoiding, true);
  assert.ok(sol.starboardDeflectionDeg >= 6 && sol.starboardDeflectionDeg <= 40);
  assert.ok(sol.steeredHeadingRad < sol.directHeadingRad, 'Belok kanan mengurangi headingRad di konvensi game');
  assert.equal(sol.threatName, 'MV Nusantara');
  assert.ok(sol.detourWaypointX !== null && sol.detourWaypointZ !== null);
});

test('computeSolasPassAsternRoute tetap lurus bila tidak ada ancaman', () => {
  const sol = computeSolasPassAsternRoute({
    playerX: 0,
    playerZ: 0,
    playerSpeed: 12,
    targetX: 0,
    targetZ: 1000,
    traffic: [
      { id: 'far', name: 'Far Ship', x: 800, z: 200, vx: 5, vz: 0, headingRad: Math.PI / 2, halfLen: 20 },
    ],
  });
  assert.equal(sol.avoiding, false);
  assert.equal(sol.starboardDeflectionDeg, 0);
});
