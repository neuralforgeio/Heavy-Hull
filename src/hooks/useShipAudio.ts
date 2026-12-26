import { useEffect, useRef } from 'react';
import { AUDIO_CONFIG } from '../config/audioConfig';
import { SHIP_CONFIG } from '../config/shipConfig';
import { shipPhysicsBridge } from '../game/shipPhysicsBridge';
import { useGameStore } from '../store/useGameStore';
import { HORN_ENVELOPE_CONFIG, detectActiveAudioRange } from '../utils/hornEnvelope';
import type { HornTrimBounds } from '../utils/hornEnvelope';

interface HornChannelState {
  gain: GainNode;
  source: AudioBufferSourceNode | null;
  stopTimer: number | null;
  active: boolean;
}

interface AudioNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  engineGain: GainNode;
  oceanGain: GainNode;
  hornBuffer: AudioBuffer | null;
  hornTrim: HornTrimBounds;
  playerHorn: HornChannelState;
  aiHorn: HornChannelState;
  engineOsc1?: OscillatorNode;
  engineOsc2?: OscillatorNode;
  engineFilter?: BiquadFilterNode;
  oceanSource?: AudioBufferSourceNode;
  customEngineEl?: HTMLAudioElement;
  customOceanEl?: HTMLAudioElement;
  aiSynthPlaying?: boolean;
  playerSynthGain?: GainNode | null;
  playerSynthOscs?: OscillatorNode[];
}

function createNoiseBuffer(ctx: AudioContext, durationSec = 4): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * durationSec;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (lastOut + 0.02 * white) / 1.02;
    lastOut = data[i];
    data[i] *= 2.4;
  }
  return buffer;
}

function computeHornGain(distance: number): number {
  const { hornNearDistance, hornFarDistance, hornMaxVolume, hornMinVolume } = AUDIO_CONFIG;
  const t = Math.max(0, Math.min(1, (distance - hornNearDistance) / (hornFarDistance - hornNearDistance)));
  const falloff = Math.pow(1 - t, 1.35);
  return hornMinVolume + falloff * (hornMaxVolume - hornMinVolume);
}

async function hasPlayableAudioFile(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') ?? '';
    return contentType.startsWith('audio/') || contentType === 'application/octet-stream';
  } catch {
    return false;
  }
}

async function loadDecodedHornBuffer(
  ctx: AudioContext,
  url: string
): Promise<{ buffer: AudioBuffer; trim: HornTrimBounds } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arr);
    const channelData = buffer.getChannelData(0);
    const trim = detectActiveAudioRange(channelData, buffer.sampleRate);
    return { buffer, trim };
  } catch {
    return null;
  }
}

function startHornVoice(nodes: AudioNodes, ch: HornChannelState, targetVol: number) {
  const { ctx, hornBuffer, hornTrim } = nodes;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  // Batalkan timer stop jika pemain menekan klakson lagi saat masih fade-out!
  if (ch.stopTimer !== null) {
    window.clearTimeout(ch.stopTimer);
    ch.stopTimer = null;
  }

  const now = ctx.currentTime;
  const safeVol = Math.max(0.001, targetVol);

  if (hornBuffer) {
    if (!ch.source) {
      const src = ctx.createBufferSource();
      src.buffer = hornBuffer;
      src.loop = true;
      // Mulai tepat di awal bunyi aktif (memotong jeda hening 0..0.64s agar LANGSUNG bunyi!)
      src.loopStart = hornTrim.loopStartSec;
      src.loopEnd = hornTrim.loopEndSec;
      src.connect(ch.gain);
      src.start(now, hornTrim.startSec);
      ch.source = src;
      ch.gain.gain.cancelScheduledValues(now);
      ch.gain.gain.setValueAtTime(0.0008, now);
      ch.gain.gain.linearRampToValueAtTime(safeVol, now + HORN_ENVELOPE_CONFIG.attackSec);
    } else {
      // Sudah sedang fade-out => naikkan kembali secara mulus tanpa jeda atau bunyi klik
      ch.gain.gain.cancelScheduledValues(now);
      ch.gain.gain.setValueAtTime(Math.max(0.0008, ch.gain.gain.value), now);
      ch.gain.gain.linearRampToValueAtTime(safeVol, now + HORN_ENVELOPE_CONFIG.attackSec);
    }
    ch.active = true;
    return;
  }

  // Fallback sintetis foghorn dua nada bila file MP3 gagal didekode
  if (ch === nodes.playerHorn) {
    if (!nodes.playerSynthOscs || nodes.playerSynthOscs.length === 0) {
      const envGain = ctx.createGain();
      envGain.gain.setValueAtTime(0.0008, now);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(480, now);
      envGain.connect(filter);
      filter.connect(ch.gain);
      const oscs = [90, 113, 180].map((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 2 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime(idx === 1 ? -4 : 0, now);
        osc.connect(envGain);
        osc.start(now);
        return osc;
      });
      nodes.playerSynthGain = envGain;
      nodes.playerSynthOscs = oscs;
    }
    ch.gain.gain.cancelScheduledValues(now);
    ch.gain.gain.setValueAtTime(Math.max(0.0008, ch.gain.gain.value), now);
    ch.gain.gain.linearRampToValueAtTime(safeVol, now + HORN_ENVELOPE_CONFIG.attackSec);
    if (nodes.playerSynthGain) {
      nodes.playerSynthGain.gain.cancelScheduledValues(now);
      nodes.playerSynthGain.gain.setValueAtTime(0.7, now);
    }
    ch.active = true;
  }
}

