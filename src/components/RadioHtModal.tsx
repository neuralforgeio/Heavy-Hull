import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import type { AiOrder, RadioMessage } from '../types/game';
import { formatHeadingDigitsId, speakRadioLine, stopRadioSpeech } from '../utils/radioVoice';

interface RadioHtModalProps {
  open: boolean;
  onClose: () => void;
}

type Channel = 'CH 16' | 'CH 06';
type CallView = 'directory' | 'connected';

interface VesselEntry {
  id: string;
  name: string;
  callSign: string;
  status: 'online' | 'offline' | 'range';
  note: string;
}

const VESSELS: VesselEntry[] = [
  { id: 'ai-uss', name: 'AI-USS', callSign: 'CVN-65', status: 'online', note: 'Aktif · Kanal 16' },
  { id: 'mv-nusantara', name: 'MV Nusantara', callSign: 'YDA-204', status: 'offline', note: 'Radio Offline' },
  { id: 'km-baruna', name: 'KM Baruna', callSign: 'PKX-881', status: 'range', note: 'Di luar jangkauan' },
];

const ORDER_LABELS: Record<AiOrder, string> = {
  patrol: 'Patroli Bebas',
  escort_port: 'Kawal Sisi Kiri',
  escort_starboard: 'Kawal Sisi Kanan',
  escort_ahead: 'Di Depan Haluan',
  keep_clear: 'Jaga Jarak Aman',
};

const QUICK_COMMANDS: { label: string; text: string }[] = [
  { label: 'Papasan Kiri-Kiri', text: 'AI-USS, di sini Container Voyage. Bagaimana rencana haluan Anda? Meminta papasan lambung kiri ketemu lambung kiri. Ganti.' },
  { label: 'Kawal Kiri', text: 'AI-USS, mohon bergeser dan kawal dari sisi kiri lambung kami. Ganti.' },
  { label: 'Kawal Kanan', text: 'AI-USS, mohon bergeser ke sisi kanan lambung kami. Ganti.' },
  { label: 'Depan Haluan', text: 'AI-USS, tolong ambil posisi di depan haluan kami. Ganti.' },
  { label: 'Jaga Jarak', text: 'AI-USS, mohon menjauh dan jaga jarak aman. Ganti.' },
  { label: 'Cek Status', text: 'AI-USS, laporkan posisi, haluan depan, dan kecepatan saat ini. Ganti.' },
  { label: 'Patroli Bebas', text: 'AI-USS, silakan kembali patroli bebas. Ganti.' },
  { label: 'Semua Aman', text: 'AI-USS, semua aman di kapal kami, kondisi lambung dan mesin stabil. Ganti.' },
  { label: 'Kebocoran Lambung', text: 'AI-USS, kami mendeteksi kebocoran lambung, mohon tetap siaga di dekat kami. Ganti.' },
  { label: 'Cek Kalkulasi', text: 'AI-USS, kami hanya berhenti sebentar untuk pengecekan kalkulasi navigasi dan arus. Ganti.' },
  { label: 'Mesin Bermasalah', text: 'AI-USS, ada gangguan sementara pada mesin utama kami, mohon pantau posisi. Ganti.' },
  { label: 'Izin Menyalip', text: 'AI-USS, silakan menyalip dari sisi kanan dengan kecepatan aman. Ganti.' },
  { label: 'Selesai', text: 'AI-USS, dimengerti, terima kasih atas kerja samanya. Container Voyage, selesai.' },
];

function nowTime(): string {
  return new Date().toTimeString().slice(0, 5);
}

