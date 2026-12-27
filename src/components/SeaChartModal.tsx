import { useMemo, useRef, useState } from 'react';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  estimateTravelSeconds,
  findPortById,
  formatEtaLabel,
  getPortBerthTarget,
  INDONESIAN_PORTS,
  PLAYER_CRUISE_SPEED_UNITS,
} from '../config/portsConfig';
import { useGameStore } from '../store/useGameStore';

function formatArrivalClock(secondsFromNow: number): string {
  const arrival = new Date(Date.now() + Math.max(0, secondsFromNow) * 1000);
  const hh = String(arrival.getHours()).padStart(2, '0');
  const mm = String(arrival.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatNowClock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Peta Laut Interaktif Layar Lebar (~65% layar, menyisakan ruang sekitar di kiri/kanan/atas/bawah):
 * - Bisa di-zoom & digeser (drag) untuk mengamati seluruh 5 pelabuhan Indonesia & jalur kapal.
 * - Klik langsung pelabuhan (#01–#05) untuk menarik garis rute putus-putus (kendali tetap manual!).
 * - Menampilkan perkiraan durasi & JAM TIBA ASLI berdasarkan jam perangkat pemain!
 */
export function SeaChartModal() {
  const open = useGameStore((s) => s.mapModalOpen);
  const setOpen = useGameStore((s) => s.setMapModalOpen);
  const tel = useGameStore((s) => s.telemetry);
  const ai = useGameStore((s) => s.aiShip);
  const aiFleet = useGameStore((s) => s.aiFleet);
  const routePortId = useGameStore((s) => s.routePortId);
  const setRoutePortId = useGameStore((s) => s.setRoutePortId);
  const routeStatus = useGameStore((s) => s.routeStatus);
  const routeAutopilot = useGameStore((s) => s.routeAutopilot);
  const setRouteAutopilot = useGameStore((s) => s.setRouteAutopilot);
  const maydayAlert = useGameStore((s) => s.maydayAlert);

  const [zoomKm, setZoomKm] = useState(85);
  const [isWide, setIsWide] = useState(false);
  const [pan, setPan] = useState({ x: 8000, z: 3200 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; px: number; pz: number }>({
    active: false,
    sx: 0,
    sy: 0,
    px: 0,
    pz: 0,
  });

  const activePort = useMemo(() => findPortById(routePortId), [routePortId]);

  if (!open) return null;

  const vw = 760;
  const vh = 420;
  const metersPerPx = (zoomKm * 1000) / vw;
  const unitsPerPx = metersPerPx / GAME_CONFIG.worldMetersPerUnit;

  const toScreen = (wx: number, wz: number) => ({
    x: vw / 2 - (wx - pan.x) / unitsPerPx,
    y: vh / 2 - (wz - pan.z) / unitsPerPx,
  });

  const playerPt = toScreen(tel.posX, tel.posZ);
  const activeBerth = activePort ? getPortBerthTarget(activePort) : null;
  const targetPt = activeBerth ? toScreen(activeBerth.x, activeBerth.z) : null;
  const detourPt =
    routeStatus?.avoiding && routeStatus.detourX !== null && routeStatus.detourZ !== null
      ? toScreen(routeStatus.detourX, routeStatus.detourZ)
      : null;
  const maydayPt = maydayAlert?.active ? toScreen(maydayAlert.posX, maydayAlert.posZ) : null;

  const etaSec = activeBerth
    ? estimateTravelSeconds(
        tel.posX,
        tel.posZ,
        activeBerth.x,
        activeBerth.z,
        Math.max(tel.speedUnits, PLAYER_CRUISE_SPEED_UNITS)
      )
    : 0;
  const distKm = activeBerth
    ? ((Math.hypot(activeBerth.x - tel.posX, activeBerth.z - tel.posZ) * 4) / 1000).toFixed(2)
    : null;

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, pz: pan.z };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.sx;
    const dy = e.clientY - dragRef.current.sy;
    setPan({
      x: dragRef.current.px + dx * unitsPerPx,
      z: dragRef.current.pz + dy * unitsPerPx,
    });
  };
  const onPointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div className="seachart-backdrop" onClick={() => setOpen(false)} role="dialog" aria-label="Peta Laut Navigasi SOLAS">
      <div className={`seachart-card ${isWide ? 'is-wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <header className="seachart-header">
          <div>
            <strong>Peta Laut Nusantara · SOLAS</strong>
            <span>Jam perangkat {formatNowClock()} · Skala {zoomKm} km · Geser &amp; klik pelabuhan</span>
          </div>
          <div className="seachart-controls">
            <button type="button" onClick={() => setPan({ x: tel.posX, z: tel.posZ })} title="Pusatkan ke kapal Anda">
              Pusat
            </button>
            <button
              type="button"
              onClick={() => setIsWide((w) => !w)}
              title={isWide ? 'Kembali ke ukuran normal (~68%)' : 'Perbesar peta ke hampir layar penuh'}
              aria-label={isWide ? 'Ukuran normal peta' : 'Perbesar peta'}
            >
              {isWide ? 'Normal' : 'Perbesar'}
            </button>
            <button type="button" onClick={() => setZoomKm((z) => Math.max(10, Math.round(z * 0.72)))} aria-label="Zoom masuk">
              +
            </button>
            <button type="button" onClick={() => setZoomKm((z) => Math.min(180, Math.round(z * 1.38)))} aria-label="Zoom keluar">
              −
            </button>
            <button type="button" className="is-close" onClick={() => setOpen(false)} aria-label="Tutup peta">
              ×
            </button>
          </div>
        </header>

        <div className="seachart-body">
          <svg
            viewBox={`0 0 ${vw} ${vh}`}
            className="seachart-svg"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            onWheel={(e) => {
              e.preventDefault();
              setZoomKm((z) =>
                e.deltaY < 0
                  ? Math.max(10, Math.round(z * 0.86))
                  : Math.min(180, Math.round(z * 1.16))
              );
            }}
          >
            {/* Grid koordinat laut halus */}
            <defs>
              <pattern id="seaGrid" width="64" height="64" patternUnits="userSpaceOnUse">
                <path d="M 64 0 L 0 0 0 64" fill="none" stroke="rgba(45, 212, 191, 0.11)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={vw} height={vh} fill="#041923" />
            <rect width={vw} height={vh} fill="url(#seaGrid)" />

            {/* Koridor antar 5 pelabuhan Indonesia (5 menit tiap ruas) */}
            <polyline
              points={INDONESIAN_PORTS.map((p) => {
                const s = toScreen(p.x, p.z);
                return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
              }).join(' ')}
              fill="none"
              stroke="rgba(16, 185, 129, 0.28)"
              strokeWidth="2"
              strokeDasharray="6 6"
            />

            {/* Garis rute putus-putus pemain → pelabuhan pilihan */}
            {targetPt && (
              <line
                x1={playerPt.x}
                y1={playerPt.y}
                x2={targetPt.x}
                y2={targetPt.y}
                stroke={routeStatus?.avoiding ? '#94a3b8' : '#22d3ee'}
                strokeWidth="2.4"
                strokeDasharray="7 5"
              />
            )}

            {/* Jalur saran belok KANAN SOLAS (lewat belakang kapal AI) */}
            {detourPt && targetPt && (
              <>
                <polyline
                  points={`${playerPt.x},${playerPt.y} ${detourPt.x},${detourPt.y} ${targetPt.x},${targetPt.y}`}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="2.4"
                  strokeDasharray="5 4"
                />
                <circle cx={detourPt.x} cy={detourPt.y} r="4.5" fill="#fbbf24" />
              </>
            )}

            {/* 5 Daratan / Pelabuhan Indonesia */}
            {INDONESIAN_PORTS.map((port) => {
              const s = toScreen(port.x, port.z);
              const selected = routePortId === port.id;
              return (
                <g
                  key={port.id}
                  transform={`translate(${s.x}, ${s.y})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setRoutePortId(selected ? null : port.id)}
                >
                  <circle r={selected ? 16 : 11} fill={port.accentColor} opacity={selected ? 0.34 : 0.2} />
                  <rect
                    x={-8}
                    y={-6}
                    width={16}
                    height={12}
                    rx={3}
                    fill={selected ? '#22d3ee' : port.accentColor}
                    stroke="#041923"
                    strokeWidth="1.5"
                  />
                  <text y={-11} textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="800">
                    #{port.berthNumber} {port.shortName}
                  </text>
                  <text y={21} textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="600">
                    {port.workingChannel} · {port.city}
                  </text>
                </g>
              );
            })}

            {/* SOS Mayday Ring */}
            {maydayPt && (
              <g transform={`translate(${maydayPt.x}, ${maydayPt.y})`}>
                <circle r="18" fill="none" stroke="#ef4444" strokeWidth="2.5">
                  <animate attributeName="r" values="8;26;8" dur="1.1s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="1;0.1;1" dur="1.1s" repeatCount="indefinite" />
                </circle>
                <text y="-18" textAnchor="middle" fill="#fca5a5" fontSize="11" fontWeight="900">
                  SOS MAYDAY
                </text>
              </g>
            )}

            {/* Armada AI + KRI Golok */}
            {aiFleet.map((ship) => {
              const s = toScreen(ship.posX, ship.posZ);
              return (
                <g key={ship.id} transform={`translate(${s.x}, ${s.y})`}>
                  <g transform={`rotate(${ship.headingDeg})`}>
                    <polygon points="0,-6 4,5 -4,5" fill={ship.color} stroke="#0f172a" strokeWidth="1" />
                  </g>
                  <text x={8} y={3} fill="#cbd5e1" fontSize="8.5" fontWeight="700">
                    {ship.name}
                  </text>
                </g>
              );
            })}

            {/* AI-USS */}
            {(() => {
              const s = toScreen(ai.posX, ai.posZ);
              return (
                <g transform={`translate(${s.x}, ${s.y})`}>
                  <g transform={`rotate(${ai.headingDeg})`}>
                    <polygon points="0,-7 5,6 -5,6" fill="#f59e0b" stroke="#0f172a" strokeWidth="1" />
                  </g>
                  <text x={9} y={3} fill="#fde68a" fontSize="9.5" fontWeight="800">
                    {ai.name}
                  </text>
                </g>
              );
            })()}

            {/* Kapal Pemain */}
            <g transform={`translate(${playerPt.x}, ${playerPt.y}) rotate(${tel.headingDeg})`}>
              <circle r="10" fill="rgba(56, 189, 248, 0.24)" />
              <polygon points="0,-8 5.5,6 0,3 -5.5,6" fill="#38bdf8" stroke="#f0f9ff" strokeWidth="1.2" />
            </g>
          </svg>
        </div>

        <footer className="seachart-footer">
          <div className="seachart-ports">
            {INDONESIAN_PORTS.map((port) => {
              const active = routePortId === port.id;
              return (
                <button
                  key={port.id}
                  type="button"
                  className={`seachart-port-btn ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setRoutePortId(active ? null : port.id);
                    if (!active) setPan({ x: (tel.posX + port.x) * 0.5, z: (tel.posZ + port.z) * 0.5 });
                  }}
                >
                  #{port.berthNumber} {port.shortName}
                </button>
              );
            })}
          </div>

          <div className="seachart-eta">
            {activePort && distKm ? (
              <>
                <strong>
                  Rute #{activePort.berthNumber} {activePort.name} · {distKm} km · {formatEtaLabel(etaSec)} · Tiba ± {formatArrivalClock(etaSec)}
                </strong>
                <span>
                  {routeStatus?.avoiding
                    ? `Saran SOLAS: Belok KANAN +${routeStatus.starboardDeflectionDeg}° agar lewat belakang ${routeStatus.threatName}`
                    : routeAutopilot
                      ? 'Mode Auto Bantu aktif (opsional)'
                      : 'Kendali Manual — silakan ikuti garis rute putus-putus'}
                </span>
              </>
            ) : (
              <span>Pilih salah satu pelabuhan (#01–#05) untuk menghitung rute &amp; jam tiba asli perangkat Anda.</span>
            )}
          </div>

          {activePort && (
            <div className="seachart-mode-btns">
              <button
                type="button"
                className={!routeAutopilot ? 'is-active' : ''}
                onClick={() => setRouteAutopilot(false)}
              >
                Manual
              </button>
              <button
                type="button"
                className={routeAutopilot ? 'is-active' : ''}
                onClick={() => setRouteAutopilot(true)}
              >
                Auto Bantu
              </button>
              <button type="button" onClick={() => setRoutePortId(null)}>
                Hapus
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
