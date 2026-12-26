import { useGameStore } from '../store/useGameStore';

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Panel Instrumen Bridge bergaya konsol kapal klasik modern:
 * - Memisahkan STW (Speed Through Water) & SOG (Speed Over Ground) dalam Knots.
 * - Menampilkan arah putaran baling-baling (FWD / REV / FLOW windmilling / STOP).
 * - Menampilkan ROT, HEEL, DEPTH, dan Set & Drift arus laut.
 */
export function MarineInstrument() {
  const tel = useGameStore((s) => s.telemetry);
  const radarOpen = useGameStore((s) => s.radarOpen);
  const toggleRadar = useGameStore((s) => s.toggleRadar);

  const heading = Math.round(normalizeDeg(tel.headingDeg));
  const stwDisplay = Math.abs(tel.speedKnots).toFixed(1);
  const sogDisplay = Math.abs(tel.sogKnots).toFixed(1);
  const needleAngle = -tel.rudder * 58;
  const rotAbs = Math.abs(tel.rotDegPerMin);
  const rotText = rotAbs < 0.8 ? '0°/m' : `${tel.rotDegPerMin > 0 ? 'R' : 'L'} ${Math.round(rotAbs)}°/m`;
  const heelAbs = Math.abs(tel.heelDeg);
  const heelText = heelAbs < 0.15 ? '0.0°' : `${tel.heelDeg > 0 ? 'P' : 'S'} ${heelAbs.toFixed(1)}°`;
  const depthText = `${Math.round(tel.depthMeters)} m`;
  const damaged = tel.hullDamagePct > 1;

  const rpmClass =
    tel.rpmMode === 'FWD'
      ? 'is-green'
      : tel.rpmMode === 'REV'
        ? 'is-amber'
        : tel.rpmMode === 'FLOW'
          ? 'is-cyan'
          : '';

  return (
    <section className="bridge-module instrument-module" aria-label="Instrumen navigasi kapal real-time">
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
            RUDDER
          </text>
          <text x="20" y="50" textAnchor="middle" fill="#f87171" fontSize="8" fontWeight="800">P</text>
          <text x="68" y="50" textAnchor="middle" fill="#4ade80" fontSize="8" fontWeight="800">S</text>

          <g transform={`rotate(${needleAngle} 44 44)`}>
            <polygon points="44,72 41,42 47,42" fill="#f8fafc" />
            <circle cx="44" cy="44" r="5" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.5" />
          </g>
        </svg>

        <button
          type="button"
          className={`bridge-mini-btn ${radarOpen ? 'is-on' : ''}`}
          onClick={toggleRadar}
          title="Tampilkan / sembunyikan Navigation Radar"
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
          <div className="bridge-led-label">STW / SOG {sogDisplay} kn</div>
        </div>

        <div className="bridge-led-box">
          <div className="bridge-led-screen">{String(heading).padStart(3, '0')}°</div>
          <div className="bridge-led-label">HEADING</div>
        </div>

        <div className="bridge-led-box">
          <div className={`bridge-led-screen ${rpmClass}`}>
            {tel.rpm}
            <span className="rpm-mode-tag"> {tel.rpmMode}</span>
          </div>
          <div className="bridge-led-label">RPM</div>
        </div>

        <div className="bridge-led-box">
          <div className={`bridge-led-screen ${tel.depthMeters < 30 ? 'is-amber' : 'is-cyan'}`}>
            {depthText}
          </div>
          <div className="bridge-led-label">DEPTH</div>
        </div>

        <div className="bridge-submetrics">
          <span title="Rate of Turn (derajat per menit)">ROT <b>{rotText}</b></span>
          <span title="Sudut kemiringan lambung (Heel)">HEEL <b>{heelText}</b></span>
        </div>

        <div className="bridge-env-row">
          <span title="Kecepatan angin laut">W {tel.windSpeedMs.toFixed(1)} m/s</span>
          {damaged ? (
            <span className={`hull-badge ${tel.sinking ? 'is-sinking' : ''}`}>
              {tel.sinking ? 'SINKING!' : `DMG ${Math.round(tel.hullDamagePct)}%`}
            </span>
          ) : (
            <span title="Arus laut (set & drift)">
              C {tel.currentSpeedKt.toFixed(1)}kn {String(Math.round(tel.currentDirDeg)).padStart(3, '0')}°
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