function classifyIntent(msg: string): AiOrder | 'status' | 'passing' | 'close' | 'ok' | 'leak' | 'calc' | 'engine' | 'overtake_ok' | 'chat' {
  const s = msg.toLowerCase();
  if (s.includes('bocor') || s.includes('kebocoran')) return 'leak';
  if (s.includes('kalkulasi') || s.includes('cek hitung') || s.includes('navigasi')) return 'calc';
  if (s.includes('mesin') && (s.includes('masalah') || s.includes('ganggu') || s.includes('rusak'))) return 'engine';
  if (s.includes('silakan') && s.includes('salip')) return 'overtake_ok';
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

function buildAiResponse(intent: AiOrder | 'status' | 'passing' | 'close' | 'ok' | 'leak' | 'calc' | 'engine' | 'overtake_ok' | 'chat'): {
  text: string;
  decision: 'accepted' | 'rejected' | 'info';
  nextOrder?: AiOrder;
} {
  const state = useGameStore.getState();
  const ai = state.aiShip;
  const distKm = (ai.distanceMeters / 1000).toFixed(2);
  const dmg = Math.round(ai.hullDamagePct);
  const hdgDigits = formatHeadingDigitsId(ai.headingDeg);
  const brgDigits = formatHeadingDigitsId(ai.bearingDeg);

  if (intent === 'leak') {
    return {
      decision: 'accepted',
      nextOrder: 'escort_port',
      text: 'Diterima darurat! AI-USS tetap merapat di samping Anda untuk pengawalan dan bantuan pemantauan. Aktifkan pompa dan kabari kondisi berkala. Ganti.',
    };
  }
  if (intent === 'calc') {
    return {
      decision: 'info',
      text: 'Dimengerti. Silakan lanjutkan pengecekan kalkulasi arus dan angin Anda. AI-USS siap menjaga posisi di dekat sini sampai Anda jalan kembali. Ganti.',
    };
  }
  if (intent === 'engine') {
    return {
      decision: 'accepted',
      text: 'Siap, dimengerti. Kami menurunkan kecepatan dan menjaga jarak aman sembari memantau perbaikan mesin Anda. Ganti.',
    };
  }
  if (intent === 'overtake_ok') {
    return {
      decision: 'accepted',
      nextOrder: 'escort_starboard',
      text: 'Terima kasih atas izinnya. AI-USS mulai menyalip dari sisi kanan dengan jarak aman. Ganti.',
    };
  }
  if (intent === 'ok') {
    return {
      decision: 'info',
      text: 'Syukurlah semua aman di Container Voyage. Kami tetap memantau kanal nol enam bila Anda butuh pengawalan. Ganti.',
    };
  }
  if (intent === 'close') {
    return {
      decision: 'info',
      text: 'Container Voyage, dimengerti, terima kasih atas kerja samanya. AI-USS, selesai.',
    };
  }

  if (intent === 'passing') {
    return {
      decision: 'accepted',
      nextOrder: 'escort_port',
      text: `Container Voyage, di sini AI-USS. Mempertahankan haluan ${hdgDigits}, kecepatan ${ai.speedKnots.toFixed(0)} knot. Setuju papasan lambung kiri ketemu lambung kiri. Mengubah haluan lima derajat ke kanan. Ganti.`,
    };
  }

  if (intent === 'status') {
    return {
      decision: 'info',
      text: `Diterima. AI-USS di jarak ${distKm} km, arah (bearing) ${brgDigits}, haluan depan ${hdgDigits}, laju ${ai.speedKnots.toFixed(1)} knot, kerusakan lambung ${dmg}%. Mode: ${ORDER_LABELS[state.aiOrder]}. Ganti.`,
    };
  }

  if (intent === 'patrol') {
    return {
      decision: 'accepted',
      nextOrder: 'patrol',
      text: 'Siap, dimengerti. AI-USS kembali ke rute patroli bebas. Ganti.',
    };
  }

  if (intent === 'chat') {
    return {
      decision: 'info',
      text: 'AI-USS mendengar di kanal nol enam. Silakan sampaikan rencana papasan, kawal kiri atau kanan, jaga jarak, atau cek status. Ganti.',
    };
  }

  const accepted = Math.random() < 0.65;
  if (!accepted) {
    const reasons: Record<Exclude<AiOrder, 'patrol'>, string[]> = {
      escort_port: [
        'Negatif sementara. Kami belum bisa merapat ke sisi kiri karena arus silang cukup kuat. Ganti.',
        'Maaf ditolak. Jalur sisi kiri terlalu sempit bagi manuver kapal induk saat ini. Ganti.',
      ],
      escort_starboard: [
        'Negatif. Angin samping cukup kencang di sektor kanan, kami tetap menjaga posisi aman. Ganti.',
      ],
      escort_ahead: [
        'Negatif. Posisi tepat di depan haluan berisiko tinggi bila kecepatan berubah mendadak. Ganti.',
      ],
      keep_clear: [
        'Kami sudah menjaga jarak aman sesuai radar, belum perlu menjauh lagi. Ganti.',
      ],
    };
    const pool = reasons[intent];
    return {
      decision: 'rejected',
      text: pool[Math.floor(Math.random() * pool.length)],
    };
  }

  const okTexts: Record<Exclude<AiOrder, 'patrol'>, string> = {
    escort_port: 'Diterima! AI-USS mulai bergerak mengawal di sisi kiri lambung Anda. Ganti.',
    escort_starboard: 'Diterima! AI-USS mengubah haluan untuk mengawal di sisi kanan lambung Anda. Ganti.',
    escort_ahead: 'Roger! AI-USS mengambil posisi di depan haluan Anda dengan jarak aman. Ganti.',
    keep_clear: 'Dimengerti! AI-USS menjauh dan memperlebar jarak aman dari kapal Anda. Ganti.',
  };
  return {
    decision: 'accepted',
    nextOrder: intent,
    text: okTexts[intent],
  };
}

export function RadioHtModal({ open, onClose }: RadioHtModalProps) {
  const aiOrder = useGameStore((s) => s.aiOrder);
  const setAiOrder = useGameStore((s) => s.setAiOrder);
  const incomingCall = useGameStore((s) => s.incomingCall);
  const setIncomingCall = useGameStore((s) => s.setIncomingCall);

  const [view, setView] = useState<CallView>('directory');
  const [channel, setChannel] = useState<Channel>('CH 16');
  const [voiceEnabled, setVoiceEnabled] = useState(true); // default bersuara
  const [messages, setMessages] = useState<RadioMessage[]>([]);
  const [input, setInput] = useState('');
  const [typingText, setTypingText] = useState<string | null>(null);
  const [typingWho, setTypingWho] = useState<'player' | 'ai'>('ai');
  const [busy, setBusy] = useState(false);

  // Drag & scale khusus Radio HT agar nyaman di HP
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= 900 ? 0.86 : 1));
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const msgIdRef = useRef(1);
  const bodyRef = useRef<HTMLDivElement>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, typingText, view]);

  useEffect(() => {
    if (!open) {
      cancelledRef.current = true;
      stopRadioSpeech();
    } else {
      cancelledRef.current = false;
    }
  }, [open]);

  // Terima panggilan masuk otomatis dari AI-USS saat Radio HT dibuka
  useEffect(() => {
    if (!open || !incomingCall || busy) return;
    const call = incomingCall;
    setIncomingCall(null);
    setView('connected');
    setChannel(call.reason === 'sudden_stop' ? 'CH 06' : 'CH 16');
    setBusy(true);
    void (async () => {
      await pushTyped('ai', call.text, 'info');
      setBusy(false);
    })();
  }, [open, incomingCall]);

  if (!open) return null;

  const pushTyped = (sender: 'player' | 'ai', text: string, decision?: 'accepted' | 'rejected' | 'info') =>
    new Promise<void>((resolve) => {
      if (cancelledRef.current) {
        resolve();
        return;
      }
      setTypingWho(sender);
      setTypingText('');
      void speakRadioLine(text, sender, voiceEnabled, 0.88);

      let idx = 0;
      const timer = window.setInterval(() => {
        if (cancelledRef.current) {
          window.clearInterval(timer);
          setTypingText(null);
          resolve();
          return;
        }
        idx += 2;
        if (idx >= text.length) {
          window.clearInterval(timer);
          setTypingText(null);
          setMessages((prev) => [
            ...prev,
            { id: msgIdRef.current++, sender, text, time: nowTime(), decision },
          ]);
          resolve();
        } else {
          setTypingText(text.slice(0, idx));
        }
      }, 28);
    });

  const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  const startCallAiUss = async () => {
    if (busy) return;
    cancelledRef.current = false;
    setView('connected');
    setChannel('CH 16');
    setMessages([]);
    setBusy(true);

    const hdgDigits = formatHeadingDigitsId(useGameStore.getState().aiShip.headingDeg);
    const spdKn = Math.max(6, Math.round(useGameStore.getState().aiShip.speedKnots));

    await pushTyped('player', 'AI-USS, AI-USS, di sini Container Voyage, Container Voyage, di kanal 16. Ganti.');
    await sleep(450);
    await pushTyped('ai', 'Container Voyage, di sini AI-USS. Pindah ke kanal 06. Ganti.');
    await sleep(450);
    await pushTyped('player', 'AI-USS, dimengerti, pindah ke kanal 06. Ganti.');
    await sleep(350);

    if (!cancelledRef.current) {
      setChannel('CH 06');
      setMessages((prev) => [
        ...prev,
        {
          id: msgIdRef.current++,
          sender: 'system',
          text: 'Terhubung di Kanal 06 (komunikasi antarkapal).',
          time: nowTime(),
        },
      ]);
      await sleep(300);
      await pushTyped('player', 'AI-USS, di sini Container Voyage, sudah di kanal 06. Bagaimana rencana haluan Anda? Ganti.');
      await sleep(450);
      await pushTyped(
        'ai',
        `Container Voyage, di sini AI-USS. Mempertahankan haluan ${hdgDigits}, kecepatan ${spdKn} knot. Meminta papasan lambung kiri ketemu lambung kiri. Ganti.`,
        'info'
      );
    }
    setBusy(false);
  };

  const sendRadioMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || busy) return;
    cancelledRef.current = false;
    setInput('');
    setBusy(true);

    setMessages((prev) => [
      ...prev,
      { id: msgIdRef.current++, sender: 'player', text: clean, time: nowTime() },
    ]);
    // Tunggu suara pesan pemain terbaca dulu (maks ~4.5 dtk agar tidak terpotong balasan AI)
    if (voiceEnabled) {
      await Promise.race([
        speakRadioLine(clean, 'player', true, 0.88),
        sleep(Math.min(4800, Math.max(1200, clean.length * 62))),
      ]);
    }

    const intent = classifyIntent(clean);
    const reply = buildAiResponse(intent);

    await sleep(480);
    await pushTyped('ai', reply.text, reply.decision);
    if (reply.nextOrder) setAiOrder(reply.nextOrder);
    setBusy(false);
  };

  const onHeadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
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

  return (
    <div
      className="radio-drawer"
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0) scale(${scale})`,
        transformOrigin: 'top left',
      }}
      role="dialog"
      aria-label="Komunikasi Radio HT VHF"
    >
      <div
        className="radio-head is-draggable"
        onPointerDown={onHeadPointerDown}
        onPointerMove={onHeadPointerMove}
        onPointerUp={onHeadPointerUp}
        onPointerCancel={onHeadPointerUp}
        title="Seret untuk memindahkan panel Radio HT"
      >
        <div className="radio-title-wrap">
          <span className="radio-led" aria-hidden="true" />
          <div>
            <strong>Radio HT · {channel}</strong>
            <span className="radio-order-tag">
              {view === 'directory' ? 'Pilih Kapal' : `AI-USS · ${ORDER_LABELS[aiOrder]}`}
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
            title={voiceEnabled ? 'Matikan suara (teks saja)' : 'Nyalakan suara radio'}
          >
            {voiceEnabled ? '🔊' : '🔇'}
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
              stopRadioSpeech();
              onClose();
            }}
            aria-label="Tutup radio HT"
          >
            ×
          </button>
        </div>
      </div>

      {view === 'directory' ? (
        <div className="radio-directory">
          <div className="radio-dir-title">Daftar Kapal Terdeteksi (CH 16)</div>
          {VESSELS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`radio-vessel-card ${v.status === 'online' ? 'is-online' : 'is-disabled'}`}
              disabled={v.status !== 'online'}
              onClick={() => void startCallAiUss()}
            >
              <div>
                <strong>{v.name}</strong>
                <span>{v.callSign} · {v.note}</span>
              </div>
              <span className="radio-call-pill">{v.status === 'online' ? 'Panggil' : '—'}</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="radio-quick-row">
            <button
              type="button"
              className="radio-chip is-back"
              disabled={busy}
              onClick={() => {
                stopRadioSpeech();
                setView('directory');
                setChannel('CH 16');
              }}
            >
              ← Daftar
            </button>
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd.label}
                type="button"
                className="radio-chip"
                disabled={busy}
                onClick={() => void sendRadioMessage(cmd.text)}
              >
                {cmd.label}
              </button>
            ))}
          </div>

          <div className="radio-body" ref={bodyRef}>
            {messages.map((m) => (
              <div key={m.id} className={`radio-msg is-${m.sender}`}>
                <div className="radio-msg-meta">
                  <span>{m.sender === 'player' ? 'Container Voyage' : m.sender === 'ai' ? 'AI-USS' : 'KANAL'}</span>
                  <span>{m.time}</span>
                </div>
                <p>{m.text}</p>
                {m.decision === 'accepted' && <span className="radio-badge is-ok">✓ Diterima</span>}
                {m.decision === 'rejected' && <span className="radio-badge is-no">✕ Ditolak</span>}
              </div>
            ))}

            {typingText !== null && (
              <div className={`radio-msg is-${typingWho} is-typing`}>
                <div className="radio-msg-meta">
                  <span>{typingWho === 'player' ? 'Container Voyage' : 'AI-USS'}</span>
                  <span>berbicara…</span>
                </div>
                <p>
                  {typingText.length === 0 ? '…' : typingText}
                  <span className="calc-caret">▌</span>
                </p>
              </div>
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
              placeholder="Ketik pesan ke AI-USS…"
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
