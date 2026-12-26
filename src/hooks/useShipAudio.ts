import { useEffect, useRef } from 'react';
import { AUDIO_CONFIG } from '../config/audioConfig';
import { SHIP_CONFIG } from '../config/shipConfig';
import { shipPhysicsBridge } from '../game/shipPhysicsBridge';
import { useGameStore } from '../store/useGameStore';

interface AudioNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  engineGain: GainNode;
  oceanGain: GainNode;
  hornGain: GainNode; // Bypass masterGain agar klakson keras di jarak dekat
  aiHornGain: GainNode; // Jalur klakson otomatis AI-USS (file horn-ship.mp3 yang sama)
  engineOsc1?: OscillatorNode;
  engineOsc2?: OscillatorNode;
  engineFilter?: BiquadFilterNode;
  oceanSource?: AudioBufferSourceNode;
  customEngineEl?: HTMLAudioElement;
  customOceanEl?: HTMLAudioElement;
  hasHornFile: boolean;
  hornEl?: HTMLAudioElement;
  aiHornEl?: HTMLAudioElement;
  aiSynthPlaying?: boolean;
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

function playSynthFoghorn(ctx: AudioContext, destination: AudioNode, onDone: () => void) {
  const now = ctx.currentTime;
  const duration = 2.6;

  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.001, now);
  envGain.gain.exponentialRampToValueAtTime(0.75, now + 0.14);
  envGain.gain.setValueAtTime(0.68, now + duration - 0.55);
  envGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(480, now);

  envGain.connect(filter);
  filter.connect(destination);

  const freqs = [90, 113, 180];
  freqs.forEach((f, idx) => {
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
 * Audio selalu aktif otomatis tanpa tombol mute.
 * Klakson (horn) menggunakan `hornGain` terpisah yang mengikuti jarak kamera ke kapal:
 * semakin dekat kamera semakin keras, semakin jauh semakin pelan.
 */
export function useShipAudio() {
  const hornCount = useGameStore((s) => s.hornCount);
  const setHornActive = useGameStore((s) => s.setHornActive);
  const nodesRef = useRef<AudioNodes | null>(null);
  const initializingRef = useRef(false);
  const lastHornRef = useRef(0);

  const ensureAudioReady = async (): Promise<AudioNodes | null> => {
    if (nodesRef.current) {
      if (nodesRef.current.ctx.state === 'suspended') {
        await nodesRef.current.ctx.resume().catch(() => {});
      }
      nodesRef.current.customEngineEl?.play().catch(() => {});
      nodesRef.current.customOceanEl?.play().catch(() => {});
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

    // Jalur khusus klakson langsung ke destination agar tidak ikut dikecilkan masterVolume
    const hornGain = ctx.createGain();
    hornGain.gain.value = computeHornGain(useGameStore.getState().cameraDistance);
    hornGain.connect(ctx.destination);

    const aiHornGain = ctx.createGain();
    aiHornGain.gain.value = 0;
    aiHornGain.connect(ctx.destination);

    const engineGain = ctx.createGain();
    engineGain.gain.value = AUDIO_CONFIG.engineBaseVolume;
    engineGain.connect(masterGain);

    const oceanGain = ctx.createGain();
    oceanGain.gain.value = AUDIO_CONFIG.oceanVolume;
    oceanGain.connect(masterGain);

    const [hasEngineFile, hasOceanFile, hasHornFile] = await Promise.all([
      hasPlayableAudioFile(AUDIO_CONFIG.engineLoopUrl),
      hasPlayableAudioFile(AUDIO_CONFIG.oceanLoopUrl),
      hasPlayableAudioFile(AUDIO_CONFIG.hornUrl),
    ]);

    const nodes: AudioNodes = {
      ctx,
      masterGain,
      engineGain,
      oceanGain,
      hornGain,
      aiHornGain,
      hasHornFile,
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

    if (hasHornFile) {
      const hornEl = new Audio(AUDIO_CONFIG.hornUrl);
      hornEl.preload = 'auto';
      hornEl.volume = 1.0;
      const hornSrc = ctx.createMediaElementSource(hornEl);
      hornSrc.connect(hornGain);
      nodes.hornEl = hornEl;

      const aiHornEl = new Audio(AUDIO_CONFIG.hornUrl);
      aiHornEl.preload = 'auto';
      aiHornEl.loop = true;
      aiHornEl.volume = 1.0;
      const aiHornSrc = ctx.createMediaElementSource(aiHornEl);
      aiHornSrc.connect(aiHornGain);
      nodes.aiHornEl = aiHornEl;
    }

    nodesRef.current = nodes;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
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
  }, []);

  useEffect(() => {
    if (hornCount === 0 || hornCount === lastHornRef.current) return;
    lastHornRef.current = hornCount;
    useGameStore.getState().setHornHolding(true);
    window.setTimeout(() => useGameStore.getState().setHornHolding(false), 2600);
  }, [hornCount, setHornActive]);

  // Modulasi volume mesin, ombak, dan klakson (jarak kamera) secara real-time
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
          ratio * (AUDIO_CONFIG.engineMaxVolume - AUDIO_CONFIG.engineBaseVolume)) * aud.engine;
      nodes.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.12);

      // Klakson pemain: tahan tombol / H => berbunyi terus (loop ketat 0–3 detik tanpa jeda hening detik 4–5)
      const isPlayerHorn = state.hornHolding;
      const targetHornVol = isPlayerHorn ? computeHornGain(state.cameraDistance) * aud.horn * aud.master : 0;
      nodes.hornGain.gain.setTargetAtTime(targetHornVol, now, isPlayerHorn ? 0.04 : 0.09);
      if (nodes.hasHornFile && nodes.hornEl) {
        if (isPlayerHorn) {
          if (nodes.hornEl.currentTime >= 2.92) {
            nodes.hornEl.currentTime = 0.05;
          }
          if (nodes.hornEl.paused) {
            nodes.hornEl.currentTime = 0.02;
            void nodes.hornEl.play().catch(() => {});
          }
        } else if (!nodes.hornEl.paused) {
          nodes.hornEl.pause();
          nodes.hornEl.currentTime = 0;
        }
      }

      // Klakson peringatan otomatis AI-USS (bunyi saat dekat/mendekat, berhenti saat sudah jauh)
      const aiActive = shipPhysicsBridge.aiHornActive;
      const aiDist = shipPhysicsBridge.aiHornDistance;
      const aiVol = aiActive ? computeHornGain(aiDist) * 0.92 * aud.horn * aud.master : 0;
      nodes.aiHornGain.gain.setTargetAtTime(aiVol, now, aiActive ? 0.08 : 0.16);
      if (nodes.hasHornFile && nodes.aiHornEl) {
        if (aiActive) {
          if (nodes.aiHornEl.currentTime >= 2.92) {
            nodes.aiHornEl.currentTime = 0.05;
          }
          if (nodes.aiHornEl.paused) {
            nodes.aiHornEl.currentTime = 0.02;
            void nodes.aiHornEl.play().catch(() => {});
          }
        } else if (!nodes.aiHornEl.paused) {
          nodes.aiHornEl.pause();
          nodes.aiHornEl.currentTime = 0;
        }
      } else if (aiActive && !nodes.aiSynthPlaying) {
        nodes.aiSynthPlaying = true;
        playSynthFoghorn(nodes.ctx, nodes.aiHornGain, () => {
          nodes.aiSynthPlaying = false;
        });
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
        nodes.customEngineEl?.pause();
        nodes.customOceanEl?.pause();
        nodes.hornEl?.pause();
        nodes.aiHornEl?.pause();
        void nodes.ctx.close();
        nodesRef.current = null;
      }
    };
  }, []);
}
