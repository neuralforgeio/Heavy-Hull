import { useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { INDONESIAN_PORTS, getPortBerthTarget } from '../config/portsConfig';
import type { PortConfig } from '../config/portsConfig';
import { useGameStore } from '../store/useGameStore';

const LIGHTHOUSE_MODEL = '/models/lighthouse.glb';

const CONTAINER_COLORS = ['#dc2626', '#2563eb', '#f59e0b', '#16a34a', '#0ea5e9', '#ea580c', '#64748b'];

function SinglePort({
  port,
  lighthouseScene,
  isTargetBerth,
}: {
  port: PortConfig;
  lighthouseScene: THREE.Object3D;
  isTargetBerth: boolean;
}) {
  const beamRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.Mesh>(null);

  const lhClone = useMemo(() => {
    const c = lighthouseScene.clone(true);
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).castShadow = false;
        (child as THREE.Mesh).receiveShadow = true;
      }
    });
    return c;
  }, [lighthouseScene]);

  const lhScale = useMemo(() => {
    lighthouseScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(lighthouseScene);
    const size = new THREE.Vector3();
    box.getSize(size);
    return 24 / Math.max(size.y, 0.1);
  }, [lighthouseScene]);

  // Tumpukan kontainer deterministik di atas dermaga
  const containers = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; color: string; rot: number }> = [];
    const cols = Math.floor(port.pierLength / 16);
    for (let i = 0; i < cols; i++) {
      const stack = (i % 3) + 1;
      for (let h = 0; h < stack; h++) {
        list.push({
          x: -port.pierLength * 0.36 + i * 11.5,
          y: 3.1 + h * 2.55,
          z: -6 - (i % 2) * 4.5,
          color: CONTAINER_COLORS[(i * 3 + h + Number(port.berthNumber)) % CONTAINER_COLORS.length],
          rot: 0,
        });
      }
    }
    return list;
  }, [port.pierLength, port.berthNumber]);

  const cranes = useMemo(() => {
    const arr: number[] = [];
    const span = port.pierLength * 0.62;
    for (let i = 0; i < port.craneCount; i++) {
      arr.push(port.craneCount === 1 ? 0 : -span / 2 + (i / (port.craneCount - 1)) * span);
    }
    return arr;
  }, [port.craneCount, port.pierLength]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (beamRef.current) {
      beamRef.current.rotation.y += dt * 0.85;
    }
    if (beaconRef.current) {
      const pulse = 1 + Math.sin(state.clock.getElapsedTime() * 4.2) * 0.25;
      beaconRef.current.scale.set(pulse, 1, pulse);
    }
  });

  const berth = getPortBerthTarget(port);
  const relBerthLocalZ = port.berthOffsetForward;

  return (
    <group name={`port-${port.id}`} position={[port.x, 0, port.z]} rotation={[0, port.facingRad, 0]}>
      {/* Pulau daratan berbukit */}
      <mesh position={[0, -1.5, -port.landRadius * 0.55]} receiveShadow>
        <cylinderGeometry args={[port.landRadius * 0.82, port.landRadius * 1.15, 7, 16]} />
        <meshStandardMaterial color="#b99c6b" roughness={0.95} />
      </mesh>
      <mesh position={[0, 3.2, -port.landRadius * 0.68]} receiveShadow>
        <coneGeometry args={[port.landRadius * 0.72, 16, 12]} />
        <meshStandardMaterial color="#3d6b47" roughness={0.92} />
      </mesh>
      <mesh position={[-port.landRadius * 0.36, 1.8, -port.landRadius * 0.45]} receiveShadow>
        <coneGeometry args={[port.landRadius * 0.42, 11, 10]} />
        <meshStandardMaterial color="#4b7b50" roughness={0.92} />
      </mesh>
      <mesh position={[port.landRadius * 0.38, 1.4, -port.landRadius * 0.52]} receiveShadow>
        <coneGeometry args={[port.landRadius * 0.38, 9, 10]} />
        <meshStandardMaterial color="#35613f" roughness={0.92} />
      </mesh>

      {/* Dinding & Lantai Dermaga Beton (Quay Wall) */}
      <mesh position={[0, 0.2, 18]} receiveShadow castShadow>
        <boxGeometry args={[port.pierLength, 4.4, port.pierDepth]} />
        <meshStandardMaterial color="#64748b" roughness={0.85} />
      </mesh>
      {/* Garis tepi keselamatan kuning di pinggir dermaga */}
      <mesh position={[0, 2.45, 18 + port.pierDepth * 0.5 - 0.8]}>
        <boxGeometry args={[port.pierLength, 0.14, 1.1]} />
        <meshStandardMaterial color="#facc15" roughness={0.6} />
      </mesh>
      {/* Fender karet hitam sepanjang dinding dermaga */}
      {[-0.4, -0.2, 0, 0.2, 0.4].map((frac) => (
        <mesh key={frac} position={[frac * port.pierLength, 0.6, 18 + port.pierDepth * 0.5 + 0.5]}>
          <boxGeometry args={[4.2, 2.4, 1.0]} />
          <meshStandardMaterial color="#0f172a" roughness={0.95} />
        </mesh>
      ))}

      {/* Gudang / Terminal Pelabuhan */}
      <mesh position={[0, 6.2, -10]} receiveShadow>
        <boxGeometry args={[port.pierLength * 0.52, 8.2, 16]} />
        <meshStandardMaterial
          color={port.variant === 'passenger' ? '#e2e8f0' : '#475569'}
          roughness={0.78}
        />
      </mesh>
      <mesh position={[0, 10.6, -10]}>
        <boxGeometry args={[port.pierLength * 0.54, 0.9, 16.8]} />
        <meshStandardMaterial color={port.accentColor} roughness={0.55} />
      </mesh>

      {/* Tangki BBM khusus pelabuhan energi (Tanjung Perak) */}
      {port.variant === 'energy' &&
        [-28, -18, 22, 32].map((tx) => (
          <mesh key={tx} position={[tx, 6.5, -26]}>
            <cylinderGeometry args={[4.5, 4.5, 10, 14]} />
            <meshStandardMaterial color="#e5e7eb" metalness={0.2} roughness={0.5} />
          </mesh>
        ))}

      {/* Menara Pengawas Pelabuhan */}
      <group position={[port.pierLength * 0.36, 2.4, -8]}>
        <mesh position={[0, 8.5, 0]}>
          <boxGeometry args={[5.5, 17, 5.5]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
        </mesh>
        <mesh position={[0, 18.2, 0]}>
          <boxGeometry args={[7.8, 3.2, 7.8]} />
          <meshStandardMaterial color="#0ea5e9" roughness={0.25} metalness={0.6} />
        </mesh>
        <mesh position={[0, 20.2, 0]}>
          <boxGeometry args={[8.4, 0.9, 8.4]} />
          <meshStandardMaterial color={port.accentColor} />
        </mesh>
      </group>

      {/* Tumpukan Kontainer Pelabuhan */}
      {containers.map((c, idx) => (
        <mesh key={idx} position={[c.x, c.y, c.z + 18]} rotation={[0, c.rot, 0]}>
          <boxGeometry args={[9.4, 2.45, 2.5]} />
          <meshStandardMaterial color={c.color} roughness={0.65} />
        </mesh>
      ))}

      {/* Crane STS (Ship-to-Shore Gantry Crane) */}
      {cranes.map((cx, idx) => (
        <group key={idx} position={[cx, 2.4, 25]}>
          {/* 4 kaki baja */}
          <mesh position={[-3.2, 11, -3.5]}>
            <boxGeometry args={[1.1, 22, 1.1]} />
            <meshStandardMaterial color={port.accentColor} roughness={0.55} />
          </mesh>
          <mesh position={[3.2, 11, -3.5]}>
            <boxGeometry args={[1.1, 22, 1.1]} />
            <meshStandardMaterial color={port.accentColor} roughness={0.55} />
          </mesh>
          <mesh position={[-3.2, 11, 3.5]}>
            <boxGeometry args={[1.1, 22, 1.1]} />
            <meshStandardMaterial color={port.accentColor} roughness={0.55} />
          </mesh>
          <mesh position={[3.2, 11, 3.5]}>
            <boxGeometry args={[1.1, 22, 1.1]} />
            <meshStandardMaterial color={port.accentColor} roughness={0.55} />
          </mesh>
          {/* Balok lengan menjorok ke laut */}
          <mesh position={[0, 22.5, 9]}>
            <boxGeometry args={[7.4, 1.6, 28]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.5} />
          </mesh>
          {/* Kabin operator */}
          <mesh position={[0, 20.5, 11]}>
            <boxGeometry args={[3.2, 2.4, 3.2]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* Model Mercusuar CC0 (lighthouse.glb) */}
      <group position={[-port.pierLength * 0.44, 1.2, 16]}>
        <primitive object={lhClone} scale={lhScale} />
        <group ref={beamRef} position={[0, 22, 0]}>
          <mesh position={[0, 0, 14]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[4.5, 28, 10, 1, true]} />
            <meshBasicMaterial
              color="#fef08a"
              transparent
              opacity={0.14}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>

      {/* Indikator zona sandar aktif (menyala bila pemain mendapat izin sandar di dermaga ini!) */}
      {isTargetBerth && (
        <group position={[0, 0.35, relBerthLocalZ]}>
          <mesh ref={beaconRef} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[10, 13.5, 32]} />
            <meshBasicMaterial color={port.accentColor} transparent opacity={0.78} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 12, 0]}>
            <cylinderGeometry args={[0.35, 0.35, 24, 8]} />
            <meshBasicMaterial color={port.accentColor} transparent opacity={0.45} />
          </mesh>
          <mesh position={[0, 25, 0]}>
            <octahedronGeometry args={[3.2, 0]} />
            <meshBasicMaterial color="#facc15" />
          </mesh>
        </group>
      )}

      {/* Penanda tersembunyi untuk akses debug posisi */}
      <group userData={{ berthX: berth.x, berthZ: berth.z }} />
    </group>
  );
}

export function IndonesianPorts() {
  const { scene } = useGLTF(LIGHTHOUSE_MODEL);
  const dockingPortId = useGameStore((s) => s.dockingPortId);

  return (
    <group name="indonesian-ports-root">
      {INDONESIAN_PORTS.map((port) => (
        <SinglePort
          key={port.id}
          port={port}
          lighthouseScene={scene}
          isTargetBerth={dockingPortId === port.id}
        />
      ))}
    </group>
  );
}

useGLTF.preload(LIGHTHOUSE_MODEL);
