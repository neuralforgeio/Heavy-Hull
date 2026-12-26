import { create } from 'zustand';
import type {
  AiOrder,
  AiShipTelemetry,
  AppScreen,
  AudioSettings,
  HudPanelId,
  HudPanelTransform,
  HudTemplate,
  IncomingRadioCall,
  MaydayAlert,
  RadioChatterEntry,
  RadioMessage,
  RadioSessionState,
  RouteAvoidanceStatus,
  OceanQuality,
  ShipTelemetry,
  TrafficShipTelemetry,
} from '../types/game';
import type { PlayerShipId } from '../config/playerShips';
import { TRAFFIC_CONTAINER_FLEET } from '../game/trafficFleet';

const STORAGE_KEY_AUDIO = 'cv_audio_settings_v1';
const STORAGE_KEY_HUD = 'cv_hud_layout_v1';
const STORAGE_KEY_RADAR_MINI = 'cv_radar_mini_v1';
const STORAGE_KEY_RADIO_VOICE = 'cv_radio_voice_v1';
const STORAGE_KEY_OCEAN_QUALITY = 'cv_ocean_quality_v1';

export const HUD_MIN_SCALE = 0.35;
export const HUD_MAX_SCALE = 1.25;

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
          scale:
            typeof t.scale === 'number'
              ? Math.max(HUD_MIN_SCALE, Math.min(HUD_MAX_SCALE, t.scale))
              : 1,
        };
      }
    });
    return { template, transforms };
  } catch {
    return fallback;
  }
}

function loadRadarMini(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY_RADAR_MINI) === '1';
  } catch {
    return false;
  }
}

function loadRadioVoiceName(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY_RADIO_VOICE) || null;
  } catch {
    return null;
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
  activeRadioVesselId: string | null;
  radioSessions: Record<string, RadioSessionState>;
  radioVoiceName: string | null;
  hudEditMode: boolean;
  hudTemplate: HudTemplate;
  hudTransforms: Record<HudPanelId, HudPanelTransform>;
  radarMini: boolean;
  audioSettings: AudioSettings;
  steeringAutoCenter: boolean;
  aiOrder: AiOrder;
  incomingCall: IncomingRadioCall | null;
  maydayAlert: MaydayAlert | null;
  radioChatter: RadioChatterEntry[];
  dockingPortId: string | null;
  routePortId: string | null;
  routeAutopilot: boolean;
  routeStatus: RouteAvoidanceStatus | null;
  mapModalOpen: boolean;
  selectedPlayerShipId: PlayerShipId;
  cameraMode: 'third_person' | 'first_person';
  kriGolokOrder: AiOrder;
  seaStateLabel: string;
  aiCloseEscort: boolean;
  telemetry: ShipTelemetry;
  aiShip: AiShipTelemetry;
  aiFleet: TrafficShipTelemetry[];
  oceanQuality: OceanQuality;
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
  setActiveRadioVesselId: (id: string | null) => void;
  updateRadioSession: (vesselId: string, patch: Partial<RadioSessionState>) => void;
  appendRadioMessage: (vesselId: string, msg: RadioMessage) => void;
  clearRadioSession: (vesselId: string) => void;
  setRadioVoiceName: (name: string | null) => void;
  setHudEditMode: (active: boolean) => void;
  setHudTemplate: (template: HudTemplate) => void;
  updateHudTransform: (id: HudPanelId, patch: Partial<HudPanelTransform>) => void;
  resetHudTransforms: () => void;
  setRadarMini: (mini: boolean) => void;
  updateAudioSettings: (patch: Partial<AudioSettings>) => void;
  setSteeringAutoCenter: (enabled: boolean) => void;
  setAiOrder: (order: AiOrder) => void;
  setIncomingCall: (call: IncomingRadioCall | null) => void;
  setMaydayAlert: (alert: MaydayAlert | null) => void;
  appendRadioChatter: (entry: RadioChatterEntry) => void;
  setDockingPortId: (portId: string | null) => void;
  setRoutePortId: (portId: string | null) => void;
  setRouteAutopilot: (active: boolean) => void;
  setRouteStatus: (status: RouteAvoidanceStatus | null) => void;
  setMapModalOpen: (open: boolean) => void;
  setSelectedPlayerShipId: (id: PlayerShipId) => void;
  setCameraMode: (mode: 'third_person' | 'first_person') => void;
  setKriGolokOrder: (order: AiOrder) => void;
  setSeaStateLabel: (label: string) => void;
  setAiCloseEscort: (active: boolean) => void;
  setTelemetry: (telemetry: ShipTelemetry) => void;
  setAiShip: (aiShip: AiShipTelemetry) => void;
  setAiFleet: (aiFleet: TrafficShipTelemetry[]) => void;
  setOceanQuality: (oceanQuality: OceanQuality) => void;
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

const initialHud =
  typeof window !== 'undefined'
    ? loadHudState()
    : { template: 'pc' as HudTemplate, transforms: { ...DEFAULT_HUD_TRANSFORMS } };
const initialAudio = typeof window !== 'undefined' ? loadAudioSettings() : DEFAULT_AUDIO;
const initialRadarMini = typeof window !== 'undefined' ? loadRadarMini() : false;
function loadOceanQuality(): OceanQuality {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_OCEAN_QUALITY);
    if (raw === 'standar' || raw === 'ultra') return raw;
  } catch {
    // ignore
  }
  return 'ultra';
}

