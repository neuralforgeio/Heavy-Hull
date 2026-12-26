import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canStartSpeaking,
  cleanTextForSpeech,
  estimateSpeechDurationMs,
  pickBestIndonesianVoices,
  scoreIndonesianVoice,
  sliceTextAtProgress,
  sliceTextFromSpokenBoundary,
} from './radioSync';
import { RADIO_VESSELS, filterVesselsByQuery, findVesselByHtNumber } from './radioDirectory';

test('Indonesian voices always beat English voices regardless of vendor (including Google ID)', () => {
  const voices = [
    { name: 'Microsoft David Desktop', lang: 'en-US', localService: true },
    { name: 'Google Bahasa Indonesia', lang: 'id-ID', localService: false },
    { name: 'Microsoft Ardi Online (Natural)', lang: 'id-ID', localService: false },
  ];
  assert.ok(scoreIndonesianVoice(voices[1]) > scoreIndonesianVoice(voices[0]));
  assert.ok(scoreIndonesianVoice(voices[2]) > scoreIndonesianVoice(voices[1]));

  const picked = pickBestIndonesianVoices(voices);
  assert.equal(picked.hasNativeIndonesian, true);
  assert.equal(picked.primary?.name, 'Microsoft Ardi Online (Natural)');
  assert.equal(picked.secondary?.name, 'Google Bahasa Indonesia');
});

test('cleanTextForSpeech normalizes Indonesian radio jargon cleanly without stiff hyphens', () => {
  const out = cleanTextForSpeech('AI-USS, pindah ke CH 06 haluan 045° laju 10.5 kn');
  assert.match(out, /kanal nol enam/i);
  assert.match(out, /nol empat lima derajat/i);
  assert.match(out, /10 koma 5 knot/i);
});

test('sliceTextAtProgress and boundary reveal whole words smoothly', () => {
  const text = 'Diterima darurat! Kami segera merapat memakai thruster.';
  assert.equal(sliceTextAtProgress(text, 0), '');
  assert.equal(sliceTextAtProgress(text, 1), text);
  const mid = sliceTextAtProgress(text, 0.35);
  assert.ok(mid.length > 0 && mid.length < text.length);
  // Tidak boleh memotong kata di tengah
  assert.ok(text.startsWith(mid));
  const afterChar = text[mid.length];
  assert.ok(afterChar === ' ' || afterChar === undefined);

  const bound = sliceTextFromSpokenBoundary(text, text, 18, 4);
  assert.ok(bound.includes('Kami'));
});

test('turn-taking prevents interrupting active speaker', () => {
  assert.equal(canStartSpeaking('idle', 'player'), true);
  assert.equal(canStartSpeaking('ai_speaking', 'player'), false);
  assert.equal(canStartSpeaking('player_speaking', 'player'), false);
  assert.equal(canStartSpeaking('player_speaking', 'ai'), false);
  assert.equal(canStartSpeaking('waiting_reply', 'ai'), true);
});

test('estimateSpeechDurationMs scales naturally with text length and punctuation', () => {
  const shortMs = estimateSpeechDurationMs('Ganti.');
  const longMs = estimateSpeechDurationMs('Diterima darurat! Kami segera merapat di sisi kiri. Aktifkan pompa, ganti.');
  assert.ok(longMs > shortMs * 4);
});

test('every vessel has a unique HT number and working channel', () => {
  const numbers = new Set(RADIO_VESSELS.map((v) => v.htNumber));
  const channels = new Set(RADIO_VESSELS.map((v) => v.workingChannel));
  assert.equal(numbers.size, RADIO_VESSELS.length);
  assert.equal(channels.size, RADIO_VESSELS.length);
  assert.equal(findVesselByHtNumber('2406')?.id, 'ai-uss');
  assert.equal(findVesselByHtNumber('9001')?.id, 'port-priok');
  assert.equal(findVesselByHtNumber('9401013'), undefined); // pemain sendiri
  const imos = new Set(RADIO_VESSELS.map((v) => v.imoNumber));
  assert.equal(imos.size, RADIO_VESSELS.length, 'Setiap kapal & pelabuhan wajib punya nomor IMO/kode unik');
  assert.equal(filterVesselsByQuery('3108').length, 1);
});

import { resolveMaleVoicePitch } from './radioSync';
import { TRAFFIC_CONTAINER_FLEET } from '../game/trafficFleet';

test('male Indonesian voice always beats female Indonesian voice when both exist', () => {
  const female = { name: 'Microsoft Gadis Online (Natural)', lang: 'id-ID' };
  const male = { name: 'Microsoft Ardi Online (Natural)', lang: 'id-ID' };
  assert.ok(scoreIndonesianVoice(male) > scoreIndonesianVoice(female));
});

test('resolveMaleVoicePitch shifts female Google Bahasa Indonesia cleanly to male register', () => {
  const googleId = { name: 'Google Bahasa Indonesia', lang: 'id-ID' };
  const ardi = { name: 'Microsoft Ardi Online (Natural)', lang: 'id-ID' };
  const googlePlayerPitch = resolveMaleVoicePitch(googleId, 'player');
  const googleAiPitch = resolveMaleVoicePitch(googleId, 'ai', 0.88);
  const ardiPlayerPitch = resolveMaleVoicePitch(ardi, 'player');
  assert.ok(googlePlayerPitch <= 0.86, `expected shifted player pitch, got ${googlePlayerPitch}`);
  assert.ok(googleAiPitch <= 0.83, `expected shifted ai pitch, got ${googleAiPitch}`);
  assert.ok(ardiPlayerPitch >= 0.94, `expected natural male pitch, got ${ardiPlayerPitch}`);
});

test('all 5 AI container traffic ships are registered in the HT directory with unique channels', () => {
  assert.equal(TRAFFIC_CONTAINER_FLEET.length, 6);
  for (const ship of TRAFFIC_CONTAINER_FLEET) {
    assert.equal(findVesselByHtNumber(ship.htNumber)?.id, ship.id);
  }
  assert.equal(RADIO_VESSELS.length, 12);
});
