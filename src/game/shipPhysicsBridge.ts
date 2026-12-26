import { TRAFFIC_CONTAINER_FLEET } from './trafficFleet';

export interface HullDamageMark {
  /** Posisi lokal relatif terhadap grup kapal */
  lx: number;
  ly: number;
  lz: number;
  size: number;
  severity: number; // 0..1 (kecil = goresan gesekan, besar = benturan parah)
  normalSignX: number;
}

export interface LiveShipPhysics {
  id: string;
  name: string;
  imoNumber: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  yawRate: number;
  speed: number;
  swaySpeed: number;
  bowActualThrust: number;
  sternActualThrust: number;
  halfLen: number;
  halfBeam: number;
  mass: number;
  damagePct: number;
  sinkDepth: number;
  listAngle: number;
  sinking: boolean;
  scraping: boolean;
  impulseX: number;
  impulseZ: number;
  impulseYaw: number;
  impulseRoll: number;
  scrapeFlash: number;
  marks: HullDamageMark[];
}

function createDefaultBody(
  id: string,
  name: string,
  imoNumber: string,
  halfLen: number,
  halfBeam: number,
  mass: number
): LiveShipPhysics {
  return {
    id,
    name,
    imoNumber,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: 0,
    yawRate: 0,
    speed: 0,
    swaySpeed: 0,
    bowActualThrust: 0,
    sternActualThrust: 0,
    halfLen,
    halfBeam,
    mass,
    damagePct: 0,
    sinkDepth: 0,
    listAngle: 0,
    sinking: false,
    scraping: false,
    impulseX: 0,
    impulseZ: 0,
    impulseYaw: 0,
    impulseRoll: 0,
    scrapeFlash: 0,
    marks: [],
  };
}

/**
 * Jembatan fisika real-time antar SEMUA kapal (zero React re-render overhead):
 * - Dipakai oleh ContainerShip, AiCarrierShip, AiTrafficFleet, collisionSolver,
 *   InfiniteOcean, dan useShipAudio.
 */
const defaultAi = createDefaultBody('ai-uss', 'AI-USS', '9652404', 29, 7.6, 90000);
defaultAi.x = 240;
defaultAi.z = 180;
defaultAi.heading = Math.PI * 0.55;

const defaultFleet: LiveShipPhysics[] = TRAFFIC_CONTAINER_FLEET.map((cfg) => {
  const b = createDefaultBody(
    cfg.id,
    cfg.name,
    cfg.imoNumber,
    cfg.targetLength * 0.46,
    cfg.halfBeam,
    cfg.massTonnes
  );
  b.x = cfg.spawnOffsetX;
  b.z = cfg.spawnOffsetZ;
  b.heading = cfg.initialHeadingRad;
  return b;
});

export const shipPhysicsBridge = {
  player: createDefaultBody('player', 'Container Voyage', '9401013', 22, 4.1, 65000),
  ai: defaultAi,
  fleet: defaultFleet,
  spawnGraceTimer: 2.6,
  aiHornActive: false,
  aiHornDistance: 240,
  aiAssisting: false,
  lastContactX: 0,
  lastContactZ: 0,
  lastContactTimer: 0,
  lastContactSeverity: 0,
  lastContactVesselA: '',
  lastContactVesselB: '',
  maydayFiredIds: new Set<string>(),
};

export function resetShipBridgeBody(body: LiveShipPhysics) {
  shipPhysicsBridge.spawnGraceTimer = 2.6;
  shipPhysicsBridge.aiHornActive = false;
  shipPhysicsBridge.aiAssisting = false;
  shipPhysicsBridge.maydayFiredIds.delete(body.id);
  body.swaySpeed = 0;
  body.bowActualThrust = 0;
  body.sternActualThrust = 0;
  body.damagePct = 0;
  body.sinkDepth = 0;
  body.listAngle = 0;
  body.sinking = false;
  body.scraping = false;
  body.impulseX = 0;
  body.impulseZ = 0;
  body.impulseYaw = 0;
  body.impulseRoll = 0;
  body.scrapeFlash = 0;
  body.marks.length = 0;
}
