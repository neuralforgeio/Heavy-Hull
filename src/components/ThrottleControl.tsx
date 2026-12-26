import { useRef } from 'react';
import { useGameStore } from '../store/useGameStore';

function getTelegraphLabel(throttle: number): string {
  if (throttle > 0.78) return 'PENUH MAJU';
  if (throttle > 0.42) return 'SETENGAH MAJU';
  if (throttle > 0.08) return 'PELAN MAJU';
  if (throttle < -0.5) return 'PENUH MUNDUR';
  if (throttle < -0.08) return 'PELAN MUNDUR';
  return 'BERHENTI';
}

// Skala persentase MCR (Maximum Continuous Rating) khas Engine Order Telegraph kapal niaga
const SCALE_MARKS = [
  { label: '100', y: 26, color: '#10b981' },
  { label: '75', y: 39, color: '#334155' },
  { label: '50', y: 52, color: '#059669' },
  { label: '25', y: 65, color: '#334155' },
  { label: '0', y: 78, color: '#0f172a' },
  { label: '-25', y: 91, color: '#334155' },
  { label: '-50', y: 104, color: '#d97706' },
  { label: '-75', y: 117, color: '#334155' },
  { label: '-100', y: 130, color: '#ea580c' },
] as const;

const PRESETS = [
  { label: 'PENUH', value: 1, title: 'Maju Penuh (100%)' },
  { label: '½', value: 0.5, title: 'Half Ahead (50%)' },
  { label: 'STOP', value: 0, title: 'Berhenti (X / Spasi)' },
  { label: 'MND', value: -0.75, title: 'Mundur (-75%)' },
] as const;

/**
 * Tuas throttle tampak depan lengkap dengan angka skala persen daya mesin (MCR 100..0..-100).
 */
