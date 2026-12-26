import { create } from 'zustand';
import type {
  AiOrder,
  AiShipTelemetry,
  AppScreen,
  AudioSettings,
  HudPanelId,
  HudPanelTransform,
  HudTemplate,
  ShipTelemetry,
} from '../types/game';

const STORAGE_KEY_AUDIO = 'cv_audio_settings_v1';
const STORAGE_KEY_HUD = 'cv_hud_layout_v1';

function detectDefaultHudTemplate(): HudTemplate {
  if (typeof window === 'undefined') return 'pc';
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= 900 || h <= 500) return 'mobile';
  if (w <= 1180) return 'tablet';
  return 'pc';
}

export const DEFAULT_HUD_TRANSFORMS: Record<HudPanelId, HudPanelTransform> = {
  radar: { x: 0, y: 0, scale: 1 },
  instrument: { x: 0, y: 0, scale: 1 },
  wheel: { x: 0, y: 0, scale: 1 },
  thruster: { x: 0, y: 0, scale: 1 },
  throttle: { x: 0, y: 0, scale: 1 },
};

const DEFAULT_AUDIO: AudioSettings = {
  master: 0.85,
  engine: 0.8,
  ocean: 0.75,
  horn: 1.0,
};

function loadAudioSettings(): AudioSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_AUDIO);
    if (!raw) return DEFAULT_AUDIO;
    const p = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      master: typeof p.master === 'number' ? p.master : DEFAULT_AUDIO.master,
      engine: typeof p.engine === 'number' ? p.engine : DEFAULT_AUDIO.engine,
      ocean: typeof p.ocean === 'number' ? p.ocean : DEFAULT_AUDIO.ocean,
      horn: typeof p.horn === 'number' ? p.horn : DEFAULT_AUDIO.horn,
    };
  } catch {
    return DEFAULT_AUDIO;
  }
}

function loadHudState(): { template: HudTemplate; transforms: Record<HudPanelId, HudPanelTransform> } {
  const fallback = {
    template: detectDefaultHudTemplate(),
    transforms: { ...DEFAULT_HUD_TRANSFORMS },
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_HUD);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as {
      template?: HudTemplate;
      transforms?: Partial<Record<HudPanelId, Partial<HudPanelTransform>>>;
    };
    const template: HudTemplate =
      p.template === 'pc' || p.template === 'mobile' || p.template === 'tablet'
        ? p.template
        : fallback.template;
    const transforms = { ...DEFAULT_HUD_TRANSFORMS };
    (['radar', 'instrument', 'wheel', 'thruster', 'throttle'] as HudPanelId[]).forEach((id) => {
      const t = p.transforms?.[id];
      if (t) {
        transforms[id] = {
          x: typeof t.x === 'number' ? t.x : 0,
          y: typeof t.y === 'number' ? t.y : 0,
          scale: typeof t.scale === 'number' ? Math.max(0.55, Math.min(1.25, t.scale)) : 1,
        };
      }
    });
    return { template, transforms };
  } catch {
    return fallback;
  }
}

function saveAudioSettings(audio: AudioSettings) {
  try {
    window.localStorage.setItem(STORAGE_KEY_AUDIO, JSON.stringify(audio));
  } catch {
    // ignore storage errors
  }
}

function saveHudState(template: HudTemplate, transforms: Record<HudPanelId, HudPanelTransform>) {
  try {
    window.localStorage.setItem(STORAGE_KEY_HUD, JSON.stringify({ template, transforms }));
  } catch {
    // ignore storage errors
  }
}

interface GameState {
  screen: AppScreen;
  settingsOpen: boolean;
  tutorialOpen: boolean;
  radioOpen: boolean;
  hudEditMode: boolean;
  hudTemplate: HudTemplate;
  hudTransforms: Record<HudPanelId, HudPanelTransform>;
  audioSettings: AudioSettings;
  steeringAutoCenter: boolean;
  aiOrder: AiOrder;
  incomingCall: { id: number; reason: 'random_pass' | 'random_overtake' | 'random_greet' | 'sudden_stop'; text: string } | null;
  aiCloseEscort: boolean;

  telemetry: ShipTelemetry;
  aiShip: AiShipTelemetry;
  radarOpen: boolean;
  cameraDistance: number;
  throttleTarget: number;
  wheelTarget: number;
  wheelDragging: boolean;
  bowThrust: number;
  sternThrust: number;
  thrusterSync: boolean;
  hornCount: number;
  hornActive: boolean;
  hornHolding: boolean;
  resetCount: number;

