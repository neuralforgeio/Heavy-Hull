import { useProgress } from '@react-three/drei';
import { GAME_CONFIG } from '../config/gameConfig';

export function LoadingScreen() {
  const { active, progress } = useProgress();

  if (!active && progress >= 100) return null;

  return (
    <div className={`loading-screen ${active ? '' : 'is-hidden'}`} role="status">
      <div className="loading-box">
        <div className="loading-title">
          {GAME_CONFIG.name} <span>{GAME_CONFIG.version}</span>
        </div>
        <p className="loading-sub">Memuat model kapal 3D &amp; lautan…</p>
        <div className="loading-bar">
          <div className="loading-bar-fill" style={{ width: `${Math.min(100, Math.round(progress))}%` }} />
        </div>
        <div className="loading-pct">{Math.round(progress)}%</div>
      </div>
    </div>
  );
}
