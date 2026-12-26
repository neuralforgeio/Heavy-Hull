import { useState } from 'react';
import { GAME_CONFIG } from '../config/gameConfig';
import { getPlayerShipSpec } from '../config/playerShips';
import { useGameStore } from '../store/useGameStore';
import { CalcInspectorModal } from './CalcInspectorModal';
import { HudEditableSlot } from './HudEditableSlot';
import { MarineInstrument } from './MarineInstrument';
import { NavigationRadar } from './NavigationRadar';
import { RadioHtModal } from './RadioHtModal';
import { SeaChartModal } from './SeaChartModal';
import { SteeringWheel } from './SteeringWheel';
import { ThrottleControl } from './ThrottleControl';
import { ThrusterPanel } from './ThrusterPanel';
import { TutorialOverlay } from './TutorialOverlay';

/** Ikon angin bergelombang sesuai referensi untuk tombol Calc. */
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

/** Ikon Handy Talkie (HT) sesuai referensi gambar pengguna. */
function HandyTalkieIcon() {
  return (
    <svg viewBox="0 0 48 64" className="ht-svg" aria-hidden="true">
      {/* Antena & kenop atas */}
      <path d="M 15 20 L 18 6 L 22 6 L 21 20 Z" fill="#1f2937" stroke="#94a3b8" strokeWidth="1.2" />
      <rect x="28" y="13" width="7" height="7" rx="1.5" fill="#111827" stroke="#64748b" strokeWidth="1.1" />
      {/* Lampu LED putih kecil pada antena */}
      <line x1="20.5" y1="12" x2="21.2" y2="16.5" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
      {/* Bodi Handy Talkie hitam */}
      <rect x="12" y="19" width="24" height="39" rx="5" fill="#0f172a" stroke="#64748b" strokeWidth="1.5" />
      {/* 4 kisi speaker */}
      <rect x="16" y="24" width="16" height="2.8" rx="1.4" fill="#64748b" />
      <rect x="16" y="29" width="16" height="2.5" rx="1.25" fill="#334155" />
      <rect x="16" y="33.5" width="16" height="2.5" rx="1.25" fill="#334155" />
      <rect x="16" y="38" width="16" height="2.5" rx="1.25" fill="#334155" />
      {/* Label HT */}
      <text x="24" y="49.5" textAnchor="middle" fill="#e2e8f0" fontSize="6.5" fontWeight="700" fontFamily="serif">
        HT
      </text>
    </svg>
  );
}

