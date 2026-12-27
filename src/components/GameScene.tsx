import { Suspense } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { OfficeWorld } from './OfficeWorld';
import { PlayerController } from './PlayerController';
import { GameEntities } from './GameEntities';
import { HUD } from './HUD';
import { useGameStore } from '../game/store';

function ServerLoadingOverlay() {
  const { active, progress } = useProgress();
  const sceneReady = useGameStore((s) => s.sceneReady);
  const activeServer = useGameStore((s) => s.activeServer);

  const visible = active || !sceneReady;
  if (!visible) return null;

  const pct = active ? Math.min(92, Math.max(12, Math.round(progress))) : 96;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 55,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#000000',
      }}
    >
      <div
        style={{
          fontSize: '26px',
          fontWeight: 600,
          letterSpacing: '-0.04em',
          color: '#ffffff',
          marginBottom: '6px',
        }}
      >
        {activeServer.name}
      </div>
      <div style={{ fontSize: '13px', color: '#666666', marginBottom: '20px' }}>
        {active ? 'Loading Floor 24 assets...' : 'Compiling PBR shaders...'}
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
            width: `${pct}%`,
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
          marginTop: '10px',
        }}
      >
        {pct}%
      </div>
    </div>
  );
}

export default function GameScene() {
  return (
    <div style={{ width: '100vw', height: '100dvh', position: 'relative', backgroundColor: '#000000', touchAction: 'none' }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 66, near: 0.08, far: 260, position: [0.2, 1.62, 3.5] }}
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
      <ServerLoadingOverlay />
    </div>
  );
}
