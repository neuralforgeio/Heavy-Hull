import { useRef } from 'react';
import { useGameStore } from '../store/useGameStore';

const SPOKES = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Roda kemudi kapal 8-jari (navy blue metallic) yang interaktif di HP maupun laptop.
 * - Seret melingkar (touch/mouse) untuk memutar roda kemudi (±150°)
 * - Ikut berputar otomatis saat menekan tombol A / D atau ← / → di keyboard
 * - Ketuk bagian tengah (hub) untuk mengembalikan kemudi ke 0°
 */
export function SteeringWheel() {
  const wheelTarget = useGameStore((s) => s.wheelTarget);
  const setWheelTarget = useGameStore((s) => s.setWheelTarget);
  const setWheelDragging = useGameStore((s) => s.setWheelDragging);
  const nudgeWheelTarget = useGameStore((s) => s.nudgeWheelTarget);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ active: boolean; lastPointerAngle: number; accumulatedRad: number }>({
    active: false,
    lastPointerAngle: 0,
    accumulatedRad: 0,
  });

  const maxVisualDeg = 135;
  // wheelTarget: +1 = kiri (CCW = -deg), -1 = kanan (CW = +deg)
  const rotationDeg = -wheelTarget * maxVisualDeg;

  const getPointerAngle = (clientX: number, clientY: number): number => {
    const el = stageRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return Math.atan2(clientY - cy, clientX - cx);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const angle = getPointerAngle(e.clientX, e.clientY);
    dragStateRef.current = {
      active: true,
      lastPointerAngle: angle,
      accumulatedRad: (-wheelTarget * maxVisualDeg * Math.PI) / 180,
    };
    setWheelDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const angle = getPointerAngle(e.clientX, e.clientY);
    let delta = angle - dragStateRef.current.lastPointerAngle;

    // Tangani perpindahan sudut melewati -PI / +PI
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;

    dragStateRef.current.lastPointerAngle = angle;
    const maxRad = (maxVisualDeg * Math.PI) / 180;
    dragStateRef.current.accumulatedRad = Math.max(
      -maxRad,
      Math.min(maxRad, dragStateRef.current.accumulatedRad + delta)
    );

    const nextTarget = -dragStateRef.current.accumulatedRad / maxRad;
    setWheelTarget(nextTarget);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setWheelDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const rudderLabel =
    Math.abs(wheelTarget) < 0.04
      ? '0°'
      : wheelTarget > 0
        ? `KR ${Math.round(wheelTarget * 35)}°`
        : `KN ${Math.round(Math.abs(wheelTarget) * 35)}°`;

  return (
    <div className="wheel-panel" aria-label="Roda kemudi kapal">
      <div
        ref={stageRef}
        className="wheel-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => setWheelTarget(0)}
        role="slider"
        aria-label="Putar kemudi kiri atau kanan"
        aria-valuemin={-35}
        aria-valuemax={35}
        aria-valuenow={Math.round(-wheelTarget * 35)}
        tabIndex={0}
      >
        <svg
          viewBox="0 0 200 200"
          className="wheel-svg"
          style={{ transform: `rotate(${rotationDeg}deg)` }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="navyMetal" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6e86ad" />
              <stop offset="28%" stopColor="#2c4163" />
              <stop offset="62%" stopColor="#17263d" />
              <stop offset="100%" stopColor="#465e85" />
            </linearGradient>
            <radialGradient id="wheelHub" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#6d86ae" />
              <stop offset="48%" stopColor="#253858" />
              <stop offset="100%" stopColor="#0f1b2e" />
            </radialGradient>
            <linearGradient id="spokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#17253a" />
              <stop offset="42%" stopColor="#627ca6" />
              <stop offset="78%" stopColor="#223452" />
              <stop offset="100%" stopColor="#0f1a2b" />
            </linearGradient>
          </defs>

          {/* 8 jari-jari dan pegangan tirus khas roda kemudi kapal */}
          {SPOKES.map((deg) => (
            <g key={deg} transform={`rotate(${deg} 100 100)`}>
              {/* Pegangan luar */}
              <path
                d="M93.5 14 C93.5 4 106.5 4 106.5 14 L103.5 34 L96.5 34 Z"
                fill="url(#spokeGrad)"
                stroke="#0c1626"
                strokeWidth="1"
              />
              {/* Ring leher pegangan */}
              <rect x="94.5" y="33" width="11" height="4" rx="1.8" fill="#4f6994" />
              {/* Batang jari dalam */}
              <rect x="96.5" y="42" width="7" height="36" rx="2.5" fill="url(#spokeGrad)" />
              <rect x="93" y="49" width="14" height="6" rx="2" fill="#2c4163" stroke="#0f1a2c" strokeWidth="0.8" />
              <circle cx="100" cy="63" r="4.2" fill="#526d99" />
            </g>
          ))}

          {/* Lingkaran rim utama */}
          <circle
            cx="100"
            cy="100"
            r="60"
            fill="none"
            stroke="url(#navyMetal)"
            strokeWidth="16"
          />
          <circle
            cx="100"
            cy="100"
            r="60"
            fill="none"
            stroke="rgba(186, 214, 245, 0.35)"
            strokeWidth="2"
          />
          <circle
            cx="100"
            cy="100"
            r="52.5"
            fill="none"
            stroke="rgba(8, 17, 30, 0.55)"
            strokeWidth="1.5"
          />

          {/* Hub tengah */}
          <circle cx="100" cy="100" r="24" fill="url(#wheelHub)" stroke="#0d1727" strokeWidth="2" />
          <circle cx="100" cy="100" r="15" fill="#1b2c47" stroke="#5c78a3" strokeWidth="1.5" />
          <circle cx="100" cy="100" r="7.5" fill="#2f466b" stroke="#85a1cc" strokeWidth="1" />

          {/* Penanda atas (king spoke marker) supaya arah putaran langsung terbaca */}
          <circle cx="100" cy="40" r="2.8" fill="#38bdf8" />
        </svg>
      </div>
      <div className="wheel-step-bar">
        <button
          type="button"
          className="wheel-step-btn"
          onClick={() => nudgeWheelTarget(5 / 35)}
          title="Belok Kiri 5°"
          aria-label="Tambah kemudi kiri 5 derajat"
        >
          K5
        </button>
        <button
          type="button"
          className="wheel-mid-btn"
          onClick={() => setWheelTarget(0)}
          title="Kemudi Tengah (0°)"
          aria-label="Kembalikan kemudi ke 0 derajat"
        >
          {rudderLabel}
        </button>
        <button
          type="button"
          className="wheel-step-btn"
          onClick={() => nudgeWheelTarget(-5 / 35)}
          title="Belok Kanan 5°"
          aria-label="Tambah kemudi kanan 5 derajat"
        >
          N5
        </button>
      </div>
    </div>
  );
}
