export const GAME_CONFIG = {
  name: 'Container Voyage',
  version: 'v0.4.0',
  /** Skala konversi dunia 3D ke meter nyata (48 unit kapal kontainer ≈ 192 m). */
  worldMetersPerUnit: 4,
  credits: {
    modelTitle: 'Container Ship',
    author: 'RM02',
    authorUrl: 'https://sketchfab.com/RM02',
    aiAuthor: 'Muhamad Mirza Arrafi',
    aiAuthorUrl: 'https://sketchfab.com/nazidefenseforceofficial',
    license: 'CC-BY-4.0',
    licenseUrl: 'http://creativecommons.org/licenses/by/4.0/',
  },
  ocean: {
    size: 1600,
    segments: 180,
    fogNear: 210,
    fogFar: 820,
    fogColor: '#b7cfe0',
  },
  camera: {
    fov: 52,
    near: 0.5,
    far: 2200,
    initialOffset: [0, 24, -60] as [number, number, number],
    targetHeightOffset: 6.0,
    minDistance: 20,
    maxDistance: 190,
    followLerp: 0.08,
  },
} as const;
