import type { RadioVoiceStyle } from '../types/game';

export type VesselModelKey = 'container' | 'ferry' | 'oil_tanker' | 'lng_tanker' | 'tugboat' | 'kri_golok';

export interface TrafficShipConfig {
  id: string;
  name: string;
  imoNumber: string;
  htNumber: string;
  callSign: string;
  workingChannel: string;
  frequencyMhz: string;
  vesselTypeLabel: string;
  modelKey: VesselModelKey;
  modelPath: string;
  modelHeadingOffsetRad: number;
  massTonnes: number;
  targetLength: number;
  halfBeam: number;
  spawnOffsetX: number;
  spawnOffsetZ: number;
  initialHeadingRad: number;
  cruiseThrottle: number;
  orbitRadius: number;
  radarColor: string;
  canDock: boolean;
  /** True untuk kapal perang/angkatan (AI-USS & KRI Golok) — bisa mengawal & menolong! */
  isMilitary?: boolean;
  voiceStyle: RadioVoiceStyle;
  voiceProfile: { pitch: number; rate: number };
}

export const VESSEL_MODEL_PATHS: Record<Exclude<VesselModelKey, 'kri_golok'>, string> = {
  container: '/models/container_ship.glb',
  ferry: '/models/indonesian_ferry.glb',
  oil_tanker: '/models/oil_tanker.glb',
  lng_tanker: '/models/lng_tanker.glb',
  tugboat: '/models/harbor_tugboat.glb',
};

