import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import type { AiOrder, RadioMessage } from '../types/game';
import { describeAssistSideId, resolveAssistSide } from '../utils/radioAssist';
import {
  PLAYER_RADIO_IDENTITY,
  RADIO_VESSELS,
  filterVesselsByQuery,
  findVesselByHtNumber,
  findVesselById,
} from '../utils/radioDirectory';
import type { RadioVesselEntry } from '../utils/radioDirectory';
import { canStartSpeaking } from '../utils/radioSync';
import type { TurnState } from '../utils/radioSync';
import {
  formatHeadingDigitsId,
  getRankedBrowserVoices,
  hasBrowserIndonesianVoice,
  speakRadioLineSynced,
  stopRadioSpeech,
} from '../utils/radioVoice';

interface RadioHtModalProps {
  open: boolean;
  onClose: () => void;
}

const ORDER_LABELS: Record<AiOrder, string> = {
  patrol: 'Patroli Bebas',
  escort_port: 'Kawal Sisi Kiri',
  escort_starboard: 'Kawal Sisi Kanan',
  escort_ahead: 'Di Depan Haluan',
  keep_clear: 'Jaga Jarak Aman',
};

const AI_USS_QUICK_COMMANDS: { label: string; text: string }[] = [
  { label: 'Papasan Kiri-Kiri', text: 'AI-USS, di sini Container Voyage. Bagaimana rencana haluan Anda? Meminta papasan lambung kiri ketemu lambung kiri. Ganti.' },
  { label: 'Kawal Kiri', text: 'AI-USS, mohon bergeser dan kawal dari sisi kiri lambung kami. Ganti.' },
  { label: 'Kawal Kanan', text: 'AI-USS, mohon bergeser ke sisi kanan lambung kami. Ganti.' },
  { label: 'Depan Haluan', text: 'AI-USS, tolong ambil posisi di depan haluan kami. Ganti.' },
  { label: 'Jaga Jarak', text: 'AI-USS, mohon menjauh dan jaga jarak aman. Ganti.' },
  { label: 'Cek Status', text: 'AI-USS, laporkan posisi, haluan depan, dan kecepatan saat ini. Ganti.' },
  { label: 'Patroli Bebas', text: 'AI-USS, silakan kembali patroli bebas. Ganti.' },
  { label: 'Kebocoran Lambung', text: 'AI-USS, kami mendeteksi kebocoran lambung, mohon segera merapat memakai thruster untuk membantu kami. Ganti.' },
  { label: 'Mesin Bermasalah', text: 'AI-USS, ada gangguan pada mesin utama kami, mohon pantau posisi kami. Ganti.' },
  { label: 'Semua Aman', text: 'AI-USS, semua aman di kapal kami, kondisi lambung dan mesin stabil. Ganti.' },
  { label: 'Selesai', text: 'AI-USS, dimengerti, terima kasih atas kerja samanya. Container Voyage, selesai.' },
];

const DEFAULT_CONTAINER_QUICK_COMMANDS = (name: string): { label: string; text: string }[] => [
  { label: 'Cek Rute', text: `${name}, di sini Container Voyage. Mohon info rute dan kecepatan Anda saat ini. Ganti.` },
  { label: 'Info Ombak & Arus', text: `${name}, bagaimana kondisi ombak dan arus laut di jalur Anda? Ganti.` },
  { label: 'Koordinasi Papasan', text: `${name}, mohon konfirmasi jarak aman saat kita berpapasan nanti. Ganti.` },
  { label: 'Salam Pelayaran', text: `${name}, semoga pelayaran lancar di sektor ini. Ganti.` },
  { label: 'Selesai', text: `${name}, dimengerti, terima kasih. Container Voyage, selesai.` },
];

