import { TRAFFIC_CONTAINER_FLEET } from '../game/trafficFleet';

/**
 * Direktori Kapal & Nomor Radio HT VHF Maritim.
 * Setiap kapal memiliki nomor HT unik, Call Sign, saluran VHF kerja, dan frekuensi MHz tersendiri.
 */

export interface RadioVesselEntry {
  id: string;
  name: string;
  htNumber: string;
  callSign: string;
  workingChannel: string;
  frequencyMhz: string;
  roleLabel: string;
  status: 'online';
  isLive3D: boolean;
  voiceProfile: { pitch: number; rate: number };
  note: string;
}

export const PLAYER_RADIO_IDENTITY = {
  name: 'Container Voyage',
  htNumber: '0101',
  callSign: 'YB-101',
  standbyChannel: 'CH 16',
  standbyFrequencyMhz: '156.800',
  voiceProfile: { pitch: 0.96, rate: 0.96 },
} as const;

export const RADIO_VESSELS: RadioVesselEntry[] = [
  {
    id: 'ai-uss',
    name: 'AI-USS',
    htNumber: '2406',
    callSign: 'CVN-65',
    workingChannel: 'CH 06',
    frequencyMhz: '156.300',
    roleLabel: 'Kapal Induk Pengawal (3D)',
    status: 'online',
    isLive3D: true,
    voiceProfile: { pitch: 0.88, rate: 0.94 },
    note: 'Aktif · Terdeteksi di radar',
  },
  ...TRAFFIC_CONTAINER_FLEET.map((ship) => ({
    id: ship.id,
    name: ship.name,
    htNumber: ship.htNumber,
    callSign: ship.callSign,
    workingChannel: ship.workingChannel,
    frequencyMhz: ship.frequencyMhz,
    roleLabel: 'Kapal Kontainer (3D)',
    status: 'online' as const,
    isLive3D: true,
    voiceProfile: ship.voiceProfile,
    note: 'Aktif · Lalu lintas laut',
  })),
  {
    id: 'km-baruna',
    name: 'KM Baruna',
    htNumber: '4212',
    callSign: 'PKX-881',
    workingChannel: 'CH 12',
    frequencyMhz: '156.600',
    roleLabel: 'Kapal Tunda & Penyelamat',
    status: 'online',
    isLive3D: false,
    voiceProfile: { pitch: 0.85, rate: 0.94 },
    note: 'Siaga · Bantuan darurat',
  },
  {
    id: 'vts-pelabuhan',
    name: 'VTS Pelabuhan',
    htNumber: '9014',
    callSign: 'VTS-01',
    workingChannel: 'CH 14',
    frequencyMhz: '156.700',
    roleLabel: 'Menara Lalu Lintas Laut',
    status: 'online',
    isLive3D: false,
    voiceProfile: { pitch: 0.91, rate: 0.93 },
    note: 'Aktif · Info cuaca & arus',
  },
];

export function findVesselById(id: string | null): RadioVesselEntry | undefined {
  if (!id) return undefined;
  return RADIO_VESSELS.find((v) => v.id === id);
}

export function findVesselByHtNumber(htInput: string): RadioVesselEntry | undefined {
  const digits = htInput.replace(/\D/g, '');
  if (!digits) return undefined;
  return RADIO_VESSELS.find((v) => v.htNumber === digits);
}

export function filterVesselsByQuery(query: string): RadioVesselEntry[] {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  if (!q) return RADIO_VESSELS;
  return RADIO_VESSELS.filter(
    (v) =>
      v.htNumber.includes(q) ||
      v.name.toLowerCase().includes(q) ||
      v.callSign.toLowerCase().includes(q) ||
      v.workingChannel.toLowerCase().includes(q)
  );
}
