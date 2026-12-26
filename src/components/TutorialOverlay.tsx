import { useEffect, useState } from 'react';

interface TutorialOverlayProps {
  open: boolean;
  onClose: () => void;
}

function HornMiniIcon() {
  return (
    <svg viewBox="0 0 64 44" className="tut-mini-svg" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="6" width="6" height="19" rx="1" />
        <rect x="10" y="9" width="12" height="13" rx="1" />
        <rect x="22" y="12" width="4" height="7" rx="0.5" />
        <path d="M 26 13 L 40 13 C 48 13 54 10 60 5 L 60 27 C 54 22 48 19 40 19 L 26 19" />
        <line x1="13" y1="22" x2="13" y2="31" />
        <line x1="18" y1="22" x2="18" y2="31" />
        <rect x="9" y="31" width="21" height="9" rx="1" />
      </g>
    </svg>
  );
}

/**
 * Panel Tutorial Interaktif dengan panduan terpisah untuk Laptop/PC dan HP/Mobile,
 * lengkap dengan visual tombol & ikon kontrol.
 */
export function TutorialOverlay({ open, onClose }: TutorialOverlayProps) {
  const [tab, setTab] = useState<'pc' | 'mobile'>('pc');

  useEffect(() => {
    const isTouch =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 820;
    setTab(isTouch ? 'mobile' : 'pc');
  }, [open]);

  if (!open) return null;

  return (
    <div className="tutorial-backdrop" role="dialog" aria-modal="true" aria-label="Panduan kontrol kapal">
      <div className="tutorial-card">
        <div className="tutorial-head">
          <div>
            <h2>Panduan Kontrol Kapal</h2>
            <p className="tutorial-sub">Pilih perangkatmu untuk melihat fungsi setiap tombol</p>
          </div>
          <button
            type="button"
            className="tutorial-close-btn"
            onClick={onClose}
            aria-label="Tutup tutorial"
            title="Tutup tutorial"
          >
            ×
          </button>
        </div>

        <div className="tutorial-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pc'}
            className={`tut-tab ${tab === 'pc' ? 'is-active' : ''}`}
            onClick={() => setTab('pc')}
          >
            Laptop / PC
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mobile'}
            className={`tut-tab ${tab === 'mobile' ? 'is-active' : ''}`}
            onClick={() => setTab('mobile')}
          >
            HP / Mobile
          </button>
        </div>

        {tab === 'pc' ? (
          <div className="tut-grid">
            <div className="tut-item">
              <div className="tut-visual">
                <kbd>W</kbd>
                <kbd>S</kbd>
              </div>
              <div className="tut-text">
                <strong>Throttle Mesin</strong>
                <span>Maju / mundur perlahan (kapal besar butuh waktu membangun laju).</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <kbd>A</kbd>
                <kbd>D</kbd>
              </div>
              <div className="tut-text">
                <strong>Kemudi (Rudder)</strong>
                <span>Belok kiri/kanan. Hanya bekerja saat kapal bergerak atau mesin dorong.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <kbd>Q</kbd>
                <kbd>E</kbd>
              </div>
              <div className="tut-text">
                <strong>Bow Thruster (Depan)</strong>
                <span><code>Q</code> geser kiri, <code>E</code> geser kanan (semburan air keluar di sisi lawan).</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <kbd>F</kbd>
                <kbd>G</kbd>
              </div>
              <div className="tut-text">
                <strong>Stern Thruster (Belakang)</strong>
                <span><code>F</code> geser kiri, <code>G</code> geser kanan. Aktifkan <strong>LOCK</strong> agar sinkron dengan Bow.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <kbd>X</kbd>
                <kbd className="wide">Space</kbd>
              </div>
              <div className="tut-text">
                <strong>STOP Mesin</strong>
                <span>Menurunkan throttle ke 0%. Kapal tetap meluncur pelan karena inersia air.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <kbd>H</kbd>
                <span className="tut-chip horn"><HornMiniIcon /></span>
              </div>
              <div className="tut-text">
                <strong>Klakson Kapal (Horn)</strong>
                <span>Volume menyesuaikan jarak kamera terhadap kapal.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip radar">RADAR</span>
              </div>
              <div className="tut-text">
                <strong>Navigation Radar</strong>
                <span>Tampilkan/sembunyikan radar pendeteksi <strong>AI-USS</strong>, arah angin, & drift COG.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip sync">LOCK</span>
              </div>
              <div className="tut-text">
                <strong>Kunci Sinkron Thruster</strong>
                <span>Saat aktif, menggeser Bow atau Stern akan menggerakkan keduanya barengan (<em>crabbing</em>).</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="tut-grid">
            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip throttle">▲▼</span>
              </div>
              <div className="tut-text">
                <strong>Tuas Throttle (Kanan)</strong>
                <span>Seret ke atas/bawah atau ketuk tombol <strong>PENUH / ½ / STOP / MND</strong>.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip wheel">☸</span>
              </div>
              <div className="tut-text">
                <strong>Roda Kemudi (Tengah)</strong>
                <span>Putar jari melingkar ke kiri/kanan. Kapal belok saat ada aliran dorong.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip thruster">
                  <i className="r" />
                  <i className="g" />
                </span>
              </div>
              <div className="tut-text">
                <strong>Pendorong Haluan & Buritan</strong>
                <span>Geser kiri (merah) atau kanan (hijau). Nilai <strong>tetap bertahan</strong> saat jari dilepas.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip sync">LOCK</span>
              </div>
              <div className="tut-text">
                <strong>Sinkron & Reset (0)</strong>
                <span>Tekan <strong>LOCK</strong> di atas thruster agar depan & belakang geser sejajar; ketuk <strong>0</strong> untuk netral.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip horn"><HornMiniIcon /></span>
              </div>
              <div className="tut-text">
                <strong>Tombol Klakson</strong>
                <span>Ketuk ikon klakson tepat di atas panel throttle untuk membunyikan horn.</span>
              </div>
            </div>

            <div className="tut-item">
              <div className="tut-visual">
                <span className="tut-chip radar">RADAR</span>
              </div>
              <div className="tut-text">
                <strong>Layar Landscape & Radar</strong>
                <span>Mainkan posisi mendatar. Ketuk <strong>RADAR</strong> untuk buka/tutup radar posisi <strong>AI-USS</strong>.</span>
              </div>
            </div>
          </div>
        )}

        <div className="tutorial-foot">
          <span className="tutorial-tip">
            Tip: Kamu bisa membuka lagi panduan ini kapan saja dari tombol <strong>?</strong> putih di kiri atas.
          </span>
          <button type="button" className="tutorial-done-btn" onClick={onClose}>
            Mengerti, Mulai Main
          </button>
        </div>
      </div>
    </div>
  );
}
