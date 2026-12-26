export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  bowLeft: boolean;
  bowRight: boolean;
  sternLeft: boolean;
  sternRight: boolean;
}

export type AppScreen = 'menu' | 'playing';
export type HudTemplate = 'pc' | 'mobile' | 'tablet';
export type HudPanelId = 'radar' | 'instrument' | 'wheel' | 'thruster' | 'throttle';
export type OceanQuality = 'standar' | 'ultra';
export type AiOrder = 'patrol' | 'escort_port' | 'escort_starboard' | 'escort_ahead' | 'keep_clear' | 'rescue';

export interface HudPanelTransform {
  x: number;
  y: number;
  scale: number;
}

export interface AudioSettings {
  master: number; // 0..1
  engine: number; // 0..1
  ocean: number;  // 0..1
  horn: number;   // 0..1
}

export interface RadioVoiceStyle {
  voice: 'id-ID-ArdiNeural' | 'id-ID-GadisNeural';
  pitch: string;
  rate: string;
}

export interface RadioMessage {
  id: number;
  sender: 'player' | 'ai' | 'system';
  senderLabel?: string;
  text: string;
  time: string;
  decision?: 'accepted' | 'rejected' | 'info' | 'warning';
}

export interface RadioChatterEntry {
  id: number;
  fromId: string;
  fromName: string;
  fromImo: string;
  toName: string;
  channel: string;
  text: string;
  time: string;
  kind: 'chatter' | 'port' | 'solas' | 'mayday';
  voiceStyle?: RadioVoiceStyle;
}

export interface MaydayAlert {
  id: number;
  vesselId: string;
  vesselName: string;
  imoNumber: string;
  latLabel: string;
  lonLabel: string;
  nearestPortName: string;
  nearestPortKm: string;
  posX: number;
  posZ: number;
  speechText: string;
  displayText: string;
  active: boolean;
}

export type IncomingCallReason =
  | 'random_pass'
  | 'random_overtake'
  | 'random_greet'
  | 'sudden_stop'
  | 'collision_apology'
  | 'collision_angry'
  | 'mayday';

export interface IncomingRadioCall {
  id: number;
  vesselId: string;
  reason: IncomingCallReason;
  text: string;
  urgent?: boolean;
}

export interface RadioSessionState {
  channel: string;
  connected: boolean;
  messages: RadioMessage[];
}

export interface PhysicsCalcSnapshot {
  uMs: number;
  vMs: number;
  uwMs: number;
  vwMs: number;
  rhoWater: number;
  cdWaterSurge: number;
  areaWaterSurge: number;
  cdWaterSway: number;
  areaWaterSway: number;
  rhoAir: number;
  cdWindSurge: number;
  areaWindSurge: number;
  cdWindSway: number;
  areaWindSway: number;
  windLeverArmM: number;
  kYawQuad: number;
  kYawLin: number;
  omegaZRad: number;
  tauAirZ: number;
  fWaterSurgeKN: number;
  fWaterSwayKN: number;
  fWindSurgeKN: number;
  fWindSwayKN: number;
  tauWindKNm: number;
  tauTotalKNm: number;
  stwKn: number;
  sogKn: number;
  rotDegPerMin: number;
  driftAngleDeg: number;
  heelDeg: number;
  depthM: number;
  windSpeedMs: number;
  currentSpeedKt: number;
  currentDirDeg: number;
  timestamp: string;
}

export interface ShipTelemetry {
  speedUnits: number;
  speedKnots: number;
  sogKnots: number;
  speedMs: number;
  headingDeg: number;
  cogDeg: number;
  driftAngleDeg: number;
  rotDegPerMin: number;
  yawRateRad: number;
  heelDeg: number;
  depthMeters: number;
  throttle: number;
  rudder: number;
  rpm: number;
  rpmMode: 'FWD' | 'REV' | 'FLOW' | 'STOP';
  fuelPct: number;
  bowActualThrust: number;
  sternActualThrust: number;
  windSpeedMs: number;
  windDirDeg: number;
  currentSpeedKt: number;
  currentDirDeg: number;
  hullDamagePct: number;
  sinking: boolean;
  scraping: boolean;
  posX: number;
  posZ: number;
  vxWorld: number;
  vzWorld: number;
  calc: PhysicsCalcSnapshot;
}

export interface AiShipTelemetry {
  name: string;
  htNumber: string;
  imoNumber: string;
  posX: number;
  posZ: number;
  headingDeg: number;
  speedKnots: number;
  distanceMeters: number;
  bearingDeg: number;
  avoiding: boolean;
  assisting: boolean;
  usingThrusters: boolean;
  bowActualThrust: number;
  sternActualThrust: number;
  hullDamagePct: number;
  sinking: boolean;
}

export interface TrafficShipTelemetry {
  id: string;
  name: string;
  htNumber: string;
  imoNumber: string;
  modelType: string;
  posX: number;
  posZ: number;
  headingDeg: number;
  speedKnots: number;
  distanceMeters: number;
  bearingDeg: number;
  color: string;
  avoiding: boolean;
  hullDamagePct: number;
  sinking: boolean;
  rescuing: boolean;
}

export interface RouteAvoidanceStatus {
  portId: string;
  portName: string;
  berthNumber: string;
  distanceKm: string;
  etaLabel: string;
  avoiding: boolean;
  starboardDeflectionDeg: number;
  threatName: string | null;
  tcpaSec: number | null;
  detourX: number | null;
  detourZ: number | null;
}
