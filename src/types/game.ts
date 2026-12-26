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
export type AiOrder = 'patrol' | 'escort_port' | 'escort_starboard' | 'escort_ahead' | 'keep_clear';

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

export interface RadioMessage {
  id: number;
  sender: 'player' | 'ai' | 'system';
  text: string;
  time: string;
  decision?: 'accepted' | 'rejected' | 'info';
}

export interface PhysicsCalcSnapshot {
  uMs: number;          // surge relatif terhadap air (m/s)
  vMs: number;          // sway relatif terhadap air (m/s)
  uwMs: number;         // komponen angin relatif surge (m/s)
  vwMs: number;         // komponen angin relatif sway (m/s)
  rhoWater: number;     // massa jenis air laut (kg/m³)
  cdWaterSurge: number; // koefisien hambatan surge air
  areaWaterSurge: number; // luas penampang depan bawah air (m²)
  cdWaterSway: number;  // koefisien hambatan sway air
  areaWaterSway: number;  // luas lambung samping bawah air (m²)
  rhoAir: number;       // massa jenis udara (kg/m³)
  cdWindSurge: number;  // koefisien hambatan angin depan
  areaWindSurge: number;  // luas penampang depan atas air (m²)
  cdWindSway: number;   // koefisien hambatan angin samping
  areaWindSway: number;   // luas dinding kontainer samping (m²)
  windLeverArmM: number;  // lengan torsi angin (m)
  kYawQuad: number;     // koefisien redaman kuadratik yaw
  kYawLin: number;      // koefisien redaman linear yaw
  omegaZRad: number;    // kecepatan sudut yaw ωz (rad/s)
  tauAirZ: number;      // torsi redaman rotasi τ_air,z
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
  speedKnots: number;   // STW (Speed Through Water) dalam knots
  sogKnots: number;     // SOG (Speed Over Ground) dalam knots
  speedMs: number;
  headingDeg: number;
  cogDeg: number;       // Course Over Ground (arah gerak aktual)
  driftAngleDeg: number;
  rotDegPerMin: number; // Rate of Turn (°/menit)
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
  posX: number;
  posZ: number;
  headingDeg: number;
  speedKnots: number;
  distanceMeters: number;
  bearingDeg: number;
  avoiding: boolean;
  hullDamagePct: number;
  sinking: boolean;
}
