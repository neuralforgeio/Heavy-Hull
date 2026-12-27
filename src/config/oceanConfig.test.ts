import { sampleSeaState } from './oceanConfig';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OCEAN_WAVES,
  sampleOceanGerstner,
  sampleOceanHeight,
  sampleOceanNormal,
  sampleOceanOrbitalVelocity,
  sampleSeaDepth,
} from './oceanConfig';

test('Gerstner ocean spectrum has 8 normalized directional waves without self-intersection', () => {
  assert.equal(OCEAN_WAVES.length, 8);
  const steepSum = OCEAN_WAVES.reduce((acc, w) => acc + w.steepness, 0);
  assert.ok(steepSum < 1.0, `sum of steepness must stay < 1.0, got ${steepSum}`);
  for (const w of OCEAN_WAVES) {
    const len = Math.hypot(w.dirX, w.dirZ);
    assert.ok(Math.abs(len - 1) < 1e-4);
    assert.ok(w.amplitude > 0 && w.frequency > 0 && w.speed > 0);
  }
});

test('sampleOceanGerstner, height, normal, and orbital velocity produce valid finite physical outputs', () => {
  const g = sampleOceanGerstner(42, -18, 3.5);
  assert.ok(Number.isFinite(g.height) && Number.isFinite(g.dispX) && Number.isFinite(g.dispZ));
  assert.ok(g.ny > 0.5, 'normal must point generally upward');
  assert.ok(Math.abs(Math.hypot(g.nx, g.ny, g.nz) - 1) < 1e-3);

  const h = sampleOceanHeight(42, -18, 3.5);
  assert.ok(Math.abs(h) < 3.5);

  const n = sampleOceanNormal(42, -18, 3.5);
  assert.ok(Math.abs(Math.hypot(n.nx, n.ny, n.nz) - 1) < 1e-3);

  const v = sampleOceanOrbitalVelocity(42, -18, 3.5);
  assert.ok(Number.isFinite(v.vx) && Number.isFinite(v.vy) && Number.isFinite(v.vz));
});

test('sampleSeaDepth always stays within realistic 18m..92m bathymetry bounds', () => {
  for (let x = -1500; x <= 1500; x += 300) {
    for (let z = -1500; z <= 1500; z += 300) {
      const d = sampleSeaDepth(x, z);
      assert.ok(d >= 18 && d <= 92, `depth out of range: ${d}`);
    }
  }
});


test('sampleSeaState lebih sering sedang ke tinggi dibanding datar', () => {
  let calm = 0;
  let total = 200;
  for (let i = 0; i < total; i++) {
    const s = sampleSeaState(i * 7.3);
    if (s.label === 'Datar') calm++;
  }
  assert.ok(calm / total < 0.30, `Laut datar terlalu sering: ${calm}/${total}`);
});

test('Gerstner waves avoid Nyquist aliasing and self-intersection at peak waveScale', () => {
  const cellSize = 2000 / 240; // ~8.33u grid cell
  const nyquistMinWavelength = cellSize * 2.5;
  for (const w of OCEAN_WAVES) {
    const wavelength = (Math.PI * 2) / w.frequency;
    assert.ok(
      wavelength >= nyquistMinWavelength,
      `Wave wavelength ${wavelength.toFixed(1)}u is below safe Nyquist ${nyquistMinWavelength.toFixed(1)}u`
    );
  }
  const peakScale = sampleSeaState(10).waveScale;
  const maxSteepSum = OCEAN_WAVES.reduce((acc, w) => acc + w.frequency * w.steepness * Math.max(peakScale, 1.62), 0);
  assert.ok(maxSteepSum < 0.75, `k*Q*A sum too steep: ${maxSteepSum}`);
});
