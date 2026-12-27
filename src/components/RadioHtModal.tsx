import { useEffect, useMemo, useRef, useState } from 'react';
import { estimateTravelSeconds, findPortById, formatEtaLabel, getPortBerthTarget } from '../config/portsConfig';
import { getPlayerShipSpec } from '../config/playerShips';
import { useGameStore } from '../store/useGameStore';
import type { AiOrder, RadioMessage } from '../types/game';
import { describeAssistSideId, resolveAssistSide } from '../utils/radioAssist';
import {
  filterVesselsByQuery,
  findVesselByHtNumber,
  findVesselById,
  RADIO_VESSELS,
} from '../utils/radioDirectory';
import type { RadioVesselEntry } from '../utils/radioDirectory';
import { canStartSpeaking } from '../utils/radioSync';
import type { TurnState } from '../utils/radioSync';
import {
  formatHeadingDigitsId,
  playRadioClick,
  speakRadioLineWithStatus,
  stopRadioSpeech,
  unlockRadioAudio,
} from '../utils/radioVoice';

interface RadioHtModalProps {
  open: boolean;
  onClose: () => void;
}

const ORDER_LABELS: Record<AiOrder, string> = {
  patrol: 'Patroli Bebas',
  escort_port: 'Kawal Sisi Kiri',
  escort_starboard: 'Kawal Sisi Kanan',
  escort_ahead: 'Kawal Depan Haluan',
  keep_clear: 'Menjaga Jarak',
  rescue: 'Penyelamatan Mayday',
};

