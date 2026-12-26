import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import type { AiOrder, RadioMessage } from '../types/game';

interface RadioHtModalProps {
  open: boolean;
  onClose: () => void;
}

function nowTime(): string {
  return new Date().toTimeString().slice(0, 5);
}

const ORDER_LABELS: Record<AiOrder, string> = {
  patrol: 'Patroli Bebas',
  escort_port: 'Kawal Sisi Kiri',
  escort_starboard: 'Kawal Sisi Kanan',
  escort_ahead: 'Di Depan Haluan',
  keep_clear: 'Jaga Jarak Aman',
};

const QUICK_COMMANDS: { label: string; text: string }[] = [
  { label: 'Kawal Kiri', text: 'AI-USS, mohon bergeser dan kawal dari sisi kiri kapal kami.' },
  { label: 'Kawal Kanan', text: 'AI-USS, mohon bergeser ke sisi kanan lambung kami.' },
  { label: 'Depan Haluan', text: 'AI-USS, tolong ambil posisi di depan haluan kami.' },
  { label: 'Jaga Jarak', text: 'AI-USS, mohon menjauh sedikit dan jaga jarak aman.' },
  { label: 'Patroli Bebas', text: 'AI-USS, terima kasih, silakan lanjut patroli bebas.' },
  { label: 'Cek Status', text: 'AI-USS, laporkan status, haluan, dan kecepatan saat ini.' },
];

function classifyIntent(msg: string): AiOrder | 'status' | 'chat' {
  const s = msg.toLowerCase();
  if (s.includes('status') || s.includes('posisi') || s.includes('lapor') || s.includes('kecepatan') || s.includes('dimana')) {
    return 'status';
  }
  if (s.includes('kiri') || s.includes('port') || s.includes('lambung kiri')) {
    return 'escort_port';
  }
  if (s.includes('kanan') || s.includes('starboard')) {
    return 'escort_starboard';
  }
  if (s.includes('depan') || s.includes('haluan') || s.includes('maju')) {
    return 'escort_ahead';
  }
  if (s.includes('jauh') || s.includes('mundur') || s.includes('jarak') || s.includes('minggir') || s.includes('hindar')) {
    return 'keep_clear';
  }
  if (s.includes('patroli') || s.includes('bebas') || s.includes('selesai') || s.includes('normal')) {
    return 'patrol';
  }
  return 'chat';
}

function buildAiResponse(intent: AiOrder | 'status' | 'chat'): {
  text: string;
  decision: 'accepted' | 'rejected' | 'info';
  nextOrder?: AiOrder;
} {
  const state = useGameStore.getState();
  const ai = state.aiShip;
  const distKm = (ai.distanceMeters / 1000).toFixed(2);
  const dmg = Math.round(ai.hullDamagePct);

  if (intent === 'status') {
    return {
      decision: 'info',
      text: `Diterima. AI-USS di jarak ${distKm} km, baringan ${String(Math.round(ai.bearingDeg)).padStart(3, '0')}°, haluan ${String(Math.round(ai.headingDeg)).padStart(3, '0')}°, laju ${ai.speedKnots.toFixed(1)} kn, kerusakan lambung ${dmg}%. Mode: ${ORDER_LABELS[state.aiOrder]}. Ganti.`,
    };
  }

  if (intent === 'patrol') {
    return {
      decision: 'accepted',
      nextOrder: 'patrol',
      text: 'Siap, dimengerti. AI-USS kembali ke rute patroli bebas. Tetap jaga pandangan di radar. Ganti.',
    };
  }

  if (intent === 'chat') {
    return {
      decision: 'info',
      text: 'AI-USS mendengar di kanal VHF 16. Sampaikan permintaan manuver (kawal sisi kiri, kanan, depan, jaga jarak, atau cek status). Ganti.',
    };
  }

  // Peluang menerima ~65% atau menolak ~35% agar terasa hidup & realistis
  const accepted = Math.random() < 0.65;
  if (!accepted) {
    const reasons: Record<Exclude<AiOrder, 'patrol'>, string[]> = {
      escort_port: [
        'Negatif sementara. Kami tidak bisa merapat ke sisi kiri karena arus silang cukup kuat. Coba minta lagi sebentar lagi. Ganti.',
        'Maaf, ditolak. Jalur sisi kiri terlalu sempit untuk ukuran kapal induk kami saat ini. Ganti.',
      ],
      escort_starboard: [
        'Negatif. Ada angin samping kencang di sektor kanan, kami tetap di rute aman dulu. Ganti.',
        'Maaf belum bisa bergeser ke kanan, kami masih mempertahankan jarak standar navigasi. Ganti.',
      ],
      escort_ahead: [
        'Negatif. Berlayar tepat di depan haluanmu berisiko tinggi bila terjadi perubahan kecepatan mendadak. Ganti.',
        'Maaf ditolak untuk pindah ke depan. Kami tetap memantau dari samping. Ganti.',
      ],
      keep_clear: [
        'Kami sudah menjaga lintasan menghindar sesuai radar, belum perlu menjauh lebih ekstrem. Ganti.',
      ],
    };
    const pool = reasons[intent];
    return {
      decision: 'rejected',
      text: pool[Math.floor(Math.random() * pool.length)],
    };
  }

  const okTexts: Record<Exclude<AiOrder, 'patrol'>, string> = {
    escort_port: 'Diterima! AI-USS mulai bermanuver menuju sisi kiri (port) kapal Anda untuk pengawalan. Ganti.',
    escort_starboard: 'Diterima! AI-USS mengubah haluan untuk mengawal di sisi kanan (starboard) Anda. Ganti.',
    escort_ahead: 'Roger! AI-USS bergerak mengambil posisi di depan haluan Anda dengan jarak aman. Ganti.',
    keep_clear: 'Dimengerti! AI-USS menjauh dan memperlebar jarak aman dari kapal Anda. Ganti.',
  };

  return {
    decision: 'accepted',
    nextOrder: intent,
    text: okTexts[intent],
  };
}

