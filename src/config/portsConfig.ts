/**
 * 5 Daratan / Pulau & Pelabuhan / Dermaga Indonesia berbeda-beda.
 * Jarak antar pelabuhan berurutan diatur tepat ±4.650 unit dunia (±18.6 km)
 * sehingga pada kecepatan jelajah penuh pemain (~15.5 unit/detik ≈ 20.9 knot):
 *   - Pelabuhan #01 → #02 = ±5 menit
 *   - Pelabuhan #02 → #03 = ±5 menit  (#01 → #03 = ±10 menit!)
 *   - Pelabuhan #03 → #04 = ±5 menit  (#01 → #04 = ±15 menit!)
 *   - Pelabuhan #04 → #05 = ±5 menit  (#01 → #05 = ±20 menit!)
 * Seluruh pelabuhan berada jauh di dalam batas peta 500 km × 500 km (±62.500 unit).
 */

export const PORT_STEP_UNITS = 4650;
export const PLAYER_CRUISE_SPEED_UNITS = 15.5;

export interface PortConfig {
  id: string;
  berthNumber: string;
  name: string;
  shortName: string;
  city: string;
  /** Kode stasiun pelabuhan unik */
  portCode: string;
  workingChannel: string;
  frequencyMhz: string;
  /** Pusat pulau daratan (unit dunia 3D) */
  x: number;
  z: number;
  /** Orientasi dermaga menghadap laut lepas (radian) */
  facingRad: number;
  /** Radius daratan utama untuk kolisi kapal ↔ pulau */
  landRadius: number;
  /** Ukuran dermaga beton memanjang (local X = panjang dermaga, local Z = kedalaman) */
  pierLength: number;
  pierDepth: number;
  /** Posisi zona sandar relatif ke pusat pelabuhan (di depan sisi dermaga) */
  berthOffsetForward: number;
  /** Jumlah crane STS */
  craneCount: number;
  /** Warna tema pelabuhan / beacon */
  accentColor: string;
  /** Variasi arsitektur pelabuhan */
  variant: 'container' | 'energy' | 'cargo' | 'passenger' | 'hub';
  /** Karakter suara neural manusia Bahasa Indonesia */
  voiceStyle: {
    voice: 'id-ID-ArdiNeural' | 'id-ID-GadisNeural';
    pitch: string;
    rate: string;
  };
}