  setScreen: (screen: AppScreen) => void;
  setSettingsOpen: (open: boolean) => void;
  setTutorialOpen: (open: boolean) => void;
  setRadioOpen: (open: boolean) => void;
  setHudEditMode: (active: boolean) => void;
  setHudTemplate: (template: HudTemplate) => void;
  updateHudTransform: (id: HudPanelId, patch: Partial<HudPanelTransform>) => void;
  resetHudTransforms: () => void;
  updateAudioSettings: (patch: Partial<AudioSettings>) => void;
  setSteeringAutoCenter: (enabled: boolean) => void;
  setAiOrder: (order: AiOrder) => void;
  setIncomingCall: (call: GameState['incomingCall']) => void;
  setAiCloseEscort: (active: boolean) => void;

  setTelemetry: (telemetry: ShipTelemetry) => void;
  setAiShip: (aiShip: AiShipTelemetry) => void;
  toggleRadar: () => void;
  toggleThrusterSync: () => void;
  setCameraDistance: (distance: number) => void;
  setThrottleTarget: (value: number) => void;
  nudgeThrottleTarget: (delta: number) => void;
  stopEngine: () => void;
  setWheelTarget: (value: number) => void;
  nudgeWheelTarget: (delta: number) => void;
  setWheelDragging: (dragging: boolean) => void;
  setBowThrust: (value: number) => void;
  setSternThrust: (value: number) => void;
  nudgeBowThrust: (delta: number) => void;
  nudgeSternThrust: (delta: number) => void;
  triggerHorn: () => void;
  setHornActive: (active: boolean) => void;
  setHornHolding: (holding: boolean) => void;
  triggerReset: () => void;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

const initialHud = typeof window !== 'undefined'
  ? loadHudState()
  : { template: 'pc' as HudTemplate, transforms: { ...DEFAULT_HUD_TRANSFORMS } };

const initialAudio = typeof window !== 'undefined' ? loadAudioSettings() : DEFAULT_AUDIO;

export const useGameStore = create<GameState>((set) => ({
  screen: 'menu',
  settingsOpen: false,
  tutorialOpen: false,
  radioOpen: false,
  hudEditMode: false,
  hudTemplate: initialHud.template,
  hudTransforms: initialHud.transforms,
  audioSettings: initialAudio,
  steeringAutoCenter: false, // realistis default: hold-position helm order
  aiOrder: 'patrol',
  incomingCall: null,
  aiCloseEscort: false,

  telemetry: {
    speedUnits: 0,
    speedKnots: 0,
    sogKnots: 0,
    speedMs: 0,
    headingDeg: 0,
    cogDeg: 0,
    driftAngleDeg: 0,
    rotDegPerMin: 0,
    yawRateRad: 0,
    heelDeg: 0,
    depthMeters: 54,
    throttle: 0,
    rudder: 0,
    rpm: 0,
    rpmMode: 'STOP',
    fuelPct: 84,
    bowActualThrust: 0,
    sternActualThrust: 0,
    windSpeedMs: 4.8,
    windDirDeg: 225,
    currentSpeedKt: 0.5,
    currentDirDeg: 48,
    hullDamagePct: 0,
    sinking: false,
    scraping: false,
    posX: 0,
    posZ: 0,
    vxWorld: 0,
    vzWorld: 0,
    calc: {
      uMs: 0,
      vMs: 0,
      uwMs: 0,
      vwMs: 0,
      rhoWater: 1025,
      cdWaterSurge: 0.24,
      areaWaterSurge: 280,
      cdWaterSway: 0.85,
      areaWaterSway: 2150,
      rhoAir: 1.225,
      cdWindSurge: 0.72,
      areaWindSurge: 620,
      cdWindSway: 1.05,
      areaWindSway: 3200,
      windLeverArmM: 7.5,
      kYawQuad: 16.0,
      kYawLin: 8.5,
      omegaZRad: 0,
      tauAirZ: 0,
      fWaterSurgeKN: 0,
      fWaterSwayKN: 0,
      fWindSurgeKN: 0,
      fWindSwayKN: 0,
      tauWindKNm: 0,
      tauTotalKNm: 0,
      stwKn: 0,
      sogKn: 0,
      rotDegPerMin: 0,
      driftAngleDeg: 0,
      heelDeg: 0,
      depthM: 54,
      windSpeedMs: 4.8,
      currentSpeedKt: 0.5,
      currentDirDeg: 48,
      timestamp: '00:00:00',
    },
  },
  aiShip: {
    name: 'AI-USS',
    posX: 240,
    posZ: 180,
    headingDeg: 0,
    speedKnots: 0,
    distanceMeters: 980,
    bearingDeg: 58,
    avoiding: false,
    hullDamagePct: 0,
    sinking: false,
  },
  radarOpen: true,
  cameraDistance: 60,
  throttleTarget: 0,
  wheelTarget: 0,
  wheelDragging: false,
  bowThrust: 0,
  sternThrust: 0,
  thrusterSync: false,
  hornCount: 0,
  hornActive: false,
  hornHolding: false,
  resetCount: 0,

  setScreen: (screen) => set({ screen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setTutorialOpen: (tutorialOpen) => set({ tutorialOpen }),
  setRadioOpen: (radioOpen) => set({ radioOpen }),
  setHudEditMode: (hudEditMode) => set({ hudEditMode }),
  setHudTemplate: (hudTemplate) =>
    set(() => {
      const nextTransforms = { ...DEFAULT_HUD_TRANSFORMS };
      saveHudState(hudTemplate, nextTransforms);
      return { hudTemplate, hudTransforms: nextTransforms };
    }),
  updateHudTransform: (id, patch) =>
    set((state) => {
      const cur = state.hudTransforms[id];
      const next: HudPanelTransform = {
        x: typeof patch.x === 'number' ? patch.x : cur.x,
        y: typeof patch.y === 'number' ? patch.y : cur.y,
        scale: typeof patch.scale === 'number' ? Math.max(0.55, Math.min(1.25, patch.scale)) : cur.scale,
      };
      const transforms = { ...state.hudTransforms, [id]: next };
      saveHudState(state.hudTemplate, transforms);
      return { hudTransforms: transforms };
    }),
  resetHudTransforms: () =>
    set((state) => {
      const transforms = { ...DEFAULT_HUD_TRANSFORMS };
      saveHudState(state.hudTemplate, transforms);
      return { hudTransforms: transforms };
    }),
  updateAudioSettings: (patch) =>
    set((state) => {
      const next: AudioSettings = {
        master: patch.master ?? state.audioSettings.master,
        engine: patch.engine ?? state.audioSettings.engine,
        ocean: patch.ocean ?? state.audioSettings.ocean,
        horn: patch.horn ?? state.audioSettings.horn,
      };
      saveAudioSettings(next);
      return { audioSettings: next };
    }),
  setSteeringAutoCenter: (steeringAutoCenter) => set({ steeringAutoCenter }),
  setAiOrder: (aiOrder) => set({ aiOrder }),
  setIncomingCall: (incomingCall) => set({ incomingCall }),
  setAiCloseEscort: (aiCloseEscort) => set({ aiCloseEscort }),

  setTelemetry: (telemetry) => set({ telemetry }),
  setAiShip: (aiShip) => set({ aiShip }),
  toggleRadar: () => set((state) => ({ radarOpen: !state.radarOpen })),
  toggleThrusterSync: () =>
    set((state) => {
      const next = !state.thrusterSync;
      return next ? { thrusterSync: true, sternThrust: state.bowThrust } : { thrusterSync: false };
    }),
  setCameraDistance: (cameraDistance) => set({ cameraDistance }),
  setThrottleTarget: (value) => set({ throttleTarget: clampUnit(value) }),
  nudgeThrottleTarget: (delta) =>
    set((state) => ({
      throttleTarget: clampUnit(state.throttleTarget + delta),
    })),
  stopEngine: () => set({ throttleTarget: 0 }),
  setWheelTarget: (value) => set({ wheelTarget: clampUnit(value) }),
  nudgeWheelTarget: (delta) =>
    set((state) => ({
      wheelTarget: clampUnit(state.wheelTarget + delta),
    })),
  setWheelDragging: (wheelDragging) => set({ wheelDragging }),
  setBowThrust: (value) =>
    set((state) => {
      const v = clampUnit(value);
      return state.thrusterSync ? { bowThrust: v, sternThrust: v } : { bowThrust: v };
    }),
  setSternThrust: (value) =>
    set((state) => {
      const v = clampUnit(value);
      return state.thrusterSync ? { bowThrust: v, sternThrust: v } : { sternThrust: v };
    }),
  nudgeBowThrust: (delta) =>
    set((state) => {
      const v = clampUnit(state.bowThrust + delta);
      return state.thrusterSync ? { bowThrust: v, sternThrust: v } : { bowThrust: v };
    }),
  nudgeSternThrust: (delta) =>
    set((state) => {
      const v = clampUnit(state.sternThrust + delta);
      return state.thrusterSync ? { bowThrust: v, sternThrust: v } : { sternThrust: v };
    }),
  triggerHorn: () => set((state) => ({ hornCount: state.hornCount + 1 })),
  setHornActive: (hornActive) => set({ hornActive }),
  setHornHolding: (hornHolding) => set({ hornHolding, hornActive: hornHolding }),
  triggerReset: () =>
    set((state) => ({
      resetCount: state.resetCount + 1,
      throttleTarget: 0,
      wheelTarget: 0,
      bowThrust: 0,
      sternThrust: 0,
      aiOrder: 'patrol',
    })),
}));
