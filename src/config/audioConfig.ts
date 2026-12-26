export const AUDIO_CONFIG = {
  /**
   * Semua file di `public/audio/` bersifat OPSIONAL secara terpisah.
   * Jika file gagal dimuat, game otomatis memakai suara sintetis Web Audio API.
   */
  engineLoopUrl: '/audio/engine-loop.mp3',
  oceanLoopUrl: '/audio/ocean-loop.mp3',
  hornUrl: '/audio/horn-ship.mp3',
  /** Volume master untuk suara mesin & ombak agar jelas di speaker HP maupun laptop. */
  masterVolume: 0.48,
  engineBaseVolume: 0.24,
  engineMaxVolume: 0.52,
  oceanVolume: 0.26,
  /**
   * Klakson kapal (horn) melewati GainNode terpisah langsung ke output
   * sehingga keras saat kamera dekat dan mengecil otomatis saat kamera jauh.
   */
  hornNearDistance: 22,
  hornFarDistance: 165,
  hornMaxVolume: 1.0,
  hornMinVolume: 0.14,
  /** Rentang pitch suara mesin berdasarkan rasio kecepatan (0..1). */
  engineMinRate: 0.78,
  engineMaxRate: 1.4,
} as const;