const OTHER_VESSEL_QUICK_COMMANDS: Record<string, { label: string; text: string }[]> = {
  'mv-nusantara': DEFAULT_CONTAINER_QUICK_COMMANDS('MV Nusantara'),
  'mv-samudera': DEFAULT_CONTAINER_QUICK_COMMANDS('MV Samudera'),
  'mv-garuda': DEFAULT_CONTAINER_QUICK_COMMANDS('MV Garuda'),
  'mv-sriwijaya': DEFAULT_CONTAINER_QUICK_COMMANDS('MV Sriwijaya'),
  'mv-kartika': DEFAULT_CONTAINER_QUICK_COMMANDS('MV Kartika'),
  'km-baruna': [
    { label: 'Siaga Bantuan', text: 'KM Baruna, mohon konfirmasi kesiagaan kapal tunda dan tim SAR Anda. Ganti.' },
    { label: 'Cek Posisi', text: 'KM Baruna, laporkan status jangkauan saat ini. Ganti.' },
    { label: 'Selesai', text: 'KM Baruna, terima kasih atas kesiagaannya. Container Voyage, selesai.' },
  ],
  'vts-pelabuhan': [
    { label: 'Info Cuaca', text: 'VTS Pelabuhan, mohon laporan cuaca, angin, dan arus laut terbaru. Ganti.' },
    { label: 'Cek Kanal', text: 'VTS Pelabuhan, Container Voyage melakukan cek radio di kanal satu empat. Ganti.' },
    { label: 'Izin Melintas', text: 'VTS Pelabuhan, mohon arahan jalur pelayaran aman di sektor ini. Ganti.' },
    { label: 'Selesai', text: 'VTS Pelabuhan, dimengerti dan terima kasih. Container Voyage, selesai.' },
  ],
};

