import { Suspense, useCallback, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { useGLTF, useProgress } from '@react-three/drei';
import { useGameStore } from '../../game/store';

useGLTF.preload('/models/character_human.glb', '/draco/');
useGLTF.preload('/models/helicopter.glb', '/draco/');
import { HenziaAtmosphere } from './HenziaAtmosphere';
import { HenziaPostFX } from './HenziaPostFX';
import { HenziaOcean } from './HenziaOcean';
import { HenziaTerrainAndRoads } from './HenziaTerrainAndRoads';
import { HenziaGrass } from './HenziaGrass';
import { HenziaWorldStreamer } from './HenziaWorldStreamer';
import { VehicleController } from './VehicleController';
import { HenziaParkedCars } from './HenziaParkedCars';
import { HenziaHelicopters } from './HenziaHelicopters';
import { HenziaNpcTraffic } from './HenziaNpcTraffic';
import { HenziaNpcPedestrians } from './HenziaNpcPedestrians';
import { HenziaTrafficAndMP } from './HenziaTrafficAndMP';
import { HenziaHUD } from './HenziaHUD';

/** Exact 1:1 henziMurders Pure OLED Black Loading Screen */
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
        {active ? 'Loading Henzia open world...' : 'Compiling PBR shaders...'}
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

export default function HenziaScene() {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const [sunMesh, setSunMesh] = useState<THREE.Mesh | null>(null);
  const handleSunReady = useCallback((mesh: THREE.Mesh | null) => setSunMesh(mesh), []);

  useEffect(() => {
    return () => {
      useGameStore.getState().setSceneReady(false);
    };
  }, []);

  const dpr: [number, number] = graphicsQuality === 'ultra' ? [1, 1.5] : [0.85, 1.15];

  return (
    <div style={{ width: '100vw', height: '100dvh', position: 'relative', backgroundColor: '#000000', touchAction: 'none' }}>
      <Canvas
        shadows
        dpr={dpr}
        camera={{ fov: 66, near: 0.42, far: 5200, position: [124.2, 3.6, 153] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
      >
        <Suspense fallback={null}>
          <HenziaAtmosphere onSunReady={handleSunReady} />
          <HenziaOcean />
          <HenziaTerrainAndRoads />
          <HenziaGrass />
          <HenziaWorldStreamer />
          <VehicleController />
          <HenziaParkedCars />
          <HenziaHelicopters />
          <HenziaNpcTraffic />
          <HenziaNpcPedestrians />
          <HenziaTrafficAndMP />
          <HenziaPostFX sunMesh={sunMesh} />
        </Suspense>
      </Canvas>

      <HenziaHUD />
      <ServerLoadingOverlay />
    </div>
  );
}
