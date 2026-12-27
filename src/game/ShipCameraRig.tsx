import { useEffect, useRef } from 'react';
import type { ComponentRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { getPlayerShipSpec } from '../config/playerShips';
import { useGameStore } from '../store/useGameStore';

interface ShipCameraRigProps {
  shipRef: React.RefObject<THREE.Group>;
}

/**
 * Kamera kapal ganda:
 * 1. Mode Orang Ketiga (`third_person`): OrbitControls terkunci tepat di tengah kapal!
 * 2. Mode Anjungan / Orang Pertama (`first_person`): Kamera berada tepat di jendela anjungan
 *    kapal menghadap haluan & lautan lepas, ikut bergoyang realistis mengikuti ombak (pitch/roll/heave)!
 *    Pemain bisa menengok kiri/kanan sedikit dengan drag & menekan `V` untuk ganti kamera.
 */
export function ShipCameraRig({ shipRef }: ShipCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const prevShipPos = useRef(new THREE.Vector3());
  const prevScreenRef = useRef<string>('menu');
  const prevModeRef = useRef<'third_person' | 'first_person'>('third_person');
  const lastDistRef = useRef(0);
  const initialized = useRef(false);
  const fpYawOffset = useRef(0);
  const fpPitchOffset = useRef(-0.04);
  const draggingFp = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const tempEye = useRef(new THREE.Vector3());
  const tempLook = useRef(new THREE.Vector3());

  const { camera, gl } = useThree();

  // Hotkey `V` untuk berganti kamera Anjungan ↔ 3D & drag melihat sekitar di mode Anjungan
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'v' || e.key === 'V') {
        const cur = useGameStore.getState().cameraMode;
        useGameStore.getState().setCameraMode(cur === 'first_person' ? 'third_person' : 'first_person');
      }
    };
    const dom = gl.domElement;
    const onDown = (e: PointerEvent) => {
      if (useGameStore.getState().cameraMode !== 'first_person') return;
      draggingFp.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };
    const onMove = (e: PointerEvent) => {
      if (!draggingFp.current) return;
      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      fpYawOffset.current = THREE.MathUtils.clamp(fpYawOffset.current - dx * 0.0045, -1.25, 1.25);
      fpPitchOffset.current = THREE.MathUtils.clamp(fpPitchOffset.current - dy * 0.0035, -0.35, 0.35);
    };
    const onUp = () => {
      draggingFp.current = false;
    };
    window.addEventListener('keydown', onKey);
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [gl]);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ship = shipRef.current;
    if (!ship) return;
    const gs = useGameStore.getState();
    const screen = gs.screen;
    const isMenu = screen === 'menu';
    const mode = isMenu ? 'third_person' : gs.cameraMode;
    const spec = getPlayerShipSpec(gs.selectedPlayerShipId);

    // ===== Mode First-Person / Anjungan =====
    if (mode === 'first_person') {
      if (prevModeRef.current !== 'first_person') {
        fpYawOffset.current = 0;
        fpPitchOffset.current = -0.05;
        prevModeRef.current = 'first_person';
        if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
          const pc = camera as THREE.PerspectiveCamera;
          pc.fov = 62;
          pc.updateProjectionMatrix();
        }
      }
      ship.updateMatrixWorld(true);
      tempEye.current.set(spec.bridgeEyeLocal[0], spec.bridgeEyeLocal[1], spec.bridgeEyeLocal[2]);
      ship.localToWorld(tempEye.current);

      const lookYaw = fpYawOffset.current;
      const dist = 56;
      tempLook.current.set(
        spec.bridgeEyeLocal[0] + Math.sin(lookYaw) * dist,
        spec.bridgeEyeLocal[1] + Math.sin(fpPitchOffset.current) * dist,
        spec.bridgeEyeLocal[2] + Math.cos(lookYaw) * dist
      );
      ship.localToWorld(tempLook.current);

      camera.up.set(0, 1, 0);
      camera.position.copy(tempEye.current);
      camera.lookAt(tempLook.current);
      prevShipPos.current.set(ship.position.x, ship.position.y, ship.position.z);
      return;
    }

    // ===== Mode Third-Person / Orbit tepat di tengah kapal =====
    const controls = controlsRef.current;
    if (!controls) return;
    const targetY = ship.position.y + spec.orbitTargetHeight;

    if (!initialized.current || prevModeRef.current === 'first_person') {
      prevModeRef.current = 'third_person';
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const pc = camera as THREE.PerspectiveCamera;
        pc.fov = GAME_CONFIG.camera.fov;
        pc.updateProjectionMatrix();
      }
      camera.up.set(0, 1, 0);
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
      const desiredTargetX = isMenu ? ship.position.x - 10 : ship.position.x;
      const desiredTargetZ = ship.position.z;
      const desiredTargetY = isMenu ? targetY + 1.4 : targetY;
      const kCenter = prevScreenRef.current === 'menu' && !isMenu ? 6.5 : 8.0;
      const centerAlpha = 1 - Math.exp(-kCenter * dt);
      const shiftX = desiredTargetX - controls.target.x;
      const shiftZ = desiredTargetZ - controls.target.z;
      if (Math.abs(shiftX) > 0.003 || Math.abs(shiftZ) > 0.003) {
        controls.target.x += shiftX * centerAlpha;
        controls.target.z += shiftZ * centerAlpha;
        camera.position.x += shiftX * centerAlpha;
        camera.position.z += shiftZ * centerAlpha;
      } else {
        controls.target.x = desiredTargetX;
        controls.target.z = desiredTargetZ;
      }
      const prevTargetY = controls.target.y;
      const yAlpha = 1 - Math.exp(-5.5 * dt);
      const nextTargetY = THREE.MathUtils.lerp(prevTargetY, desiredTargetY, yAlpha);
      const dyTarget = nextTargetY - prevTargetY;
      controls.target.y = nextTargetY;
      camera.position.y += dyTarget * 0.65;
      prevScreenRef.current = screen;
      prevShipPos.current.set(ship.position.x, ship.position.y, ship.position.z);
      controls.update();
    }

    const dist = camera.position.distanceTo(controls.target);
    if (Math.abs(dist - lastDistRef.current) > 0.6) {
      lastDistRef.current = dist;
      gs.setCameraDistance(dist);
    }
  });

  if (cameraMode === 'first_person') return null;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minDistance={GAME_CONFIG.camera.minDistance}
      maxDistance={GAME_CONFIG.camera.maxDistance}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI * 0.48}
    />
  );
}
