export const SHIP_CONFIG = {
  modelPath: '/models/container_ship.glb',

  /** Panjang target kapal di dunia 3D (meter skala game). */
  targetLength: 48,

  /** Perkiraan setengah lebar lambung (untuk jejak ombak, thruster jet, kolisi, & titik apung). */
  halfBeam: 4.1,

  /** Orientasi haluan model agar menghadap +Z dan buritan (propeller + rudder) di -Z. */
  headingOffsetRad: Math.PI,

  /** Offset vertikal terhadap permukaan laut (y = 0). */
  waterlineOffset: -1.15,

  physics: {
    /** Massa efektif kapal (ton) — kapal kontainer raksasa lambat berakselerasi & lambat berhenti. */
    massTonnes: 65000,
    maxForwardSpeed: 15.5,
    maxReverseSpeed: 5.5,
    /** Ramp throttle & respons kecepatan diperlambat agar terasa berat saat mulai jalan. */
    throttleRampRate: 0.44,
    speedResponse: 0.14,
    /** Hambatan air alami rendah sehingga kapal besar meluncur jauh saat STOP (X / Space). */
    waterDrag: 0.095,

    /** Dinamika daun kemudi & roda kemudi. */
    maxRudderAngleRad: 0.58, // ~33°
    rudderSpeed: 0.78,
    rudderReturnSpeed: 0.58,

    /**
     * Fisika belok kapal berat:
     * - Momen inersia besar sehingga butuh waktu membentuk Rate of Turn (ROT).
     * - Saat kecepatan 0 dan mesin mati (0%), torsi kemudi = 0 sehingga kapal tidak bisa berbelok.
     */
    yawInertia: 38.0,
    rudderTorque: 0.24,
    propWashFactor: 0.65,
    yawLinearDamping: 8.5,
    yawQuadDamping: 16.0,

    /** Bow & Stern Thruster (Hukum III Newton, lambat & berat). */
    thrusterSpoolRate: 0.28,
    thrusterKeyRate: 0.65,
    thrusterLateralAccel: 1.15,
    thrusterYawTorque: 1.35,

    /** Gaya lingkungan: arus laut & dorongan angin samping pada tumpukan kontainer tinggi. */
    environment: {
      currentSpeedUnits: 0.36,
      currentDirRad: (48 * Math.PI) / 180,
      windBaseSpeedMs: 4.8,
      windDirRad: (225 * Math.PI) / 180,
      windLeewayFactor: 0.08,
    },

    /** Drift/sway akibat gaya sentrifugal (diredam agar tidak mengepot saat kemudi lurus). */
    swayDamping: 3.1,
    swayCoupling: 0.34,
    pivotOffsetAhead: 4.5,

    /** Heel/roll sentrifugal saat menikung — diredam realistis agar kapal besar tidak terlalu oleng. */
    rollPerCentrifugalAccel: 0.009,
    maxTurnRollRad: 0.085, // ~4.9° maks dari belok

    /** Daya apung 6-titik (spring-damper berat & stabil). */
    buoyancy: {
      heaveStiffness: 14.0,
      heaveDamping: 5.2,
      pitchStiffness: 12.0,
      pitchDamping: 5.0,
      rollStiffness: 10.5,
      rollDamping: 4.8,
      heaveScale: 0.85,
      pitchScale: 0.95,
      rollScale: 0.82,
      maxPitchRad: 0.14,
      maxRollRad: 0.14,
    },
  },

  speedToKnots: 1.35,
} as const;

export const AI_SHIP_CONFIG = {
  name: 'AI-USS',
  modelPath: '/models/uss_enterprise.glb',
  massTonnes: 90000,
  targetLength: 62,
  halfBeam: 8.2,
  /**
   * Terverifikasi dari GLB setelah matriks Node 0:
   * +X = haluan (bow), +Y = atas, +Z = kanan (starboard, lokasi island).
   * Rotasi -90° terhadap Y memetakan +X => +Z (maju) dan +Z => -X (starboard).
   */
  headingOffsetRad: -Math.PI / 2,
  waterlineOffset: -1.15,
  spawnMinDist: 235, // ~940 m (selalu jauh dari pemain saat spawn)
  spawnMaxDist: 315, // ~1.26 km
  patrolRadius: 365, // ~1.46 km agar tetap terlihat di radar & laut
  avoidanceRadius: 148, // ~592 m mulai membelok mulus menjauh
  hardAvoidRadius: 92, // ~368 m belok tegas namun tetap melaju maju
  cruiseSpeed: 7.4,
  avoidSpeed: 6.1,
  maxYawRate: 0.14,
  turnResponsiveness: 0.72,
  speedToKnots: 1.35,
} as const;
