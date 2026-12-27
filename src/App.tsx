import { Suspense, useEffect } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { OfficeWorld } from './components/OfficeWorld';
import { PlayerController } from './components/PlayerController';
import { GameEntities } from './components/GameEntities';
import { HUD } from './components/HUD';
import { disconnectRoom } from './game/supabaseMultiplayer';

function LoadingOverlay() {
  const { active, progress } = useProgress();
  if (!active && progress >= 100) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#000000',
      }}
    >
      <div
        style={{
          fontSize: '28px',
          fontWeight: 600,
          letterSpacing: '-0.04em',
          color: '#ffffff',
          marginBottom: '18px',
        }}
      >
        henziMurders
      </div>
      <div
        style={{
          width: '220px',
          height: '3px',
          borderRadius: '9999px',
          backgroundColor: '#161616',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${Math.max(8, progress)}%`,
            height: '100%',
            backgroundColor: '#ffffff',
            borderRadius: '9999px',
            transition: 'width 0.2s ease',
          }}
        />
      </div>
      <div
        className="tabular-nums"
        style={{
          fontSize: '12px',
          fontWeight: 500,
          color: '#666666',
          marginTop: '12px',
          letterSpacing: '-0.01em',
        }}
      >
        Loading Floor 24 · {Math.round(progress)}%
      </div>
    </div>
  );
}

export function App() {
  useEffect(() => {
    return () => disconnectRoom();
  }, []);

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative', backgroundColor: '#000000' }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 66, near: 0.08, far: 260, position: [-2.0, 1.68, 2.8] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <Suspense fallback={null}>
          <Physics gravity={[0, -22, 0]}>
            <OfficeWorld />
            <PlayerController />
            <GameEntities />
          </Physics>
        </Suspense>
      </Canvas>

      <HUD />
      <LoadingOverlay />
    </div>
  );
}

export default App;
