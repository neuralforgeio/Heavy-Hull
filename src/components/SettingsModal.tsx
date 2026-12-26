import { useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import type { HudTemplate } from '../types/game';

type SettingsTab = 'audio' | 'hud' | 'graphics';

export function SettingsModal() {
  const open = useGameStore((s) => s.settingsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const audio = useGameStore((s) => s.audioSettings);
  const updateAudio = useGameStore((s) => s.updateAudioSettings);
  const hudTemplate = useGameStore((s) => s.hudTemplate);
  const setHudTemplate = useGameStore((s) => s.setHudTemplate);
  const hudEditMode = useGameStore((s) => s.hudEditMode);
  const setHudEditMode = useGameStore((s) => s.setHudEditMode);
  const resetHudTransforms = useGameStore((s) => s.resetHudTransforms);
  const steeringAutoCenter = useGameStore((s) => s.steeringAutoCenter);
  const setSteeringAutoCenter = useGameStore((s) => s.setSteeringAutoCenter);
  const setScreen = useGameStore((s) => s.setScreen);
  const screen = useGameStore((s) => s.screen);

  const [tab, setTab] = useState<SettingsTab>('audio');

  if (!open) return null;

  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const enterHudEditor = () => {
    if (screen !== 'playing') setScreen('playing');
    setSettingsOpen(false);
    setHudEditMode(true);
  };

  const templates: { id: HudTemplate; title: string; desc: string }[] = [
    { id: 'pc', title: 'PC (Desktop)', desc: 'Konsol anjungan penuh menyatu di bagian bawah.' },
    { id: 'mobile', title: 'Mobile (HP Split)', desc: 'Kemudi terpisah di kiri, instrumen & throttle ramping di kanan.' },
    { id: 'tablet', title: 'Tablet', desc: 'Tata letak seimbang dengan panel radar & konsol sedang.' },
  ];

  return (
    <div className="settings-backdrop" role="dialog" aria-label="Pengaturan Game">
      <div className="settings-card">
        <div className="settings-head">
          <h2>Settings</h2>
          <button
            type="button"
            className="calc-close"
            onClick={() => setSettingsOpen(false)}
            aria-label="Tutup pengaturan"
          >
            ×
          </button>
        </div>

        <div className="settings-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audio'}
            className={`settings-tab ${tab === 'audio' ? 'is-active' : ''}`}
            onClick={() => setTab('audio')}
          >
            Suara
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'hud'}
            className={`settings-tab ${tab === 'hud' ? 'is-active' : ''}`}
            onClick={() => setTab('hud')}
          >
            HUD &amp; Kontrol
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'graphics'}
            className={`settings-tab ${tab === 'graphics' ? 'is-active' : ''}`}
            onClick={() => setTab('graphics')}
          >
            Grafis
          </button>
        </div>

        <div className="settings-body">
          {tab === 'audio' && (
            <div className="settings-group">
              <label className="settings-slider-row">
                <div className="settings-slider-label">
                  <span>Volume Utama (Master)</span>
                  <strong>{pct(audio.master)}</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={audio.master}
                  onChange={(e) => updateAudio({ master: Number(e.target.value) })}
                />
              </label>

              <label className="settings-slider-row">
                <div className="settings-slider-label">
                  <span>Mesin Kapal</span>
                  <strong>{pct(audio.engine)}</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={audio.engine}
                  onChange={(e) => updateAudio({ engine: Number(e.target.value) })}
                />
              </label>

              <label className="settings-slider-row">
                <div className="settings-slider-label">
                  <span>Ombak &amp; Laut</span>
                  <strong>{pct(audio.ocean)}</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={audio.ocean}
                  onChange={(e) => updateAudio({ ocean: Number(e.target.value) })}
                />
              </label>

              <label className="settings-slider-row">
                <div className="settings-slider-label">
                  <span>Klakson (Player &amp; AI-USS)</span>
                  <strong>{pct(audio.horn)}</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={audio.horn}
                  onChange={(e) => updateAudio({ horn: Number(e.target.value) })}
                />
              </label>
            </div>
          )}

          {tab === 'hud' && (
            <div className="settings-group">
              <div className="settings-section-label">Template HUD Perangkat</div>
              <div className="hud-template-grid">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`hud-tpl-card ${hudTemplate === tpl.id ? 'is-selected' : ''}`}
                    onClick={() => setHudTemplate(tpl.id)}
                  >
                    <strong>{tpl.title}</strong>
                    <span>{tpl.desc}</span>
                  </button>
                ))}
              </div>

              <div className="settings-action-row">
                <button
                  type="button"
                  className="settings-btn-primary"
                  onClick={enterHudEditor}
                >
                  {hudEditMode ? 'Lanjutkan Edit HUD' : 'Atur Posisi & Ukuran HUD'}
                </button>
                <button
                  type="button"
                  className="settings-btn-ghost"
                  onClick={resetHudTransforms}
                >
                  Reset Posisi
                </button>
              </div>

              <label className="settings-toggle-row">
                <div>
                  <strong>Auto-Center Kemudi (Keyboard Kasual)</strong>
                  <span>
                    Mati (realistis): kemudi menahan sudut terakhir sampai kamu klik <b>0° Midships</b>. Nyala: kemudi kembali perlahan ke 0° saat tombol dilepas.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={steeringAutoCenter}
                  onChange={(e) => setSteeringAutoCenter(e.target.checked)}
                />
              </label>
            </div>
          )}

          {tab === 'graphics' && (
            <div className="settings-coming-soon">
              <span className="coming-badge">Coming Soon</span>
              <strong>Pengaturan Grafis</strong>
              <p>
                Opsi kualitas bayangan, resolusi shader ombak, dan refleksi air sedang disiapkan untuk pembaruan berikutnya.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
