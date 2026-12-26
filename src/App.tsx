import { HudOverlay } from './components/HudOverlay';
import { LoadingScreen } from './components/LoadingScreen';
import { MainMenuOverlay } from './components/MainMenuOverlay';
import { RotateDeviceOverlay } from './components/RotateDeviceOverlay';
import { SettingsModal } from './components/SettingsModal';
import { GameCanvas } from './game/GameCanvas';
import { useShipAudio } from './hooks/useShipAudio';

export function App() {
  useShipAudio();

  return (
    <main className="app-shell">
      <GameCanvas />
      <MainMenuOverlay />
      <HudOverlay />
      <SettingsModal />
      <RotateDeviceOverlay />
      <LoadingScreen />
    </main>
  );
}

export default App;
