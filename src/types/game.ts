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
  tauAirZ: number;      // torsi redaman rotasi τ_air,z (kNm-scaled / unit)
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
