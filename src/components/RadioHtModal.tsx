import { useEffect, useMemo, useRef, useState } from 'react';
import { estimateTravelSeconds, findPortById, formatEtaLabel, getPortBerthTarget } from '../config/portsConfig';
import { useGameStore } from '../store/useGameStore';
import type { AiOrder, RadioMessage } from '../types/game';
import { describeAssistSideId, resolveAssistSide } from '../utils/radioAssist';
import {
  filterVesselsByQuery,
  findVesselByHtNumber,
  findVesselById,
  PLAYER_RADIO_IDENTITY,
  RADIO_VESSELS,
} from '../utils/radioDirectory';
import type { RadioVesselEntry } from '../utils/radioDirectory';
import { canStartSpeaking } from '../utils/radioSync';
import type { TurnState } from '../utils/radioSync';
import {
  formatHeadingDigitsId,
  playRadioClick,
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
  escort_ahead: 'Kawal Depan Haluan',
  keep_clear: 'Menjaga Jarak',
  rescue: 'Penyelamatan Mayday',
};

const AI_USS_QUICK_COMMANDS: { label: string; text: string }[] = [
  { label: 'Papasan Kiri-Kiri', text: 'AI-USS, kita sepakat papasan lambung kiri ketemu lambung kiri. Ganti.' },
  { label: 'Kawal Kiri', text: 'AI-USS, mohon bergeser ke sisi kiri lambung kami. Ganti.' },
  { label: 'Kawal Kanan', text: 'AI-USS, mohon bergeser ke sisi kanan lambung kami. Ganti.' },
  { label: 'Depan Haluan', text: 'AI-USS, mohon buka jalan di depan haluan kami. Ganti.' },
  { label: 'Jaga Jarak', text: 'AI-USS, tolong jaga jarak aman dari kapal kami. Ganti.' },
  { label: 'Cek Status', text: 'AI-USS, mohon laporan kecepatan, haluan, dan kondisi mesin. Ganti.' },
  { label: 'Patroli Bebas', text: 'AI-USS, terima kasih. Silakan kembali ke patroli bebas. Ganti.' },
  { label: 'Kebocoran Lambung', text: 'AI-USS, kami mengalami kebocoran lambung, mohon segera mengawal. Ganti.' },
  { label: 'Mesin Bermasalah', text: 'AI-USS, mesin utama kami bermasalah, tolong dekati sisi kami. Ganti.' },
  { label: 'Selesai', text: 'Terima kasih AI-USS, komunikasi selesai.' },
];

const DEFAULT_SHIP_QUICK_COMMANDS = (ship: RadioVesselEntry): { label: string; text: string }[] => [
  { label: 'Cek Posisi', text: `${ship.name} IMO ${ship.imoNumber}, mohon laporan posisi, haluan, dan kecepatan. Ganti.` },
  { label: 'Papasan Kiri', text: `${ship.name}, mohon papasan lambung kiri ketemu kiri sesuai SOLAS. Ganti.` },
  { label: 'Jaga Jarak', text: `${ship.name}, tolong jaga jarak aman dari haluan kami. Ganti.` },
  { label: 'Info Ombak', text: `${ship.name}, bagaimana kondisi ombak dan arus di jalur Anda? Ganti.` },
  { label: 'Selesai', text: `Terima kasih ${ship.name}, Container Voyage selesai.` },
];

