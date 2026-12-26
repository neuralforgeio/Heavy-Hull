import { useGameStore } from '../store/useGameStore';

interface ThrusterGaugeProps {
  label: string;
  keyHint: string;
  value: number;
  actual: number;
  onChange: (next: number) => void;
}

function ThrusterGauge({ label, keyHint, value, actual, onChange }: ThrusterGaugeProps) {
  const pct = Math.round(value * 100);
  const actualPct = Math.round(actual * 100);
  const pointerLeft = 50 + value * 44;

  return (
    <div className="bridge-thruster-unit">
      <div className="bridge-thruster-head">
        <span>
          {label} <em className="thruster-key-hint">{keyHint}</em>
        </span>
        <button
          type="button"
          className="thruster-zero-btn"
          onClick={() => onChange(0)}
          title={`Reset ${label} thruster ke 0%`}
        >
          0
        </button>
      </div>

      <div className="bridge-thruster-gauge">
        <div className="thruster-bg-red" aria-hidden="true" />
        <div className="thruster-bg-green" aria-hidden="true" />
        <div className="thruster-ticks" aria-hidden="true" />
        <div
          className="thruster-ship-marker"
          style={{ left: `${pointerLeft}%` }}
          aria-hidden="true"
        />
        <input
          type="range"
          min={-100}
          max={100}
          step={5}
          value={pct}
          onChange={(e) => {
            const raw = Number(e.target.value) / 100;
            onChange(Math.abs(raw) < 0.04 ? 0 : raw);
          }}
          onDoubleClick={() => onChange(0)}
          className="thruster-input"
          aria-label={`${label} thruster kiri kanan`}
        />
      </div>

      <div className={`bridge-led-sm ${pct > 0 ? 'is-green' : pct < 0 ? 'is-red' : ''}`}>
        {pct === 0 ? '0%' : pct > 0 ? `R ${pct}%` : `L ${Math.abs(pct)}%`}
        {Math.abs(actualPct - pct) >= 4 && (
          <span className="thruster-actual-tag"> ({actualPct}%)</span>
        )}
      </div>
    </div>
  );
}

/**
 * Dual Lateral Thruster Console (atas = BOW Q/E, bawah = STERN F/G).
 * - Tombol LOCK/SYNC di atas menyinkronkan BOW & STERN bersamaan untuk gerak horizontal sejajar.
 * - Saat dilepas, nilai tetap bertahan pada persenan terakhir.
 */
export function ThrusterPanel() {
  const bowThrust = useGameStore((s) => s.bowThrust);
  const sternThrust = useGameStore((s) => s.sternThrust);
  const bowActual = useGameStore((s) => s.telemetry.bowActualThrust);
  const sternActual = useGameStore((s) => s.telemetry.sternActualThrust);
  const thrusterSync = useGameStore((s) => s.thrusterSync);
  const setBowThrust = useGameStore((s) => s.setBowThrust);
  const setSternThrust = useGameStore((s) => s.setSternThrust);
  const toggleThrusterSync = useGameStore((s) => s.toggleThrusterSync);

  return (
    <section className="bridge-module thruster-module" aria-label="Kontrol Bow dan Stern Thruster">
      <button
        type="button"
        className={`thruster-sync-btn ${thrusterSync ? 'is-locked' : ''}`}
        onClick={toggleThrusterSync}
        title="Kunci sinkron Bow & Stern untuk gerak horizontal sejajar (crabbing)"
        aria-pressed={thrusterSync}
      >
        <svg viewBox="0 0 16 16" className="sync-icon" aria-hidden="true">
          {thrusterSync ? (
            <path
              d="M5 7V5a3 3 0 0 1 6 0v2h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1Zm2 0h2V5a1 1 0 1 0-2 0v2Z"
              fill="currentColor"
            />
          ) : (
            <path
              d="M5 7V5a3 3 0 0 1 5.9-.7l-1.9.4A1 1 0 0 0 7 5v2h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1Z"
              fill="currentColor"
            />
          )}
        </svg>
        <span>{thrusterSync ? 'LOCK ON' : 'LOCK SYNC'}</span>
      </button>

      <ThrusterGauge label="BOW" keyHint="Q/E" value={bowThrust} actual={bowActual} onChange={setBowThrust} />
      <ThrusterGauge label="STERN" keyHint="F/G" value={sternThrust} actual={sternActual} onChange={setSternThrust} />
    </section>
  );
}
