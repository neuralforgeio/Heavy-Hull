import { useState } from 'react';
import { GAME_CONFIG } from '../config/gameConfig';
import { findPortById, getPortBerthTarget, INDONESIAN_PORTS } from '../config/portsConfig';
import { HUD_MAX_SCALE, HUD_MIN_SCALE, useGameStore } from '../store/useGameStore';

const RADAR_RADIUS_PX = 52;
const RANGE_PRESETS_M = [1500, 5000, 25000, 60000, 100000];

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

function formatRangeShort(meters: number): string {
  if (meters >= 1000) return `${meters / 1000} km`;
  return `${meters} m`;
}

/**
 * Radar Navigasi SOLAS Interaktif (Utara di atas / North-Up):
 * - Menampilkan 5 Daratan / Pelabuhan Indonesia (#01–#05, jarak ±5 menit per port)
 * - Pemain bisa mengklik langsung ikon pelabuhan di radar (atau tombol #01–#05)
 *   untuk menarik garis putus-putus rute kapal menuju dermaga tujuan.
 * - Menampilkan alur jalan kapal (course vector) seluruh kapal untuk menghindari tabrakan.
 * - Jika garis rute mendeteksi kapal AI memotong, tampilkan garis belok kuning ke KANAN
 *   (SOLAS/COLREGs pass-astern) dan kemudikan kapal melewati belakang buritan kapal AI!
 * - Menampilkan lingkaran SOS merah berkedip saat terjadi panggilan Mayday kapal tenggelam.
 */