/** 30 Saran Pesan Radio HT Bernomor (01–30) untuk komunikasi maritim lengkap! */
function buildQuickSuggestions(vessel: RadioVesselEntry, playerName: string, playerImo: string): { num: string; label: string; text: string }[] {
  const n = vessel.name;
  const p = playerName;
  if (vessel.isMilitary) {
    return [
      { num: '01', label: 'Kawal Kiri', text: `${n}, mohon bergeser untuk mengawal di sisi kiri lambung kami. Ganti.` },
      { num: '02', label: 'Kawal Kanan', text: `${n}, mohon bergeser untuk mengawal di sisi kanan lambung kami. Ganti.` },
      { num: '03', label: 'Depan Haluan', text: `${n}, mohon kawal dan buka jalan di depan haluan kami. Ganti.` },
      { num: '04', label: 'Kebocoran Lambung', text: `${n}, kami mengalami kebocoran lambung, mohon segera mengawal! Ganti.` },
      { num: '05', label: 'Mesin Bermasalah', text: `${n}, mesin utama kami bermasalah, mohon dekati posisi kami. Ganti.` },
      { num: '06', label: 'Jaga Jarak', text: `${n}, mohon jaga jarak aman dari alur kami. Ganti.` },
      { num: '07', label: 'Patroli Bebas', text: `${n}, situasi aman terkendali, silakan kembali patroli bebas. Ganti.` },
      { num: '08', label: 'Papasan Kiri-Kiri', text: `${n}, kita sepakat papasan lambung kiri ketemu kiri sesuai SOLAS. Ganti.` },
      { num: '09', label: 'Cek Posisi & Haluan', text: `${n}, mohon laporan posisi, haluan, dan kecepatan Anda saat ini. Ganti.` },
      { num: '10', label: 'Cek Kondisi Ombak', text: `${n}, bagaimana laporan tinggi ombak dan angin di sektor Anda? Ganti.` },
      { num: '11', label: 'Laporan Radar', text: `${n}, apakah ada kontak kapal mencurigakan di radar Anda? Ganti.` },
      { num: '12', label: 'Permintaan Darurat', text: `${n}, kami minta siaga penuh untuk evakuasi bila keadaan memburuk. Ganti.` },
      { num: '13', label: 'Konfirmasi IMO', text: `${n}, mohon konfirmasi ulang nomor IMO dan tanda panggil Anda. Ganti.` },
      { num: '14', label: 'Prioritas Pelayaran', text: `${n}, mohon izin kami melintas terlebih dahulu di jalur tengah. Ganti.` },
      { num: '15', label: 'Perlambat Kecepatan', text: `${n}, mohon kurangi kecepatan sementara kami berbelok ke kanan. Ganti.` },
      { num: '16', label: 'Izin Menyalip', text: `${n}, di sini ${p}, mohon izin menyalip dari sisi kanan Anda. Ganti.` },
      { num: '17', label: 'Kapal Miring', text: `${n}, lambung kami sedikit miring akibat gelombang tinggi, harap waspada. Ganti.` },
      { num: '18', label: 'Tes Sinyal Radio', text: `${n}, di sini ${p} IMO ${playerImo}, uji coba suara radio. Bagaimana penerimaan? Ganti.` },
      { num: '19', label: 'Koordinasi Mayday', text: `${n}, mohon pantau terus kanal enam belas untuk panggilan darurat Mayday. Ganti.` },
      { num: '20', label: 'Laporan Arus Laut', text: `${n}, berapa kecepatan dan arah arus permukaan di depan sana? Ganti.` },
      { num: '21', label: 'Jalur Pelabuhan', text: `${n}, kami sedang menuju pelabuhan terdekat, mohon kawalan aman. Ganti.` },
      { num: '22', label: 'Siaga Thruster', text: `${n}, mohon siagakan thruster samping saat berada dekat lambung kami. Ganti.` },
      { num: '23', label: 'Terima Kasih Bantuan', text: `${n}, terima kasih atas pengawalan profesional Anda. Ganti.` },
      { num: '24', label: 'Periksa Kapal Lain', text: `${n}, tolong pantau pergerakan kapal niaga di sekitar kami. Ganti.` },
      { num: '25', label: 'Info Kedalaman', text: `${n}, apakah perairan di depan aman untuk sarat air kapal kami? Ganti.` },
      { num: '26', label: 'Lampu Navigasi', text: `${n}, konfirmasi lampu navigasi kami terlihat jelas dari posisi Anda. Ganti.` },
      { num: '27', label: 'Pindah ke CH 16', text: `${n}, setelah ini kita tetap siaga di kanal enam belas. Ganti.` },
      { num: '28', label: 'Status Aman', text: `${n}, seluruh kru dan muatan kami dalam kondisi aman. Ganti.` },
      { num: '29', label: 'Ucapkan Salam', text: `Selamat bertugas ${n}, semoga laut bersahabat. Ganti.` },
      { num: '30', label: 'Selesai Komunikasi', text: `Terima kasih ${n}, ${p} selesai.` },
    ];
  }
  if (vessel.isPort) {
    const b = vessel.berthNumber ?? '01';
    return [
      { num: '01', label: `Izin Sandar #${b}`, text: `${n}, di sini ${p} IMO ${playerImo}. Mohon izin sandar di Dermaga nomor ${b}. Ganti.` },
      { num: '02', label: 'Cek Antrean Dermaga', text: `${n}, bagaimana kondisi antrean lalu lintas dermaga nomor ${b}? Ganti.` },
      { num: '03', label: 'Cek Cuaca & Ombak', text: `${n}, mohon laporan ombak, angin, dan arus di mulut pelabuhan. Ganti.` },
      { num: '04', label: 'Minta Pandu Laut', text: `${n}, apakah petugas pandu siap memandu kami merapat ke dermaga? Ganti.` },
      { num: '05', label: 'Minta Tugboat', text: `${n}, kami membutuhkan bantuan kapal tunda untuk proses sandar. Ganti.` },
      { num: '06', label: 'Batalkan Sandar', text: `${n}, mohon izin membatalkan permintaan sandar sementara. Ganti.` },
      { num: '07', label: 'ETA 5 Menit', text: `${n}, estimasi waktu tiba kami sekitar lima menit lagi. Ganti.` },
      { num: '08', label: 'ETA 10 Menit', text: `${n}, estimasi waktu tiba kami sekitar sepuluh menit lagi. Ganti.` },
      { num: '09', label: 'Cek Kedalaman Kolam', text: `${n}, berapa kedalaman air aman di depan Dermaga nomor ${b}? Ganti.` },
      { num: '10', label: 'Posisi Crane STS', text: `${n}, mohon pastikan crane STS sudah di posisi aman sebelum kami merapat. Ganti.` },
      { num: '11', label: 'Tali Tambat', text: `${n}, mohon siapkan tim tali tambat di dermaga haluan dan buritan. Ganti.` },
      { num: '12', label: 'Izin Berangkat', text: `${n}, kami siap lepas sandar dan berlayar menuju laut lepas. Ganti.` },
      { num: '13', label: 'Konfirmasi VHF', text: `${n}, uji coba penerimaan suara di kanal kerja pelabuhan. Ganti.` },
      { num: '14', label: 'Alur Masuk Padat', text: `${n}, apakah alur masuk sedang ramai kapal keluar? Ganti.` },
      { num: '15', label: 'Muatan Kontainer', text: `${n}, kami membawa muatan kontainer penuh dan siap bongkar muat. Ganti.` },
      { num: '16', label: 'Jarak Aman', text: `${n}, kapal kami menjaga jarak aman di luar mulut dermaga. Ganti.` },
      { num: '17', label: 'Lapor Kerusakan', text: `${n}, kami melapor ada sedikit kerusakan lambung dan butuh sandar prioritas. Ganti.` },
      { num: '18', label: 'Lapor Mayday', text: `${n}, mohon siarkan siaga penyelamatan untuk kapal di sektor kami! Ganti.` },
      { num: '19', label: 'Cek Mercusuar', text: `${n}, konfirmasi lampu mercusuar aktif sebagai patokan arah. Ganti.` },
      { num: '20', label: 'Cek Arah Sandar', text: `${n}, kami merapat sisi kiri atau kanan terhadap dinding dermaga? Ganti.` },
      { num: '21', label: 'Siaga Thruster', text: `${n}, bow dan stern thruster kami siap untuk manuver rapat dermaga. Ganti.` },
      { num: '22', label: 'Arus Silang', text: `${n}, arus silang cukup terasa di pintu masuk, harap info arah arus. Ganti.` },
      { num: '23', label: 'Perubahan Rute', text: `${n}, kami mengalihkan rute sementara menghindari lalu lintas kapal. Ganti.` },
      { num: '24', label: 'Info Angin Kencang', text: `${n}, kecepatan angin meningkat, mohon arahan keamanan sandar. Ganti.` },
      { num: '25', label: 'Tanya Kode Port', text: `${n}, mohon konfirmasi kode pelabuhan dan frekuensi darurat. Ganti.` },
      { num: '26', label: 'Bantuan Medis', text: `${n}, apakah tim darurat darat siap bila diperlukan? Ganti.` },
      { num: '27', label: 'Labuh Jangkar', text: `${n}, bila dermaga penuh kami siap menunggu di area labuh jangkar. Ganti.` },
      { num: '28', label: 'Sudah Tiba', text: `${n}, kami sudah berada tepat di depan Dermaga nomor ${b}. Ganti.` },
      { num: '29', label: 'Terima Kasih', text: `${n}, terima kasih atas panduan pelabuhan yang jelas. Ganti.` },
      { num: '30', label: 'Selesai', text: `Terima kasih ${n}, ${p} selesai.` },
    ];
  }
  return [
    { num: '01', label: 'Cek Posisi & Haluan', text: `${n} IMO ${vessel.imoNumber}, mohon laporan posisi, haluan, dan kecepatan. Ganti.` },
    { num: '02', label: 'Papasan Kiri-Kiri', text: `${n}, mohon papasan lambung kiri ketemu kiri sesuai SOLAS. Ganti.` },
    { num: '03', label: 'Lewat Belakang', text: `${n}, kami akan berbelok sedikit ke kanan agar lewat di belakang buritan Anda. Ganti.` },
    { num: '04', label: 'Jaga Jarak Aman', text: `${n}, tolong jaga jarak aman dari haluan kami. Ganti.` },
    { num: '05', label: 'Info Ombak', text: `${n}, bagaimana kondisi tinggi ombak di depan jalur Anda? Ganti.` },
    { num: '06', label: 'Info Angin', text: `${n}, berapa kecepatan angin di sektor Anda sekarang? Ganti.` },
    { num: '07', label: 'Info Arus', text: `${n}, ke arah mana arus laut mendorong di posisi Anda? Ganti.` },
    { num: '08', label: 'Izin Menyalip Kanan', text: `${n}, mohon izin menyalip dari sisi kanan lambung Anda. Ganti.` },
    { num: '09', label: 'Izin Menyalip Kiri', text: `${n}, mohon izin menyalip dari sisi kiri lambung Anda. Ganti.` },
    { num: '10', label: 'Kurangi Kecepatan', text: `${n}, mohon kurangi kecepatan sementara agar kita tidak bersinggungan. Ganti.` },
    { num: '11', label: 'Belok ke Kanan', text: `${n}, sesuai aturan SOLAS mohon kita sama-sama geser sedikit ke kanan. Ganti.` },
    { num: '12', label: 'Konfirmasi IMO', text: `${n}, mohon konfirmasi ulang nomor IMO dan call sign Anda. Ganti.` },
    { num: '13', label: 'Tanya Pelabuhan Tujuan', text: `${n}, pelabuhan mana yang sedang Anda tuju saat ini? Ganti.` },
    { num: '14', label: 'Tes Suara HT', text: `${n}, di sini ${p} IMO ${playerImo}, uji suara radio. Jelas? Ganti.` },
    { num: '15', label: 'Mesin Bermasalah', text: `${n}, mohon waspada, mesin kami sedang mengalami penurunan tenaga. Ganti.` },
    { num: '16', label: 'Peringatan Ombak Tinggi', text: `${n}, hati-hati gelombang tinggi sedang menuju ke arah Anda. Ganti.` },
    { num: '17', label: 'Peringatan Tabrakan', text: `${n}, jarak kita semakin dekat di radar! Harap segera menghindar. Ganti.` },
    { num: '18', label: 'Minta Bantuan', text: `${n}, bila memungkinkan mohon tetap pantau kami di kanal enam belas. Ganti.` },
    { num: '19', label: 'Siaga Mayday', text: `${n}, bila terdengar Mayday harap segera menuju koordinat korban. Ganti.` },
    { num: '20', label: 'Status Aman', text: `${n}, pelayaran kami aman dan terkendali. Ganti.` },
    { num: '21', label: 'Beri Jalan', text: `${n}, terima kasih sudah memberi ruang di jalur pelayaran. Ganti.` },
    { num: '22', label: 'Posisi Dermaga', text: `${n}, apakah Anda baru saja berangkat dari Tanjung Priok? Ganti.` },
    { num: '23', label: 'Lampu Navigasi', text: `${n}, lampu lambung Anda terlihat jelas dari anjungan kami. Ganti.` },
    { num: '24', label: 'Ganti Saluran', text: `${n}, mari kembali siaga bersama di kanal enam belas. Ganti.` },
    { num: '25', label: 'Tanya Kedalaman', text: `${n}, apakah jalur depan cukup dalam untuk kapal muatan berat? Ganti.` },
    { num: '26', label: 'Sinyal Jelas', text: `${n}, penerimaan suara Anda sangat jelas dan tidak putus. Ganti.` },
    { num: '27', label: 'Salam Pelaut', text: `Salam hangat pelaut Nusantara untuk kru ${n}. Ganti.` },
    { num: '28', label: 'Selamat Berlayar', text: `Selamat sampai tujuan ${n}, jaga keselamatan bersama. Ganti.` },
    { num: '29', label: 'Terima Kasih', text: `Terima kasih atas informasinya, ${n}. Ganti.` },
    { num: '30', label: 'Selesai', text: `Terima kasih ${n}, ${p} selesai.` },
  ];
}

