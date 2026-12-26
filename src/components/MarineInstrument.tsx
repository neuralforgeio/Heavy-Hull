import { useGameStore } from '../store/useGameStore';

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

const RPM_MODE_ID: Record<string, string> = {
  FWD: 'MAJU',
  REV: 'MND',
  FLOW: 'ARUS',
  STOP: 'DIAM',
};

/**
 * Panel Instrumen Anjungan (100% Bahasa Indonesia):
 * - Memisahkan laju air (STW) & laju bumi (SOG) dalam Knot
 * - Menampilkan arah putaran baling-baling (MAJU / MND / ARUS / DIAM)
 * - Menampilkan HALUAN, KEDALAMAN, ROT, MIRING, Angin & Arus laut
 */
export function MarineInstrument() {
  const tel = useGameStore((s) => s.telemetry);
  const radarOpen = useGameStore((s) => s.radarOpen);
  const toggleRadar = useGameStore((s) => s.toggleRadar);

  const heading = Math.round(normalizeDeg(tel.headingDeg));
  const stwDisplay = Math.abs(tel.speedKnots).toFixed(1);
  const sogDisplay = Math.abs(tel.sogKnots).toFixed(1);
  const needleAngle = -tel.rudder * 58;
  const rotClamped = Math.max(-99, Math.min(99, tel.rotDegPerMin));
  const rotAbs = Math.abs(rotClamped);
  const rotText = rotAbs < 0.8 ? '0°/m' : `${rotClamped > 0 ? 'KN' : 'KR'} ${Math.round(rotAbs)}°`;
  const heelAbs = Math.abs(tel.heelDeg);
  const heelText = heelAbs < 0.15 ? '0.0°' : `${tel.heelDeg > 0 ? 'KR' : 'KN'} ${heelAbs.toFixed(1)}°`;
  const depthText = `${Math.round(tel.depthMeters)} m`;
  const damaged = tel.hullDamagePct > 1;
  const rpmModeId = RPM_MODE_ID[tel.rpmMode] ?? tel.rpmMode;
  const rpmClass =
    tel.rpmMode === 'FWD'
      ? 'is-green'
      : tel.rpmMode === 'REV'
        ? 'is-amber'
        : tel.rpmMode === 'FLOW'
          ? 'is-cyan'
          : '';

  return (
    <section className="bridge-module instrument-module" aria-label="Instrumen navigasi kapal langsung">
      <div className="inst-dial-col">
        <svg viewBox="0 0 88 88" className="rudder-dial-svg" aria-hidden="true">
          <defs>
            <radialGradient id="dialFace" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#090f18" />
            </radialGradient>
          </defs>
          <circle cx="44" cy="44" r="41" fill="url(#dialFace)" stroke="#475569" strokeWidth="3.5" />
          <circle cx="44" cy="44" r="37" fill="none" stroke="#1e293b" strokeWidth="1.5" />
          <path d="M 18 60 A 30 30 0 0 1 44 74" fill="none" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" opacity="0.85" />
          <path d="M 44 74 A 30 30 0 0 1 70 60" fill="none" stroke="#16a34a" strokeWidth="6" strokeLinecap="round" opacity="0.85" />
          {[-50, -35, -20, -10, 0, 10, 20, 35, 50].map((a) => (
            <line
              key={a}
              x1="44"
              y1="66"
              x2="44"
              y2="71"
              stroke={a === 0 ? '#f8fafc' : '#94a3b8'}
              strokeWidth={a === 0 ? '2' : '1.1'}
              transform={`rotate(${a} 44 44)`}
            />
          ))}
          <text x="44" y="25" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="700" letterSpacing="0.06em">
            KEMUDI
          </text>
          <text x="20" y="50" textAnchor="middle" fill="#f87171" fontSize="7" fontWeight="800">KR</text>
          <text x="68" y="50" textAnchor="middle" fill="#4ade80" fontSize="7" fontWeight="800">KN</text>
          <g transform={`rotate(${needleAngle} 44 44)`}>
            <polygon points="44,72 41,42 47,42" fill="#f8fafc" />
            <circle cx="44" cy="44" r="5" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.5" />
          </g>
        </svg>
        <button
          type="button"
          className={`bridge-mini-btn ${radarOpen ? 'is-on' : ''}`}
          onClick={toggleRadar}
          title="Tampilkan / sembunyikan Radar Navigasi"
        >
          RADAR
        </button>
      </div>

      <div className="inst-led-grid">
        <div className="bridge-led-box">
          <div className="bridge-led-screen is-split-speed">
            <span>{stwDisplay}</span>
            <span className="led-unit"> kn</span>
          </div>
          <div className="bridge-led-label">AIR / BUMI {sogDisplay}</div>
        </div>
        <div className="bridge-led-box">
          <div className="bridge-led-screen">{String(heading).padStart(3, '0')}°</div>
          <div className="bridge-led-label">HALUAN</div>
        </div>
        <div className="bridge-led-box">
          <div className={`bridge-led-screen ${rpmClass}`}>
            {tel.rpm}
            <span className="rpm-mode-tag"> {rpmModeId}</span>
          </div>
          <div className="bridge-led-label">PUTARAN</div>
        </div>
        <div className="bridge-led-box">
          <div className={`bridge-led-screen ${tel.depthMeters < 30 ? 'is-amber' : 'is-cyan'}`}>
            {depthText}
          </div>
          <div className="bridge-led-label">KEDALAMAN</div>
        </div>
        <div className="bridge-submetrics">
          <span title="Laju belok (derajat per menit)">BELOK <b>{rotText}</b></span>
          <span title="Kemiringan lambung">MIRING <b>{heelText}</b></span>
        </div>
        <div className="bridge-env-row">
          <span title="Kecepatan angin laut">A {tel.windSpeedMs.toFixed(1)} m/d</span>
          {damaged ? (
            <span className={`hull-badge ${tel.sinking ? 'is-sinking' : ''}`}>
              {tel.sinking ? 'TENGGELAM!' : `RUSAK ${Math.round(tel.hullDamagePct)}%`}
            </span>
          ) : (
            <span title="Arus laut (kecepatan & arah)">
              R {tel.currentSpeedKt.toFixed(1)}kn {String(Math.round(tel.currentDirDeg)).padStart(3, '0')}°
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
