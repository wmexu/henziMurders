import { lazy, Suspense, useEffect } from 'react';
import { HomeAndServers } from './components/HomeAndServers';
import { disconnectRoom } from './game/supabaseMultiplayer';
import { disconnectHenziaRoom } from './game/henziaMultiplayer';
import { henziaAudio } from './game/henziaAudio';
import { useGameStore } from './game/store';

// Code-split BOTH 3D Engines (Murder Mystery Office + HENZIA 20km Open World)
// so Home Page & Server Browser load instantaneously with ZERO 3D download!
const GameScene = lazy(() => import('./components/GameScene'));
const HenziaScene = lazy(() => import('./components/henzia/HenziaScene'));

function ChunkLoadingFallback() {
  const activeServer = useGameStore((s) => s.activeServer);
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#000000',
        color: '#ffffff',
      }}
    >
      <div style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.04em', marginBottom: '6px' }}>
        {activeServer.name}
      </div>
      <div style={{ fontSize: '13px', color: '#666666', marginBottom: '20px' }}>
        Initializing 3D engine...
      </div>
      <div style={{ width: '220px', height: '3px', borderRadius: '9999px', backgroundColor: '#161616', overflow: 'hidden' }}>
        <div style={{ width: '16%', height: '100%', backgroundColor: '#ffffff', borderRadius: '9999px' }} />
      </div>
    </div>
  );
}

export function App() {
  const screen = useGameStore((s) => s.screen);
  const activeGame = useGameStore((s) => s.activeServer.gameId);

  useEffect(() => {
    return () => {
      disconnectRoom();
      disconnectHenziaRoom();
      henziaAudio.stop();
    };
  }, []);

  if (screen !== 'in_server') {
    return <HomeAndServers />;
  }

  return (
    <Suspense fallback={<ChunkLoadingFallback />}>
      {activeGame === 'henzia' ? <HenziaScene /> : <GameScene />}
    </Suspense>
  );
}

export default App;