function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function normalize(text: string): string {
  return text.toLowerCase().trim();
}

function detectIntent(text: string): string {
  const s = normalize(text);
  if (s.includes('bocor') || s.includes('leak') || s.includes('miring') || s.includes('tenggelam') || s.includes('mayday')) return 'damage_help';
  if (s.includes('mesin') && (s.includes('mati') || s.includes('rusak') || s.includes('masalah') || s.includes('penurunan'))) return 'engine_help';
  if (s.includes('depan') || s.includes('ahead')) return 'escort_ahead';
  if (s.includes('kanan') || s.includes('starboard')) return 'escort_starboard';
  if (s.includes('kiri') || s.includes('port')) return 'escort_port';
  if (s.includes('kawal') || s.includes('tolong') || s.includes('bantu') || s.includes('dekat') || s.includes('evakuasi')) return 'assist';
  if (s.includes('jaga jarak') || s.includes('jauh') || s.includes('clear')) return 'keep_clear';
  if (s.includes('patroli') || s.includes('bebas') || s.includes('kembali')) return 'patrol';
  if (s.includes('status') || s.includes('posisi') || s.includes('laporan')) return 'status';
  if (s.includes('selesai') || s.includes('terima kasih') || s.includes('out')) return 'signoff';
  return 'general';
}

