import { useState } from 'react';

interface OrientationLockable {
  lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
}

/**
 * Overlay ajakan putar layar ke mode LANDSCAPE saat dibuka di HP/perangkat sentuh dalam posisi portrait.
 * Tombol "Putar ke Landscape" juga mencoba mengaktifkan fullscreen + Screen Orientation API (Android Chrome).
 */
export function RotateDeviceOverlay() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const tryLockLandscape = async () => {
    try {
      const rootEl = document.documentElement;
      if (rootEl.requestFullscreen && !document.fullscreenElement) {
        await rootEl.requestFullscreen();
      }
      const orientation = screen.orientation as unknown as OrientationLockable | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Browser tertentu (mis. iOS Safari) menolak kunci orientasi otomatis — pengguna cukup memutar HP secara manual.
    }
  };

  return (
    <div className="rotate-overlay" role="dialog" aria-modal="true" aria-label="Putar layar ke landscape">
      <div className="rotate-card">
        <div className="rotate-icon-wrap" aria-hidden="true">
          <svg viewBox="0 0 64 64" className="rotate-icon">
            <rect
              x="20"
              y="10"
              width="24"
              height="44"
              rx="4"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
            />
            <circle cx="32" cy="47" r="2" fill="currentColor" />
          </svg>
        </div>
        <h2>Putar Layar ke Landscape</h2>
        <p>Putar HP Anda ke posisi mendatar agar kontrol kemudi dan tuas throttle nyaman dimainkan.</p>
        <div className="rotate-actions">
          <button type="button" className="rotate-btn primary" onClick={() => void tryLockLandscape()}>
            Aktifkan Landscape
          </button>
          <button type="button" className="rotate-btn ghost" onClick={() => setDismissed(true)}>
            Lanjut Portrait
          </button>
        </div>
      </div>
    </div>
  );
}
