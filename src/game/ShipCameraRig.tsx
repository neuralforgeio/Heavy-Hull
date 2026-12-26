import { useRef } from 'react';
import type { ComponentRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { useGameStore } from '../store/useGameStore';

interface ShipCameraRigProps {
  shipRef: React.RefObject<THREE.Group>;
}

/**
 * Kamera OrbitControls yang SELALU mengorbit TEPAT di tengah-tengah kapal pemain!
 * - Saat di menu utama, target sedikit digeser agar kapal tampil apik di kanan kartu menu.
 * - Begitu pemain mulai bermain (`screen === 'playing'`), target kamera langsung dikembalikan
 *   tepat ke pusat (x, z) kapal sehingga kapal tidak pernah melenceng ke pinggir layar.
 */
export function ShipCameraRig({ shipRef }: ShipCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const prevShipPos = useRef(new THREE.Vector3());
  const prevScreenRef = useRef<string>('menu');
  const lastDistRef = useRef(0);
  const initialized = useRef(false);
  const { camera } = useThree();

  useFrame(() => {
    const ship = shipRef.current;
    const controls = controlsRef.current;
    if (!ship || !controls) return;

    const screen = useGameStore.getState().screen;
    const isMenu = screen === 'menu';
    const targetY = ship.position.y + GAME_CONFIG.camera.targetHeightOffset;

    if (!initialized.current) {
      prevShipPos.current.set(ship.position.x, ship.position.y, ship.position.z);
      prevScreenRef.current = screen;
      const startOffsetX = isMenu ? -10 : 0;
      controls.target.set(ship.position.x + startOffsetX, targetY, ship.position.z);
      camera.position.set(
        ship.position.x + GAME_CONFIG.camera.initialOffset[0],
        targetY + GAME_CONFIG.camera.initialOffset[1],
        ship.position.z + GAME_CONFIG.camera.initialOffset[2]
      );
      controls.update();
      initialized.current = true;
    } else {
      const dx = ship.position.x - prevShipPos.current.x;
      const dz = ship.position.z - prevShipPos.current.z;
      if (Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6) {
        camera.position.x += dx;
        camera.position.z += dz;
        controls.target.x += dx;
        controls.target.z += dz;
      }

      // Saat transisi dari menu ke gameplay, tarik target kamera TEPAT ke tengah kapal!
      const desiredTargetX = isMenu ? ship.position.x - 10 : ship.position.x;
      const desiredTargetZ = ship.position.z;
      const desiredTargetY = isMenu ? targetY + 1.4 : targetY;

      const centerLerp = prevScreenRef.current === 'menu' && !isMenu ? 0.35 : 0.18;
      const shiftX = desiredTargetX - controls.target.x;
      const shiftZ = desiredTargetZ - controls.target.z;

      if (Math.abs(shiftX) > 0.005 || Math.abs(shiftZ) > 0.005) {
        controls.target.x += shiftX * centerLerp;
        controls.target.z += shiftZ * centerLerp;
        camera.position.x += shiftX * centerLerp;
        camera.position.z += shiftZ * centerLerp;
      } else {
        controls.target.x = desiredTargetX;
        controls.target.z = desiredTargetZ;
      }

      controls.target.y = THREE.MathUtils.lerp(
        controls.target.y,
        desiredTargetY,
        GAME_CONFIG.camera.followLerp
      );

      prevScreenRef.current = screen;
      prevShipPos.current.set(ship.position.x, ship.position.y, ship.position.z);
      controls.update();
    }

    const dist = camera.position.distanceTo(controls.target);
    if (Math.abs(dist - lastDistRef.current) > 0.6) {
      lastDistRef.current = dist;
      useGameStore.getState().setCameraDistance(dist);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={GAME_CONFIG.camera.minDistance}
      maxDistance={GAME_CONFIG.camera.maxDistance}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI * 0.475}
    />
  );
}