function nowTime(): string {
  return new Date().toTimeString().slice(0, 5);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function classifyAiUssIntent(
  msg: string
): AiOrder | 'status' | 'passing' | 'close' | 'ok' | 'leak' | 'engine' | 'sorry_ack' | 'chat' {
  const s = msg.toLowerCase();
  if (s.includes('bocor') || s.includes('kebocoran') || s.includes('darurat') || s.includes('tolong')) return 'leak';
  if (s.includes('mesin') && (s.includes('masalah') || s.includes('ganggu') || s.includes('rusak'))) return 'engine';
  if (s.includes('maaf') || s.includes('salah')) return 'sorry_ack';
  if (s.includes('aman') || s.includes('baik') || s.includes('stabil')) return 'ok';
  if (s.includes('selesai') || s.includes('terima kasih') || s.includes('out')) return 'close';
  if (s.includes('papasan') || s.includes('rencana haluan')) return 'passing';
  if (s.includes('status') || s.includes('posisi') || s.includes('lapor') || s.includes('kecepatan') || s.includes('dimana')) {
    return 'status';
  }
  if (s.includes('kiri') || s.includes('port')) return 'escort_port';
  if (s.includes('kanan') || s.includes('starboard')) return 'escort_starboard';
  if (s.includes('depan') || s.includes('haluan')) return 'escort_ahead';
  if (s.includes('jauh') || s.includes('jarak') || s.includes('minggir') || s.includes('hindar')) return 'keep_clear';
  if (s.includes('patroli') || s.includes('bebas') || s.includes('normal')) return 'patrol';
  return 'chat';
}

function buildAiUssResponse(
  intent: ReturnType<typeof classifyAiUssIntent>,
  rawPlayerText: string
): {
  text: string;
  decision: 'accepted' | 'rejected' | 'info' | 'warning';
  nextOrder?: AiOrder;
  enableCloseEscort?: boolean;
  clearCollisionAlert?: boolean;
} {
  const state = useGameStore.getState();
  const ai = state.aiShip;
  const distKm = (ai.distanceMeters / 1000).toFixed(2);
  const dmg = Math.round(ai.hullDamagePct);
  const hdgDigits = formatHeadingDigitsId(ai.headingDeg);
  const brgDigits = formatHeadingDigitsId(ai.bearingDeg);

  if (intent === 'leak') {
    const assistSide = resolveAssistSide(rawPlayerText, state.aiOrder);
    const sideText = describeAssistSideId(assistSide);
    return {
      decision: 'accepted',
      nextOrder: assistSide,
      enableCloseEscort: true,
      clearCollisionAlert: true,
      text: `Diterima darurat! AI-USS segera merapat dan berjaga ${sideText} lambung Anda memakai thruster samping tanpa membunyikan klakson. Tetap tenang, aktifkan pompa bilga, kami siaga membantu Anda. Ganti.`,
    };
  }
  if (intent === 'engine') {
    const assistSide = resolveAssistSide(rawPlayerText, state.aiOrder);
    const sideText = describeAssistSideId(assistSide);
    return {
      decision: 'accepted',
      nextOrder: assistSide,
      enableCloseEscort: true,
      clearCollisionAlert: true,
      text: `Siap, dimengerti. Kami menurunkan laju dan berhenti tenang ${sideText} untuk mengawasi dan membantu perbaikan mesin Anda. Ganti.`,
    };
  }
  if (intent === 'sorry_ack') {
    return {
      decision: 'info',
      text: 'Diterima Container Voyage. Mari sama-sama menjaga jarak aman dan memantau radar agar pelayaran tetap selamat. Ganti.',
    };
  }
  if (intent === 'ok') {
    return {
      decision: 'info',
      enableCloseEscort: false,
      text: 'Syukurlah semua aman di Container Voyage. Kami tetap siaga memantau kanal nol enam jika Anda membutuhkan bantuan. Ganti.',
    };
  }
  if (intent === 'close') {
    return {
      decision: 'info',
      text: 'Container Voyage, dimengerti dan terima kasih kembali. Selamat berlayar dengan aman. AI-USS, selesai.',
    };
  }
  if (intent === 'passing') {
    return {
      decision: 'accepted',
      nextOrder: 'escort_port',
      clearCollisionAlert: true,
      text: `Container Voyage, di sini AI-USS. Haluan kami ${hdgDigits} derajat, laju ${Math.round(ai.speedKnots)} knot. Setuju papasan lambung kiri ketemu lambung kiri. Ganti.`,
    };
  }
  if (intent === 'status') {
    const thrustInfo = ai.usingThrusters ? 'Thruster samping sedang aktif.' : 'Thruster samping siaga.';
    return {
      decision: 'info',
      text: `Diterima. AI-USS berjarak ${distKm} kilometer, baringan ${brgDigits} derajat, haluan ${hdgDigits} derajat, kecepatan ${ai.speedKnots.toFixed(1)} knot, kerusakan ${dmg} persen. ${thrustInfo} Mode ${ORDER_LABELS[state.aiOrder]}. Ganti.`,
    };
  }
  if (intent === 'patrol') {
    return {
      decision: 'accepted',
      nextOrder: 'patrol',
      enableCloseEscort: false,
      text: 'Siap, dimengerti. AI-USS kembali melanjutkan patroli bebas. Ganti.',
    };
  }
  if (intent === 'chat') {
    return {
      decision: 'info',
      text: 'AI-USS mendengar jelas di kanal nol enam. Silakan sampaikan permintaan kawal kiri, kawal kanan, jaga jarak, laporan darurat, atau cek status. Ganti.',
    };
  }

  const okTexts: Record<Exclude<AiOrder, 'patrol'>, string> = {
    escort_port: 'Diterima! AI-USS mengarahkan haluan dan thruster untuk mengawal di sisi kiri lambung Anda. Ganti.',
    escort_starboard: 'Diterima! AI-USS bergeser mengawal dan berhenti siaga di sisi kanan lambung Anda. Ganti.',
    escort_ahead: 'Siap diterima! AI-USS bergerak mengambil posisi di depan haluan Anda. Ganti.',
    keep_clear: 'Dimengerti! AI-USS segera menjauh dan memperlebar jarak aman dari kapal Anda. Ganti.',
  };

  return {
    decision: 'accepted',
    nextOrder: intent,
    enableCloseEscort: intent === 'escort_port' || intent === 'escort_starboard' || intent === 'escort_ahead',
    clearCollisionAlert: intent !== 'keep_clear',
    text: okTexts[intent],
  };
}

function buildOtherVesselReply(vessel: RadioVesselEntry, userMsg: string): string {
  const s = userMsg.toLowerCase();
  const state = useGameStore.getState();
  const tel = state.telemetry;
  const fleetShip = state.aiFleet.find((f) => f.id === vessel.id);

  if (vessel.id === 'vts-pelabuhan') {
    if (s.includes('cuaca') || s.includes('angin') || s.includes('arus')) {
      return `Container Voyage, di sini VTS Pelabuhan. Kecepatan angin ${tel.windSpeedMs.toFixed(1)} meter per detik dari arah ${formatHeadingDigitsId(tel.windDirDeg)} derajat. Arus laut ${tel.currentSpeedKt.toFixed(1)} knot menuju ${formatHeadingDigitsId(tel.currentDirDeg)} derajat. Tetap waspada dan jaga jarak aman. Ganti.`;
    }
    if (s.includes('selesai') || s.includes('terima kasih')) {
      return 'Container Voyage, diterima. VTS Pelabuhan tetap siaga di kanal satu empat. Selamat berlayar. Ganti.';
    }
    return 'Container Voyage, sinyal Anda diterima jelas lima per lima di kanal satu empat. Jalur sektor Anda terpantau lancar. Ganti.';
  }
  if (vessel.id === 'km-baruna') {
    if (s.includes('selesai') || s.includes('terima kasih')) {
      return 'Dimengerti Container Voyage. KM Baruna kembali siaga di kanal satu dua. Ganti.';
    }
    return 'Container Voyage, di sini KM Baruna nomor empat dua satu dua. Mesin tunda dan tim penyelamat dalam kondisi siap siaga penuh jika dibutuhkan. Ganti.';
  }

  // Balasan dinamis untuk seluruh 5 kapal kontainer AI (Nusantara, Samudera, Garuda, Sriwijaya, Kartika)
  const hdgText = fleetShip ? formatHeadingDigitsId(fleetShip.headingDeg) : 'nol sembilan nol';
  const spdText = fleetShip ? fleetShip.speedKnots.toFixed(1) : '10.0';
  const distKm = fleetShip ? (fleetShip.distanceMeters / 1000).toFixed(2) : '1.00';

  if (s.includes('arus') || s.includes('ombak')) {
    return `Di sini ${vessel.name}. Alun ombak cukup terasa dari samping, arus sekitar ${tel.currentSpeedKt.toFixed(1)} knot. Pastikan kemudi dan thruster samping siap saat bermanuver. Ganti.`;
  }
  if (s.includes('papasan') || s.includes('jarak')) {
    return `${vessel.name} menerima jelas. Jarak kami saat ini ${distKm} kilometer, haluan ${hdgText} derajat. Kami akan menjaga ruang aman dan mengaktifkan thruster jika perlu. Ganti.`;
  }
  if (s.includes('selesai') || s.includes('terima kasih')) {
    return `Terima kasih kembali Container Voyage. Semoga pelayaran Anda lancar sampai tujuan. ${vessel.name}, selesai.`;
  }
  return `Container Voyage, di sini ${vessel.name} nomor ${vessel.htNumber.split('').join(' ')}. Posisi kami berjarak ${distKm} kilometer, haluan ${hdgText} derajat dengan kecepatan ${spdText} knot. Ganti.`;
}

export function RadioHtModal({ open, onClose }: RadioHtModalProps) {
  const aiOrder = useGameStore((s) => s.aiOrder);
  const setAiOrder = useGameStore((s) => s.setAiOrder);
  const setAiCloseEscort = useGameStore((s) => s.setAiCloseEscort);
  const incomingCall = useGameStore((s) => s.incomingCall);
  const setIncomingCall = useGameStore((s) => s.setIncomingCall);
  const activeVesselId = useGameStore((s) => s.activeRadioVesselId);
  const setActiveVesselId = useGameStore((s) => s.setActiveRadioVesselId);
  const radioSessions = useGameStore((s) => s.radioSessions);
  const updateRadioSession = useGameStore((s) => s.updateRadioSession);
  const appendRadioMessage = useGameStore((s) => s.appendRadioMessage);
  const clearRadioSession = useGameStore((s) => s.clearRadioSession);
  const preferredVoiceName = useGameStore((s) => s.radioVoiceName);
  const setPreferredVoiceName = useGameStore((s) => s.setRadioVoiceName);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [saranOpen, setSaranOpen] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [hasNativeIdVoice, setHasNativeIdVoice] = useState(true);
  const [htQuery, setHtQuery] = useState('');
  const [input, setInput] = useState('');
  const [typingText, setTypingText] = useState<string | null>(null);
  const [typingWho, setTypingWho] = useState<'player' | 'ai'>('ai');
  const [turnState, setTurnState] = useState<TurnState>('idle');

  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 900 ? 0.88 : 1
  );
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const msgIdRef = useRef(1);
  const bodyRef = useRef<HTMLDivElement>(null);
  const saranWrapRef = useRef<HTMLDivElement>(null);
  const cancelSignalRef = useRef<{ cancelled: boolean }>({ cancelled: false });

  const activeVessel = useMemo(() => findVesselById(activeVesselId), [activeVesselId]);
  const activeSession = activeVesselId ? radioSessions[activeVesselId] : undefined;
  const messages = activeSession?.messages ?? [];
  const channel = activeSession?.channel ?? (activeVessel?.workingChannel || 'CH 16');
  const busy = turnState !== 'idle';

  const filteredVessels = useMemo(() => filterVesselsByQuery(htQuery), [htQuery]);

  // Tutup dropdown Saran bila klik di luar
  useEffect(() => {
    if (!saranOpen) return;
    const onDocDown = (e: PointerEvent) => {
      if (saranWrapRef.current && !saranWrapRef.current.contains(e.target as Node)) {
        setSaranOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDocDown);
    return () => window.removeEventListener('pointerdown', onDocDown);
  }, [saranOpen]);

  useEffect(() => {
    if (!open) setSaranOpen(false);
  }, [open]);

  useEffect(() => {
    const refreshVoices = () => {
      setAvailableVoices(getRankedBrowserVoices());
      setHasNativeIdVoice(hasBrowserIndonesianVoice());
    };
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
      return () => window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, typingText, open, activeVesselId]);

  const speakTurn = async (
    vessel: RadioVesselEntry,
    sender: 'player' | 'ai',
    text: string,
    decision?: RadioMessage['decision']
  ) => {
    const signal = cancelSignalRef.current;
    if (signal.cancelled) return;

    setTurnState(sender === 'player' ? 'player_speaking' : 'ai_speaking');
    setTypingWho(sender);
    setTypingText('');

    await speakRadioLineSynced({
      displayText: text,
      role: sender,
      enabled: voiceEnabled,
      volume: 0.94,
      pitch: sender === 'ai' ? vessel.voiceProfile.pitch : 0.98,
      rate: sender === 'ai' ? vessel.voiceProfile.rate : 0.95,
      preferredVoiceName,
      signal,
      onTextProgress: (visible) => {
        if (!signal.cancelled) setTypingText(visible);
      },
    });

    if (signal.cancelled) {
      setTypingText(null);
      return;
    }

    setTypingText(null);
    appendRadioMessage(vessel.id, {
      id: msgIdRef.current++,
      sender,
      senderLabel:
        sender === 'player'
          ? `${PLAYER_RADIO_IDENTITY.name} (#${PLAYER_RADIO_IDENTITY.htNumber})`
          : `${vessel.name} (#${vessel.htNumber})`,
      text,
      time: nowTime(),
      decision,
    });
  };

  useEffect(() => {
    if (!open || !incomingCall || busy) return;
    const call = incomingCall;
    const targetVessel = findVesselById(call.vesselId) ?? RADIO_VESSELS[0];
    setIncomingCall(null);
    setActiveVesselId(targetVessel.id);
    updateRadioSession(targetVessel.id, {
      channel: call.reason === 'sudden_stop' || call.urgent ? targetVessel.workingChannel : 'CH 16',
      connected: true,
    });
    cancelSignalRef.current = { cancelled: false };

    const decision: RadioMessage['decision'] =
      call.reason === 'collision_apology' || call.reason === 'collision_angry' ? 'warning' : 'info';

    void (async () => {
      await speakTurn(targetVessel, 'ai', call.text, decision);
      if (!cancelSignalRef.current.cancelled) setTurnState('idle');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, incomingCall, busy]);

  if (!open) return null;

  const openVesselChannel = async (vessel: RadioVesselEntry) => {
    if (busy) return;
    setSaranOpen(false);
    setActiveVesselId(vessel.id);
    const existing = useGameStore.getState().radioSessions[vessel.id];
    if (existing?.connected && existing.messages.length > 0) {
      return;
    }

    cancelSignalRef.current = { cancelled: false };
    updateRadioSession(vessel.id, { channel: 'CH 16', connected: true });

    const playerName = PLAYER_RADIO_IDENTITY.name;
    await speakTurn(
      vessel,
      'player',
      `${vessel.name} nomor ${vessel.htNumber.split('').join(' ')}, di sini ${playerName} di kanal satu enam. Ganti.`
    );
    if (cancelSignalRef.current.cancelled) return;
    setTurnState('waiting_reply');
    await sleep(500);

    const chNum = vessel.workingChannel.replace('CH ', '');
    await speakTurn(
      vessel,
      'ai',
      `${playerName}, di sini ${vessel.name}. Silakan pindah ke kanal ${chNum} frekuensi ${vessel.frequencyMhz} megahertz. Ganti.`
    );
    if (cancelSignalRef.current.cancelled) return;

    updateRadioSession(vessel.id, { channel: vessel.workingChannel, connected: true });
    appendRadioMessage(vessel.id, {
      id: msgIdRef.current++,
      sender: 'system',
      text: `Terhubung ke ${vessel.name} · HT #${vessel.htNumber} · ${vessel.workingChannel} (${vessel.frequencyMhz} MHz)`,
      time: nowTime(),
    });

    await sleep(360);
    if (vessel.id === 'ai-uss') {
      const hdgDigits = formatHeadingDigitsId(useGameStore.getState().aiShip.headingDeg);
      const spdKn = Math.max(4, Math.round(useGameStore.getState().aiShip.speedKnots));
      await speakTurn(
        vessel,
        'ai',
        `Kami sudah di kanal ${chNum}. Haluan ${hdgDigits} derajat, kecepatan ${spdKn} knot. Silakan sampaikan instruksi Anda. Ganti.`,
        'info'
      );
    } else if (vessel.id === 'vts-pelabuhan') {
      await speakTurn(
        vessel,
        'ai',
        `VTS Pelabuhan mendengar di kanal ${chNum}. Ada yang bisa kami bantu terkait cuaca atau jalur? Ganti.`,
        'info'
      );
    } else {
      await speakTurn(
        vessel,
        'ai',
        `${vessel.name} siap berkomunikasi di kanal ${chNum}. Ganti.`,
        'info'
      );
    }

    if (!cancelSignalRef.current.cancelled) setTurnState('idle');
  };

  const handleDialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const match = findVesselByHtNumber(htQuery);
    if (match) {
      setHtQuery('');
      void openVesselChannel(match);
    }
  };

  const sendRadioMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !activeVessel || !canStartSpeaking(turnState, 'player')) return;
    setSaranOpen(false);
    cancelSignalRef.current = { cancelled: false };
    setInput('');

    await speakTurn(activeVessel, 'player', clean);
    if (cancelSignalRef.current.cancelled) return;

    setTurnState('waiting_reply');
    await sleep(520);
    if (cancelSignalRef.current.cancelled) return;

    if (activeVessel.id === 'ai-uss') {
      const intent = classifyAiUssIntent(clean);
      const reply = buildAiUssResponse(intent, clean);
      // Segera terapkan perintah bantuan & bersihkan peringatan tabrakan agar AI tidak minta maaf saat merapat!
      if (reply.nextOrder) setAiOrder(reply.nextOrder);
      if (typeof reply.enableCloseEscort === 'boolean') setAiCloseEscort(reply.enableCloseEscort);
      if (reply.clearCollisionAlert) {
        const curCall = useGameStore.getState().incomingCall;
        if (curCall && (curCall.reason === 'collision_apology' || curCall.reason === 'collision_angry')) {
          setIncomingCall(null);
        }
      }
      await speakTurn(activeVessel, 'ai', reply.text, reply.decision);
    } else {
      const replyText = buildOtherVesselReply(activeVessel, clean);
      await speakTurn(activeVessel, 'ai', replyText, 'info');
    }

    if (!cancelSignalRef.current.cancelled) setTurnState('idle');
  };

  const handleLeaveToDirectory = () => {
    cancelSignalRef.current.cancelled = true;
    stopRadioSpeech();
    setSaranOpen(false);
    setTypingText(null);
    setTurnState('idle');
    setActiveVesselId(null);
  };

  const handleEndAndClearChannel = () => {
    if (!activeVessel) return;
    cancelSignalRef.current.cancelled = true;
    stopRadioSpeech();
    setSaranOpen(false);
    setTypingText(null);
    setTurnState('idle');
    clearRadioSession(activeVessel.id);
    setActiveVesselId(null);
  };

  const onHeadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
  };
  const onHeadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPos({
      x: Math.round(dragRef.current.ox + (e.clientX - dragRef.current.sx)),
      y: Math.round(dragRef.current.oy + (e.clientY - dragRef.current.sy)),
    });
  };
  const onHeadPointerUp = () => {
    dragRef.current = null;
  };

  const quickCommands =
    activeVessel?.id === 'ai-uss'
      ? AI_USS_QUICK_COMMANDS
      : activeVessel
        ? OTHER_VESSEL_QUICK_COMMANDS[activeVessel.id] ?? DEFAULT_CONTAINER_QUICK_COMMANDS(activeVessel.name)
        : [];

  return (
    <div
      className="radio-drawer"
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0) scale(${scale})`,
        transformOrigin: 'top left',
      }}
      role="dialog"
      aria-label="Komunikasi Radio HT VHF"
      data-turn-state={turnState}
    >
      <div
        className="radio-head is-draggable"
        onPointerDown={onHeadPointerDown}
        onPointerMove={onHeadPointerMove}
        onPointerUp={onHeadPointerUp}
        onPointerCancel={onHeadPointerUp}
        title="Seret untuk memindahkan panel HT"
      >
        <div className="radio-title-wrap">
          <span className={`radio-led ${busy ? 'is-tx' : ''}`} aria-hidden="true" />
          <div>
            <strong>
              Radio HT · {activeVessel ? `${channel} · #${activeVessel.htNumber}` : `CH 16 · #${PLAYER_RADIO_IDENTITY.htNumber}`}
            </strong>
            <span className="radio-order-tag">
              {activeVessel
                ? `${activeVessel.name}${activeVessel.id === 'ai-uss' ? ` · ${ORDER_LABELS[aiOrder]}` : ` · ${activeVessel.roleLabel}`}`
                : 'Pilih Saluran Kapal (8 Aktif)'}
            </span>
          </div>
        </div>
        <div className="radio-head-tools">
          <button
            type="button"
            className={`radio-voice-btn ${voiceEnabled ? 'is-on' : ''}`}
            onClick={() => {
              const next = !voiceEnabled;
              setVoiceEnabled(next);
              if (!next) stopRadioSpeech();
            }}
            aria-label={voiceEnabled ? 'Matikan suara radio' : 'Nyalakan suara radio'}
            title={voiceEnabled ? 'Matikan suara (teks saja)' : 'Nyalakan suara radio'}
          >
            {voiceEnabled ? '🔊' : '🔇'}
          </button>
          <button
            type="button"
            className={`radio-scale-btn ${voicePickerOpen ? 'is-on' : ''}`}
            onClick={() => setVoicePickerOpen((v) => !v)}
            aria-label="Pilih suara laki-laki Bahasa Indonesia"
            title="Pilih suara Bahasa Indonesia"
          >
            ID
          </button>
          <button
            type="button"
            className="radio-scale-btn"
            onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.08).toFixed(2))))}
            aria-label="Perkecil panel HT"
          >
            −
          </button>
          <button
            type="button"
            className="radio-scale-btn"
            onClick={() => setScale((s) => Math.min(1.25, Number((s + 0.08).toFixed(2))))}
            aria-label="Perbesar panel HT"
          >
            +
          </button>
          <button
            type="button"
            className="calc-close"
            onClick={() => {
              cancelSignalRef.current.cancelled = true;
              stopRadioSpeech();
              onClose();
            }}
            aria-label="Tutup jendela radio HT"
            title="Tutup panel HT (riwayat saluran tetap tersimpan)"
          >
            ×
          </button>
        </div>
      </div>

      {voicePickerOpen && (
        <div className="radio-voice-bar">
          <label htmlFor="ht-voice-select">Suara:</label>
          <select
            id="ht-voice-select"
            value={preferredVoiceName ?? ''}
            onChange={(e) => setPreferredVoiceName(e.target.value || null)}
          >
            <option value="">Otomatis (Laki-laki Indonesia)</option>
            {availableVoices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
          <span className="radio-voice-hint">
            Karakter suara: Laki-laki (penyesuaian otomatis).
            {!hasNativeIdVoice && ' Gunakan Chrome/Edge Bahasa Indonesia untuk pelafalan paling alami.'}
          </span>
        </div>
      )}

      {!activeVessel ? (
        <div className="radio-directory">
          <div className="radio-dir-title">
            Nomor HT Anda: <strong>#{PLAYER_RADIO_IDENTITY.htNumber}</strong> ({PLAYER_RADIO_IDENTITY.callSign})
          </div>
          <form className="radio-dial-row" onSubmit={handleDialSubmit}>
            <input
              type="text"
              value={htQuery}
              onChange={(e) => setHtQuery(e.target.value)}
              placeholder="Cari nama / nomor HT (mis: 3108)…"
              aria-label="Cari atau panggil nomor HT kapal"
            />
            <button type="submit" disabled={!findVesselByHtNumber(htQuery)}>
              Panggil
            </button>
          </form>
          {filteredVessels.map((v) => {
            const sess = radioSessions[v.id];
            const hasHistory = Boolean(sess?.messages.length);
            return (
              <button
                key={v.id}
                type="button"
                className="radio-vessel-card is-online"
                onClick={() => void openVesselChannel(v)}
              >
                <div>
                  <strong>
                    {v.name} <em className="radio-ht-num">#{v.htNumber}</em>
                  </strong>
                  <span>
                    {v.workingChannel} ({v.frequencyMhz} MHz) · {v.roleLabel}
                  </span>
                </div>
                <span className={`radio-call-pill ${hasHistory ? 'is-resume' : ''}`}>
                  {hasHistory ? 'Lanjut' : 'Panggil'}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="radio-toolbar">
            <div className="radio-toolbar-left">
              <button
                type="button"
                className="radio-chip is-back"
                onClick={handleLeaveToDirectory}
                title="Kembali ke daftar saluran HT"
              >
                ← Saluran
              </button>
              <button
                type="button"
                className="radio-chip is-close-ch"
                onClick={handleEndAndClearChannel}
                title="Tutup & bersihkan obrolan saluran ini"
              >
                Tutup #{activeVessel.htNumber}
              </button>
            </div>
            <div className="radio-saran-wrap" ref={saranWrapRef}>
              <button
                type="button"
                className={`radio-saran-trigger ${saranOpen ? 'is-open' : ''}`}
                data-ht-suggestions="true"
                disabled={busy}
                aria-expanded={saranOpen}
                aria-haspopup="listbox"
                onClick={() => setSaranOpen((prev) => !prev)}
                title="Buka daftar saran percakapan"
              >
                Saran <span>{saranOpen ? '▴' : '▾'}</span>
              </button>
              {saranOpen && (
                <div className="radio-saran-menu" role="listbox" aria-label="Saran pesan radio">
                  {quickCommands.map((cmd) => (
                    <button
                      key={cmd.label}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="radio-saran-item"
                      disabled={busy}
                      onClick={() => void sendRadioMessage(cmd.text)}
                    >
                      {cmd.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="radio-body" ref={bodyRef}>
            {messages.map((m) => (
              <div key={m.id} className={`radio-msg is-${m.sender} ${m.decision === 'warning' ? 'is-warn' : ''}`}>
                <div className="radio-msg-meta">
                  <span>
                    {m.senderLabel ?? (m.sender === 'player' ? PLAYER_RADIO_IDENTITY.name : m.sender === 'ai' ? activeVessel.name : 'KANAL')}
                  </span>
                  <span>{m.time}</span>
                </div>
                <p>{m.text}</p>
                {m.decision === 'accepted' && <span className="radio-badge is-ok">✓ Diterima</span>}
                {m.decision === 'rejected' && <span className="radio-badge is-no">✕ Ditolak</span>}
                {m.decision === 'warning' && <span className="radio-badge is-warn">⚠ Peringatan Tabrakan</span>}
              </div>
            ))}
            {typingText !== null && (
              <div className={`radio-msg is-${typingWho} is-typing`}>
                <div className="radio-msg-meta">
                  <span>
                    {typingWho === 'player'
                      ? `${PLAYER_RADIO_IDENTITY.name} (#${PLAYER_RADIO_IDENTITY.htNumber})`
                      : `${activeVessel.name} (#${activeVessel.htNumber})`}
                  </span>
                  <span>sedang berbicara…</span>
                </div>
                <p>
                  {typingText.length === 0 ? '…' : typingText}
                  <span className="calc-caret">▌</span>
                </p>
              </div>
            )}
            {turnState === 'waiting_reply' && typingText === null && (
              <div className="radio-msg is-system">Menunggu jawaban dari {activeVessel.name}…</div>
            )}
          </div>

          <form
            className="radio-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void sendRadioMessage(input);
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={busy ? 'Tunggu lawan bicara selesai…' : `Kirim pesan ke ${activeVessel.name}…`}
              disabled={busy}
            />
            <button type="submit" disabled={busy || !input.trim()}>
              Kirim
            </button>
          </form>
        </>
      )}
    </div>
  );
}