const PORT_QUICK_COMMANDS = (port: RadioVesselEntry): { label: string; text: string }[] => [
  { label: `Izin Sandar #${port.berthNumber}`, text: `${port.name}, di sini Container Voyage IMO ${PLAYER_RADIO_IDENTITY.imoNumber}. Mohon izin sandar di Dermaga nomor ${port.berthNumber}. Ganti.` },
  { label: 'Cek Antrean', text: `${port.name}, bagaimana kondisi antrean lalu lintas dermaga saat ini? Ganti.` },
  { label: 'Cek Cuaca & Ombak', text: `${port.name}, mohon laporan ombak, angin, dan arus di pintu masuk pelabuhan. Ganti.` },
  { label: 'Batalkan Sandar', text: `${port.name}, mohon izin membatalkan permintaan sandar sementara. Ganti.` },
  { label: 'Selesai', text: `Terima kasih ${port.name}, Container Voyage selesai.` },
];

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
  if (s.includes('mesin') && (s.includes('mati') || s.includes('rusak') || s.includes('masalah'))) return 'engine_help';
  if (s.includes('belakang') || s.includes('depan') || s.includes('ahead')) return 'escort_ahead';
  if (s.includes('kanan') || s.includes('starboard')) return 'escort_starboard';
  if (s.includes('kiri') || s.includes('port')) return 'escort_port';
  if (s.includes('kawal') || s.includes('tolong') || s.includes('bantu') || s.includes('dekat')) return 'assist';
  if (s.includes('jaga jarak') || s.includes('jauh') || s.includes('clear')) return 'keep_clear';
  if (s.includes('patroli') || s.includes('bebas') || s.includes('kembali')) return 'patrol';
  if (s.includes('status') || s.includes('posisi') || s.includes('laporan')) return 'status';
  if (s.includes('selesai') || s.includes('terima kasih') || s.includes('out')) return 'signoff';
  return 'general';
}

