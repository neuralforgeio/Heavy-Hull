import { GAME_CONFIG } from '../config/gameConfig';
import { HUD_MAX_SCALE, HUD_MIN_SCALE, useGameStore } from '../store/useGameStore';

const RADAR_MAX_RANGE_METERS = 1500;
const RADAR_RADIUS_PX = 52;

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/**
 * Navigation Radar Indicator real-time (North-Up):
 * - Dilengkapi tombol cepat perkecil/perbesar (`−` / `+`, skala sampai 35%!) dan mode `Mini` 1-klik.
 * - Menampilkan blip AI-USS + status AVOIDING / ASSIST / SINKING serta thruster aktif.
 */
export function NavigationRadar() {
  const radarOpen = useGameStore((s) => s.radarOpen);
  const radarMini = useGameStore((s) => s.radarMini);
  const setRadarMini = useGameStore((s) => s.setRadarMini);
  const radarScale = useGameStore((s) => s.hudTransforms.radar.scale);
  const updateHudTransform = useGameStore((s) => s.updateHudTransform);
  const tel = useGameStore((s) => s.telemetry);
  const ai = useGameStore((s) => s.aiShip);

  if (!radarOpen) return null;

  const dxMeters = (ai.posX - tel.posX) * GAME_CONFIG.worldMetersPerUnit;
  const dzMeters = (ai.posZ - tel.posZ) * GAME_CONFIG.worldMetersPerUnit;
  const scale = RADAR_RADIUS_PX / RADAR_MAX_RANGE_METERS;
  let blipX = -dxMeters * scale;
  let blipY = -dzMeters * scale;
  const r = Math.hypot(blipX, blipY);
  if (r > RADAR_RADIUS_PX - 3) {
    const ratio = (RADAR_RADIUS_PX - 3) / r;
    blipX *= ratio;
    blipY *= ratio;
  }

  const cx = 64;
  const cy = 64;
  const playerRot = tel.headingDeg;
  const aiRot = ai.headingDeg;

  const predPoints: string[] = [];
  if (Math.hypot(tel.vxWorld, tel.vzWorld) > 0.2) {
    let px = 0;
    let pz = 0;
    let hRad = (-tel.headingDeg * Math.PI) / 180;
    const speedMag = Math.hypot(tel.vxWorld, tel.vzWorld);
    const stepSec = 5;
    predPoints.push(`${cx},${cy}`);
    for (let s = 1; s <= 9; s++) {
      hRad += tel.yawRateRad * stepSec;
      px += Math.sin(hRad) * speedMag * stepSec;
      pz += Math.cos(hRad) * speedMag * stepSec;
      const sx = cx - px * GAME_CONFIG.worldMetersPerUnit * scale;
      const sy = cy - pz * GAME_CONFIG.worldMetersPerUnit * scale;
      const dist = Math.hypot(sx - cx, sy - cy);
      if (dist > RADAR_RADIUS_PX - 2) break;
      predPoints.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
  }

  const cogRad = (tel.cogDeg * Math.PI) / 180;
  const cogLen = Math.min(34, 14 + Math.abs(tel.sogKnots) * 0.9);
  const cogX = cx + Math.sin(cogRad) * cogLen;
  const cogY = cy - Math.cos(cogRad) * cogLen;

  const aiStatusColor = ai.avoiding || ai.sinking ? '#ef4444' : ai.assisting ? '#38bdf8' : '#f59e0b';
  const aiStatusLabel = ai.sinking
    ? 'SINKING'
    : ai.avoiding
      ? 'AVOIDING'
      : ai.assisting
        ? 'ASSIST'
        : `${ai.speedKnots.toFixed(1)} kn`;

  if (radarMini) {
    return (
      <aside
        className="radar-panel is-mini"
        aria-label="Navigation radar mode mini"
        data-radar-mini="true"
      >
        <div className="radar-mini-row">
          <span className="radar-mini-dot" style={{ background: aiStatusColor }} />
          <div className="radar-mini-info">
            <strong>{ai.name}</strong>
            <span>
              {formatDistance(ai.distanceMeters)} · {String(Math.round(ai.bearingDeg)).padStart(3, '0')}°
            </span>
          </div>
          <button
            type="button"
            className="radar-ctrl-btn"
            onClick={() => setRadarMini(false)}
            aria-label="Perbesar tampilan radar penuh"
            title="Tampilkan radar penuh"
          >
            ⤢
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="radar-panel"
      aria-label="Navigation radar pendeteksi kapal lain"
      data-radar-mini="false"
      data-radar-scale={radarScale.toFixed(2)}
    >
      <div className="radar-head">
        <span>NAV RADAR</span>
        <div className="radar-head-tools">
          <button
            type="button"
            className="radar-ctrl-btn"
            onClick={() => updateHudTransform('radar', { scale: Math.max(HUD_MIN_SCALE, radarScale - 0.12) })}
            disabled={radarScale <= HUD_MIN_SCALE}
            aria-label="Perkecil ukuran radar"
            title={`Perkecil radar (${Math.round(radarScale * 100)}%)`}
          >
            −
          </button>
          <button
            type="button"
            className="radar-ctrl-btn"
            onClick={() => updateHudTransform('radar', { scale: Math.min(HUD_MAX_SCALE, radarScale + 0.12) })}
            disabled={radarScale >= HUD_MAX_SCALE}
            aria-label="Perbesar ukuran radar"
            title={`Perbesar radar (${Math.round(radarScale * 100)}%)`}
          >
            +
          </button>
          <button
            type="button"
            className="radar-ctrl-btn"
            onClick={() => setRadarMini(true)}
            aria-label="Lipat radar ke mode mini"
            title="Mode radar mini"
          >
            ▁
          </button>
        </div>
      </div>

      <svg viewBox="0 0 128 128" className="radar-svg" aria-hidden="true">
        <defs>
          <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#09291e" />
            <stop offset="70%" stopColor="#041812" />
            <stop offset="100%" stopColor="#020c09" />
          </radialGradient>
        </defs>
        <circle cx={cx} cy={cy} r={56} fill="url(#radarBg)" stroke="#475569" strokeWidth="3" />
        <circle cx={cx} cy={cy} r={RADAR_RADIUS_PX * (1 / 3)} fill="none" stroke="rgba(74, 222, 128, 0.25)" strokeWidth="0.8" />
        <circle cx={cx} cy={cy} r={RADAR_RADIUS_PX * (2 / 3)} fill="none" stroke="rgba(74, 222, 128, 0.25)" strokeWidth="0.8" />
        <circle cx={cx} cy={cy} r={RADAR_RADIUS_PX} fill="none" stroke="rgba(74, 222, 128, 0.4)" strokeWidth="1" />
        <line x1={cx} y1={cy - RADAR_RADIUS_PX} x2={cx} y2={cy + RADAR_RADIUS_PX} stroke="rgba(74, 222, 128, 0.18)" strokeWidth="0.8" />
        <line x1={cx - RADAR_RADIUS_PX} y1={cy} x2={cx + RADAR_RADIUS_PX} y2={cy} stroke="rgba(74, 222, 128, 0.18)" strokeWidth="0.8" />
        <text x={cx} y={12} textAnchor="middle" fill="#86efac" fontSize="8" fontWeight="800">N</text>
        <text x={118} y={cy + 3} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">E</text>
        <text x={cx} y={121} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">S</text>
        <text x={10} y={cy + 3} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">W</text>
        <g transform={`rotate(${tel.windDirDeg} ${cx} ${cy})`}>
          <polygon points={`${cx},17 ${cx - 4},10 ${cx + 4},10`} fill="#38bdf8" stroke="#0f172a" strokeWidth="0.5" />
        </g>
        <g transform={`rotate(${tel.currentDirDeg} ${cx} ${cy})`}>
          <line x1={cx} y1={18} x2={cx} y2={10} stroke="#fbbf24" strokeWidth="1.8" />
          <polygon points={`${cx},9 ${cx - 3.2},14 ${cx + 3.2},14`} fill="#fbbf24" />
        </g>
        <g className="radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <path
            d={`M ${cx} ${cy} L ${cx} ${cy - RADAR_RADIUS_PX} A ${RADAR_RADIUS_PX} ${RADAR_RADIUS_PX} 0 0 1 ${cx + 22} ${cy - 47} Z`}
            fill="rgba(74, 222, 128, 0.22)"
          />
          <line x1={cx} y1={cy} x2={cx} y2={cy - RADAR_RADIUS_PX} stroke="#4ade80" strokeWidth="1.2" opacity="0.8" />
        </g>
        {predPoints.length >= 2 && (
          <polyline
            points={predPoints.join(' ')}
            fill="none"
            stroke="#4ade80"
            strokeWidth="1.2"
            strokeDasharray="3 2"
            opacity="0.78"
          />
        )}
        {Math.abs(tel.sogKnots) > 0.25 && (
          <line
            x1={cx}
            y1={cy}
            x2={cogX}
            y2={cogY}
            stroke="#67e8f9"
            strokeWidth="1.1"
            strokeDasharray="2.5 2"
            opacity="0.85"
          />
        )}
        <g transform={`translate(${cx + blipX}, ${cy + blipY})`}>
          <circle r="4.5" fill={aiStatusColor} opacity="0.34" />
          <g transform={`rotate(${aiRot})`}>
            <polygon points="0,-4.2 3,3.5 -3,3.5" fill={aiStatusColor} stroke="#0f172a" strokeWidth="0.6" />
          </g>
          <text
            x={blipX > 18 ? -6 : 6}
            y={-5}
            textAnchor={blipX > 18 ? 'end' : 'start'}
            fill={ai.avoiding || ai.sinking ? '#fca5a5' : ai.assisting ? '#bae6fd' : '#fde68a'}
            fontSize="6.8"
            fontWeight="800"
          >
            {ai.name}
          </text>
        </g>
        <g transform={`translate(${cx}, ${cy}) rotate(${playerRot})`}>
          <polygon points="0,-5 3.6,4 0,2.2 -3.6,4" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="0.7" />
        </g>
      </svg>

      <div className="radar-footer">
        <div className="radar-target-row">
          <span className={`radar-dot ${ai.avoiding || ai.sinking ? 'is-avoid' : ai.assisting ? 'is-assist' : ''}`} />
          <strong>{ai.name}</strong>
          <span className="radar-dist">{formatDistance(ai.distanceMeters)}</span>
        </div>
        <div className="radar-sub-row">
          <span>BRG {String(Math.round(ai.bearingDeg)).padStart(3, '0')}°</span>
          <span>{aiStatusLabel}</span>
        </div>
        <div className="radar-sub-row">
          <span>COG {String(Math.round(tel.cogDeg)).padStart(3, '0')}°</span>
          <span>DRFT {tel.driftAngleDeg >= 0 ? '+' : ''}{Math.round(tel.driftAngleDeg)}°</span>
        </div>
        <div className="radar-legend-row">
          <span><i className="lg-w" />W {tel.windSpeedMs.toFixed(1)}</span>
          <span><i className="lg-c" />C {tel.currentSpeedKt.toFixed(1)}</span>
          <span className="radar-scale-pill">{Math.round(radarScale * 100)}%</span>
        </div>
      </div>
    </aside>
  );
}
