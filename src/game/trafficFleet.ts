/**
 * Definisi 5 kapal kontainer AI tambahan yang berlayar dari berbagai arah
 * sehingga lautan terasa hidup & ramai. Setiap kapal mematuhi mesin fisika
 * `stepShipPhysics` yang sama persis dengan pemain (termasuk Bow/Stern Thruster).
 */

export interface TrafficShipConfig {
  id: string;
  name: string;
  htNumber: string;
  callSign: string;
  workingChannel: string;
  frequencyMhz: string;
  massTonnes: number;
  targetLength: number;
  halfBeam: number;
  /** Posisi awal relatif terhadap pemain (unit dunia) */
  spawnOffsetX: number;
  spawnOffsetZ: number;
  /** Arah hadap awal (radian, 0 = +Z) */
  initialHeadingRad: number;
  /** Kecepatan jelajah (throttle 0..1) */
  cruiseThrottle: number;
  /** Radius area patroli di sekitar pemain */
  orbitRadius: number;
  /** Warna aksen label radar */
  radarColor: string;
  /** Profil suara laki-laki unik */
  voiceProfile: { pitch: number; rate: number };
}

export const TRAFFIC_CONTAINER_FLEET: TrafficShipConfig[] = [
  {
    id: 'mv-nusantara',
    name: 'MV Nusantara',
    htNumber: '3108',
    callSign: 'YDA-204',
    workingChannel: 'CH 08',
    frequencyMhz: '156.400',
    massTonnes: 58000,
    targetLength: 46,
    halfBeam: 3.9,
    spawnOffsetX: 215,
    spawnOffsetZ: 245,
    initialHeadingRad: -2.4, // Dari Timur Laut menuju Barat Daya
    cruiseThrottle: 0.46,
    orbitRadius: 340,
    radarColor: '#a78bfa',
    voiceProfile: { pitch: 0.96, rate: 0.95 },
  },
  {
    id: 'mv-samudera',
    name: 'MV Samudera',
    htNumber: '3209',
    callSign: 'YDB-309',
    workingChannel: 'CH 09',
    frequencyMhz: '156.450',
    massTonnes: 62000,
    targetLength: 47,
    halfBeam: 4.0,
    spawnOffsetX: -240,
    spawnOffsetZ: 195,
    initialHeadingRad: 2.2, // Dari Barat Laut menuju Tenggara
    cruiseThrottle: 0.42,
    orbitRadius: 370,
    radarColor: '#34d399',
    voiceProfile: { pitch: 0.88, rate: 0.93 },
  },
  {
    id: 'mv-garuda',
    name: 'MV Garuda',
    htNumber: '3310',
    callSign: 'YDC-410',
    workingChannel: 'CH 10',
    frequencyMhz: '156.500',
    massTonnes: 70000,
    targetLength: 50,
    halfBeam: 4.3,
    spawnOffsetX: 300,
    spawnOffsetZ: -45,
    initialHeadingRad: -1.45, // Dari Timur menuju Barat
    cruiseThrottle: 0.50,
    orbitRadius: 360,
    radarColor: '#fb923c',
    voiceProfile: { pitch: 0.92, rate: 0.96 },
  },
  {
    id: 'mv-sriwijaya',
    name: 'MV Sriwijaya',
    htNumber: '3411',
    callSign: 'YDD-511',
    workingChannel: 'CH 11',
    frequencyMhz: '156.550',
    massTonnes: 54000,
    targetLength: 44,
    halfBeam: 3.8,
    spawnOffsetX: -225,
    spawnOffsetZ: -210,
    initialHeadingRad: 0.72, // Dari Barat Daya menuju Timur Laut
    cruiseThrottle: 0.44,
    orbitRadius: 330,
    radarColor: '#2dd4bf',
    voiceProfile: { pitch: 0.90, rate: 0.94 },
  },
  {
    id: 'mv-kartika',
    name: 'MV Kartika',
    htNumber: '3513',
    callSign: 'YDE-613',
    workingChannel: 'CH 13',
    frequencyMhz: '156.650',
    massTonnes: 67000,
    targetLength: 49,
    halfBeam: 4.2,
    spawnOffsetX: 165,
    spawnOffsetZ: -290,
    initialHeadingRad: -0.45, // Dari Tenggara menuju Barat Laut
    cruiseThrottle: 0.48,
    orbitRadius: 380,
    radarColor: '#f472b6',
    voiceProfile: { pitch: 0.86, rate: 0.92 },
  },
];