export function NavigationRadar() {
  const radarOpen = useGameStore((s) => s.radarOpen);
  const radarMini = useGameStore((s) => s.radarMini);
  const setRadarMini = useGameStore((s) => s.setRadarMini);
  const radarScale = useGameStore((s) => s.hudTransforms.radar.scale);
  const updateHudTransform = useGameStore((s) => s.updateHudTransform);
  const tel = useGameStore((s) => s.telemetry);
  const ai = useGameStore((s) => s.aiShip);
  const aiFleet = useGameStore((s) => s.aiFleet);
  const routePortId = useGameStore((s) => s.routePortId);
  const setRoutePortId = useGameStore((s) => s.setRoutePortId);
  const routeAutopilot = useGameStore((s) => s.routeAutopilot);
  const setRouteAutopilot = useGameStore((s) => s.setRouteAutopilot);
  const setMapModalOpen = useGameStore((s) => s.setMapModalOpen);
  const routeStatus = useGameStore((s) => s.routeStatus);
  const maydayAlert = useGameStore((s) => s.maydayAlert);
  const seaStateLabel = useGameStore((s) => s.seaStateLabel);

  const [rangeIdx, setRangeIdx] = useState(0);
  const maxRangeM = RANGE_PRESETS_M[rangeIdx];

  if (!radarOpen) return null;

  const cx = 64;
  const cy = 64;
  const scale = RADAR_RADIUS_PX / maxRangeM;

  const project = (targetX: number, targetZ: number) => {
    const dxMeters = -(targetX - tel.posX) * GAME_CONFIG.worldMetersPerUnit;
    const dzMeters = -(targetZ - tel.posZ) * GAME_CONFIG.worldMetersPerUnit;
    const dist = Math.hypot(dxMeters, dzMeters);
    const clamped = Math.min(dist, maxRangeM);
    const ratio = dist > 0.01 ? clamped / dist : 0;
    return {
      x: dxMeters * ratio * scale,
      y: dzMeters * ratio * scale,
      inRange: dist <= maxRangeM,
      distMeters: dist,
    };
  };

  // Konversi haluan derajat (0 = Utara) menjadi vektor prediksi di radar
  const courseVector = (headingDeg: number, speedKt: number, lenSec = 45) => {
    const rad = (headingDeg * Math.PI) / 180;
    const distM = Math.max(120, speedKt * 0.5144 * lenSec * 6);
    const px = Math.sin(rad) * Math.min(distM, maxRangeM * 0.45) * scale;
    const py = -Math.cos(rad) * Math.min(distM, maxRangeM * 0.45) * scale;
    return { x: px, y: py };
  };

  const aiBlip = project(ai.posX, ai.posZ);
  const aiVec = courseVector(ai.headingDeg, ai.speedKnots, 38);
  const playerRot = tel.headingDeg;
  const aiRot = ai.headingDeg;

  // Prediksi lengkung alur jalan kapal pemain (dari kecepatan & laju belok ROT)
  const predPoints: string[] = [];
  let pxSim = 0;
  let pySim = 0;
  const baseRad = (tel.headingDeg * Math.PI) / 180;
  const rotRadPerSec = ((tel.rotDegPerMin || 0) * Math.PI) / 180 / 60;
  const speedUnits = Math.max(tel.speedKnots * 0.85, 2.2);
  for (let i = 1; i <= 8; i++) {
    const tStep = i * 4.5;
    const curRad = baseRad + rotRadPerSec * tStep * 0.55;
    pxSim += Math.sin(curRad) * speedUnits * 4.2 * 4.5;
    pySim -= Math.cos(curRad) * speedUnits * 4.2 * 4.5;
    const d = Math.hypot(pxSim, pySim);
    const clampedD = Math.min(d, maxRangeM * 0.92);
    const r = d > 0.01 ? clampedD / d : 0;
    predPoints.push(`${(pxSim * r * scale).toFixed(1)},${(pySim * r * scale).toFixed(1)}`);
  }

  const activePort = findPortById(routePortId);
  const activeBerth = activePort ? getPortBerthTarget(activePort) : null;
  const routeTargetBlip = activeBerth ? project(activeBerth.x, activeBerth.z) : null;
  const detourBlip =
    routeStatus?.avoiding && routeStatus.detourX !== null && routeStatus.detourZ !== null
      ? project(routeStatus.detourX, routeStatus.detourZ)
      : null;

  const maydayBlip = maydayAlert?.active ? project(maydayAlert.posX, maydayAlert.posZ) : null;

  const aiStatusLabel = ai.sinking
    ? 'TENGGELAM'
    : ai.avoiding
      ? 'MENGHINDAR'
      : ai.assisting
        ? 'MENGAWAL'
        : `${ai.speedKnots.toFixed(1)} kn`;
  const aiStatusColor = ai.avoiding || ai.sinking ? '#ef4444' : ai.assisting ? '#38bdf8' : '#f59e0b';

  const shrink = () => updateHudTransform('radar', { scale: Math.max(HUD_MIN_SCALE, radarScale - 0.1) });
  const grow = () => updateHudTransform('radar', { scale: Math.min(HUD_MAX_SCALE, radarScale + 0.1) });
  const cycleRange = () => setRangeIdx((i) => (i + 1) % RANGE_PRESETS_M.length);

  if (radarMini) {
    return (
      <aside className="radar-panel is-mini" aria-label="Radar Navigasi Ringkas">
        <div className="radar-mini-row">
          <span className={`radar-mini-dot ${maydayAlert?.active ? 'is-avoid' : ai.avoiding || ai.sinking ? 'is-avoid' : ai.assisting ? 'is-assist' : ''}`} />
          <div className="radar-mini-info">
            <strong>
              {maydayAlert?.active
                ? `SOS ${maydayAlert.vesselName}`
                : activePort
                  ? `Rute #${activePort.berthNumber} ${activePort.shortName}`
                  : `${ai.name} (+${aiFleet.length})`}
            </strong>
            <span>
              {activePort && routeStatus
                ? `${routeStatus.distanceKm} km · ${routeStatus.etaLabel}`
                : `${formatDistance(ai.distanceMeters)} · ${String(Math.round(ai.bearingDeg)).padStart(3, '0')}°`}
            </span>
          </div>
          <button
            type="button"
            className="radar-size-btn"
            onClick={() => setRadarMini(false)}
            aria-label="Perbesar radar"
            title="Tampilkan radar penuh"
          >
            ⤢
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="radar-panel" aria-label="Radar Navigasi SOLAS">
      <div className="radar-header">
        <span className="radar-title">RADAR</span>
        <div className="radar-header-actions">
          <button
            type="button"
            className="radar-range-btn"
            onClick={() => setMapModalOpen(true)}
            title="Buka peta laut layar lebar"
          >
            Peta
          </button>
          <button
            type="button"
            className="radar-range-btn"
            onClick={cycleRange}
            title="Ubah jangkauan radar (klik untuk zoom 1.5 – 100 km)"
          >
            {formatRangeShort(maxRangeM)}
          </button>
          <button
            type="button"
            className="radar-size-btn"
            onClick={shrink}
            aria-label="Perkecil radar"
            title="Perkecil radar"
          >
            −
          </button>
          <button
            type="button"
            className="radar-size-btn"
            onClick={grow}
            aria-label="Perbesar radar"
            title="Perbesar radar"
          >
            +
          </button>
          <button
            type="button"
            className="radar-size-btn"
            onClick={() => setRadarMini(true)}
            aria-label="Kecilkan radar"
            title="Mode ringkas"
          >
            _
          </button>
        </div>
      </div>

      <svg className="radar-svg" viewBox="0 0 128 128" role="img" aria-label="Layar radar navigasi SOLAS">
        <defs>
          <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0a2926" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#041314" stopOpacity="0.98" />
          </radialGradient>
          <linearGradient id="radarSweep" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0" />
            <stop offset="100%" stopColor="#4ade80" stopOpacity="0.34" />
          </linearGradient>
        </defs>

        <circle cx={cx} cy={cy} r={RADAR_RADIUS_PX + 2} fill="url(#radarBg)" stroke="#2f5f57" strokeWidth="1.6" />
        {[0.33, 0.66, 1].map((frac) => (
          <circle
            key={frac}
            cx={cx}
            cy={cy}
            r={RADAR_RADIUS_PX * frac}
            fill="none"
            stroke="#1f5348"
            strokeWidth="0.8"
            strokeDasharray={frac < 1 ? '2 2' : undefined}
          />
        ))}
        <line x1={cx} y1={cy - RADAR_RADIUS_PX} x2={cx} y2={cy + RADAR_RADIUS_PX} stroke="#1a473e" strokeWidth="0.7" />
        <line x1={cx - RADAR_RADIUS_PX} y1={cy} x2={cx + RADAR_RADIUS_PX} y2={cy} stroke="#1a473e" strokeWidth="0.7" />

        <text x={cx} y={10} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">U</text>
        <text x={cx} y={124} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">S</text>
        <text x={122} y={cy + 2.5} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">T</text>
        <text x={6} y={cy + 2.5} textAnchor="middle" fill="#6ee7b7" fontSize="7" fontWeight="700">B</text>

        <g className="radar-sweep-group">
          <path
            d={`M ${cx} ${cy} L ${cx} ${cy - RADAR_RADIUS_PX} A ${RADAR_RADIUS_PX} ${RADAR_RADIUS_PX} 0 0 1 ${cx + 28} ${cy - 44} Z`}
            fill="url(#radarSweep)"
          />
        </g>

        {/* Garis putus-putus Rute ke Pelabuhan Pilihan */}
        {routeTargetBlip && (
          <line
            x1={cx}
            y1={cy}
            x2={cx + routeTargetBlip.x}
            y2={cy + routeTargetBlip.y}
            stroke={routeStatus?.avoiding ? '#94a3b8' : '#22d3ee'}
            strokeWidth="1.4"
            strokeDasharray="3.2 2.4"
            opacity="0.9"
          />
        )}

        {/* Garis belok KANAN otomatis SOLAS/COLREGs (lewat belakang kapal AI!) */}
        {detourBlip && routeTargetBlip && (
          <>
            <polyline
              points={`${cx},${cy} ${cx + detourBlip.x},${cy + detourBlip.y} ${cx + routeTargetBlip.x},${cy + routeTargetBlip.y}`}
              fill="none"
              stroke="#fbbf24"
              strokeWidth="1.5"
              strokeDasharray="2.5 1.8"
            />
            <circle cx={cx + detourBlip.x} cy={cy + detourBlip.y} r="2.2" fill="#fbbf24" />
          </>
        )}

        {/* Alur jalan kapal pemain (prediksi ROT) */}
        <polyline
          points={`${cx},${cy} ${predPoints.map((pt) => {
            const [x, y] = pt.split(',').map(Number);
            return `${cx + x},${cy + y}`;
          }).join(' ')}`}
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="1.1"
          strokeDasharray="2.2 2"
          opacity="0.72"
        />

        {/* 5 Daratan / Pelabuhan Indonesia — KLIK LANGSUNG untuk pilih rute! */}
        {INDONESIAN_PORTS.map((port) => {
          const berth = getPortBerthTarget(port);
          const pb = project(berth.x, berth.z);
          const isSelected = routePortId === port.id;
          return (
            <g
              key={port.id}
              transform={`translate(${cx + pb.x}, ${cy + pb.y})`}
              className="radar-port-blip"
              onClick={() => setRoutePortId(isSelected ? null : port.id)}
              style={{ cursor: 'pointer' }}
            >
              <circle
                r={isSelected ? 6.2 : 4.2}
                fill={port.accentColor}
                opacity={isSelected ? 0.35 : 0.2}
              />
              <rect
                x={-3.2}
                y={-2.2}
                width={6.4}
                height={4.4}
                rx={1}
                fill={isSelected ? '#22d3ee' : port.accentColor}
                stroke="#06221e"
                strokeWidth="0.7"
              />
              <text
                x={pb.x > 16 ? -5 : 5}
                y={3.2}
                textAnchor={pb.x > 16 ? 'end' : 'start'}
                fill={isSelected ? '#67e8f9' : '#d1fae5'}
                fontSize="5.4"
                fontWeight="800"
              >
                #{port.berthNumber}
              </text>
            </g>
          );
        })}

        {/* Lingkaran SOS merah berkedip saat Mayday */}
        {maydayBlip && (
          <g transform={`translate(${cx + maydayBlip.x}, ${cy + maydayBlip.y})`}>
            <circle r="8.5" fill="none" stroke="#ef4444" strokeWidth="1.4" opacity="0.9">
              <animate attributeName="r" values="4;12;4" dur="1.1s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="1;0.15;1" dur="1.1s" repeatCount="indefinite" />
            </circle>
            <text y="-8" textAnchor="middle" fill="#fecaca" fontSize="6.2" fontWeight="900">
              SOS
            </text>
          </g>
        )}

        {/* Armada 6 Kapal Indonesia & Alur Jalannya */}
        {aiFleet.map((ship) => {
          const fb = project(ship.posX, ship.posZ);
          const fv = courseVector(ship.headingDeg, ship.speedKnots, 35);
          const dotColor = ship.sinking ? '#ef4444' : ship.rescuing ? '#fb7185' : ship.avoiding ? '#fca5a5' : ship.color;
          return (
            <g key={ship.id} transform={`translate(${cx + fb.x}, ${cy + fb.y})`}>
              <line
                x1={0}
                y1={0}
                x2={fv.x}
                y2={fv.y}
                stroke={dotColor}
                strokeWidth="0.7"
                opacity="0.55"
              />
              <g transform={`rotate(${ship.headingDeg})`}>
                <polygon
                  points="0,-3.2 2.2,2.6 -2.2,2.6"
                  fill={dotColor}
                  stroke="#0f172a"
                  strokeWidth="0.45"
                />
              </g>
              {maxRangeM <= 12000 && (
                <text
                  x={fb.x > 16 ? -4 : 4}
                  y={-3.5}
                  textAnchor={fb.x > 16 ? 'end' : 'start'}
                  fill="#e2e8f0"
                  fontSize="4.9"
                  fontWeight="700"
                  opacity="0.82"
                >
                  {ship.htNumber}
                </text>
              )}
            </g>
          );
        })}

        {/* Kapal Induk AI-USS & Alur Jalannya */}
        <g transform={`translate(${cx + aiBlip.x}, ${cy + aiBlip.y})`}>
          <line
            x1={0}
            y1={0}
            x2={aiVec.x}
            y2={aiVec.y}
            stroke={aiStatusColor}
            strokeWidth="0.85"
            opacity="0.68"
          />
          <circle r="4.6" fill={aiStatusColor} opacity="0.32" />
          <g transform={`rotate(${aiRot})`}>
            <polygon points="0,-4.4 3.2,3.6 -3.2,3.6" fill={aiStatusColor} stroke="#0f172a" strokeWidth="0.6" />
          </g>
          <text
            x={aiBlip.x > 18 ? -6 : 6}
            y={-5}
            textAnchor={aiBlip.x > 18 ? 'end' : 'start'}
            fill={ai.avoiding || ai.sinking ? '#fca5a5' : ai.assisting ? '#bae6fd' : '#fde68a'}
            fontSize="6.1"
            fontWeight="800"
          >
            {ai.name}
          </text>
        </g>

        {/* Kapal Pemain */}
        <g transform={`translate(${cx}, ${cy}) rotate(${playerRot})`}>
          <polygon points="0,-5 3.6,4 0,2.2 -3.6,4" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="0.7" />
        </g>
      </svg>

      {/* Pilih cepat rute Pelabuhan #01–#05 */}
      <div className="radar-port-row" aria-label="Pilih rute pelabuhan">
        {INDONESIAN_PORTS.map((port) => {
          const active = routePortId === port.id;
          return (
            <button
              key={port.id}
              type="button"
              className={`radar-port-chip ${active ? 'is-active' : ''}`}
              onClick={() => setRoutePortId(active ? null : port.id)}
              title={`${port.name} (${port.city}) — klik untuk tarik rute`}
            >
              #{port.berthNumber}
            </button>
          );
        })}
      </div>

      {/* Ringkasan Rute Aktif & Penghindaran SOLAS */}
      {activePort && routeStatus && (
        <div className={`radar-route-box ${routeStatus.avoiding ? 'is-avoid' : ''}`}>
          <div className="radar-route-top">
            <strong>#{activePort.berthNumber} {activePort.shortName}</strong>
            <span>{routeStatus.distanceKm} km · {routeStatus.etaLabel}</span>
          </div>
          {routeStatus.avoiding ? (
            <div className="radar-route-warn">
              Belok KN +{routeStatus.starboardDeflectionDeg}° · Lewat blkng {routeStatus.threatName}
            </div>
          ) : (
            <div className="radar-route-actions">
              <button
                type="button"
                className={`radar-mini-pill ${routeAutopilot ? 'is-on' : ''}`}
                onClick={() => setRouteAutopilot(!routeAutopilot)}
              >
                {routeAutopilot ? 'Auto Bantu' : 'Manual'}
              </button>
              <button
                type="button"
                className="radar-mini-pill"
                onClick={() => setRoutePortId(null)}
              >
                Batal
              </button>
            </div>
          )}
        </div>
      )}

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
          <span>ARMADA +{aiFleet.length}</span>
          <span>OMBAK {seaStateLabel.toUpperCase()}</span>
        </div>
        <div className="radar-legend-row">
          <span><i className="lg-w" />A {tel.windSpeedMs.toFixed(1)}</span>
          <span><i className="lg-c" />R {tel.currentSpeedKt.toFixed(1)}</span>
          <span className="radar-scale-pill">{Math.round(radarScale * 100)}%</span>
        </div>
      </div>
    </aside>
  );
}