function fadeOutHornVoice(nodes: AudioNodes, ch: HornChannelState) {
  if (!ch.active && !ch.source && !nodes.playerSynthOscs?.length) return;
  ch.active = false;
  const now = nodes.ctx.currentTime;

  // Peluruhan eksponensial halus saat dilepas — TIDAK PERNAH diputus kasar!
  ch.gain.gain.cancelScheduledValues(now);
  ch.gain.gain.setValueAtTime(Math.max(0.0005, ch.gain.gain.value), now);
  ch.gain.gain.setTargetAtTime(0.0001, now, HORN_ENVELOPE_CONFIG.releaseTimeConstantSec);

  if (ch.stopTimer !== null) window.clearTimeout(ch.stopTimer);
  ch.stopTimer = window.setTimeout(() => {
    ch.stopTimer = null;
    if (ch.active) return;
    if (ch.source) {
      try {
        ch.source.stop();
        ch.source.disconnect();
      } catch {
        // ignore
      }
      ch.source = null;
    }
    if (ch === nodes.playerHorn && nodes.playerSynthOscs) {
      nodes.playerSynthOscs.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      });
      nodes.playerSynthOscs = undefined;
      nodes.playerSynthGain = null;
    }
    ch.gain.gain.setValueAtTime(0, nodes.ctx.currentTime);
  }, Math.round(HORN_ENVELOPE_CONFIG.releaseTailSec * 1000));
}

function playSynthFoghorn(ctx: AudioContext, destination: AudioNode, onDone: () => void) {
  const now = ctx.currentTime;
  const duration = 2.6;
  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.001, now);
  envGain.gain.exponentialRampToValueAtTime(0.75, now + 0.14);
  envGain.gain.setValueAtTime(0.68, now + duration - 0.85);
  envGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(480, now);
  envGain.connect(filter);
  filter.connect(destination);

  [90, 113, 180].forEach((f, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx === 2 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(f, now);
    osc.detune.setValueAtTime(idx === 1 ? -4 : 0, now);
    osc.connect(envGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  });
  window.setTimeout(onDone, duration * 1000);
}

/**
 * Audio kapal real-time:
 * - Klakson (horn) menggunakan Web Audio `AudioBuffer` yang sudah dipangkas jeda diam awalnya
 *   dan dipicu SECARA SINKRON melalui `useGameStore.subscribe` sehingga LANGSUNG bunyi saat ditekan
 *   dan MENGHILANG PERLAHAN (smooth exponential fade-out ~1.0s) saat dilepas!
 */