const initialRadioVoice = typeof window !== 'undefined' ? loadRadioVoiceName() : null;
const initialOceanQuality: OceanQuality = typeof window !== 'undefined' ? loadOceanQuality() : 'ultra';

const INITIAL_AI_FLEET: TrafficShipTelemetry[] = TRAFFIC_CONTAINER_FLEET.map((cfg) => ({
  id: cfg.id,
  name: cfg.name,
  htNumber: cfg.htNumber,
  imoNumber: cfg.imoNumber,
  modelType: cfg.vesselTypeLabel,
  posX: cfg.spawnOffsetX,
  posZ: cfg.spawnOffsetZ,
  headingDeg: ((-cfg.initialHeadingRad * 180) / Math.PI % 360 + 360) % 360,
  speedKnots: cfg.cruiseThrottle * 14,
  distanceMeters: Math.hypot(cfg.spawnOffsetX, cfg.spawnOffsetZ) * 4,
  bearingDeg: ((-Math.atan2(cfg.spawnOffsetX, cfg.spawnOffsetZ) * 180) / Math.PI % 360 + 360) % 360,
  color: cfg.radarColor,
  avoiding: false,
  hullDamagePct: 0,
  sinking: false,
  rescuing: false,
}));

export const useGameStore = create<GameState>((set) => ({
  screen: 'menu',
  settingsOpen: false,
  tutorialOpen: false,
  radioOpen: false,
  activeRadioVesselId: null,
  radioSessions: {},
  radioVoiceName: initialRadioVoice,
  hudEditMode: false,
  hudTemplate: initialHud.template,
  hudTransforms: initialHud.transforms,
  radarMini: initialRadarMini,
  audioSettings: initialAudio,
  steeringAutoCenter: false,
  aiOrder: 'patrol',
  incomingCall: null,
  maydayAlert: null,
  radioChatter: [],
  dockingPortId: null,
  routePortId: null,
  routeAutopilot: false,
  routeStatus: null,
  mapModalOpen: false,
  selectedPlayerShipId: 'container',
  cameraMode: 'third_person',
  kriGolokOrder: 'patrol',
  seaStateLabel: 'Sedang',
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
    depthMeters: 62,
    throttle: 0,
    rudder: 0,
    rpm: 0,
    rpmMode: 'STOP',
    fuelPct: 100,
    bowActualThrust: 0,
    sternActualThrust: 0,
    windSpeedMs: 4.8,
    windDirDeg: 225,
    currentSpeedKt: 0.49,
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
      kYawQuad: 16,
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
      depthM: 62,
      windSpeedMs: 4.8,
      currentSpeedKt: 0.49,
      currentDirDeg: 48,
      timestamp: '00:00:00',
    },
  },
  aiShip: {
    name: 'AI-USS',
    htNumber: '2406',
    imoNumber: '9652404',
    posX: 240,
    posZ: 180,
    headingDeg: 95,
    speedKnots: 8.0,
    distanceMeters: 1200,
    bearingDeg: 55,
    avoiding: false,
    assisting: false,
    usingThrusters: false,
    bowActualThrust: 0,
    sternActualThrust: 0,
    hullDamagePct: 0,
    sinking: false,
  },
  aiFleet: INITIAL_AI_FLEET,
  oceanQuality: initialOceanQuality,
  radarOpen: true,
  cameraDistance: 64,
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
  setActiveRadioVesselId: (activeRadioVesselId) => set({ activeRadioVesselId }),
  updateRadioSession: (vesselId, patch) =>
    set((state) => {
      const prev = state.radioSessions[vesselId] ?? { channel: 'CH 16', connected: false, messages: [] };
      return {
        radioSessions: {
          ...state.radioSessions,
          [vesselId]: { ...prev, ...patch },
        },
      };
    }),
  appendRadioMessage: (vesselId, msg) =>
    set((state) => {
      const prev = state.radioSessions[vesselId] ?? { channel: 'CH 16', connected: true, messages: [] };
      return {
        radioSessions: {
          ...state.radioSessions,
          [vesselId]: {
            ...prev,
            messages: [...prev.messages, msg],
          },
        },
      };
    }),
  clearRadioSession: (vesselId) =>
    set((state) => ({
      radioSessions: {
        ...state.radioSessions,
        [vesselId]: { channel: 'CH 16', connected: false, messages: [] },
      },
    })),
  setRadioVoiceName: (radioVoiceName) => {
    try {
      if (radioVoiceName) window.localStorage.setItem(STORAGE_KEY_RADIO_VOICE, radioVoiceName);
      else window.localStorage.removeItem(STORAGE_KEY_RADIO_VOICE);
    } catch {
      // ignore
    }
    set({ radioVoiceName });
  },
  setHudEditMode: (hudEditMode) => set({ hudEditMode }),
  setHudTemplate: (hudTemplate) =>
    set((state) => {
      saveHudState(hudTemplate, state.hudTransforms);
      return { hudTemplate };
    }),
  updateHudTransform: (id, patch) =>
    set((state) => {
      const prev = state.hudTransforms[id];
      const next: HudPanelTransform = {
        x: typeof patch.x === 'number' ? patch.x : prev.x,
        y: typeof patch.y === 'number' ? patch.y : prev.y,
        scale:
          typeof patch.scale === 'number'
            ? Math.max(HUD_MIN_SCALE, Math.min(HUD_MAX_SCALE, Number(patch.scale.toFixed(2))))
            : prev.scale,
      };
      const transforms = { ...state.hudTransforms, [id]: next };
      saveHudState(state.hudTemplate, transforms);
      return { hudTransforms: transforms };
    }),
  resetHudTransforms: () =>
    set((state) => {
      const transforms = { ...DEFAULT_HUD_TRANSFORMS };
      saveHudState(state.hudTemplate, transforms);
      return { hudTransforms: transforms, radarMini: false };
    }),
  setRadarMini: (radarMini) => {
    try {
      window.localStorage.setItem(STORAGE_KEY_RADAR_MINI, radarMini ? '1' : '0');
    } catch {
      // ignore
    }
    set({ radarMini });
  },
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
  setMaydayAlert: (maydayAlert) => set({ maydayAlert }),
  appendRadioChatter: (entry) => set((state) => ({ radioChatter: [...state.radioChatter.slice(-23), entry] })),
  setDockingPortId: (dockingPortId) => set({ dockingPortId, routePortId: dockingPortId }),
  setRoutePortId: (routePortId) => set({ routePortId, dockingPortId: routePortId }),
  setRouteAutopilot: (routeAutopilot) => set({ routeAutopilot }),
  setRouteStatus: (routeStatus) => set({ routeStatus }),
  setMapModalOpen: (mapModalOpen) => set({ mapModalOpen }),
  setSelectedPlayerShipId: (selectedPlayerShipId) => set({ selectedPlayerShipId }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setKriGolokOrder: (kriGolokOrder) => set({ kriGolokOrder }),
  setSeaStateLabel: (seaStateLabel) => set({ seaStateLabel }),
  setAiCloseEscort: (aiCloseEscort) => set({ aiCloseEscort }),
  setTelemetry: (telemetry) => set({ telemetry }),
  setAiShip: (aiShip) => set({ aiShip }),
  setAiFleet: (aiFleet) => set({ aiFleet }),
  setOceanQuality: (oceanQuality) => {
    try {
      window.localStorage.setItem(STORAGE_KEY_OCEAN_QUALITY, oceanQuality);
    } catch {
      // ignore
    }
    set({ oceanQuality });
  },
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
      aiCloseEscort: false,
      incomingCall: null,
      maydayAlert: null,
      dockingPortId: null,
      routePortId: null,
      routeStatus: null,
    })),
}));