function buildAiUssReply(userMsg: string): {
  reply: string;
  decision: RadioMessage['decision'];
  nextOrder?: AiOrder;
  enableCloseEscort?: boolean;
} {
  const state = useGameStore.getState();
  const ai = state.aiShip;
  const tel = state.telemetry;
  const intent = detectIntent(userMsg);
  const currentSide = resolveAssistSide(userMsg, state.aiOrder);
  const sideLabel = describeAssistSideId(currentSide);

  if (intent === 'damage_help' || intent === 'engine_help') {
    return {
      reply: `Diterima dengan jelas Container Voyage. AI-USS langsung bergerak merapat untuk mengawal di ${sideLabel} menggunakan thruster. Ganti.`,
      decision: 'accepted',
      nextOrder: currentSide,
      enableCloseEscort: true,
    };
  }
  if (intent === 'escort_port' || intent === 'escort_starboard' || intent === 'escort_ahead') {
    const nextOrder: AiOrder = intent;
    return {
      reply: `Diterima! AI-USS mengarahkan haluan dan thruster untuk mengawal di ${describeAssistSideId(nextOrder)}. Ganti.`,
      decision: 'accepted',
      nextOrder,
      enableCloseEscort: true,
    };
  }
  if (intent === 'assist') {
    return {
      reply: `Siap membantu! AI-USS segera merapat di ${sideLabel} Anda dan tetap siaga patroli. Ganti.`,
      decision: 'accepted',
      nextOrder: currentSide,
      enableCloseEscort: true,
    };
  }
  if (intent === 'keep_clear') {
    return {
      reply: 'Diterima. AI-USS segera menjauh menjaga jarak aman dari alur Anda. Ganti.',
      decision: 'accepted',
      nextOrder: 'keep_clear',
      enableCloseEscort: false,
    };
  }
  if (intent === 'patrol') {
    return {
      reply: 'Diterima. AI-USS kembali patroli bebas di perairan ini. Ganti.',
      decision: 'accepted',
      nextOrder: 'patrol',
      enableCloseEscort: false,
    };
  }
  if (intent === 'status') {
    const hdg = formatHeadingDigitsId(ai.headingDeg);
    const km = (ai.distanceMeters / 1000).toFixed(2);
    return {
      reply: `Laporan AI-USS IMO ${ai.imoNumber}. Haluan ${hdg} derajat, kecepatan ${ai.speedKnots.toFixed(1)} knot, jarak ${km} kilometer. Ombak saat ini ${state.seaStateLabel.toLowerCase()}. Ganti.`,
      decision: 'info',
    };
  }
  if (intent === 'signoff') {
    return {
      reply: 'Diterima, Container Voyage. AI-USS tetap siaga di kanal enam belas. Selamat berlayar, selesai.',
      decision: 'info',
    };
  }
  return {
    reply: `AI-USS menerima pesan Anda. Kondisi laut ${state.seaStateLabel.toLowerCase()}, angin ${tel.windSpeedMs.toFixed(1)} meter per detik. Ganti.`,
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
    if (!port) {
      return { reply: `${vessel.name} menerima pesan Anda. Ganti.`, decision: 'info' };
    }
    if (s.includes('batal')) {
      state.setDockingPortId(null);
      return {
        reply: `Baik Container Voyage, izin sandar di Dermaga nomor ${port.berthNumber} dibatalkan sementara. Ganti.`,
        decision: 'info',
      };
    }
    if (s.includes('sandar') || s.includes('izin') || s.includes('dermaga') || s.includes('merapat')) {
      const berth = getPortBerthTarget(port);
      const etaSec = estimateTravelSeconds(tel.posX, tel.posZ, berth.x, berth.z);
      const distKm = ((Math.hypot(berth.x - tel.posX, berth.z - tel.posZ) * 4) / 1000).toFixed(1);
      state.setDockingPortId(port.id);
      return {
        reply: `Izin sandar diberikan! Silakan menuju ${port.name} Dermaga nomor ${port.berthNumber}. Jarak ${distKm} kilometer, estimasi waktu ${formatEtaLabel(etaSec)}. Garis panduan sudah aktif di radar Anda. Ganti.`,
        decision: 'accepted',
      };
    }
    if (s.includes('antrean') || s.includes('lalu lintas')) {
      return {
        reply: `${port.name} mengonfirmasi dermaga nomor ${port.berthNumber} sedang kosong dan siap menerima kapal kontainer Anda. Ganti.`,
        decision: 'info',
      };
    }
    if (s.includes('cuaca') || s.includes('ombak') || s.includes('angin') || s.includes('arus')) {
      return {
        reply: `Laporan ${port.name}: kondisi ombak ${state.seaStateLabel.toLowerCase()}, angin ${tel.windSpeedMs.toFixed(1)} meter per detik, arus ${tel.currentSpeedKt.toFixed(1)} knot. Harap gunakan thruster saat mendekati dermaga. Ganti.`,
        decision: 'info',
      };
    }
    if (s.includes('selesai') || s.includes('terima kasih')) {
      return { reply: `Terima kasih kembali Container Voyage. ${port.name}, selesai.`, decision: 'info' };
    }
    return {
      reply: `Di sini ${port.name} Dermaga nomor ${port.berthNumber}. Katakan minta izin sandar agar kami aktifkan jalur radar ke dermaga kami. Ganti.`,
      decision: 'info',
    };
  }

  // Kapal AI lainnya (Ferry, Tanker Minyak, Tanker LNG, Tugboat, Kontainer)
  const fleetShip = state.aiFleet.find((f) => f.id === vessel.id);
  const distKm = fleetShip ? (fleetShip.distanceMeters / 1000).toFixed(2) : '0.80';
  const hdgText = fleetShip ? formatHeadingDigitsId(fleetShip.headingDeg) : 'nol nol nol';
  const spdText = fleetShip ? fleetShip.speedKnots.toFixed(1) : '8.0';

  if (s.includes('ombak') || s.includes('arus') || s.includes('cuaca')) {
    return {
      reply: `Di sini ${vessel.name}. Ombak saat ini ${state.seaStateLabel.toLowerCase()}, arus ${tel.currentSpeedKt.toFixed(1)} knot. Jaga kecepatan aman dan pantau alur radar SOLAS. Ganti.`,
      decision: 'info',
    };
  }
  if (s.includes('papasan') || s.includes('solas') || s.includes('jarak')) {
    return {
      reply: `${vessel.name} menerima jelas! Kami menjaga alur sesuai aturan SOLAS dan siap menghindar dengan thruster jika jalur bersinggungan. Ganti.`,
      decision: 'accepted',
    };
  }
  if (s.includes('selesai') || s.includes('terima kasih')) {
    return { reply: `Terima kasih kembali Container Voyage. Semoga pelayaran Anda lancar. ${vessel.name}, selesai.`, decision: 'info' };
  }
  return {
    reply: `Container Voyage, di sini ${vessel.name} IMO ${vessel.imoNumber}. Jarak kami ${distKm} kilometer, haluan ${hdgText} derajat, kecepatan ${spdText} knot. Ganti.`,
    decision: 'info',
  };
}

