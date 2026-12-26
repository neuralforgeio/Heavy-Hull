import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Model 3D prosedural Kapal Cepat Rudal (KCR) Trimaran Stealth TNI AL — KRI Golok (688).
 * - Lambung tengah tajam wave-piercing + dua cadik luar (trimaran) khas KRI Golok
 * - Suprastruktur miring anti-radar abu-abu gelap matte
 * - Meriam haluan 57mm, peluncur rudal ganda, tiang radar terpadu berputar
 * - Bendera Merah-Putih Indonesia berkibar di buritan + lampu navigasi merah/hijau
 */
export function KriGolokModel({ scale = 1 }: { scale?: number }) {
  const radarRef = useRef<THREE.Group>(null);
  const flagRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (radarRef.current) radarRef.current.rotation.y = t * 2.8;
    if (flagRef.current) flagRef.current.rotation.y = Math.sin(t * 5.2) * 0.24;
  });

  const hullColor = '#475569';
  const deckColor = '#334155';
  const superColor = '#64748b';
  const bootColor = '#1e293b';

  return (
    <group scale={scale} name="kri-golok-688-model">
      {/* Lambung Tengah Utama (Wave-piercing, haluan menghadap +Z) */}
      <mesh position={[0, 1.15, -0.8]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 2.2, 23.0]} />
        <meshStandardMaterial color={hullColor} roughness={0.62} metalness={0.38} />
      </mesh>
      {/* Haluan tajam miring ke depan */}
      <mesh position={[0, 1.25, 12.6]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.5, 2.15, 2.5]} />
        <meshStandardMaterial color={hullColor} roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.35, 11.8]} rotation={[0.42, 0, 0]} receiveShadow>
        <boxGeometry args={[2.4, 1.0, 5.2]} />
        <meshStandardMaterial color={bootColor} roughness={0.78} metalness={0.22} />
      </mesh>

      {/* Dek Atas Gelap */}
      <mesh position={[0, 2.3, -1.2]} receiveShadow>
        <boxGeometry args={[3.5, 0.22, 22.8]} />
        <meshStandardMaterial color={deckColor} roughness={0.82} metalness={0.28} />
      </mesh>

      {/* Dua Cadik Trimaran (Outrigger Amas kiri & kanan) */}
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          {/* Jembatan penghubung cross-deck */}
          <mesh position={[side * 2.4, 1.95, -5.0]} receiveShadow>
            <boxGeometry args={[2.4, 0.65, 12.0]} />
            <meshStandardMaterial color={hullColor} roughness={0.66} metalness={0.35} />
          </mesh>
          {/* Lambung cadik */}
          <mesh position={[side * 3.55, 0.95, -4.6]} castShadow receiveShadow>
            <boxGeometry args={[1.35, 1.85, 14.5]} />
            <meshStandardMaterial color={hullColor} roughness={0.62} metalness={0.36} />
          </mesh>
          <mesh position={[side * 3.55, 0.95, 3.2]} rotation={[0, Math.PI / 4, 0]}>
            <boxGeometry args={[0.98, 1.75, 0.98]} />
            <meshStandardMaterial color={hullColor} roughness={0.62} metalness={0.36} />
          </mesh>
          {/* Sabuk garis air hitam */}
          <mesh position={[side * 3.55, 0.22, -4.6]}>
            <boxGeometry args={[1.4, 0.48, 14.6]} />
            <meshStandardMaterial color={bootColor} roughness={0.82} metalness={0.2} />
          </mesh>
        </group>
      ))}

      {/* Suprastruktur Anjungan Stealth */}
      <mesh position={[0, 3.3, -1.8]} castShadow receiveShadow>
        <boxGeometry args={[4.4, 1.9, 10.6]} />
        <meshStandardMaterial color={superColor} roughness={0.56} metalness={0.42} />
      </mesh>
      {/* Atap miring anjungan */}
      <mesh position={[0, 4.55, -1.4]} castShadow receiveShadow>
        <boxGeometry args={[3.5, 1.05, 6.2]} />
        <meshStandardMaterial color={superColor} roughness={0.54} metalness={0.44} />
      </mesh>
      {/* Kaca Anjungan Gelap */}
      <mesh position={[0, 4.65, 1.74]}>
        <boxGeometry args={[2.95, 0.48, 0.14]} />
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.85} emissive="#0ea5e9" emissiveIntensity={0.2} />
      </mesh>
      <mesh position={[1.76, 4.65, 0.4]}>
        <boxGeometry args={[0.12, 0.44, 2.2]} />
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.85} />
      </mesh>
      <mesh position={[-1.76, 4.65, 0.4]}>
        <boxGeometry args={[0.12, 0.44, 2.2]} />
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.85} />
      </mesh>

      {/* Tiang Radar Stealth Terpadu */}
      <mesh position={[0, 6.4, -2.1]} castShadow>
        <cylinderGeometry args={[0.42, 0.95, 3.2, 4]} />
        <meshStandardMaterial color={hullColor} roughness={0.55} metalness={0.45} />
      </mesh>
      <group ref={radarRef} position={[0, 8.15, -2.1]}>
        <mesh>
          <boxGeometry args={[1.9, 0.22, 0.34]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.6} />
        </mesh>
      </group>
      {/* Lampu masthead putih */}
      <mesh position={[0, 8.45, -2.1]}>
        <sphereGeometry args={[0.14, 8, 8]} />
        <meshBasicMaterial color="#f8fafc" />
      </mesh>
      {/* Lampu navigasi port (merah) & starboard (hijau) */}
      <mesh position={[2.25, 4.4, 0.8]}>
        <sphereGeometry args={[0.13, 8, 8]} />
        <meshBasicMaterial color="#ef4444" />
      </mesh>
      <mesh position={[-2.25, 4.4, 0.8]}>
        <sphereGeometry args={[0.13, 8, 8]} />
        <meshBasicMaterial color="#22c55e" />
      </mesh>

      {/* Kubah Meriam Haluan 57mm Stealth */}
      <group position={[0, 2.75, 7.6]}>
        <mesh castShadow>
          <boxGeometry args={[1.45, 0.92, 1.85]} />
          <meshStandardMaterial color={superColor} roughness={0.55} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0.14, 1.75]} rotation={[Math.PI / 2 - 0.08, 0, 0]}>
          <cylinderGeometry args={[0.09, 0.12, 2.1, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.75} />
        </mesh>
      </group>

      {/* Peluncur Rudal Anti-Kapal Ganda (SSM Canisters) */}
      {([-1, 1] as const).map((side) => (
        <mesh key={side} position={[side * 1.15, 3.05, -8.8]} rotation={[-0.25, 0, 0]} castShadow>
          <boxGeometry args={[0.92, 0.82, 3.4]} />
          <meshStandardMaterial color={hullColor} roughness={0.62} metalness={0.38} />
        </mesh>
      ))}

      {/* Bendera Merah-Putih TNI AL di Buritan */}
      <group position={[0, 2.4, -12.0]}>
        <mesh position={[0, 1.5, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 3.0, 6]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
        </mesh>
        <group ref={flagRef} position={[0, 2.55, 0]}>
          <mesh position={[0, 0.22, -0.78]}>
            <boxGeometry args={[0.05, 0.44, 1.56]} />
            <meshBasicMaterial color="#dc2626" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, -0.22, -0.78]}>
            <boxGeometry args={[0.05, 0.44, 1.56]} />
            <meshBasicMaterial color="#f8fafc" side={THREE.DoubleSide} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
