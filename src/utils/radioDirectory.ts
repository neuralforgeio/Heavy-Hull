import { INDONESIAN_PORTS } from '../config/portsConfig';
import { TRAFFIC_CONTAINER_FLEET } from '../game/trafficFleet';
import type { RadioVoiceStyle } from '../types/game';

/**
 * Direktori Kapal & 5 Pelabuhan / Dermaga Indonesia di Radio HT VHF Maritim.
 * - Setiap kapal memiliki Nomor IMO 7 digit unik + nomor HT + Call Sign + saluran VHF.
 * - Setiap pelabuhan memiliki Kode Dermaga (#01–#05) untuk meminta izin sandar.
 */
export interface RadioVesselEntry {
  id: string;
  name: string;
  imoNumber: string;
  htNumber: string;
  callSign: string;
  workingChannel: string;
  frequencyMhz: string;
  roleLabel: string;
  status: 'online';
  isLive3D: boolean;
  isPort?: boolean;
  isMilitary?: boolean;
  portId?: string;
  berthNumber?: string;
  voiceStyle: RadioVoiceStyle;
  voiceProfile: { pitch: number; rate: number };
  note: string;
}

export const PLAYER_RADIO_IDENTITY = {
  name: 'Container Voyage',
  imoNumber: '9401013',
  htNumber: '0101',
  callSign: 'YB-101',
  standbyChannel: 'CH 16',
  standbyFrequencyMhz: '156.800',
  voiceStyle: { voice: 'id-ID-ArdiNeural' as const, pitch: '+1Hz', rate: '-1%' },
  voiceProfile: { pitch: 0.96, rate: 0.96 },
} as const;

export const RADIO_VESSELS: RadioVesselEntry[] = [
  {
    id: 'ai-uss',
    name: 'AI-USS',
    imoNumber: '9652404',
    htNumber: '2406',
    callSign: 'CVN-65',
    workingChannel: 'CH 06',
    frequencyMhz: '156.300',
    roleLabel: 'Kapal Induk Patroli (3D)',
    status: 'online',
    isLive3D: true,
    isMilitary: true,
    voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '-5Hz', rate: '-4%' },
    voiceProfile: { pitch: 0.88, rate: 0.94 },
    note: 'Patroli bebas · Tidak sandar dermaga',
  },
  ...TRAFFIC_CONTAINER_FLEET.map((ship) => ({
    id: ship.id,
    name: ship.name,
    imoNumber: ship.imoNumber,
    htNumber: ship.htNumber,
    callSign: ship.callSign,
    workingChannel: ship.workingChannel,
    frequencyMhz: ship.frequencyMhz,
    roleLabel: `${ship.vesselTypeLabel} (3D)`,
    status: 'online' as const,
    isLive3D: true,
    isMilitary: Boolean(ship.isMilitary),
    voiceStyle: ship.voiceStyle,
    voiceProfile: ship.voiceProfile,
    note: 'Aktif · Terdeteksi di radar',
  })),
  ...INDONESIAN_PORTS.map((port) => ({
    id: port.id,
    name: port.name,
    imoNumber: port.portCode,
    htNumber: `90${port.berthNumber}`,
    callSign: `PORT-${port.berthNumber}`,
    workingChannel: port.workingChannel,
    frequencyMhz: port.frequencyMhz,
    roleLabel: `Dermaga #${port.berthNumber} · ${port.city}`,
    status: 'online' as const,
    isLive3D: true,
    isPort: true,
    portId: port.id,
    berthNumber: port.berthNumber,
    voiceStyle: port.voiceStyle,
    voiceProfile: { pitch: 0.92, rate: 0.94 },
    note: `Siap sandar · ${port.craneCount} crane STS`,
  })),
];

export function findVesselById(id: string | null): RadioVesselEntry | undefined {
  if (!id) return undefined;
  return RADIO_VESSELS.find((v) => v.id === id);
}

export function findVesselByHtNumber(input: string): RadioVesselEntry | undefined {
  const digits = input.replace(/\D/g, '');
  if (!digits) return undefined;
  return RADIO_VESSELS.find(
    (v) => v.htNumber === digits || v.imoNumber === digits || v.berthNumber === digits
  );
}

export function filterVesselsByQuery(query: string): RadioVesselEntry[] {
  const q = query.trim().toLowerCase().replace(/^(#|imo\s*)/, '');
  if (!q) return RADIO_VESSELS;
  return RADIO_VESSELS.filter(
    (v) =>
      v.imoNumber.toLowerCase().includes(q) ||
      v.htNumber.includes(q) ||
      v.name.toLowerCase().includes(q) ||
      v.callSign.toLowerCase().includes(q) ||
      v.workingChannel.toLowerCase().includes(q) ||
      (v.berthNumber && v.berthNumber.includes(q)) ||
      (v.roleLabel && v.roleLabel.toLowerCase().includes(q))
  );
}
