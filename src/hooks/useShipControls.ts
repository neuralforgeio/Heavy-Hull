import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import type { InputState } from '../types/game';

/**
 * Input keyboard:
 * - W / ↑ : tambah throttle maju
 * - S / ↓ : turunkan throttle / mundur
 * - A / ← : putar kemudi ke kiri
 * - D / → : putar kemudi ke kanan
 * - Q / E : Bow Thruster kiri / kanan
 * - F / G : Stern Thruster kiri / kanan
 * - X / Space : STOP mesin (kecepatan turun perlahan oleh hambatan air)
 * - H : bunyikan klakson kapal (horn)
 */
export function useShipControls() {
  const keysRef = useRef<InputState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    bowLeft: false,
    bowRight: false,
    sternLeft: false,
    sternRight: false,
  });

  useEffect(() => {
    const updateKey = (code: string, isDown: boolean, repeat: boolean) => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          keysRef.current.forward = isDown;
          break;
        case 'KeyS':
        case 'ArrowDown':
          keysRef.current.backward = isDown;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          keysRef.current.left = isDown;
          break;
        case 'KeyD':
        case 'ArrowRight':
          keysRef.current.right = isDown;
          break;
        case 'KeyQ':
          keysRef.current.bowLeft = isDown;
          break;
        case 'KeyE':
          keysRef.current.bowRight = isDown;
          break;
        case 'KeyF':
          keysRef.current.sternLeft = isDown;
          break;
        case 'KeyG':
          keysRef.current.sternRight = isDown;
          break;
        case 'KeyX':
        case 'Space':
          if (isDown && !repeat) {
            useGameStore.getState().stopEngine();
          }
          break;
        case 'KeyH':
          if (!repeat) {
            useGameStore.getState().setHornHolding(isDown);
          }
          break;
        default:
          break;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.code === 'Space' || event.code.startsWith('Arrow')) {
        event.preventDefault();
      }
      updateKey(event.code, true, event.repeat);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      updateKey(event.code, false, false);
    };

    const onBlur = () => {
      const k = keysRef.current;
      k.forward = false;
      k.backward = false;
      k.left = false;
      k.right = false;
      k.bowLeft = false;
      k.bowRight = false;
      k.sternLeft = false;
      k.sternRight = false;
      useGameStore.getState().setHornHolding(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const readKeyboardInput = (): InputState => keysRef.current;

  return { readKeyboardInput };
}