/**
 * Panel komunikasi Radio VHF / Handy Talkie (HT) ke AI-USS:
 * menampilkan teks bergantian dengan animasi ketik, kemungkinan terima/tolak,
 * serta langsung menggerakkan AI-USS bila permintaan disetujui.
 */
export function RadioHtModal({ open, onClose }: RadioHtModalProps) {
  const aiOrder = useGameStore((s) => s.aiOrder);
  const setAiOrder = useGameStore((s) => s.setAiOrder);

  const [messages, setMessages] = useState<RadioMessage[]>([
    {
      id: 1,
      sender: 'system',
      text: 'Kanal VHF 16 terhubung dengan AI-USS (CVN-65). Pilih perintah cepat atau ketik pesan.',
      time: nowTime(),
    },
  ]);
  const [input, setInput] = useState('');
  const [typingText, setTypingText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const msgIdRef = useRef(2);
  const bodyRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, typingText, open]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  if (!open) return null;

  const sendRadioMessage = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || busy) return;

    const playerMsg: RadioMessage = {
      id: msgIdRef.current++,
      sender: 'player',
      text: clean,
      time: nowTime(),
    };
    setMessages((prev) => [...prev, playerMsg]);
    setInput('');
    setBusy(true);
    setTypingText('');

    const intent = classifyIntent(clean);
    const reply = buildAiResponse(intent);

    // Tunggu sebentar seolah operator AI-USS mendengar & mulai mengetik
    window.setTimeout(() => {
      let idx = 0;
      timerRef.current = window.setInterval(() => {
        idx += 2;
        if (idx >= reply.text.length) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          setTypingText(null);
          setMessages((prev) => [
            ...prev,
            {
              id: msgIdRef.current++,
              sender: 'ai',
              text: reply.text,
              time: nowTime(),
              decision: reply.decision,
            },
          ]);
          if (reply.nextOrder) setAiOrder(reply.nextOrder);
          setBusy(false);
        } else {
          setTypingText(reply.text.slice(0, idx));
        }
      }, 24);
    }, 650);
  };

  return (
    <div className="radio-drawer" role="dialog" aria-label="Komunikasi Radio HT dengan AI-USS">
      <div className="radio-head">
        <div className="radio-title-wrap">
          <span className="radio-led" aria-hidden="true" />
          <div>
            <strong>Radio HT · AI-USS</strong>
            <span className="radio-order-tag">Mode: {ORDER_LABELS[aiOrder]}</span>
          </div>
        </div>
        <button type="button" className="calc-close" onClick={onClose} aria-label="Tutup radio HT">
          ×
        </button>
      </div>

      <div className="radio-quick-row">
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd.label}
            type="button"
            className="radio-chip"
            disabled={busy}
            onClick={() => sendRadioMessage(cmd.text)}
          >
            {cmd.label}
          </button>
        ))}
      </div>

      <div className="radio-body" ref={bodyRef}>
        {messages.map((m) => (
          <div
            key={m.id}
            className={`radio-msg is-${m.sender} ${m.decision ? `is-${m.decision}` : ''}`}
          >
            <div className="radio-msg-meta">
              <span>{m.sender === 'player' ? 'Anda (Kapal Kontainer)' : m.sender === 'ai' ? 'AI-USS' : 'SISTEM'}</span>
              <span>{m.time}</span>
            </div>
            <p>{m.text}</p>
            {m.decision === 'accepted' && <span className="radio-badge is-ok">✓ Diterima</span>}
            {m.decision === 'rejected' && <span className="radio-badge is-no">✕ Ditolak</span>}
          </div>
        ))}

        {typingText !== null && (
          <div className="radio-msg is-ai is-typing">
            <div className="radio-msg-meta">
              <span>AI-USS</span>
              <span>{typingText.length === 0 ? 'menerima sinyal…' : 'membalas…'}</span>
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
          sendRadioMessage(input);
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
    </div>
  );
}
