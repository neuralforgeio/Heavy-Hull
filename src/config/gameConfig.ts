export const GAME_CONFIG = {
  name: 'Container Voyage',
  version: 'v0.6.0',
  /** Skala konversi dunia 3D ke meter nyata (48 unit kapal kontainer ≈ 192 m). */
  worldMetersPerUnit: 4,
  /** Batas peta laut 500 km x 500 km (±250 km = ±62.500 unit dunia dari pusat). */
  worldHalfSizeKm: 250,
  worldHalfSizeUnits: 62500,
  /** Titik referensi geografis Indonesia (Selat Sunda / Laut Jawa: 05°54' LS, 106°00' BT) */
  geoOriginLat: -5.9,
  geoOriginLon: 106.0,
  credits: {
    modelTitle: 'Container Ship',
    author: 'RM02',
    authorUrl: 'https://sketchfab.com/RM02',
    aiAuthor: 'Muhamad Mirza Arrafi',
    aiAuthorUrl: 'https://sketchfab.com/nazidefenseforceofficial',
    cc0Library: 'Mint.gg Free 3D Models (CC0)',
    cc0LibraryUrl: 'https://github.com/mintdotgg/free-3d-models',
    license: 'CC-BY-4.0 / CC0',
    licenseUrl: 'http://creativecommons.org/licenses/by/4.0/',
  },
  ocean: {
    size: 2000,
    segments: 200,
    fogNear: 260,
    fogFar: 980,
    fogColor: '#b7cfe0',
  },
  camera: {
    fov: 52,
    near: 0.5,
    far: 2600,
    initialOffset: [0, 24, -62] as [number, number, number],
    targetHeightOffset: 5.5,
    minDistance: 22,
    maxDistance: 200,
    followLerp: 0.1,
  },
} as const;