function buildMilitaryReply(vessel: RadioVesselEntry, userMsg: string): {
  reply: string;
  decision: RadioMessage['decision'];
  nextOrder?: AiOrder;
  enableCloseEscort?: boolean;
} {
  const state = useGameStore.getState();
  const tel = state.telemetry;
  const intent = detectIntent(userMsg);
  const currentOrder = vessel.id === 'kri-golok' ? state.kriGolokOrder : state.aiOrder;
  const currentSide = resolveAssistSide(userMsg, currentOrder);
  const sideLabel = describeAssistSideId(currentSide);
  const fleetShip = vessel.id === 'ai-uss' ? null : state.aiFleet.find((f) => f.id === vessel.id);
  const hdg = formatHeadingDigitsId(fleetShip ? fleetShip.headingDeg : state.aiShip.headingDeg);
  const spd = (fleetShip ? fleetShip.speedKnots : state.aiShip.speedKnots).toFixed(1);
  const km = ((fleetShip ? fleetShip.distanceMeters : state.aiShip.distanceMeters) / 1000).toFixed(2);

  if (intent === 'damage_help' || intent === 'engine_help' || intent === 'assist') {
    return {
      reply: `Diterima dengan jelas! ${vessel.name} segera merapat mengawal di ${sideLabel} dengan kecepatan aman. Tetap tenang. Ganti.`,
      decision: 'accepted',
      nextOrder: currentSide,
      enableCloseEscort: true,
    };
  }
  if (intent === 'escort_port' || intent === 'escort_starboard' || intent === 'escort_ahead') {
    return {
      reply: `Siap dilaksanakan! ${vessel.name} mengubah haluan untuk mengawal di ${describeAssistSideId(intent)}. Ganti.`,
      decision: 'accepted',
      nextOrder: intent,
      enableCloseEscort: true,
    };
  }
  if (intent === 'keep_clear') {
    return {
      reply: `Diterima. ${vessel.name} menjaga jarak aman dari alur Anda. Ganti.`,
      decision: 'accepted',
      nextOrder: 'keep_clear',
      enableCloseEscort: false,
    };
  }
  if (intent === 'patrol') {
    return {
      reply: `Diterima. ${vessel.name} kembali melaksanakan patroli bebas. Ganti.`,
      decision: 'accepted',
      nextOrder: 'patrol',
      enableCloseEscort: false,
    };
  }
  if (intent === 'status') {
    return {
      reply: `Laporan ${vessel.name} IMO ${vessel.imoNumber}. Haluan ${hdg} derajat, kecepatan ${spd} knot, jarak ${km} kilometer. Ombak ${state.seaStateLabel.toLowerCase()}. Ganti.`,
      decision: 'info',
    };
  }
  if (intent === 'signoff') {
    return {
      reply: `Diterima. ${vessel.name} tetap siaga di kanal enam belas. Selamat bertugas, selesai.`,
      decision: 'info',
    };
  }
  return {
    reply: `${vessel.name} menerima jelas. Ombak saat ini ${state.seaStateLabel.toLowerCase()}, angin ${tel.windSpeedMs.toFixed(1)} meter per detik. Ganti.`,
    decision: 'info',
  };
}

