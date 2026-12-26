import { HudOverlay } from './components/HudOverlay';
import { LoadingScreen } from './components/LoadingScreen';
import { RotateDeviceOverlay } from './components/RotateDeviceOverlay';
import { GameCanvas } from './game/GameCanvas';
import { useShipAudio } from './hooks/useShipAudio';

export function App() {
  useShipAudio();

  return (
    <main className="app-shell">
      <GameCanvas />
      <HudOverlay />
      <RotateDeviceOverlay />
      <LoadingScreen />
    </main>
  );
}

export default App;
