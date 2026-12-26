import { GAME_CONFIG } from '../config/gameConfig';
import { findNearestPort } from '../config/portsConfig';

export interface MaritimeCoords {
  latDeg: number;
  lonDeg: number;
  latLabel: string;
  lonLabel: string;
  speechLabel: string;
  nearestPortName: string;
  nearestPortKm: string;
}

const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 110680; // Dekat khatulistiwa Indonesia (~6° LS)

function formatDms(degAbs: number): { deg: number; min: number } {
  const deg = Math.floor(degAbs);
  const min = Number(((degAbs - deg) * 60).toFixed(1));
  return { deg, min };
}

/**
 * Mengonversi posisi dunia (x, z) menjadi koordinat maritim Indonesia nyata
 * (`LS`/`LU` dan `BT`) + jarak ke dermaga/pelabuhan terdekat untuk panggilan Mayday SOLAS.
 */
export function worldToMaritimeCoords(x: number, z: number): MaritimeCoords {
  const metersNorth = z * GAME_CONFIG.worldMetersPerUnit;
  const metersEast = -x * GAME_CONFIG.worldMetersPerUnit;

  const latDeg = GAME_CONFIG.geoOriginLat + metersNorth / METERS_PER_DEG_LAT;
  const lonDeg = GAME_CONFIG.geoOriginLon + metersEast / METERS_PER_DEG_LON;

  const latHemi = latDeg >= 0 ? 'LU' : 'LS';
  const lonHemi = lonDeg >= 0 ? 'BT' : 'BB';
  const latHemiWord = latDeg >= 0 ? 'lintang utara' : 'lintang selatan';
  const lonHemiWord = lonDeg >= 0 ? 'bujur timur' : 'bujur barat';

  const latD = formatDms(Math.abs(latDeg));
  const lonD = formatDms(Math.abs(lonDeg));
  const nearest = findNearestPort(x, z);
  const km = (nearest.distanceMeters / 1000).toFixed(2);

  return {
    latDeg,
    lonDeg,
    latLabel: `${String(latD.deg).padStart(2, '0')}°${latD.min.toFixed(1)}' ${latHemi}`,
    lonLabel: `${String(lonD.deg).padStart(3, '0')}°${lonD.min.toFixed(1)}' ${lonHemi}`,
    speechLabel: `${latD.deg} derajat ${latD.min.toFixed(1).replace('.', ' koma ')} menit ${latHemiWord}, ${lonD.deg} derajat ${lonD.min.toFixed(1).replace('.', ' koma ')} menit ${lonHemiWord}`,
    nearestPortName: nearest.port.name,
    nearestPortKm: km,
  };
}