function buildPortOrShipReply(
  vessel: RadioVesselEntry,
  userMsg: string
): { reply: string; decision: RadioMessage['decision'] } {
  const state = useGameStore.getState();
  const tel = state.telemetry;
  const s = normalize(userMsg);

  if (vessel.isPort && vessel.portId) {
    const port = findPortById(vessel.portId);
    if (!port) return { reply: `${vessel.name} menerima pesan Anda. Ganti.`, decision: 'info' };
    if (s.includes('batal')) {
      state.setDockingPortId(null);
      return { reply: `Baik, izin sandar Dermaga nomor ${port.berthNumber} dibatalkan sementara. Ganti.`, decision: 'info' };
    }
    if (s.includes('sandar') || s.includes('izin') || s.includes('dermaga') || s.includes('merapat')) {
      const berth = getPortBerthTarget(port);
      const etaSec = estimateTravelSeconds(tel.posX, tel.posZ, berth.x, berth.z);
      const distKm = ((Math.hypot(berth.x - tel.posX, berth.z - tel.posZ) * 4) / 1000).toFixed(1);
      state.setDockingPortId(port.id);
      return {
        reply: `Izin sandar diberikan! Silakan kemudikan kapal secara manual mengikuti garis rute menuju ${port.name} Dermaga nomor ${port.berthNumber}. Jarak ${distKm} kilometer, estimasi ${formatEtaLabel(etaSec)}. Ganti.`,
        decision: 'accepted',
      };
    }
    if (s.includes('cuaca') || s.includes('ombak') || s.includes('angin') || s.includes('arus')) {
      return {
        reply: `Laporan ${port.name}: ombak ${state.seaStateLabel.toLowerCase()}, angin ${tel.windSpeedMs.toFixed(1)} meter per detik, arus ${tel.currentSpeedKt.toFixed(1)} knot. Ganti.`,
        decision: 'info',
      };
    }
    if (s.includes('selesai') || s.includes('terima kasih')) {
      return { reply: `Terima kasih kembali. ${port.name}, selesai.`, decision: 'info' };
    }
    return {
      reply: `Di sini ${port.name} Dermaga nomor ${port.berthNumber}. Pilih saran nomor satu untuk meminta izin sandar. Ganti.`,
      decision: 'info',
    };
  }

  const fleetShip = state.aiFleet.find((f) => f.id === vessel.id);
  const distKm = fleetShip ? (fleetShip.distanceMeters / 1000).toFixed(2) : '0.80';
  const hdgText = fleetShip ? formatHeadingDigitsId(fleetShip.headingDeg) : 'nol nol nol';
  const spdText = fleetShip ? fleetShip.speedKnots.toFixed(1) : '8.0';
  if (s.includes('ombak') || s.includes('arus') || s.includes('cuaca') || s.includes('angin')) {
    return { reply: `Di sini ${vessel.name}. Ombak ${state.seaStateLabel.toLowerCase()}, arus ${tel.currentSpeedKt.toFixed(1)} knot. Tetap waspada. Ganti.`, decision: 'info' };
  }
  if (s.includes('papasan') || s.includes('solas') || s.includes('jarak') || s.includes('belakang') || s.includes('salip')) {
    return { reply: `${vessel.name} menerima jelas! Kami menjaga alur sesuai aturan SOLAS. Ganti.`, decision: 'accepted' };
  }
  if (s.includes('selesai') || s.includes('terima kasih')) {
    return { reply: `Terima kasih kembali. ${vessel.name}, selesai.`, decision: 'info' };
  }
  return {
    reply: `Di sini ${vessel.name} IMO ${vessel.imoNumber}. Jarak ${distKm} kilometer, haluan ${hdgText} derajat, kecepatan ${spdText} knot. Ganti.`,
    decision: 'info',
  };
}

