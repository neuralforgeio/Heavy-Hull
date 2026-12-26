import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHornReleaseGain, detectActiveAudioRange } from './hornEnvelope';

test('detectActiveAudioRange trims leading and trailing silence accurately', () => {
  const sr = 1000;
  const totalSec = 5;
  const samples = new Float32Array(sr * totalSec);
  // Hening 0..0.65s, aktif 0.65..4.25s, hening 4.25..5.0s
  for (let i = 650; i < 4250; i++) {
    samples[i] = 0.6 * Math.sin((i / sr) * 2 * Math.PI * 100);
  }
  const bounds = detectActiveAudioRange(samples, sr, 0.05);
  assert.ok(bounds.startSec >= 0.6 && bounds.startSec <= 0.68, `unexpected startSec: ${bounds.startSec}`);
  assert.ok(bounds.endSec >= 4.2 && bounds.endSec <= 4.3, `unexpected endSec: ${bounds.endSec}`);
  assert.ok(bounds.loopStartSec > bounds.startSec);
  assert.ok(bounds.loopEndSec < bounds.endSec);
  assert.ok(bounds.loopEndSec > bounds.loopStartSec);
});

test('computeHornReleaseGain fades out smoothly and reaches zero after tail duration', () => {
  const g0 = computeHornReleaseGain(0.8, 0);
  const gMid = computeHornReleaseGain(0.8, 0.3);
  const gLate = computeHornReleaseGain(0.8, 0.8);
  const gEnd = computeHornReleaseGain(0.8, 1.5);
  assert.equal(g0, 0.8);
  assert.ok(gMid > 0.1 && gMid < g0, `expected smooth mid fade, got ${gMid}`);
  assert.ok(gLate > 0 && gLate < gMid, `expected continued fade, got ${gLate}`);
  assert.equal(gEnd, 0);
});
