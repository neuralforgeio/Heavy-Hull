import { useEffect } from 'react';
import { GAME_CONFIG } from '../config/gameConfig';
import { PLAYER_SHIPS } from '../config/playerShips';
import { useGameStore } from '../store/useGameStore';
import { unlockRadioAudio } from '../utils/radioVoice';

/**
 * Menu utama mengambang dengan pemilih kapal GRATIS (6 kapal termasuk KRI Golok 688 TNI AL!).
 */
export function MainMenuOverlay() {
  const screen = useGameStore((s) => s.screen);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setTutorialOpen = useGameStore((s) => s.setTutorialOpen);
  const selectedShipId = useGameStore((s) => s.selectedPlayerShipId);
  const setSelectedShipId = useGameStore((s) => s.setSelectedPlayerShipId);
  const hudTemplate = useGameStore((s) => s.hudTemplate);

  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      setScreen('playing');
    }
  }, [setScreen]);

  if (screen !== 'menu') return null;
  const tplLabel = hudTemplate === 'mobile' ? 'HP' : hudTemplate === 'tablet' ? 'Tablet' : 'Laptop';

  const handlePlay = () => {
    unlockRadioAudio();
    setScreen('playing');
  };

  return (
    <div className="main-menu-backdrop" role="dialog" aria-label="Menu Utama Container Voyage">
      <div className="main-menu-card">
        <div className="mm-header">
          <div className="mm-eyebrow">Simulasi Kapal Laut 3D · Nusantara</div>
          <h1 className="mm-title">{GAME_CONFIG.name}</h1>
          <p className="mm-subtitle">
            Pilih kapal bebas, navigasi 5 pelabuhan Indonesia via Peta SOLAS, &amp; koordinasi lewat Radio HT neural Bahasa Indonesia.
          </p>
        </div>

        {/* Pemilih Kapal Gratis */}
        <div className="mm-ship-picker" aria-label="Pilih Kapal">
          <div className="mm-ship-label">Pilih Kapal Anda (Gratis)</div>
          <div className="mm-ship-grid">
            {PLAYER_SHIPS.map((ship) => {
              const active = selectedShipId === ship.id;
              return (
                <button
                  key={ship.id}
                  type="button"
                  className={`mm-ship-card ${active ? 'is-active' : ''}`}
                  onClick={() => setSelectedShipId(ship.id)}
                >
                  <span className="mm-ship-dot" style={{ background: ship.badgeColor }} />
                  <div>
                    <strong>{ship.name}</strong>
                    <span>{ship.roleLabel}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <nav className="mm-actions" aria-label="Pilihan Menu Utama">
          <button type="button" className="mm-btn mm-btn-primary" data-start="true" onClick={handlePlay}>
            <span className="mm-btn-icon" aria-hidden="true">▶</span>
            <span>Mulai Berlayar</span>
          </button>
          <button type="button" className="mm-btn" onClick={() => setSettingsOpen(true)}>
            <span className="mm-btn-icon" aria-hidden="true">⚙</span>
            <span>Pengaturan</span>
          </button>
          <button type="button" className="mm-btn" onClick={() => setTutorialOpen(true)}>
            <span className="mm-btn-icon" aria-hidden="true">?</span>
            <span>Panduan</span>
          </button>
        </nav>

        <div className="mm-footer">
          <span className="mm-pill">Tampilan: {tplLabel}</span>
          <span className="mm-pill">Bahasa Indonesia</span>
          <span className="mm-pill">{GAME_CONFIG.version}</span>
        </div>
      </div>
    </div>
  );
}
