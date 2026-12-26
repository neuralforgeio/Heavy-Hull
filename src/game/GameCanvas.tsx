import { Component, Suspense, useRef } from 'react';
import type { ReactNode } from 'react';
import { Sky } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { AiCarrierShip } from './AiCarrierShip';
import { AiTrafficFleet } from './AiTrafficFleet';
import { ContainerShip } from './ContainerShip';
import { IndonesianPorts } from './IndonesianPorts';
import { InfiniteOcean } from './InfiniteOcean';
import { ShipCameraRig } from './ShipCameraRig';
import { WakeTrail } from './WakeTrail';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-fallback">
          <h2>Gagal memuat tampilan 3D</h2>
          <p>{this.state.message}</p>
          <p>
            Pastikan file <code>public/models/container_ship.glb</code> dan{' '}
            <code>public/models/uss_enterprise.glb</code> tersedia.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export function GameCanvas() {
  const shipRef = useRef<THREE.Group>(null);

  return (
    <SceneErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{
          fov: GAME_CONFIG.camera.fov,
          near: GAME_CONFIG.camera.near,
          far: GAME_CONFIG.camera.far,
          position: GAME_CONFIG.camera.initialOffset,
        }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <color attach="background" args={[GAME_CONFIG.ocean.fogColor]} />
        <fog
          attach="fog"
          args={[
            GAME_CONFIG.ocean.fogColor,
            GAME_CONFIG.ocean.fogNear,
            GAME_CONFIG.ocean.fogFar,
          ]}
        />
        <Sky
          distance={450000}
          sunPosition={[120, 95, 160]}
          inclination={0.51}
          azimuth={0.25}
          turbidity={4.8}
          rayleigh={1.35}
          mieCoefficient={0.005}
          mieDirectionalG={0.82}
        />
        <ambientLight intensity={0.44} />
        <hemisphereLight args={['#c8e3f8', '#0d3e59', 0.92]} />
        <directionalLight
          position={[120, 95, 160]}
          intensity={1.95}
          color="#fff4df"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-70}
          shadow-camera-right={70}
          shadow-camera-top={70}
          shadow-camera-bottom={-70}
          shadow-camera-near={10}
          shadow-camera-far={380}
        />
        <directionalLight position={[-65, 38, -85]} intensity={0.48} color="#8fc0e6" />
        <InfiniteOcean shipRef={shipRef} />
        <WakeTrail shipRef={shipRef} />
        <Suspense fallback={null}>
          <ContainerShip shipRef={shipRef} />
          <AiCarrierShip playerShipRef={shipRef} />
          <AiTrafficFleet playerShipRef={shipRef} />
          <IndonesianPorts />
        </Suspense>
        <ShipCameraRig shipRef={shipRef} />
      </Canvas>
    </SceneErrorBoundary>
  );
}
