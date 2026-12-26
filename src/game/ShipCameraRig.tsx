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
 * Kamera OrbitControls yang otomatis mengikuti perpindahan kapal
 * dan melaporkan jarak kamera ke store (untuk volume klakson berbasis jarak).
 */
export function ShipCameraRig({ shipRef }: ShipCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const prevShipPos = useRef(new THREE.Vector3());
  const lastDistRef = useRef(0);
  const initialized = useRef(false);
  const { camera } = useThree();

  useFrame(() => {
    const ship = shipRef.current;
    const controls = controlsRef.current;
    if (!ship || !controls) return;

    const targetY = ship.position.y + GAME_CONFIG.camera.targetHeightOffset;

    if (!initialized.current) {
      prevShipPos.current.set(ship.position.x, ship.position.y, ship.position.z);
      controls.target.set(ship.position.x, targetY, ship.position.z);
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

      const isMenu = useGameStore.getState().screen === 'menu';
      const menuShiftX = isMenu ? -12 : 0;
      const desiredTargetY = isMenu ? targetY + 1.5 : targetY;

      controls.target.y = THREE.MathUtils.lerp(
        controls.target.y,
        desiredTargetY,
        GAME_CONFIG.camera.followLerp
      );
      if (isMenu) {
        controls.target.x = THREE.MathUtils.lerp(controls.target.x, ship.position.x + menuShiftX, 0.04);
      }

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
