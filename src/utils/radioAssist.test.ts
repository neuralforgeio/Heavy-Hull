import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAssistSideId, resolveAssistSide } from './radioAssist';

test('resolveAssistSide preserves escort_starboard when leak message omits side', () => {
  const side = resolveAssistSide(
    'AI-USS, kami mendeteksi kebocoran lambung, mohon segera merapat memakai thruster untuk membantu kami. Ganti.',
    'escort_starboard'
  );
  assert.equal(side, 'escort_starboard');
  assert.equal(describeAssistSideId(side), 'di sisi kanan');
});

test('resolveAssistSide preserves escort_port and escort_ahead when ordered earlier', () => {
  assert.equal(resolveAssistSide('Ada kebocoran lambung!', 'escort_port'), 'escort_port');
  assert.equal(resolveAssistSide('Mesin utama bermasalah!', 'escort_ahead'), 'escort_ahead');
});

test('resolveAssistSide honors explicit side words in emergency message', () => {
  assert.equal(resolveAssistSide('Tolong merapat di sisi kanan!', 'escort_port'), 'escort_starboard');
  assert.equal(resolveAssistSide('Mohon bantu di sebelah kiri', 'escort_starboard'), 'escort_port');
});
