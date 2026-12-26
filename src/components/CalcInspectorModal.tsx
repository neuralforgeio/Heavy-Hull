import { useCallback, useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import type { PhysicsCalcSnapshot } from '../types/game';

interface CalcInspectorModalProps {
  open: boolean;
  onClose: () => void;
}

const LINE_COUNT = 13;
const TOTAL_TICKS = 96; // ~2.8 detik mengetik halus dari atas ke bawah

function FracHalf() {
  return (
    <span className="m-frac" aria-label="1/2">
      <span className="m-num">1</span>
      <span className="m-den">2</span>
    </span>
  );
}

function fmtSigned(n: number, d = 2): string {
  const fixed = Math.abs(n) < 1e-9 ? 0 : n;
  const s = fixed.toFixed(d);
  return fixed >= 0 ? `+${s}` : s;
}

function fmtParen(n: number, d = 2): string {
  const fixed = Math.abs(n) < 1e-9 ? 0 : n;
  return fixed < 0 ? `(${fixed.toFixed(d)})` : fixed.toFixed(d);
}

function fmtNum(n: number, d = 2): string {
  const fixed = Math.abs(n) < 1e-9 ? 0 : n;
  return fixed.toFixed(d);
}

/**
 * Animasi ketik satu per satu per baris dengan `clip-path` sehingga rumus pecahan (½)
 * dan subskrip tetap rapi namun tampil mengalir seperti diketik komputer anjungan.
 */
function TypeLine({
  index,
  tick,
  className = '',
  children,
}: {
  index: number;
  tick: number;
  className?: string;
  children: React.ReactNode;
}) {
  const perLine = TOTAL_TICKS / LINE_COUNT;
  const start = index * perLine;
  const raw = (tick - start) / perLine;
  const p = Math.max(0, Math.min(1, raw));
  const isTyping = raw >= 0 && raw < 1;
  const clipRight = ((1 - p) * 100).toFixed(1);

  if (raw < 0) return null;

  return (
    <div
      className={`calc-typeline ${className} ${isTyping ? 'is-typing' : ''}`}
      style={{ clipPath: p < 1 ? `inset(0 ${clipRight}% 0 0)` : undefined }}
    >
      {children}
      {isTyping && <span className="calc-caret">▌</span>}
    </div>
  );
}

export function CalcInspectorModal({ open, onClose }: CalcInspectorModalProps) {
  const [snap, setSnap] = useState<PhysicsCalcSnapshot>(() => useGameStore.getState().telemetry.calc);
  const [tick, setTick] = useState(0);

  const isDone = tick >= TOTAL_TICKS;

  const takeSnapshot = useCallback(() => {
    setSnap({ ...useGameStore.getState().telemetry.calc });
    setTick(0);
  }, []);

  useEffect(() => {
    if (open) takeSnapshot();
  }, [open, takeSnapshot]);

  useEffect(() => {
    if (!open || isDone) return;
    const timer = window.setInterval(() => {
      setTick((prev) => Math.min(TOTAL_TICKS, prev + 1));
    }, 28);
    return () => window.clearInterval(timer);
  }, [open, isDone]);

  if (!open) return null;

  const fWaterX_N = -0.5 * snap.rhoWater * snap.cdWaterSurge * snap.areaWaterSurge * snap.uMs * Math.abs(snap.uMs);
  const fWaterY_N = -0.5 * snap.rhoWater * snap.cdWaterSway * snap.areaWaterSway * snap.vMs * Math.abs(snap.vMs);
  const tauAirZ = -(snap.kYawQuad * snap.omegaZRad * Math.abs(snap.omegaZRad) + snap.kYawLin * snap.omegaZRad);
  const fWindX_N = -0.5 * snap.rhoAir * snap.cdWindSurge * snap.areaWindSurge * snap.uwMs * Math.abs(snap.uwMs);
  const fWindY_N = -0.5 * snap.rhoAir * snap.cdWindSway * snap.areaWindSway * snap.vwMs * Math.abs(snap.vwMs);
  const tauWind_kNm = (fWindY_N * snap.windLeverArmM) / 1000;

  return (
    <div className="calc-drawer calc-compact" role="dialog" aria-label="Kalkulasi rumus fisika hidrodinamika dan angin">
      <div className="calc-head">
        <div className="calc-title-wrap">
          <span className="calc-badge">Fisika</span>
          <strong>Physics Formula Log</strong>
        </div>
        <button type="button" className="calc-close" onClick={onClose} aria-label="Tutup panel kalkulasi">
          ×
        </button>
      </div>

      <div
        className="calc-sheet calc-sheet-compact"
        onClick={() => {
          if (!isDone) setTick(TOTAL_TICKS);
        }}
        title={isDone ? 'Semua rumus terhitung' : 'Klik untuk lewati animasi ketik'}
      >
        <TypeLine index={0} tick={tick} className="calc-meta-line">
          @ {snap.timestamp} · KEDALAMAN {Math.round(snap.depthM)} m · Angin {snap.windSpeedMs.toFixed(1)} m/s · Arus {snap.currentSpeedKt.toFixed(1)} kn ({Math.round(snap.currentDirDeg)}°)
        </TypeLine>

        <TypeLine index={1} tick={tick} className="calc-sec-mini">
          1. Gaya Air (u = {fmtSigned(snap.uMs, 2)}, v = {fmtSigned(snap.vMs, 2)} m/s)
        </TypeLine>

        <div className="calc-eq-mini">
          <TypeLine index={2} tick={tick} className="calc-math-mini">
            <i>F</i><sub>air,<i>x</i></sub> = −<FracHalf /> <i>ρ</i><sub>air</sub> <i>C</i><sub><i>d</i>,<i>x</i></sub> <i>A</i><sub><i>x</i></sub> <i>u</i>|<i>u</i>|
          </TypeLine>
          <TypeLine index={3} tick={tick} className="calc-sub-mini">
            = −<FracHalf />·{snap.rhoWater}·{snap.cdWaterSurge.toFixed(2)}·{snap.areaWaterSurge}·{fmtParen(snap.uMs, 2)}·|{fmtNum(snap.uMs, 2)}| = <b>{fmtSigned(fWaterX_N / 1000, 3)} kN</b>
          </TypeLine>
        </div>

        <div className="calc-eq-mini">
          <TypeLine index={4} tick={tick} className="calc-math-mini">
            <i>F</i><sub>air,<i>y</i></sub> = −<FracHalf /> <i>ρ</i><sub>air</sub> <i>C</i><sub><i>d</i>,<i>y</i></sub> <i>A</i><sub><i>y</i></sub> <i>v</i>|<i>v</i>|
          </TypeLine>
          <TypeLine index={5} tick={tick} className="calc-sub-mini">
            = −<FracHalf />·{snap.rhoWater}·{snap.cdWaterSway.toFixed(2)}·{snap.areaWaterSway}·{fmtParen(snap.vMs, 2)}·|{fmtNum(snap.vMs, 2)}| = <b>{fmtSigned(fWaterY_N / 1000, 3)} kN</b>
          </TypeLine>
        </div>

        <div className="calc-eq-mini">
          <TypeLine index={6} tick={tick} className="calc-math-mini">
            <i>τ</i><sub>air,<i>z</i></sub> = −<i>k</i><sub><i>r</i></sub> <i>ω</i><sub><i>z</i></sub>|<i>ω</i><sub><i>z</i></sub>| − <i>k</i><sub>lin</sub> <i>ω</i><sub><i>z</i></sub>
          </TypeLine>
          <TypeLine index={7} tick={tick} className="calc-sub-mini">
            = −{snap.kYawQuad.toFixed(1)}·{fmtParen(snap.omegaZRad, 3)}·|{fmtNum(snap.omegaZRad, 3)}| − {snap.kYawLin.toFixed(1)}·{fmtParen(snap.omegaZRad, 3)} = <b>{fmtSigned(tauAirZ, 3)}</b>
          </TypeLine>
        </div>

        <TypeLine index={8} tick={tick} className="calc-sec-mini">
          2. Gaya Angin (u<sub>w</sub> = {fmtSigned(snap.uwMs, 2)}, v<sub>w</sub> = {fmtSigned(snap.vwMs, 2)} m/s)
        </TypeLine>

        <div className="calc-eq-mini">
          <TypeLine index={9} tick={tick} className="calc-math-mini">
            <i>F</i><sub>angin,<i>x</i></sub> = −<FracHalf /> <i>ρ</i><sub>udara</sub> <i>C</i><sub><i>w</i>,<i>x</i></sub> <i>A</i><sub>angin,<i>x</i></sub> <i>u</i><sub><i>w</i></sub>|<i>u</i><sub><i>w</i></sub>|
          </TypeLine>
          <TypeLine index={10} tick={tick} className="calc-sub-mini">
            = −<FracHalf />·{snap.rhoAir}·{snap.cdWindSurge.toFixed(2)}·{snap.areaWindSurge}·{fmtParen(snap.uwMs, 2)}·|{fmtNum(snap.uwMs, 2)}| = <b>{fmtSigned(fWindX_N / 1000, 3)} kN</b>
          </TypeLine>
        </div>

        <div className="calc-eq-mini">
          <TypeLine index={11} tick={tick} className="calc-math-mini">
            <i>F</i><sub>angin,<i>y</i></sub> = −<FracHalf /> <i>ρ</i><sub>udara</sub> <i>C</i><sub><i>w</i>,<i>y</i></sub> <i>A</i><sub>angin,<i>y</i></sub> <i>v</i><sub><i>w</i></sub>|<i>v</i><sub><i>w</i></sub>|
          </TypeLine>
          <TypeLine index={12} tick={tick} className="calc-sub-mini">
            = −<FracHalf />·{snap.rhoAir}·{snap.cdWindSway.toFixed(2)}·{snap.areaWindSway}·{fmtParen(snap.vwMs, 2)}·|{fmtNum(snap.vwMs, 2)}| = <b>{fmtSigned(fWindY_N / 1000, 3)} kN</b> · <i>τ</i><sub><i>w</i></sub> = <b>{fmtSigned(tauWind_kNm, 1)} kNm</b>
          </TypeLine>
        </div>
      </div>

      <div className="calc-foot">
        <div className={`calc-status ${isDone ? 'is-synced' : ''}`}>
          {isDone ? (
            <>
              <span className="calc-check" aria-hidden="true">✓</span>
              <span>Synced (Real-Time)</span>
            </>
          ) : (
            <span>Mengetik… (klik untuk instan)</span>
          )}
        </div>

        <button type="button" className="calc-resample-btn" onClick={takeSnapshot}>
          Re-sample
        </button>
      </div>
    </div>
  );
}