export const TRAFFIC_CONTAINER_FLEET: TrafficShipConfig[] = [
  {
    id: 'kri-golok',
    name: 'KRI Golok (688)',
    imoNumber: '9688007',
    htNumber: '0688',
    callSign: 'KRI-688',
    workingChannel: 'CH 07',
    frequencyMhz: '156.350',
    vesselTypeLabel: 'Kapal Cepat Rudal · TNI AL',
    modelKey: 'kri_golok',
    modelPath: '',
    modelHeadingOffsetRad: 0,
    massTonnes: 2400,
    targetLength: 32,
    halfBeam: 4.1,
    spawnOffsetX: -145,
    spawnOffsetZ: -115,
    initialHeadingRad: 0.45,
    cruiseThrottle: 0.56,
    orbitRadius: 340,
    radarColor: '#f87171',
    canDock: false,
    isMilitary: true,
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-4Hz', rate: '-1%' },
    voiceProfile: { pitch: 0.90, rate: 0.96 },
  },
  {
    id: 'mv-nusantara',
    name: 'MV Nusantara',
    imoNumber: '9310800',
    htNumber: '3108',
    callSign: 'YDA-204',
    workingChannel: 'CH 08',
    frequencyMhz: '156.400',
    vesselTypeLabel: 'Kapal Kontainer',
    modelKey: 'container',
    modelPath: VESSEL_MODEL_PATHS.container,
    modelHeadingOffsetRad: Math.PI,
    massTonnes: 58000,
    targetLength: 46,
    halfBeam: 3.9,
    spawnOffsetX: 215,
    spawnOffsetZ: 245,
    initialHeadingRad: -2.4,
    cruiseThrottle: 0.44,
    orbitRadius: 380,
    radarColor: '#a78bfa',
    canDock: true,
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-3Hz', rate: '-3%' },
    voiceProfile: { pitch: 0.96, rate: 0.95 },
  },
  {
    id: 'kmp-kelud',
    name: 'KMP Kelud',
    imoNumber: '9320908',
    htNumber: '3209',
    callSign: 'YDB-309',
    workingChannel: 'CH 09',
    frequencyMhz: '156.450',
    vesselTypeLabel: 'Kapal Ferry Nusantara',
    modelKey: 'ferry',
    modelPath: VESSEL_MODEL_PATHS.ferry,
    modelHeadingOffsetRad: 0,
    massTonnes: 24000,
    targetLength: 40,
    halfBeam: 4.1,
    spawnOffsetX: -205,
    spawnOffsetZ: 185,
    initialHeadingRad: 2.15,
    cruiseThrottle: 0.46,
    orbitRadius: 400,
    radarColor: '#34d399',
    canDock: true,
    voiceStyle: { voice: 'id-ID-GadisNeural', pitch: '0Hz', rate: '-2%' },
    voiceProfile: { pitch: 0.98, rate: 0.96 },
  },
  {
    id: 'mt-garuda',
    name: 'MT Garuda Energy',
    imoNumber: '9331000',
    htNumber: '3310',
    callSign: 'YDC-410',
    workingChannel: 'CH 10',
    frequencyMhz: '156.500',
    vesselTypeLabel: 'Kapal Tanker Minyak',
    modelKey: 'oil_tanker',
    modelPath: VESSEL_MODEL_PATHS.oil_tanker,
    modelHeadingOffsetRad: 0,
    massTonnes: 82000,
    targetLength: 52,
    halfBeam: 4.6,
    spawnOffsetX: 325,
    spawnOffsetZ: -45,
    initialHeadingRad: -1.45,
    cruiseThrottle: 0.40,
    orbitRadius: 440,
    radarColor: '#fb923c',
    canDock: true,
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-6Hz', rate: '-4%' },
    voiceProfile: { pitch: 0.90, rate: 0.92 },
  },
  {
    id: 'mt-tangguh',
    name: 'MT Tangguh Jaya',
    imoNumber: '9341108',
    htNumber: '3411',
    callSign: 'YDD-511',
    workingChannel: 'CH 11',
    frequencyMhz: '156.550',
    vesselTypeLabel: 'Kapal Tanker LNG',
    modelKey: 'lng_tanker',
    modelPath: VESSEL_MODEL_PATHS.lng_tanker,
    modelHeadingOffsetRad: 0,
    massTonnes: 76000,
    targetLength: 50,
    halfBeam: 4.5,
    spawnOffsetX: -265,
    spawnOffsetZ: -215,
    initialHeadingRad: 0.72,
    cruiseThrottle: 0.42,
    orbitRadius: 450,
    radarColor: '#2dd4bf',
    canDock: true,
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '+2Hz', rate: '-2%' },
    voiceProfile: { pitch: 0.94, rate: 0.95 },
  },
  {
    id: 'km-baruna',
    name: 'KM Baruna',
    imoNumber: '9421207',
    htNumber: '4212',
    callSign: 'PKX-881',
    workingChannel: 'CH 12',
    frequencyMhz: '156.600',
    vesselTypeLabel: 'Kapal Tunda & Penyelamat',
    modelKey: 'tugboat',
    modelPath: VESSEL_MODEL_PATHS.tugboat,
    modelHeadingOffsetRad: 0,
    massTonnes: 4200,
    targetLength: 20,
    halfBeam: 3.1,
    spawnOffsetX: -120,
    spawnOffsetZ: 120,
    initialHeadingRad: 0.35,
    cruiseThrottle: 0.50,
    orbitRadius: 310,
    radarColor: '#facc15',
    canDock: true,
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-8Hz', rate: '-1%' },
    voiceProfile: { pitch: 0.85, rate: 0.94 },
  },
  {
    id: 'mv-sriwijaya',
    name: 'MV Sriwijaya',
    imoNumber: '9351309',
    htNumber: '3513',
    callSign: 'YDE-613',
    workingChannel: 'CH 13',
    frequencyMhz: '156.650',
    vesselTypeLabel: 'Kapal Kontainer',
    modelKey: 'container',
    modelPath: VESSEL_MODEL_PATHS.container,
    modelHeadingOffsetRad: Math.PI,
    massTonnes: 64000,
    targetLength: 48,
    halfBeam: 4.1,
    spawnOffsetX: 175,
    spawnOffsetZ: -295,
    initialHeadingRad: -0.45,
    cruiseThrottle: 0.45,
    orbitRadius: 390,
    radarColor: '#f472b6',
    canDock: true,
    voiceStyle: { voice: 'id-ID-GadisNeural', pitch: '-2Hz', rate: '-3%' },
    voiceProfile: { pitch: 0.92, rate: 0.93 },
  },
];
