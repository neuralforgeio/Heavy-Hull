import { useEffect } from 'react';
import { GAME_CONFIG } from '../config/gameConfig';
import { useGameStore } from '../store/useGameStore';

/**
 * Menu utama mengambang di sisi kiri layar sehingga kapal kontainer 3D tetap terlihat
 * hidup dan berayun di atas laut Gerstner tepat di sebelah kanan menu.
 */
export function MainMenuOverlay() {
  const screen = useGameStore((s) => s.screen);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setTutorialOpen = useGameStore((s) => s.setTutorialOpen);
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

  return (
    <div className="main-menu-backdrop" role="dialog" aria-label="Menu Utama Container Voyage">
      <div className="main-menu-card">
        <div className="mm-header">
          <div className="mm-eyebrow">Simulasi Kapal Laut 3D</div>
          <h1 className="mm-title">
            {GAME_CONFIG.name} <span>{GAME_CONFIG.version}</span>
          </h1>
          <p className="mm-subtitle">
            Kendalikan kapal kontainer raksasa di lautan Gerstner realistis bersama kapal induk AI-USS dan 5 kapal kontainer lainnya melalui Radio HT.
          </p>
        </div>
        <nav className="mm-actions" aria-label="Pilihan Menu Utama">
          <button
            type="button"
            className="mm-btn mm-btn-primary"
            data-start="true"
            onClick={() => setScreen('playing')}
          >
            <span className="mm-btn-icon" aria-hidden="true">▶</span>
            <span>Mulai Main</span>
          </button>
          <button
            type="button"
            className="mm-btn"
            onClick={() => setSettingsOpen(true)}
          >
            <span className="mm-btn-icon" aria-hidden="true">⚙</span>
            <span>Pengaturan</span>
          </button>
          <button
            type="button"
            className="mm-btn"
            onClick={() => setTutorialOpen(true)}
          >
            <span className="mm-btn-icon" aria-hidden="true">?</span>
            <span>Panduan</span>
          </button>
        </nav>
        <div className="mm-footer">
          <span className="mm-pill">Tampilan: {tplLabel}</span>
          <span className="mm-pill">Bahasa Indonesia</span>
        </div>
      </div>
    </div>
  );
}
