import type { IncomingMessage, ServerResponse } from 'node:http';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

interface TtsBody {
  text?: string;
  role?: 'player' | 'ai' | 'port' | 'mayday';
  voice?: string;
  pitch?: string;
  rate?: string;
}

function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<TtsBody> {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body as TtsBody);
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return Promise.resolve(JSON.parse(req.body) as TtsBody);
    } catch {
      return Promise.resolve({});
    }
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw ? (JSON.parse(raw) as TtsBody) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sanitizeVoice(voice?: string): 'id-ID-ArdiNeural' | 'id-ID-GadisNeural' {
  if (voice === 'id-ID-GadisNeural') return 'id-ID-GadisNeural';
  return 'id-ID-ArdiNeural';
}

function sanitizeProsody(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  return /^[+-]?\d{1,2}(Hz|%)$/.test(value) ? value : fallback;
}

function sanitizeSpeechText(raw: string): string {
  return raw
    .replace(/[<>&"'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700);
}

async function synthesizeOnce(
  text: string,
  voice: 'id-ID-ArdiNeural' | 'id-ID-GadisNeural',
  pitch: string,
  rate: string
): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  const chunks: Buffer[] = [];
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { pitch, rate });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (chunks.length > 0 && Buffer.concat(chunks).byteLength > 2048) {
          resolve();
        } else {
          reject(new Error('TTS timeout'));
        }
      }, 9500);
      audioStream.on('data', (c: Buffer) => chunks.push(c));
      audioStream.on('end', () => {
        clearTimeout(timer);
        resolve();
      });
      audioStream.on('error', (err: Error) => {
        clearTimeout(timer);
        // Jika Edge menutup WebSocket setelah hampir seluruh MP3 diterima, tetap gunakan audio itu.
        const total = Buffer.concat(chunks).byteLength;
        if (total >= 3072 && String(err?.message || '').includes('turn.end')) {
          resolve();
        } else {
          reject(err);
        }
      });
    });
    const mp3 = Buffer.concat(chunks);
    if (mp3.byteLength < 512) {
      throw new Error('Audio output too small');
    }
    return mp3;
  } finally {
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const text = sanitizeSpeechText(String(body.text ?? ''));
    if (!text) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Teks kosong' }));
      return;
    }

    const role = body.role ?? 'ai';
    const voice = sanitizeVoice(body.voice);
    const defaultPitch =
      role === 'player' ? '+0Hz' : role === 'mayday' ? '+4Hz' : role === 'port' ? '-2Hz' : '-5Hz';
    const defaultRate =
      role === 'mayday' ? '+4%' : role === 'player' ? '-2%' : role === 'port' ? '-3%' : '-4%';

    const pitch = sanitizeProsody(body.pitch, defaultPitch);
    const rate = sanitizeProsody(body.rate, defaultRate);

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const mp3 = await synthesizeOnce(text, voice, pitch, rate);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.end(mp3);
        return;
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 180 * (attempt + 1)));
      }
    }

    throw lastErr ?? new Error('TTS gagal setelah 3 percobaan');
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: (err as Error).message || 'TTS gagal' }));
  }
}