export const INDONESIAN_PORTS: PortConfig[] = [
  {
    id: 'port-priok',
    berthNumber: '01',
    name: 'Pelabuhan Tanjung Priok',
    shortName: 'Tj. Priok',
    city: 'Jakarta',
    portCode: 'ID-JKT01',
    workingChannel: 'CH 14',
    frequencyMhz: '156.700',
    x: -290,
    z: 360,
    facingRad: -0.78, // Menghadap area awal pemain (langsung terlihat di cakrawala!)
    landRadius: 68,
    pierLength: 108,
    pierDepth: 22,
    berthOffsetForward: 48,
    craneCount: 3,
    accentColor: '#10b981',
    variant: 'container',
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-2Hz', rate: '-3%' },
  },
  {
    id: 'port-perak',
    berthNumber: '02',
    name: 'Pelabuhan Tanjung Perak',
    shortName: 'Tj. Perak',
    city: 'Surabaya',
    portCode: 'ID-SUB02',
    workingChannel: 'CH 15',
    frequencyMhz: '156.750',
    x: 4160,
    z: 1740,
    facingRad: -2.42, // Jarak ke #01 = 4.658 unit (~5.0 menit)
    landRadius: 64,
    pierLength: 98,
    pierDepth: 20,
    berthOffsetForward: 45,
    craneCount: 2,
    accentColor: '#f59e0b',
    variant: 'energy',
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-6Hz', rate: '-4%' },
  },
  {
    id: 'port-belawan',
    berthNumber: '03',
    name: 'Pelabuhan Belawan',
    shortName: 'Belawan',
    city: 'Medan',
    portCode: 'ID-MES03',
    workingChannel: 'CH 17',
    frequencyMhz: '156.850',
    x: 8610,
    z: 3120,
    facingRad: -1.95, // Jarak ke #02 = 4.658 unit (~5.0 menit) | ke #01 = ~10.0 menit
    landRadius: 60,
    pierLength: 94,
    pierDepth: 20,
    berthOffsetForward: 44,
    craneCount: 2,
    accentColor: '#ef4444',
    variant: 'cargo',
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '+2Hz', rate: '-2%' },
  },
  {
    id: 'port-makassar',
    berthNumber: '04',
    name: 'Pelabuhan Makassar',
    shortName: 'Makassar',
    city: 'Sulawesi Selatan',
    portCode: 'ID-UPG04',
    workingChannel: 'CH 18',
    frequencyMhz: '156.900',
    x: 12880,
    z: 4960,
    facingRad: -2.18, // Jarak ke #03 = 4.649 unit (~5.0 menit) | ke #01 = ~15.0 menit
    landRadius: 66,
    pierLength: 102,
    pierDepth: 22,
    berthOffsetForward: 46,
    craneCount: 2,
    accentColor: '#38bdf8',
    variant: 'passenger',
    voiceStyle: { voice: 'id-ID-GadisNeural', pitch: '-1Hz', rate: '-2%' },
  },
  {
    id: 'port-bitung',
    berthNumber: '05',
    name: 'Pelabuhan Bitung',
    shortName: 'Bitung',
    city: 'Sulawesi Utara',
    portCode: 'ID-BIT05',
    workingChannel: 'CH 19',
    frequencyMhz: '156.950',
    x: 16980,
    z: 7160,
    facingRad: -2.55, // Jarak ke #04 = 4.653 unit (~5.0 menit) | ke #01 = ~20.0 menit
    landRadius: 58,
    pierLength: 92,
    pierDepth: 20,
    berthOffsetForward: 44,
    craneCount: 2,
    accentColor: '#a78bfa',
    variant: 'hub',
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-4Hz', rate: '-1%' },
  },
];

export interface PortBerthTarget {
  portId: string;
  portName: string;
  berthNumber: string;
  x: number;
  z: number;
  headingRad: number;
  approachX: number;
  approachZ: number;
}

/** Menghitung koordinat dunia tepat di sisi air dermaga tempat kapal bersandar sejajar */
export function getPortBerthTarget(port: PortConfig): PortBerthTarget {
  const fwdX = Math.sin(port.facingRad);
  const fwdZ = Math.cos(port.facingRad);
  const bx = port.x + fwdX * port.berthOffsetForward;
  const bz = port.z + fwdZ * port.berthOffsetForward;
  const approachX = port.x + fwdX * (port.berthOffsetForward + 115);
  const approachZ = port.z + fwdZ * (port.berthOffsetForward + 115);
  return {
    portId: port.id,
    portName: port.name,
    berthNumber: port.berthNumber,
    x: bx,
    z: bz,
    headingRad: port.facingRad + Math.PI / 2,
    approachX,
    approachZ,
  };
}

export function findPortById(id: string | null | undefined): PortConfig | null {
  if (!id) return null;
  return INDONESIAN_PORTS.find((p) => p.id === id) ?? null;
}

export function findNearestPort(x: number, z: number): { port: PortConfig; distanceMeters: number } {
  let best = INDONESIAN_PORTS[0];
  let bestDist = Infinity;
  for (const p of INDONESIAN_PORTS) {
    const d = Math.hypot(x - p.x, z - p.z) * 4;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return { port: best, distanceMeters: bestDist };
}

/** Menghitung estimasi waktu tempuh dalam detik antar dua titik pada kecepatan penuh pemain */
export function estimateTravelSeconds(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  speedUnitsPerSec = PLAYER_CRUISE_SPEED_UNITS
): number {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  return dist / Math.max(0.5, speedUnitsPerSec);
}

export function formatEtaLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m} mnt ${String(rem).padStart(2, '0')} dtk`;
}