export function ThrottleControl() {
  const throttleTarget = useGameStore((s) => s.throttleTarget);
  const setThrottleTarget = useGameStore((s) => s.setThrottleTarget);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const percent = Math.round(throttleTarget * 100);
  const label = getTelegraphLabel(throttleTarget);
  const isAhead = percent > 0;
  const isAstern = percent < 0;

  const knobCenterY = 78 - throttleTarget * 52;
  const knobScale = 1 + throttleTarget * 0.08;
  const rodTop = Math.min(knobCenterY, 78);
  const rodHeight = Math.max(6, Math.abs(78 - knobCenterY));

  const updateFromPointerY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const topPad = 18;
    const bottomPad = 18;
    const usableHeight = Math.max(1, rect.height - topPad - bottomPad);
    const ratio = (clientY - (rect.top + topPad)) / usableHeight;
    const clamped = Math.max(0, Math.min(1, ratio));
    const value = 1 - clamped * 2;
    setThrottleTarget(Math.abs(value) < 0.05 ? 0 : value);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointerY(e.clientY);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromPointerY(e.clientY);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <section className="hud-card chrome-throttle-panel" aria-label="Kontrol tuas gas mesin">
      <div className="throttle-header">
        <span className="metric-label">Gas Mesin</span>
        <span className={`throttle-order ${isAhead ? 'is-ahead' : isAstern ? 'is-astern' : ''}`}>
          {label} ({percent > 0 ? `+${percent}%` : `${percent}%`})
        </span>
      </div>

      <div className="chrome-lever-row">
        <div
          ref={trackRef}
          className="chrome-lever-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role="slider"
          aria-label="Tuas gas maju mundur"
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={percent}
          tabIndex={0}
        >
          <svg viewBox="0 0 132 156" className="chrome-lever-svg" aria-hidden="true">
            <defs>
              <linearGradient id="frontChromePlate" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#94a3b8" />
                <stop offset="18%" stopColor="#f1f5f9" />
                <stop offset="48%" stopColor="#cbd5e1" />
                <stop offset="80%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#64748b" />
              </linearGradient>
              <linearGradient id="slotBg" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#05131f" />
                <stop offset="50%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#05131f" />
              </linearGradient>
              <linearGradient id="frontChromeRod" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#64748b" />
                <stop offset="40%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
              <linearGradient id="frontRedHandle" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ef4444" />
                <stop offset="38%" stopColor="#dc2626" />
                <stop offset="78%" stopColor="#991b1b" />
                <stop offset="100%" stopColor="#450a0a" />
              </linearGradient>
            </defs>

            {/* Plate krom utama */}
            <rect
              x="28"
              y="10"
              width="76"
              height="136"
              rx="18"
              fill="url(#frontChromePlate)"
              stroke="#475569"
              strokeWidth="1.4"
            />

            {/* Garis skala & angka persentase daya mesin (100, 50, 0, -50, -100) */}
            {SCALE_MARKS.map((mark) => {
              const isMajor = ['100', '50', '0', '-50', '-100'].includes(mark.label);
              return (
                <g key={mark.label}>
                  <line
                    x1={isMajor ? 45 : 49}
                    y1={mark.y}
                    x2={55}
                    y2={mark.y}
                    stroke={mark.color}
                    strokeWidth={isMajor ? 2.1 : 1.2}
                    strokeLinecap="round"
                  />
                  <line
                    x1={77}
                    y1={mark.y}
                    x2={isMajor ? 87 : 83}
                    y2={mark.y}
                    stroke={mark.color}
                    strokeWidth={isMajor ? 2.1 : 1.2}
                    strokeLinecap="round"
                  />
                  {isMajor && (
                    <>
                      <text
                        x="23"
                        y={mark.y + 3}
                        textAnchor="end"
                        fill="#e2e8f0"
                        fontSize="8.5"
                        fontWeight="700"
                      >
                        {mark.label}
                      </text>
                      <text
                        x="109"
                        y={mark.y + 3}
                        textAnchor="start"
                        fill="#cbd5e1"
                        fontSize="8.5"
                        fontWeight="700"
                      >
                        {mark.label}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            {/* Slot vertikal */}
            <rect
              x="57"
              y="20"
              width="18"
              height="116"
              rx="9"
              fill="url(#slotBg)"
              stroke="#334155"
              strokeWidth="1.2"
            />

            {/* Bar indikator isi jalur */}
            {Math.abs(throttleTarget) > 0.02 && (
              <rect
                x="61"
                y={throttleTarget >= 0 ? knobCenterY : 78}
                width="10"
                height={Math.abs(78 - knobCenterY)}
                rx="5"
                fill={throttleTarget >= 0 ? '#10b981' : '#f59e0b'}
                opacity="0.75"
              />
            )}

            {/* Batang baja krom */}
            <rect
              x="61.5"
              y={rodTop}
              width="9"
              height={rodHeight}
              rx="4"
              fill="url(#frontChromeRod)"
              stroke="#334155"
              strokeWidth="0.9"
            />

            {/* Gagang merah tampak depan */}
            <g transform={`translate(66, ${knobCenterY}) scale(${knobScale})`}>
              <rect x="-24" y="-8" width="48" height="22" rx="9" fill="rgba(0,0,0,0.34)" />
              <rect
                x="-24"
                y="-11"
                width="48"
                height="20"
                rx="8"
                fill="url(#frontRedHandle)"
                stroke="#450a0a"
                strokeWidth="1.2"
              />
              <rect x="-18" y="-7.5" width="36" height="4.5" rx="2.2" fill="#fecaca" opacity="0.32" />
              <line x1="-10" y1="0" x2="10" y2="0" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
            </g>
          </svg>
        </div>

        <div className="chrome-presets">
          {PRESETS.map((preset) => {
            const isActive = Math.abs(throttleTarget - preset.value) < 0.08;
            return (
              <button
                key={preset.label}
                type="button"
                title={preset.title}
                className={`preset-btn ${isActive ? 'is-active' : ''} ${preset.value === 0 ? 'is-stop' : ''}`}
                onClick={() => setThrottleTarget(preset.value)}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
