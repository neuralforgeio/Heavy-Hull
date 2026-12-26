import { create } from 'zustand';
import type { AiShipTelemetry, ShipTelemetry } from '../types/game';

interface GameState {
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
  resetCount: number;

  setTelemetry: (telemetry: ShipTelemetry) => void;
  setAiShip: (aiShip: AiShipTelemetry) => void;
  toggleRadar: () => void;
  toggleThrusterSync: () => void;
  setCameraDistance: (distance: number) => void;
  setThrottleTarget: (value: number) => void;
  nudgeThrottleTarget: (delta: number) => void;
  stopEngine: () => void;
  setWheelTarget: (value: number) => void;
  setWheelDragging: (dragging: boolean) => void;
  setBowThrust: (value: number) => void;
  setSternThrust: (value: number) => void;
  nudgeBowThrust: (delta: number) => void;
  nudgeSternThrust: (delta: number) => void;
  triggerHorn: () => void;
  setHornActive: (active: boolean) => void;
  triggerReset: () => void;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export const useGameStore = create<GameState>((set) => ({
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
      kYawQuad: 6.8,
      kYawLin: 2.6,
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
    posX: 190,
    posZ: 120,
    headingDeg: 0,
    speedKnots: 0,
    distanceMeters: 900,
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
  resetCount: 0,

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
  triggerReset: () =>
    set((state) => ({
      resetCount: state.resetCount + 1,
      throttleTarget: 0,
      wheelTarget: 0,
      bowThrust: 0,
      sternThrust: 0,
    })),
}));
