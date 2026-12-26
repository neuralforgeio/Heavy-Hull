import assert from 'node:assert/strict';
import test from 'node:test';
import { INDONESIAN_PORTS } from '../config/portsConfig';
import { resolveAllWorldCollisions, resolveShipPairCollision, resolveShipPortCollision } from './collisionSolver';
import type { LiveShipPhysics } from './shipPhysicsBridge';

function makeShip(overrides: Partial<LiveShipPhysics> = {}): LiveShipPhysics {
  return {
    id: 'test-a',
    name: 'Ship A',
    imoNumber: '9000001',
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: 0,
    yawRate: 0,
    speed: 0,
    swaySpeed: 0,
    bowActualThrust: 0,
    sternActualThrust: 0,
    halfLen: 20,
    halfBeam: 4,
    mass: 50000,
    damagePct: 0,
    sinkDepth: 0,
    listAngle: 0,
    sinking: false,
    scraping: false,
    impulseX: 0,
    impulseZ: 0,
    impulseYaw: 0,
    impulseRoll: 0,
    scrapeFlash: 0,
    marks: [],
    ...overrides,
  };
}

test('resolveShipPairCollision memisahkan dua kapal dan menerapkan hukum impuls bermassa', () => {
  const heavy = makeShip({ id: 'heavy', name: 'Tanker', x: 0, z: 0, vx: 6, mass: 80000 });
  const light = makeShip({ id: 'light', name: 'Tugboat', x: 5, z: 0, vx: -6, mass: 8000 });

  const ev = resolveShipPairCollision(heavy, light, 0.016);
  assert.ok(ev, 'Tabrakan wajib terdeteksi');
  assert.equal(ev.severe, true);
  assert.ok(light.x > heavy.x + 5, 'Kapal harus terdorong terpisah');
  assert.ok(Math.abs(light.impulseX) > Math.abs(heavy.impulseX), 'Kapal lebih ringan harus menerima perubahan kecepatan lebih besar');
  assert.ok(light.damagePct > heavy.damagePct, 'Kapal lebih ringan menerima kerusakan lebih besar');
});

test('resolveShipPairCollision memicu status tenggelam & Mayday ID saat kerusakan >= 75%', () => {
  const a = makeShip({ id: 'victim', x: 0, z: 0, vx: 10, damagePct: 68 });
  const b = makeShip({ id: 'other', x: 4, z: 0, vx: -10 });

  const ev = resolveShipPairCollision(a, b, 0.016);
  assert.ok(ev);
  assert.equal(a.sinking, true);
  assert.ok(ev.newlySinkingIds.includes('victim'));
});

test('resolveShipPortCollision mencegah kapal menembus daratan & dermaga pelabuhan', () => {
  const port = INDONESIAN_PORTS[0];
  const ship = makeShip({ id: 'player', x: port.x, z: port.z, vx: -4, vz: 4 });
  const ev = resolveShipPortCollision(ship, port, 0.016);
  assert.ok(ev);
  assert.equal(ev.type, 'ship_port');
  assert.ok(ship.scraping);
});

test('resolveAllWorldCollisions memeriksa seluruh pasangan N×N kapal secara serentak', () => {
  const s1 = makeShip({ id: 's1', x: 0, z: 0, vx: 5 });
  const s2 = makeShip({ id: 's2', x: 4, z: 0, vx: -5 });
  const s3 = makeShip({ id: 's3', x: 500, z: 500 });
  const events = resolveAllWorldCollisions([s1, s2, s3], 0.016, INDONESIAN_PORTS);
  assert.equal(events.length, 1);
  assert.equal(s3.scraping, false);
});