export function RadioHtModal({ open, onClose }: RadioHtModalProps) {
  const aiOrder = useGameStore((s) => s.aiOrder);
  const setAiOrder = useGameStore((s) => s.setAiOrder);
  const setAiCloseEscort = useGameStore((s) => s.setAiCloseEscort);
  const incomingCall = useGameStore((s) => s.incomingCall);
  const setIncomingCall = useGameStore((s) => s.setIncomingCall);
  const maydayAlert = useGameStore((s) => s.maydayAlert);
  const radioChatter = useGameStore((s) => s.radioChatter);
  const activeVesselId = useGameStore((s) => s.activeRadioVesselId);
  const setActiveVesselId = useGameStore((s) => s.setActiveRadioVesselId);
  const radioSessions = useGameStore((s) => s.radioSessions);
  const updateRadioSession = useGameStore((s) => s.updateRadioSession);
  const appendRadioMessage = useGameStore((s) => s.appendRadioMessage);
  const clearRadioSession = useGameStore((s) => s.clearRadioSession);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [saranOpen, setSaranOpen] = useState(false);
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [turnState, setTurnState] = useState<TurnState>('idle');
  const [dialError, setDialError] = useState('');
  const [scale, setScale] = useState(1);

  const scrollRef = useRef<HTMLDivElement>(null);
  const saranRef = useRef<HTMLDivElement>(null);
  const signalRef = useRef<{ cancelled: boolean }>({ cancelled: false });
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

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open, activeVesselId]);

  useEffect(() => {
    if (!saranOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (saranRef.current && !saranRef.current.contains(ev.target as Node)) setSaranOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [saranOpen]);

  useEffect(() => {
    if (!open) setSaranOpen(false);
  }, [open]);

  const stopAll = () => {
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
    roleOverride?: 'port' | 'mayday'
  ) => {
    const sig = signalRef.current;
    if (sig.cancelled) return;
    const msgId = Date.now() + msgSeqRef.current++;
    const label =
      sender === 'player'
        ? `${PLAYER_RADIO_IDENTITY.name} (IMO ${PLAYER_RADIO_IDENTITY.imoNumber})`
        : `${vessel.name} (${vessel.isPort ? vessel.imoNumber : `IMO ${vessel.imoNumber}`})`;

    appendRadioMessage(vessel.id, {
      id: msgId,
      sender,
      senderLabel: label,
      text: '',
      time: nowTime(),
      decision,
    });

    await speakRadioLineSynced({
      displayText: fullText,
      role: roleOverride ?? (vessel.isPort && sender === 'ai' ? 'port' : sender),
      enabled: voiceEnabled,
      volume: 0.96,
      voiceStyle: sender === 'ai' ? vessel.voiceStyle : PLAYER_RADIO_IDENTITY.voiceStyle,
      rate: sender === 'ai' ? vessel.voiceProfile.rate : 0.95,
      signal: sig,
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
  };

  // Otomatis bunyikan alarm DSC & suara neural manusia saat ada panggilan Mayday kapal tenggelam!
  useEffect(() => {
    if (!maydayAlert?.active || handledMaydayRef.current === maydayAlert.id) return;
    handledMaydayRef.current = maydayAlert.id;
    playRadioClick('mayday');
    if (voiceEnabled) {
      void speakRadioLineSynced({
        displayText: maydayAlert.speechText,
        role: 'mayday',
        enabled: true,
        volume: 1.0,
        voiceStyle: { voice: 'id-ID-ArdiNeural', pitch: '+2Hz', rate: '+4%' },
      });
    }
  }, [maydayAlert, voiceEnabled]);

  // Saat HT dibuka dengan panggilan masuk
  useEffect(() => {
    if (!open || !incomingCall || busy) return;
    if (handledIncomingRef.current === incomingCall.id) return;
    handledIncomingRef.current = incomingCall.id;
    const target = findVesselById(incomingCall.vesselId) ?? RADIO_VESSELS[0];
    setActiveVesselId(target.id);
    updateRadioSession(target.id, { channel: target.workingChannel, connected: true });
    setTurnState('ai_speaking');
    void (async () => {
      await speakAndTypeLine(
        target,
        'ai',
        incomingCall.text,
        'warning',
        incomingCall.reason === 'mayday' ? 'mayday' : undefined
      );
      setTurnState('idle');
    })();
  }, [open, incomingCall, busy]);

  const openVesselChannel = async (vessel: RadioVesselEntry) => {
    stopAll();
    setDialError('');
    setSaranOpen(false);
    setActiveVesselId(vessel.id);
    const existing = useGameStore.getState().radioSessions[vessel.id];
    if (existing?.connected && existing.messages.length > 0) return;

    updateRadioSession(vessel.id, { channel: 'CH 16', connected: true });
    setTurnState('player_speaking');
    const idWord = vessel.isPort ? `Dermaga nomor ${vessel.berthNumber}` : `IMO ${vessel.imoNumber}`;
    await speakAndTypeLine(
      vessel,
      'player',
      `${vessel.name} ${idWord}, di sini ${PLAYER_RADIO_IDENTITY.name} di kanal satu enam. Ganti.`
    );
    if (signalRef.current.cancelled) return;

    setTurnState('waiting_reply');
    await new Promise((r) => setTimeout(r, 340));
    if (signalRef.current.cancelled) return;

    const chNum = vessel.workingChannel.replace('CH ', '');
    setTurnState('ai_speaking');
    await speakAndTypeLine(
      vessel,
      'ai',
      `${PLAYER_RADIO_IDENTITY.name}, di sini ${vessel.name}. Silakan pindah ke kanal ${chNum} frekuensi ${vessel.frequencyMhz} megahertz. Ganti.`
    );
    if (signalRef.current.cancelled) return;

    updateRadioSession(vessel.id, { channel: vessel.workingChannel, connected: true });
    appendRadioMessage(vessel.id, {
      id: Date.now() + msgSeqRef.current++,
      sender: 'system',
      text: `Terhubung ke ${vessel.name} · ${vessel.isPort ? `Dermaga #${vessel.berthNumber}` : `IMO ${vessel.imoNumber}`} · ${vessel.workingChannel}`,
      time: nowTime(),
    });
    setTurnState('idle');
  };

  const handleDialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const match = findVesselByHtNumber(searchQuery);
    if (match) {
      setSearchQuery('');
      void openVesselChannel(match);
    } else if (searchQuery.trim()) {
      setDialError(`Nomor "${searchQuery.trim()}" tidak ditemukan.`);
    }
  };

  const handleBackToDirectory = () => {
    stopAll();
    setSaranOpen(false);
    setActiveVesselId(null);
  };

  const handleDisconnect = () => {
    if (!activeVessel) return;
    stopAll();
    clearRadioSession(activeVessel.id);
    setActiveVesselId(null);
  };

  const handleSend = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || !activeVessel || !canStartSpeaking(turnState, 'player')) return;
    setSaranOpen(false);
    setInput('');
    setTurnState('player_speaking');
    await speakAndTypeLine(activeVessel, 'player', text);
    if (signalRef.current.cancelled) return;

    setTurnState('waiting_reply');
    await new Promise((r) => setTimeout(r, 380));
    if (signalRef.current.cancelled) return;

    setTurnState('ai_speaking');
    if (activeVessel.id === 'ai-uss') {
      const res = buildAiUssReply(text);
      if (res.nextOrder) setAiOrder(res.nextOrder);
      if (typeof res.enableCloseEscort === 'boolean') setAiCloseEscort(res.enableCloseEscort);
      if (incomingCall?.vesselId === 'ai-uss') setIncomingCall(null);
      await speakAndTypeLine(activeVessel, 'ai', res.reply, res.decision);
    } else {
      const res = buildPortOrShipReply(activeVessel, text);
      await speakAndTypeLine(activeVessel, 'ai', res.reply, res.decision);
    }
    setTurnState('idle');
  };

  if (!open) return null;

  const quickCommands = activeVessel
    ? activeVessel.id === 'ai-uss'
      ? AI_USS_QUICK_COMMANDS
      : activeVessel.isPort
        ? PORT_QUICK_COMMANDS(activeVessel)
        : DEFAULT_SHIP_QUICK_COMMANDS(activeVessel)
    : [];

  return (
    <div
      className="radio-drawer"
      style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}
      role="dialog"
      aria-label="Radio HT Maritim"
    >
      <div className="radio-header">
        <span className={`radio-led ${maydayAlert?.active ? 'is-busy' : busy ? 'is-busy' : connected ? 'is-online' : ''}`} />
        <div className="radio-title-wrap">
          <strong>
            {activeVessel
              ? `${activeVessel.name} · ${activeVessel.workingChannel}`
              : 'Radio HT Maritim · CH 16'}
          </strong>
          <span>
            {activeVessel
              ? activeVessel.isPort
                ? `Dermaga #${activeVessel.berthNumber} · ${activeVessel.frequencyMhz} MHz`
                : `IMO ${activeVessel.imoNumber} · ${activeVessel.id === 'ai-uss' ? ORDER_LABELS[aiOrder] : activeVessel.roleLabel}`
              : `Suara Neural ID · IMO ${PLAYER_RADIO_IDENTITY.imoNumber}`}
          </span>
        </div>
        <div className="radio-header-btns">
          <button
            type="button"
            className={`radio-voice-btn ${voiceEnabled ? 'is-on' : ''}`}
            onClick={() => {
              const next = !voiceEnabled;
              setVoiceEnabled(next);
              if (!next) stopRadioSpeech();
            }}
            aria-label={voiceEnabled ? 'Matikan suara radio' : 'Nyalakan suara radio'}
            title={voiceEnabled ? 'Suara Neural ID Aktif' : 'Mode teks saja'}
          >
            {voiceEnabled ? '🔊' : '🔇'}
          </button>
          <button
            type="button"
            className="radio-scale-btn"
            onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.1).toFixed(2))))}
            aria-label="Perkecil jendela radio"
          >
            −
          </button>
          <button
            type="button"
            className="radio-scale-btn"
            onClick={() => setScale((s) => Math.min(1.2, Number((s + 0.1).toFixed(2))))}
            aria-label="Perbesar jendela radio"
          >
            +
          </button>
          <button type="button" className="radio-scale-btn" onClick={onClose} aria-label="Tutup radio">
            ×
          </button>
        </div>
      </div>

      {/* Peringatan Darurat SOLAS MAYDAY */}
      {maydayAlert?.active && (
        <div className="radio-mayday-banner" role="alert">
          <strong>SOS MAYDAY · {maydayAlert.vesselName} (IMO {maydayAlert.imoNumber})</strong>
          <span>
            {maydayAlert.latLabel}, {maydayAlert.lonLabel} · {maydayAlert.nearestPortKm} km dari {maydayAlert.nearestPortName}
          </span>
        </div>
      )}

      {!activeVessel ? (
        <div className="radio-directory">
          <form className="radio-dial-row" onSubmit={handleDialSubmit}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDialError('');
              }}
              placeholder="Cari nama, IMO 7 digit, atau dermaga #01–#05..."
              aria-label="Cari kapal atau dermaga"
            />
            <button type="submit">Panggil</button>
          </form>
          {dialError && <div className="radio-dial-error">{dialError}</div>}

          <div className="radio-vessel-list">
            {filteredVessels.map((v) => {
              const hasLog = Boolean(radioSessions[v.id]?.connected);
              return (
                <button
                  key={v.id}
                  type="button"
                  className="radio-vessel-card is-online"
                  onClick={() => void openVesselChannel(v)}
                >
                  <div>
                    <strong>
                      {v.isPort ? `⚓ ${v.name}` : `🚢 ${v.name}`}
                    </strong>
                    <span>
                      {v.isPort ? `Dermaga #${v.berthNumber}` : `IMO ${v.imoNumber}`} · {v.workingChannel} · {v.frequencyMhz} MHz
                    </span>
                  </div>
                  <span className="radio-call-pill">{hasLog ? 'Lanjut' : 'Hubungi'}</span>
                </button>
              );
            })}
          </div>

          {/* Feed Lalu Lintas Radio Antar Kapal AI & Pelabuhan */}
          {radioChatter.length > 0 && (
            <div className="radio-chatter-feed">
              <div className="radio-chatter-head">Lalu Lintas Antar Kapal & Dermaga (CH 16)</div>
              <div className="radio-chatter-items">
                {radioChatter.slice(-4).reverse().map((c) => (
                  <div key={c.id} className={`radio-chatter-item ${c.kind === 'mayday' ? 'is-mayday' : ''}`}>
                    <strong>{c.fromName} → {c.toName} ({c.channel})</strong>
                    <span>{c.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="radio-toolbar">
            <div className="radio-toolbar-left">
              <button type="button" className="radio-back-btn" onClick={handleBackToDirectory}>
                ← Daftar
              </button>
              <button type="button" className="radio-close-ch-btn" onClick={handleDisconnect}>
                Tutup {channel}
              </button>
            </div>

            <div className="radio-saran-wrap" ref={saranRef}>
              <button
                type="button"
                className={`radio-saran-trigger ${saranOpen ? 'is-open' : ''}`}
                onClick={() => setSaranOpen((prev) => !prev)}
                disabled={busy}
                aria-expanded={saranOpen}
              >
                Saran <span>{saranOpen ? '▴' : '▾'}</span>
              </button>
              {saranOpen && (
                <div className="radio-saran-menu" role="listbox" aria-label="Saran pesan radio">
                  {quickCommands.map((cmd) => (
                    <button
                      key={cmd.label}
                      type="button"
                      className="radio-saran-item"
                      onClick={() => void handleSend(cmd.text)}
                      disabled={busy}
                    >
                      {cmd.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="radio-messages" ref={scrollRef}>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`radio-msg is-${m.sender} ${m.decision === 'warning' ? 'is-warning' : ''}`}
              >
                {m.sender !== 'system' && (
                  <div className="radio-msg-meta">
                    <span>{m.senderLabel}</span>
                    <span>{m.time}</span>
                  </div>
                )}
                <p>{m.text || '...'}</p>
                {m.decision === 'accepted' && <span className="radio-badge is-ok">✓ Diterima</span>}
                {m.decision === 'warning' && <span className="radio-badge is-warn">⚠ Darurat SOLAS</span>}
              </div>
            ))}
          </div>

          <form
            className="radio-input-row"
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
                  ? 'Anda sedang berbicara...'
                  : turnState === 'ai_speaking'
                    ? `${activeVessel.name} sedang menjawab...`
                    : `Kirim pesan ke ${activeVessel.name}...`
              }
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