export function useShipAudio() {
  const hornCount = useGameStore((s) => s.hornCount);
  const nodesRef = useRef<AudioNodes | null>(null);
  const initializingRef = useRef(false);
  const lastHornRef = useRef(0);

  const ensureAudioReady = async (): Promise<AudioNodes | null> => {
    if (nodesRef.current) {
      if (nodesRef.current.ctx.state === 'suspended') {
        await nodesRef.current.ctx.resume().catch(() => {});
      }
      return nodesRef.current;
    }
    if (initializingRef.current) return null;
    initializingRef.current = true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      initializingRef.current = false;
      return null;
    }

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = AUDIO_CONFIG.masterVolume;
    masterGain.connect(ctx.destination);

    const playerHornGain = ctx.createGain();
    playerHornGain.gain.value = 0;
    playerHornGain.connect(ctx.destination);

    const aiHornGain = ctx.createGain();
    aiHornGain.gain.value = 0;
    aiHornGain.connect(ctx.destination);

    const engineGain = ctx.createGain();
    engineGain.gain.value = AUDIO_CONFIG.engineBaseVolume;
    engineGain.connect(masterGain);

    const oceanGain = ctx.createGain();
    oceanGain.gain.value = AUDIO_CONFIG.oceanVolume;
    oceanGain.connect(masterGain);

    const [hasEngineFile, hasOceanFile, decodedHorn] = await Promise.all([
      hasPlayableAudioFile(AUDIO_CONFIG.engineLoopUrl),
      hasPlayableAudioFile(AUDIO_CONFIG.oceanLoopUrl),
      loadDecodedHornBuffer(ctx, AUDIO_CONFIG.hornUrl),
    ]);

    const nodes: AudioNodes = {
      ctx,
      masterGain,
      engineGain,
      oceanGain,
      hornBuffer: decodedHorn?.buffer ?? null,
      hornTrim: decodedHorn?.trim ?? { startSec: 0, loopStartSec: 0.2, loopEndSec: 2.0, endSec: 2.5 },
      playerHorn: { gain: playerHornGain, source: null, stopTimer: null, active: false },
      aiHorn: { gain: aiHornGain, source: null, stopTimer: null, active: false },
    };

    if (hasEngineFile) {
      const engineEl = new Audio(AUDIO_CONFIG.engineLoopUrl);
      engineEl.loop = true;
      engineEl.preload = 'auto';
      const src = ctx.createMediaElementSource(engineEl);
      src.connect(engineGain);
      nodes.customEngineEl = engineEl;
      void engineEl.play().catch(() => {});
    } else {
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 115;
      engineFilter.Q.value = 2.2;
      engineFilter.connect(engineGain);
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 34;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 68;
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.45;
      osc1.connect(engineFilter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      osc1.start();
      osc2.start();
      nodes.engineOsc1 = osc1;
      nodes.engineOsc2 = osc2;
      nodes.engineFilter = engineFilter;
    }

    if (hasOceanFile) {
      const oceanEl = new Audio(AUDIO_CONFIG.oceanLoopUrl);
      oceanEl.loop = true;
      oceanEl.preload = 'auto';
      const src = ctx.createMediaElementSource(oceanEl);
      src.connect(oceanGain);
      nodes.customOceanEl = oceanEl;
      void oceanEl.play().catch(() => {});
    } else {
      const noiseBuffer = createNoiseBuffer(ctx, 4);
      const oceanSource = ctx.createBufferSource();
      oceanSource.buffer = noiseBuffer;
      oceanSource.loop = true;
      const oceanFilter = ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 340;
      oceanSource.connect(oceanFilter);
      oceanFilter.connect(oceanGain);
      oceanSource.start();
      nodes.oceanSource = oceanSource;
    }

    nodesRef.current = nodes;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    // Jika pemain sedang menahan tombol klakson saat audio baru saja siap, langsung bunyikan!
    const st = useGameStore.getState();
    if (st.hornHolding) {
      const vol = computeHornGain(st.cameraDistance) * st.audioSettings.horn * st.audioSettings.master;
      startHornVoice(nodes, nodes.playerHorn, vol);
    }

    initializingRef.current = false;
    return nodes;
  };

  useEffect(() => {
    void ensureAudioReady();
    const unlock = () => {
      void ensureAudioReady();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reaksi INSTAN (0ms!) saat pemain menekan atau melepas klakson (tombol / keyboard H)
  useEffect(() => {
    let prevHolding = useGameStore.getState().hornHolding;
    const unsub = useGameStore.subscribe((state) => {
      if (state.hornHolding === prevHolding) return;
      prevHolding = state.hornHolding;
      const nodes = nodesRef.current;
      if (state.hornHolding) {
        if (nodes) {
          const vol =
            computeHornGain(state.cameraDistance) * state.audioSettings.horn * state.audioSettings.master;
          startHornVoice(nodes, nodes.playerHorn, vol);
        } else {
          void ensureAudioReady();
        }
      } else if (nodes) {
        fadeOutHornVoice(nodes, nodes.playerHorn);
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (hornCount === 0 || hornCount === lastHornRef.current) return;
    lastHornRef.current = hornCount;
    useGameStore.getState().setHornHolding(true);
    window.setTimeout(() => useGameStore.getState().setHornHolding(false), 2000);
  }, [hornCount]);

  // Modulasi volume mesin, ombak, jarak klakson & klakson peringatan AI-USS
  useEffect(() => {
    const interval = window.setInterval(() => {
      const nodes = nodesRef.current;
      if (!nodes) return;
      const state = useGameStore.getState();
      const { speedUnits } = state.telemetry;
      const ratio = Math.min(1, Math.abs(speedUnits) / SHIP_CONFIG.physics.maxForwardSpeed);
      const now = nodes.ctx.currentTime;
      const aud = state.audioSettings;

      nodes.masterGain.gain.setTargetAtTime(AUDIO_CONFIG.masterVolume * aud.master, now, 0.1);
      const targetEngineVol =
        (AUDIO_CONFIG.engineBaseVolume +
          ratio * (AUDIO_CONFIG.engineMaxVolume - AUDIO_CONFIG.engineBaseVolume)) *
        aud.engine;
      nodes.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.12);

      // Update volume jarak kamera saat klakson pemain masih ditahan
      if (nodes.playerHorn.active && state.hornHolding) {
        const targetHornVol = computeHornGain(state.cameraDistance) * aud.horn * aud.master;
        nodes.playerHorn.gain.gain.setTargetAtTime(targetHornVol, now, 0.06);
      }

      // Klakson AI-USS (otomatis mati saat mendekat membantu!)
      const aiActive = shipPhysicsBridge.aiHornActive && !shipPhysicsBridge.aiAssisting;
      const aiVol = computeHornGain(shipPhysicsBridge.aiHornDistance) * 0.9 * aud.horn * aud.master;
      if (aiActive) {
        if (nodes.hornBuffer) {
          if (!nodes.aiHorn.active) startHornVoice(nodes, nodes.aiHorn, aiVol);
          else nodes.aiHorn.gain.gain.setTargetAtTime(aiVol, now, 0.08);
        } else if (!nodes.aiSynthPlaying) {
          nodes.aiSynthPlaying = true;
          nodes.aiHorn.gain.gain.setTargetAtTime(aiVol, now, 0.06);
          playSynthFoghorn(nodes.ctx, nodes.aiHorn.gain, () => {
            nodes.aiSynthPlaying = false;
          });
        }
      } else if (nodes.aiHorn.active) {
        fadeOutHornVoice(nodes, nodes.aiHorn);
      }

      if (nodes.customEngineEl) {
        nodes.customEngineEl.playbackRate =
          AUDIO_CONFIG.engineMinRate +
          ratio * (AUDIO_CONFIG.engineMaxRate - AUDIO_CONFIG.engineMinRate);
      } else if (nodes.engineOsc1 && nodes.engineOsc2 && nodes.engineFilter) {
        const baseFreq = 32 + ratio * 26;
        nodes.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.12);
        nodes.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.12);
        nodes.engineFilter.frequency.setTargetAtTime(105 + ratio * 155, now, 0.15);
      }

      const targetOceanVol = AUDIO_CONFIG.oceanVolume * (0.85 + ratio * 0.65) * aud.ocean;
      nodes.oceanGain.gain.setTargetAtTime(targetOceanVol, now, 0.2);
    }, 80);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      const nodes = nodesRef.current;
      if (nodes) {
        if (nodes.playerHorn.stopTimer) window.clearTimeout(nodes.playerHorn.stopTimer);
        if (nodes.aiHorn.stopTimer) window.clearTimeout(nodes.aiHorn.stopTimer);
        nodes.customEngineEl?.pause();
        nodes.customOceanEl?.pause();
        void nodes.ctx.close();
        nodesRef.current = null;
      }
    };
  }, []);
}
