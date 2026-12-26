import { useState } from 'react';
import { GAME_CONFIG } from '../config/gameConfig';
import { useGameStore } from '../store/useGameStore';
import { CalcInspectorModal } from './CalcInspectorModal';
import { MarineInstrument } from './MarineInstrument';
import { NavigationRadar } from './NavigationRadar';
import { SteeringWheel } from './SteeringWheel';
import { ThrottleControl } from './ThrottleControl';
import { ThrusterPanel } from './ThrusterPanel';
import { TutorialOverlay } from './TutorialOverlay';

/** Ikon angin bergelombang sesuai referensi gambar 1 untuk tombol Calc. */
function WindCalcIcon() {
  return (
    <svg viewBox="0 0 64 64" className="calc-wind-svg" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 10 22 C 18 22, 22 20, 28 16 C 34 11, 30 5, 24 8" />
        <path d="M 10 34 C 24 34, 34 32, 44 26 C 55 19, 52 9, 44 12" />
        <path d="M 10 46 C 20 46, 26 46, 32 50 C 37 54, 32 59, 26 56" />
      </g>
    </svg>
  );
}

export function HudOverlay() {
  const triggerHorn = useGameStore((s) => s.triggerHorn);
  const hornActive = useGameStore((s) => s.hornActive);
  const triggerReset = useGameStore((s) => s.triggerReset);
  const playerDamage = useGameStore((s) => s.telemetry.hullDamagePct);
  const aiDamage = useGameStore((s) => s.aiShip.hullDamagePct);
  const scraping = useGameStore((s) => s.telemetry.scraping);
  const [tutorialOpen, setTutorialOpen] = useState(true);
  const [calcOpen, setCalcOpen] = useState(false);

  const showReset = playerDamage > 1 || aiDamage > 1;

  return (
    <div className="hud-root" aria-live="polite">
      {/* Bar atas: badge nama/versi + tombol ? putih + tombol Calc (ikon angin) di kiri, Radar di kanan */}
      <header className="hud-top">
        <div className="hud-top-left">
          <div className="hud-brand-row">
            <div className="hud-card hud-brand">
              <span className="hud-title">{GAME_CONFIG.name}</span>
              <span className="hud-version">{GAME_CONFIG.version}</span>
            </div>

            <button
              type="button"
              className="hud-help-btn"
              onClick={() => setTutorialOpen(true)}
              aria-label="Buka panduan kontrol"
              title="Buka Tutorial"
            >
              ?
            </button>

            <button
              type="button"
              className={`hud-calc-btn ${calcOpen ? 'is-active' : ''}`}
              onClick={() => setCalcOpen((prev) => !prev)}
              aria-label="Buka kalkulasi fisika"
              title="Calc — Kalkulasi fisika air, angin, dan torsi"
            >
              <WindCalcIcon />
              <span>Calc</span>
            </button>

            {showReset && (
              <button
                type="button"
                className="hud-reset-btn"
                onClick={triggerReset}
                title="Perbaiki & reset posisi kedua kapal"
              >
                Reset Kapal
              </button>
            )}
          </div>

          <CalcInspectorModal open={calcOpen} onClose={() => setCalcOpen(false)} />

          {scraping && (
            <div className="collision-banner">
              GESEKAN / BENTURAN LAMBUNG!
            </div>
          )}
        </div>

        <NavigationRadar />
      </header>

      {/* Bar bawah konsol bridge metalik */}
      <footer className="hud-bottom">
        <div className="bridge-console">
          <MarineInstrument />

          <div className="bridge-wheel-slot">
            <SteeringWheel />
          </div>

          <ThrusterPanel />

          <div className="hud-throttle-stack">
            <button
              type="button"
              className={`horn-icon-btn ${hornActive ? 'is-ringing' : ''}`}
              onClick={triggerHorn}
              title="Klakson Kapal (H)"
              aria-label="Bunyikan klakson kapal"
            >
              <svg viewBox="0 0 64 44" className="horn-svg" aria-hidden="true">
                <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="6" width="6" height="19" rx="1" />
                  <rect x="10" y="9" width="12" height="13" rx="1" />
                  <rect x="22" y="12" width="4" height="7" rx="0.5" />
                  <path d="M 26 13 L 40 13 C 48 13 54 10 60 5 L 60 27 C 54 22 48 19 40 19 L 26 19" />
                  <line x1="13" y1="22" x2="13" y2="31" />
                  <line x1="18" y1="22" x2="18" y2="31" />
                  <rect x="9" y="31" width="21" height="9" rx="1" />
                </g>
              </svg>
            </button>

            <ThrottleControl />
          </div>
        </div>
      </footer>

      <TutorialOverlay open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
    </div>
  );
}
