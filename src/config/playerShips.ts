export type PlayerShipId =
  | 'container'
  | 'kri-golok'
  | 'ferry'
  | 'oil-tanker'
  | 'lng-tanker'
  | 'tugboat';

export interface PlayerShipSpec {
  id: PlayerShipId;
  name: string;
  roleLabel: string;
  imoNumber: string;
  htNumber: string;
  callSign: string;
  modelPath: string | null; // null = model prosedural stealth KRI Golok
  headingOffsetRad: number;
  targetLength: number;
  halfBeam: number;
  massTonnes: number;
  maxForwardSpeed: number;
  maxReverseSpeed: number;
  waterlineOffset: number;
  /** Posisi kamera anjungan orang pertama (First-Person) relatif terhadap kapal */
  bridgeEyeLocal: [number, number, number];
  /** Tinggi target orbit kamera 3D */
  orbitTargetHeight: number;
  isMilitary?: boolean;
  badgeColor: string;
}

export const PLAYER_SHIPS: PlayerShipSpec[] = [
  {
    id: 'container',
    name: 'Container Voyage',
    roleLabel: 'Kapal Kontainer',
    imoNumber: '9401013',
    htNumber: '0101',
    callSign: 'YB-101',
    modelPath: '/models/container_ship.glb',
    headingOffsetRad: Math.PI,
    targetLength: 48,
    halfBeam: 4.1,
    massTonnes: 65000,
    maxForwardSpeed: 15.5,
    maxReverseSpeed: 4.8,
    waterlineOffset: -0.95,
    bridgeEyeLocal: [0, 9.6, -7.8],
    orbitTargetHeight: 2.8,
    badgeColor: '#38bdf8',
  },
  {
    id: 'kri-golok',
    name: 'KRI Golok (688)',
    roleLabel: 'Kapal Cepat Rudal · TNI AL',
    imoNumber: '9688007',
    htNumber: '0688',
    callSign: 'KRI-688',
    modelPath: null,
    headingOffsetRad: 0,
    targetLength: 32,
    halfBeam: 4.2,
    massTonnes: 2400,
    maxForwardSpeed: 22.5,
    maxReverseSpeed: 6.5,
    waterlineOffset: -0.35,
    bridgeEyeLocal: [0, 5.85, 2.55],
    orbitTargetHeight: 2.2,
    isMilitary: true,
    badgeColor: '#ef4444',
  },
  {
    id: 'ferry',
    name: 'KMP Kelud',
    roleLabel: 'Kapal Ferry Nusantara',
    imoNumber: '9320908',
    htNumber: '3209',
    callSign: 'YDB-309',
    modelPath: '/models/indonesian_ferry.glb',
    headingOffsetRad: 0,
    targetLength: 42,
    halfBeam: 4.2,
    massTonnes: 24000,
    maxForwardSpeed: 16.5,
    maxReverseSpeed: 5.0,
    waterlineOffset: -0.8,
    bridgeEyeLocal: [0, 12.6, 10.6],
    orbitTargetHeight: 3.0,
    badgeColor: '#34d399',
  },
  {
    id: 'oil-tanker',
    name: 'MT Garuda Energy',
    roleLabel: 'Kapal Tanker Minyak',
    imoNumber: '9331000',
    htNumber: '3310',
    callSign: 'YDC-410',
    modelPath: '/models/oil_tanker.glb',
    headingOffsetRad: 0,
    targetLength: 54,
    halfBeam: 4.8,
    massTonnes: 82000,
    maxForwardSpeed: 13.8,
    maxReverseSpeed: 4.0,
    waterlineOffset: -1.1,
    bridgeEyeLocal: [0, 13.8, -16.2],
    orbitTargetHeight: 2.8,
    badgeColor: '#fb923c',
  },
  {
    id: 'lng-tanker',
    name: 'MT Tangguh Jaya',
    roleLabel: 'Kapal Tanker LNG',
    imoNumber: '9341108',
    htNumber: '3411',
    callSign: 'YDD-511',
    modelPath: '/models/lng_tanker.glb',
    headingOffsetRad: 0,
    targetLength: 52,
    halfBeam: 4.6,
    massTonnes: 76000,
    maxForwardSpeed: 14.2,
    maxReverseSpeed: 4.2,
    waterlineOffset: -1.0,
    bridgeEyeLocal: [0, 13.4, -14.0],
    orbitTargetHeight: 2.8,
    badgeColor: '#2dd4bf',
  },
  {
    id: 'tugboat',
    name: 'KM Baruna',
    roleLabel: 'Kapal Tunda & Penyelamat',
    imoNumber: '9421207',
    htNumber: '4212',
    callSign: 'PKX-881',
    modelPath: '/models/harbor_tugboat.glb',
    headingOffsetRad: 0,
    targetLength: 22,
    halfBeam: 3.3,
    massTonnes: 4200,
    maxForwardSpeed: 17.5,
    maxReverseSpeed: 6.0,
    waterlineOffset: -0.45,
    bridgeEyeLocal: [0, 11.4, 4.4],
    orbitTargetHeight: 1.9,
    badgeColor: '#facc15',
  },
];

export function getPlayerShipSpec(id: PlayerShipId | string): PlayerShipSpec {
  return PLAYER_SHIPS.find((s) => s.id === id) ?? PLAYER_SHIPS[0];
}