export function HudOverlay() {
  const screen = useGameStore((s) => s.screen);
  const hudTemplate = useGameStore((s) => s.hudTemplate);
  const hudEditMode = useGameStore((s) => s.hudEditMode);
  const setHudEditMode = useGameStore((s) => s.setHudEditMode);
  const resetHudTransforms = useGameStore((s) => s.resetHudTransforms);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const tutorialOpen = useGameStore((s) => s.tutorialOpen);
  const setTutorialOpen = useGameStore((s) => s.setTutorialOpen);
  const radioOpen = useGameStore((s) => s.radioOpen);
  const incomingCall = useGameStore((s) => s.incomingCall);
  const activeRadioVesselId = useGameStore((s) => s.activeRadioVesselId);
  const setRadioOpen = useGameStore((s) => s.setRadioOpen);
  const setHornHolding = useGameStore((s) => s.setHornHolding);
  const hornActive = useGameStore((s) => s.hornActive);
  const triggerReset = useGameStore((s) => s.triggerReset);
  const playerDamage = useGameStore((s) => s.telemetry.hullDamagePct);
  const aiDamage = useGameStore((s) => s.aiShip.hullDamagePct);
  const scraping = useGameStore((s) => s.telemetry.scraping);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const selectedShipId = useGameStore((s) => s.selectedPlayerShipId);
  const activeShipName = getPlayerShipSpec(selectedShipId).name;

  const [calcOpen, setCalcOpen] = useState(false);

  if (screen === 'menu') {
    return <TutorialOverlay open={tutorialOpen} onClose={() => setTutorialOpen(false)} />;
  }

  const showReset = playerDamage > 1 || aiDamage > 1;

  return (
    <div
      className={`hud-root ${hudEditMode ? 'is-editing-layout' : ''}`}
      data-hud-template={hudTemplate}
      aria-live="polite"
    >
      {hudEditMode && (
        <div className="hud-editor-banner">
          <span>Geser panel &amp; klik − / + untuk mengubah ukuran ({hudTemplate.toUpperCase()})</span>
          <div className="hud-editor-actions">
            <button type="button" className="hud-ed-btn" onClick={resetHudTransforms}>
              Ulang
            </button>
            <button type="button" className="hud-ed-btn is-done" onClick={() => setHudEditMode(false)}>
              Selesai
            </button>
          </div>
        </div>
      )}

      {/* Bar atas: Brand + ? + Calc + Radio HT + Settings di kiri, RADAR di kanan */}
      <header className="hud-top">
        <div className="hud-top-left">
          <div className="hud-brand-row">
            <div className="hud-card hud-brand">
              <span className="hud-title">{activeShipName}</span>
            </div>
            <button
              type="button"
              className={`hud-cam-btn ${cameraMode === 'first_person' ? 'is-active' : ''}`}
              onClick={() => setCameraMode(cameraMode === 'first_person' ? 'third_person' : 'first_person')}
              title="Ganti kamera Anjungan (First-Person) / 3D (tombol V)"
            >
              {cameraMode === 'first_person' ? '3D' : 'Anjungan'}
            </button>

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
              onClick={() => {
                setCalcOpen((prev) => !prev);
                if (!calcOpen) setRadioOpen(false);
              }}
              aria-label="Buka kalkulasi fisika"
              title="Fisika — Rumus arus, angin & hambatan lambung"
            >
              <WindCalcIcon />
              <span>Fisika</span>
            </button>

            <button
              type="button"
              className={`hud-ht-btn ${radioOpen ? 'is-active' : ''}`}
              onClick={() => {
                const next = !radioOpen;
                setRadioOpen(next);
                if (next) setCalcOpen(false);
              }}
              aria-label="Buka Radio HT"
              title={activeRadioVesselId ? 'Radio HT — Saluran aktif' : 'Radio HT — Pilih saluran kapal'}
            >
              <HandyTalkieIcon />
              <span>HT</span>
              {incomingCall && !radioOpen && (
                <span
                  className={`ht-badge-dot ${incomingCall.urgent ? 'is-urgent' : ''}`}
                  aria-label={incomingCall.urgent ? 'Panggilan darurat tabrakan masuk' : 'Panggilan masuk'}
                />
              )}
            </button>

            <button
              type="button"
              className="hud-gear-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Buka pengaturan"
              title="Pengaturan"
            >
              ⚙
            </button>

            {showReset && (
              <button
                type="button"
                className="hud-reset-btn"
                onClick={triggerReset}
                title="Perbaiki & atur ulang posisi semua kapal"
              >
                Ulang
              </button>
            )}
          </div>

          <CalcInspectorModal open={calcOpen} onClose={() => setCalcOpen(false)} />
          <RadioHtModal open={radioOpen} onClose={() => setRadioOpen(false)} />

          {scraping && (
            <div className="collision-banner">
              GESEKAN / BENTURAN LAMBUNG!
            </div>
          )}
        </div>

        <HudEditableSlot id="radar" label="Radar">
          <NavigationRadar />
        </HudEditableSlot>
      </header>

      {/* Bar bawah: pada PC menyatu sebagai konsol anjungan; pada HP/Mobile terpisah agar kapal lega */}
      <footer className="hud-bottom">
        <div className="bridge-console">
          <HudEditableSlot id="instrument" label="Instrumen" className="slot-inst">
            <MarineInstrument />
          </HudEditableSlot>

          <HudEditableSlot id="wheel" label="Kemudi" className="slot-wheel">
            <div className="bridge-wheel-slot">
              <SteeringWheel />
            </div>
          </HudEditableSlot>

          <HudEditableSlot id="thruster" label="Thruster" className="slot-thruster">
            <ThrusterPanel />
          </HudEditableSlot>

          <HudEditableSlot id="throttle" label="Throttle" className="slot-throttle">
            <div className="hud-throttle-stack">
              <button
                type="button"
                className={`horn-icon-btn ${hornActive ? 'is-ringing' : ''}`}
                data-horn-active={hornActive ? 'true' : 'false'}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setHornHolding(true);
                }}
                onPointerUp={() => setHornHolding(false)}
                onPointerCancel={() => setHornHolding(false)}
                onPointerLeave={() => setHornHolding(false)}
                title="Tahan untuk Klakson Kapal (H)"
                aria-label="Tahan untuk membunyikan klakson kapal"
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
          </HudEditableSlot>
        </div>
      </footer>

      <TutorialOverlay open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
      <SeaChartModal />
      <div className="hud-version-corner" aria-label="Versi aplikasi">
        {GAME_CONFIG.version}
      </div>
    </div>
  );
}