export function RadioHtModal({ open, onClose }: RadioHtModalProps) {
  const aiOrder = useGameStore((s) => s.aiOrder);
  const kriGolokOrder = useGameStore((s) => s.kriGolokOrder);
  const setAiOrder = useGameStore((s) => s.setAiOrder);
  const setKriGolokOrder = useGameStore((s) => s.setKriGolokOrder);
  const setAiCloseEscort = useGameStore((s) => s.setAiCloseEscort);
  const incomingCall = useGameStore((s) => s.incomingCall);
  const setIncomingCall = useGameStore((s) => s.setIncomingCall);
  const maydayAlert = useGameStore((s) => s.maydayAlert);
  const radioChatter = useGameStore((s) => s.radioChatter);
  const selectedShipId = useGameStore((s) => s.selectedPlayerShipId);
  const activeVesselId = useGameStore((s) => s.activeRadioVesselId);
  const setActiveVesselId = useGameStore((s) => s.setActiveRadioVesselId);
  const radioSessions = useGameStore((s) => s.radioSessions);
  const updateRadioSession = useGameStore((s) => s.updateRadioSession);
  const appendRadioMessage = useGameStore((s) => s.appendRadioMessage);
  const clearRadioSession = useGameStore((s) => s.clearRadioSession);

  const playerSpec = useMemo(() => getPlayerShipSpec(selectedShipId), [selectedShipId]);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [saranOpen, setSaranOpen] = useState(false);
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [turnState, setTurnState] = useState<TurnState>('idle');
  const [dialError, setDialError] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');
  const [minimized, setMinimized] = useState(false);
  const [scale, setScale] = useState(1);

  const scrollRef = useRef<HTMLDivElement>(null);
  const saranRef = useRef<HTMLDivElement>(null);
  const signalRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  const runIdRef = useRef(0);
  const msgSeqRef = useRef(1);
  const handledIncomingRef = useRef<number | null>(null);
  const handledMaydayRef = useRef<number | null>(null);

  const activeVessel = useMemo(() => findVesselById(activeVesselId) ?? null, [activeVesselId]);
  const activeSession = activeVessel ? radioSessions[activeVessel.id] : undefined;
  const messages = activeSession?.messages ?? [];
  const connected = Boolean(activeSession?.connected);
  const channel = activeSession?.channel ?? 'CH 16';
  const busy = turnState !== 'idle';

  const filteredVessels = useMemo(() => filterVesselsByQuery(searchQuery), [searchQuery]);
  const quickSuggestions = useMemo(
    () => (activeVessel ? buildQuickSuggestions(activeVessel, playerSpec.name, playerSpec.imoNumber) : []),
    [activeVessel, playerSpec.name, playerSpec.imoNumber]
  );

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open, activeVesselId]);

  useEffect(() => {
    if (!saranOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (saranRef.current && !saranRef.current.contains(ev.target as Node)) setSaranOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [saranOpen]);

  useEffect(() => {
    if (!open) {
      setSaranOpen(false);
      setMinimized(false);
    }
  }, [open]);

  const stopAll = () => {
    runIdRef.current += 1;
    signalRef.current.cancelled = true;
    signalRef.current = { cancelled: false };
    stopRadioSpeech();
    setTurnState('idle');
  };

  useEffect(() => () => stopAll(), []);

  const speakAndTypeLine = async (
    vessel: RadioVesselEntry,
    sender: 'player' | 'ai',
    fullText: string,
    decision?: RadioMessage['decision'],
    roleOverride?: 'port' | 'mayday',
    sigOverride?: { cancelled: boolean }
  ) => {
    const sig = sigOverride ?? signalRef.current;
    if (sig.cancelled) return;
    const msgId = Date.now() + msgSeqRef.current++;
    const label =
      sender === 'player'
        ? `${playerSpec.name} (IMO ${playerSpec.imoNumber})`
        : `${vessel.name} (${vessel.isPort ? vessel.imoNumber : `IMO ${vessel.imoNumber}`})`;

    appendRadioMessage(vessel.id, {
      id: msgId,
      sender,
      senderLabel: label,
      text: fullText.slice(0, 12) + (fullText.length > 12 ? '...' : ''),
      time: nowTime(),
      decision,
    });

    const outcome = await speakRadioLineWithStatus({
      displayText: fullText,
      role: roleOverride ?? (vessel.isPort && sender === 'ai' ? 'port' : sender),
      enabled: voiceEnabled,
      volume: 1.0,
      voiceStyle: sender === 'ai' ? vessel.voiceStyle : { voice: 'id-ID-ArdiNeural', pitch: '+1Hz', rate: '-1%' },
      rate: sender === 'ai' ? vessel.voiceProfile.rate : 0.95,
      signal: sig,
      onStatus: (st, detail) => {
        if (sig.cancelled) return;
        if (st === 'loading') setVoiceNotice(detail || 'Menyiapkan suara...');
        else if (st === 'error') setVoiceNotice(detail || 'Suara gagal — teks aktif');
        else if (st === 'playing' || st === 'idle') setVoiceNotice('');
      },
      onTextProgress: (visible) => {
        if (sig.cancelled) return;
        useGameStore.setState((state) => {
          const sess = state.radioSessions[vessel.id];
          if (!sess) return state;
          return {
            radioSessions: {
              ...state.radioSessions,
              [vessel.id]: {
                ...sess,
                messages: sess.messages.map((m) => (m.id === msgId ? { ...m, text: visible } : m)),
              },
            },
          };
        });
      },
    });

    if (!sig.cancelled) {
      useGameStore.setState((state) => {
        const sess = state.radioSessions[vessel.id];
        if (!sess) return state;
        return {
          radioSessions: {
            ...state.radioSessions,
            [vessel.id]: {
              ...sess,
              messages: sess.messages.map((m) => (m.id === msgId ? { ...m, text: fullText } : m)),
            },
          },
        };
      });
      if (!outcome.ok && outcome.reason === 'autoplay') {
        setVoiceNotice('Sentuh tombol 🔊 untuk izinkan suara');
      }
    }
  };

  // Alarm Mayday DSC & suara neural otomatis saat ada kapal tenggelam
  useEffect(() => {
    if (!maydayAlert?.active || handledMaydayRef.current === maydayAlert.id) return;
    handledMaydayRef.current = maydayAlert.id;
    playRadioClick('mayday');
    if (voiceEnabled) {
      void speakRadioLineWithStatus({
        displayText: maydayAlert.speechText,
        role: 'mayday',
        enabled: true,
        volume: 1.0,
        voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '+2Hz', rate: '+4%' },
      });
    }
  }, [maydayAlert, voiceEnabled]);

  useEffect(() => {
    if (!open || !incomingCall || busy) return;
    if (handledIncomingRef.current === incomingCall.id) return;
    handledIncomingRef.current = incomingCall.id;
    const target = findVesselById(incomingCall.vesselId) ?? RADIO_VESSELS[0];
    setMinimized(false);
    setActiveVesselId(target.id);
    updateRadioSession(target.id, { channel: target.workingChannel, connected: true });
    const myRun = ++runIdRef.current;
    const sig = { cancelled: false };
    signalRef.current = sig;
    setTurnState('ai_speaking');
    void (async () => {
      try {
        await speakAndTypeLine(
          target,
          'ai',
          incomingCall.text,
          'warning',
          incomingCall.reason === 'mayday' ? 'mayday' : undefined,
          sig
        );
      } finally {
        if (myRun === runIdRef.current) setTurnState('idle');
      }
    })();
  }, [open, incomingCall, busy]);

  const openVesselChannel = async (vessel: RadioVesselEntry) => {
    unlockRadioAudio();
    stopAll();
    const myRun = runIdRef.current;
    const sig = signalRef.current;
    setDialError('');
    setVoiceNotice('');
    setSaranOpen(false);
    setMinimized(false);
    setActiveVesselId(vessel.id);

    const existing = useGameStore.getState().radioSessions[vessel.id];
    // Langsung pindahkan saluran seketika (tidak menunggu TTS lambat!)
    updateRadioSession(vessel.id, { channel: vessel.workingChannel, connected: true });
    if (existing?.connected && existing.messages.length > 0) return;

    appendRadioMessage(vessel.id, {
      id: Date.now() + msgSeqRef.current++,
      sender: 'system',
      text: `Terhubung ke ${vessel.name} · ${vessel.workingChannel} (${vessel.frequencyMhz} MHz)`,
      time: nowTime(),
    });

    try {
      setTurnState('player_speaking');
      const idWord = vessel.isPort ? `Dermaga nomor ${vessel.berthNumber}` : `IMO ${vessel.imoNumber}`;
      await speakAndTypeLine(
        vessel,
        'player',
        `${vessel.name} ${idWord}, di sini ${playerSpec.name} di kanal satu enam. Ganti.`,
        undefined,
        undefined,
        sig
      );
      if (sig.cancelled || myRun !== runIdRef.current) return;

      setTurnState('waiting_reply');
      await new Promise((r) => setTimeout(r, 220));
      if (sig.cancelled || myRun !== runIdRef.current) return;

      const chNum = vessel.workingChannel.replace('CH ', '');
      setTurnState('ai_speaking');
      await speakAndTypeLine(
        vessel,
        'ai',
        `${playerSpec.name}, di sini ${vessel.name}. Siap di kanal ${chNum} frekuensi ${vessel.frequencyMhz} megahertz. Ganti.`,
        'accepted',
        undefined,
        sig
      );
    } finally {
      if (myRun === runIdRef.current) setTurnState('idle');
    }
  };

  const handleDialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    const match = findVesselByHtNumber(q) ?? filterVesselsByQuery(q)[0];
    if (match) {
      setSearchQuery('');
      void openVesselChannel(match);
    } else {
      setDialError(`"${q}" tidak ditemukan.`);
    }
  };

  const handleSend = async (rawText: string) => {
    unlockRadioAudio();
    const text = rawText.trim();
    if (!text || !activeVessel || !canStartSpeaking(turnState, 'player')) return;
    const myRun = ++runIdRef.current;
    const sig = { cancelled: false };
    signalRef.current = sig;
    setSaranOpen(false);
    setInput('');
    setVoiceNotice('');

    try {
      setTurnState('player_speaking');
      await speakAndTypeLine(activeVessel, 'player', text, undefined, undefined, sig);
      if (sig.cancelled || myRun !== runIdRef.current) return;

      setTurnState('waiting_reply');
      await new Promise((r) => setTimeout(r, 220));
      if (sig.cancelled || myRun !== runIdRef.current) return;

      setTurnState('ai_speaking');
      if (activeVessel.isMilitary) {
        const res = buildMilitaryReply(activeVessel, text);
        if (res.nextOrder) {
          if (activeVessel.id === 'kri-golok') setKriGolokOrder(res.nextOrder);
          else setAiOrder(res.nextOrder);
        }
        if (typeof res.enableCloseEscort === 'boolean' && activeVessel.id === 'ai-uss') {
          setAiCloseEscort(res.enableCloseEscort);
        }
        if (incomingCall?.vesselId === activeVessel.id) setIncomingCall(null);
        await speakAndTypeLine(activeVessel, 'ai', res.reply, res.decision, undefined, sig);
      } else {
        const res = buildPortOrShipReply(activeVessel, text);
        await speakAndTypeLine(activeVessel, 'ai', res.reply, res.decision, undefined, sig);
      }
    } finally {
      if (myRun === runIdRef.current) setTurnState('idle');
    }
  };

  if (!open) return null;

  const statusBadge = voiceNotice
    ? voiceNotice
    : activeVessel
      ? activeVessel.id === 'ai-uss'
        ? ORDER_LABELS[aiOrder]
        : activeVessel.id === 'kri-golok'
          ? ORDER_LABELS[kriGolokOrder]
          : activeVessel.isPort
            ? `Dermaga #${activeVessel.berthNumber}`
            : activeVessel.roleLabel
      : `CH 16 · IMO ${playerSpec.imoNumber}`;

  if (minimized) {
    return (
      <div className="ht-minimized-pill" role="region" aria-label="Radio HT diminimalkan">
        <span className={`ht-led ${maydayAlert?.active ? 'is-sos' : busy ? 'is-tx' : connected ? 'is-rx' : ''}`} />
        <button
          type="button"
          className="ht-min-restore"
          onClick={() => {
            unlockRadioAudio();
            setMinimized(false);
          }}
        >
          <strong>{activeVessel ? `${activeVessel.name} · ${channel}` : 'Radio HT · CH 16'}</strong>
          <span>{busy ? 'Sedang bicara...' : 'Ketuk buka'}</span>
        </button>
        <button
          type="button"
          className="ht-icon-btn"
          onClick={() => {
            stopAll();
            setMinimized(false);
            onClose();
          }}
          aria-label="Tutup Radio HT"
        >
          ×
        </button>
      </div>
    );
  }

  return (
    <div
      className="ht-panel"
      style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}
      role="dialog"
      aria-label="Radio HT Maritim"
    >
      {/* Header Elegan & Ringkas */}
      <div className="ht-head">
        <span className={`ht-led ${maydayAlert?.active ? 'is-sos' : busy ? 'is-tx' : connected ? 'is-rx' : ''}`} />
        <div className="ht-head-text">
          <strong>{activeVessel ? `${activeVessel.name} · ${channel}` : 'Radio HT Maritim'}</strong>
          <span className={voiceNotice ? 'is-notice' : ''}>{statusBadge}</span>
        </div>
        <div className="ht-head-actions">
          <button
            type="button"
            className={`ht-icon-btn ${voiceEnabled ? 'is-on' : ''}`}
            onClick={() => {
              unlockRadioAudio();
              setVoiceNotice('');
              const next = !voiceEnabled;
              setVoiceEnabled(next);
              if (!next) stopRadioSpeech();
              else playRadioClick('start');
            }}
            title={voiceEnabled ? 'Suara Aktif (klik matikan)' : 'Suara Mati (klik nyalakan)'}
            aria-label={voiceEnabled ? 'Matikan suara HT' : 'Nyalakan suara HT'}
          >
            {voiceEnabled ? '🔊' : '🔇'}
          </button>
          <button
            type="button"
            className="ht-icon-btn"
            onClick={() => setMinimized(true)}
            title="Minimalkan Radio HT"
            aria-label="Minimalkan Radio HT"
          >
            _
          </button>
          <button type="button" className="ht-icon-btn" onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.1).toFixed(2))))} aria-label="Perkecil HT">−</button>
          <button type="button" className="ht-icon-btn" onClick={() => setScale((s) => Math.min(1.15, Number((s + 0.1).toFixed(2))))} aria-label="Perbesar HT">+</button>
          <button
            type="button"
            className="ht-icon-btn is-close"
            onClick={() => {
              stopAll();
              onClose();
            }}
            title="Tutup Radio HT"
            aria-label="Tutup Radio HT"
          >
            ×
          </button>
        </div>
      </div>

      {/* Peringatan Darurat Mayday */}
      {maydayAlert?.active && (
        <div className="ht-mayday" role="alert">
          <strong>SOS MAYDAY · {maydayAlert.vesselName} (IMO {maydayAlert.imoNumber})</strong>
          <span>{maydayAlert.latLabel}, {maydayAlert.lonLabel} · {maydayAlert.nearestPortKm} km dari {maydayAlert.nearestPortName}</span>
        </div>
      )}

      {!activeVessel ? (
        <div className="ht-dir">
          <form className="ht-search" onSubmit={handleDialSubmit}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDialError('');
              }}
              placeholder="Cari nama, IMO, atau #01–#05..."
            />
            <button type="submit">Panggil</button>
          </form>
          {dialError && <div className="ht-error">{dialError}</div>}

          <div className="ht-list">
            {filteredVessels.map((v) => {
              const hasLog = Boolean(radioSessions[v.id]?.connected);
              return (
                <button key={v.id} type="button" className={`ht-card ${v.isMilitary ? 'is-mil' : v.isPort ? 'is-port' : ''}`} onClick={() => void openVesselChannel(v)}>
                  <div className="ht-card-info">
                    <strong>{v.isPort ? `⚓ ${v.name}` : v.isMilitary ? `★ ${v.name}` : `🚢 ${v.name}`}</strong>
                    <span>{v.isPort ? `Dermaga #${v.berthNumber}` : `IMO ${v.imoNumber}`} · {v.workingChannel}</span>
                  </div>
                  <span className="ht-pill">{hasLog ? 'Lanjut' : 'Hubungi'}</span>
                </button>
              );
            })}
          </div>

          {radioChatter.length > 0 && (
            <div className="ht-chatter">
              <div className="ht-chatter-title">Lalu Lintas Antar Kapal (CH 16)</div>
              {radioChatter.slice(-3).reverse().map((c) => (
                <div key={c.id} className={`ht-chatter-row ${c.kind === 'mayday' ? 'is-sos' : ''}`}>
                  <strong>{c.fromName} → {c.toName}</strong>
                  <span>{c.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="ht-chat">
          <div className="ht-toolbar">
            <div className="ht-toolbar-left">
              <button type="button" className="ht-btn-sm" onClick={() => { stopAll(); setSaranOpen(false); setVoiceNotice(''); setActiveVesselId(null); }}>← Daftar</button>
              <button type="button" className="ht-btn-sm is-danger" onClick={() => { stopAll(); clearRadioSession(activeVessel.id); setVoiceNotice(''); setActiveVesselId(null); }}>Tutup</button>
            </div>
            <select
              className="ht-ch-select"
              aria-label="Ganti saluran kapal atau pelabuhan"
              value={activeVessel.id}
              onChange={(e) => {
                const next = findVesselById(e.target.value);
                if (next) void openVesselChannel(next);
              }}
            >
              {RADIO_VESSELS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.workingChannel} · {v.name}
                </option>
              ))}
            </select>
            <div className="ht-saran-wrap" ref={saranRef}>
              <button
                type="button"
                className={`ht-btn-sm is-accent ${saranOpen ? 'is-open' : ''}`}
                onClick={() => setSaranOpen((prev) => !prev)}
                >
                Saran (30) {saranOpen ? '▴' : '▾'}
              </button>
              {saranOpen && (
                <div className="ht-saran-menu" role="listbox">
                  {quickSuggestions.map((cmd) => (
                    <button
                      key={cmd.num}
                      type="button"
                      className="ht-saran-item"
                      onClick={() => void handleSend(cmd.text)}
                      disabled={busy}
                    >
                      <span className="ht-saran-num">{cmd.num}</span>
                      <span>{cmd.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="ht-messages" ref={scrollRef}>
            {messages.map((m) => (
              <div key={m.id} className={`ht-msg is-${m.sender} ${m.decision === 'warning' ? 'is-warn' : ''}`}>
                {m.sender !== 'system' && (
                  <div className="ht-msg-meta">
                    <span>{m.senderLabel}</span>
                    <span>{m.time}</span>
                  </div>
                )}
                <p>{m.text || '...'}</p>
                {m.decision === 'accepted' && <span className="ht-tag is-ok">✓ Diterima</span>}
                {m.decision === 'warning' && <span className="ht-tag is-warn">⚠ SOLAS</span>}
              </div>
            ))}
          </div>

          <form
            className="ht-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(input);
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy}
              placeholder={
                turnState === 'player_speaking'
                  ? 'Mengirim suara...'
                  : turnState === 'ai_speaking'
                    ? `${activeVessel.name} menjawab...`
                    : `Pesan ke ${activeVessel.name}...`
              }
            />
            <button type="submit" disabled={busy || !input.trim()}>Kirim</button>
          </form>
        </div>
      )}
    </div>
  );
}
