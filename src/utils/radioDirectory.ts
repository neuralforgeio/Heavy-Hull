/**
 * Direktori Kapal & Nomor Radio HT VHF Maritim.
 * Setiap kapal memiliki nomor HT unik, Call Sign, saluran VHF kerja, dan frekuensi MHz tersendiri.
 */

export interface RadioVesselEntry {
  id: string;
  name: string;
  /** Nomor HT unik 4 digit (contoh: 2406, 3108, 4212, 9014) */
  htNumber: string;
  callSign: string;
  /** Kanal kerja khusus kapal ini */
  workingChannel: string;
  /** Frekuensi VHF dalam MHz */
  frequencyMhz: string;
  roleLabel: string;
  status: 'online' | 'standby';
  /** True jika kapal memiliki entitas 3D yang bisa diberi perintah gerak */
  isLive3D: boolean;
  /** Profil pitch/rate agar tiap kapal terdengar seperti operator berbeda */
  voiceProfile: { pitch: number; rate: number };
  note: string;
}

export const PLAYER_RADIO_IDENTITY = {
  name: 'Container Voyage',
  htNumber: '0101',
  callSign: 'YB-101',
  standbyChannel: 'CH 16',
  standbyFrequencyMhz: '156.800',
  voiceProfile: { pitch: 1.0, rate: 0.96 },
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
    voiceProfile: { pitch: 0.92, rate: 0.94 },
    note: 'Aktif · Terdeteksi di radar',
  },
  {
    id: 'mv-nusantara',
    name: 'MV Nusantara',
    htNumber: '3108',
    callSign: 'YDA-204',
    workingChannel: 'CH 08',
    frequencyMhz: '156.400',
    roleLabel: 'Kapal Kontainer Niaga',
    status: 'online',
    isLive3D: false,
    voiceProfile: { pitch: 1.04, rate: 0.97 },
    note: 'Aktif · Rute lintas utara',
  },
  {
    id: 'km-baruna',
    name: 'KM Baruna',
    htNumber: '4212',
    callSign: 'PKX-881',
    workingChannel: 'CH 12',
    frequencyMhz: '156.600',
    roleLabel: 'Kapal Tunda & SAR',
    status: 'online',
    isLive3D: false,
    voiceProfile: { pitch: 0.88, rate: 0.95 },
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
    voiceProfile: { pitch: 0.96, rate: 0.93 },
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
