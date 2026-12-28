import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Globe,
  Home,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  User,
  Users,
  X,
} from 'lucide-react';
import { useGameStore } from '../game/store';
import {
  connectRoom,
  connectServerDirectory,
  isSupabaseConfigured,
  requestPublicServersRefresh,
} from '../game/supabaseMultiplayer';
import { connectHenziaRoom } from '../game/henziaMultiplayer';
import { henziaAudio } from '../game/henziaAudio';
import { GameId, ServerConfig } from '../game/types';
import { NoiseBackground, STOCK_NOISE_RAINBOW } from './ui/NoiseBackground';
import { useIsMobileDevice } from './MobileControls';

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'HZ';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function HomeAndServers() {
  const {
    screen,
    selectedGame,
    playerName,
    publicServers,
    setScreen,
    setSelectedGame,
    setPlayerName,
    joinServer,
  } = useGameStore();

  const isMobile = useIsMobileDevice();
  const [hoveredCard, setHoveredCard] = useState<GameId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [directCode, setDirectCode] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';
    }
    return '';
  });

  const isHenziaSelected = selectedGame === 'henzia';

  // Create Server form state
  const [srvName, setSrvName] = useState('Floor 24 Night');
  const [srvPublic, setSrvPublic] = useState(true);
  const [srvMaxPlayers, setSrvMaxPlayers] = useState(8);
  const [srvFillBots, setSrvFillBots] = useState(true);
  const [srvDuration, setSrvDuration] = useState(180);
  const [createdCode, setCreatedCode] = useState(() => generateRoomCode());
  const [copiedLink, setCopiedLink] = useState(false);

  const openGameServers = (gameId: GameId) => {
    setSelectedGame(gameId);
    setSrvName(gameId === 'henzia' ? 'Vice Coast Free Roam' : 'Floor 24 Night');
    setSrvMaxPlayers(gameId === 'henzia' ? 12 : 8);
    setScreen('servers');
  };

  // Connect lightweight Supabase public server directory + live 3s auto-refresh (no reload needed!)
  useEffect(() => {
    connectServerDirectory();
    requestPublicServersRefresh();
    const timer = window.setInterval(() => {
      requestPublicServersRefresh();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [screen]);

  const enterServer = (cfg: ServerConfig, isCreator = false) => {
    // Request browser Fullscreen + Keyboard Lock for ['Escape'] inside user click gesture
    // so single-press Escape opens our in-game menu WITHOUT kicking out of Fullscreen!
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement) {
        const res = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
        if (res && typeof (res as Promise<void>).then === 'function') {
          (res as Promise<void>)
            .then(() => {
              const kb = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard;
              kb?.lock?.(['Escape']).catch(() => {});
            })
            .catch(() => {});
        }
      } else {
        const kb = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard;
        kb?.lock?.(['Escape']).catch(() => {});
      }
    } catch {
      // Ignore if environment denies fullscreen
    }

    const resolvedCfg: ServerConfig = { ...cfg, gameId: cfg.gameId ?? selectedGame };
    joinServer(resolvedCfg, isCreator);
    if (resolvedCfg.gameId === 'henzia') {
      henziaAudio.unlock();
      henziaAudio.setVolume(useGameStore.getState().masterVolume / 10);
      connectHenziaRoom(resolvedCfg);
    } else {
      connectRoom(resolvedCfg);
    }
  };

  const handleCreateAndJoin = () => {
    const code = createdCode || generateRoomCode();
    const cfg: ServerConfig = {
      code,
      name: srvName.trim() || (isHenziaSelected ? 'Henzia City Server' : 'Floor 24 Server'),
      gameId: selectedGame,
      isPublic: srvPublic,
      maxPlayers: srvMaxPlayers,
      fillWithBots: isHenziaSelected ? false : srvFillBots,
      roundDuration: srvDuration,
      hostName: playerName,
      playerCount: 1,
    };
    enterServer(cfg, true);
  };

  const handleJoinByCode = () => {
    const clean = directCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!clean) return;
    const existing = publicServers.find((s) => s.code === clean);
    enterServer(
      existing || {
        code: clean,
        name: `Server ${clean}`,
        gameId: selectedGame,
        isPublic: false,
        maxPlayers: isHenziaSelected ? 12 : 8,
        fillWithBots: !isHenziaSelected,
        roundDuration: 180,
        hostName: 'Host',
        playerCount: 1,
      }
    );
  };

  const handleQuickPlay = () => {
    const gameServers = publicServers.filter((s) => (s.gameId ?? 'murder_mystery') === selectedGame);
    const openPublic = gameServers.find((s) => s.playerCount < s.maxPlayers);
    if (openPublic) {
      enterServer(openPublic);
    } else if (isHenziaSelected) {
      enterServer({
        code: 'HENZIA-01',
        name: 'Henzia City Public',
        gameId: 'henzia',
        isPublic: true,
        maxPlayers: 12,
        fillWithBots: false,
        roundDuration: 0,
        hostName: playerName,
        playerCount: 1,
      });
    } else {
      enterServer({
        code: 'FLOOR24',
        name: 'Floor 24 Public',
        gameId: 'murder_mystery',
        isPublic: true,
        maxPlayers: 8,
        fillWithBots: true,
        roundDuration: 180,
        hostName: playerName,
        playerCount: 1,
      });
    }
  };

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?game=${selectedGame}&room=${createdCode}`
      : `?game=${selectedGame}&room=${createdCode}`;

  const handleCopyCreateInvite = () => {
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const mmActivePlayers = publicServers
    .filter((s) => (s.gameId ?? 'murder_mystery') === 'murder_mystery')
    .reduce((acc, s) => acc + s.playerCount, 0);
  const henziaActivePlayers = publicServers
    .filter((s) => s.gameId === 'henzia')
    .reduce((acc, s) => acc + s.playerCount, 0);

  const q = searchQuery.trim().toLowerCase();
  const matchesMurderMystery = !q || 'murder mystery floor 24 office henzimurders'.includes(q);
  const matchesHenzia = !q || 'henzia gta vi 6 vice coast open world city cars rpg'.includes(q);
  const filteredPublicServers = publicServers.filter(
    (srv) =>
      (srv.gameId ?? 'murder_mystery') === selectedGame &&
      (!q ||
        srv.name.toLowerCase().includes(q) ||
        srv.code.toLowerCase().includes(q) ||
        srv.hostName.toLowerCase().includes(q))
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: '#000000',
        color: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* TOP BAR (Pure OLED Black, Reference Screenshot 3/4 UX, zero blue) */}
      <header
        style={{
          height: '60px',
          flexShrink: 0,
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#000000',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <button
            onClick={() => setScreen('home')}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              fontSize: '18px',
              fontWeight: 600,
              letterSpacing: '-0.04em',
              color: '#ffffff',
            }}
          >
            henziMurders
          </button>
        </div>

        {/* Center Search Input (hidden on tiny phones so header stays crisp) */}
        {!isMobile && (
          <div
            style={{
              width: '320px',
              height: '36px',
              borderRadius: '9999px',
              backgroundColor: '#0c0c0c',
              border: '1px solid rgba(255, 255, 255, 0.10)',
              padding: '0 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Search size={14} color="#666666" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search experiences..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#ffffff',
                fontSize: '13px',
              }}
            />
          </div>
        )}

        {/* Right Profile Codename Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            height: '36px',
            padding: '0 12px',
            borderRadius: '9999px',
            backgroundColor: '#0c0c0c',
            border: '1px solid rgba(255, 255, 255, 0.12)',
          }}
        >
          <User size={14} color="#a1a1a1" />
          <input
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            aria-label="Username"
            style={{
              width: '112px',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 500,
            }}
          />
        </div>
      </header>

      {/* BODY LAYOUT: Slim Left Sidebar + Scrollable Content */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Left Navigation Rail */}
        <aside
          style={{
            width: isMobile ? '60px' : '76px',
            flexShrink: 0,
            borderRight: '1px solid rgba(255, 255, 255, 0.08)',
            padding: isMobile ? '12px 4px' : '18px 8px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px',
            backgroundColor: '#000000',
          }}
        >
          <button
            onClick={() => setScreen('home')}
            style={{
              width: '56px',
              height: '52px',
              borderRadius: '14px',
              border: 'none',
              cursor: 'pointer',
              backgroundColor: screen === 'home' ? '#161616' : 'transparent',
              color: screen === 'home' ? '#ffffff' : '#666666',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              fontSize: '11px',
              fontWeight: 500,
            }}
          >
            <Home size={18} strokeWidth={1.8} />
            <span>Home</span>
          </button>

          <button
            onClick={() => setScreen('servers')}
            style={{
              width: '56px',
              height: '52px',
              borderRadius: '14px',
              border: 'none',
              cursor: 'pointer',
              backgroundColor: screen === 'servers' ? '#161616' : 'transparent',
              color: screen === 'servers' ? '#ffffff' : '#666666',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              fontSize: '11px',
              fontWeight: 500,
            }}
          >
            <Server size={18} strokeWidth={1.8} />
            <span>Servers</span>
          </button>
        </aside>

        {/* MAIN CONTENT AREA */}
        <main style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '16px 14px' : '32px 44px' }}>
          {/* ========================================================== */}
          {/* HOME PAGE (Reference Screenshot 3 — ONE game card + hover  */}
          {/* reveals our exact Muzec NoiseBackground rainbow Play CTA!) */}
          {/* ========================================================== */}
          {screen === 'home' && (
            <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
              <div style={{ marginBottom: '22px' }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: '26px',
                    fontWeight: 600,
                    letterSpacing: '-0.03em',
                    color: '#ffffff',
                  }}
                >
                  Home
                </h1>
              </div>

              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 600,
                  letterSpacing: '-0.02em',
                  color: '#a1a1a1',
                  marginBottom: '14px',
                }}
              >
                Recommended For You
              </div>

              {/* Experience Cards: Murder Mystery + HENZIA (20km Open World) */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px' }}>
                {matchesMurderMystery && (
                  <div
                    onMouseEnter={() => setHoveredCard('murder_mystery')}
                    onMouseLeave={() => setHoveredCard(null)}
                    onClick={() => openGameServers('murder_mystery')}
                    style={{
                      width: '324px',
                      borderRadius: '24px',
                      backgroundColor: '#0c0c0c',
                      border: `1px solid ${hoveredCard === 'murder_mystery' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.10)'}`,
                      padding: '12px',
                      cursor: 'pointer',
                      transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease',
                      transform: hoveredCard === 'murder_mystery' ? 'translateY(-3px)' : 'translateY(0)',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '16 / 9',
                        borderRadius: '14px',
                        overflow: 'hidden',
                        backgroundColor: '#161616',
                      }}
                    >
                      <img
                        src="/previews/cover_lobby.jpg"
                        alt="Murder Mystery — Floor 24"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          transition: 'transform 350ms ease',
                          transform: hoveredCard === 'murder_mystery' ? 'scale(1.03)' : 'scale(1)',
                        }}
                      />
                    </div>

                    <div style={{ padding: '12px 4px 4px' }}>
                      <div style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '-0.025em', color: '#ffffff' }}>
                        Murder Mystery
                      </div>
                      <div
                        className="tabular-nums"
                        style={{
                          marginTop: '4px',
                          fontSize: '12.5px',
                          color: '#a1a1a1',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <span>Floor 24 · Office</span>
                        <span style={{ color: '#666666' }}>·</span>
                        <span>{mmActivePlayers > 0 ? `${mmActivePlayers} active` : 'Ready'}</span>
                      </div>
                    </div>

                    <div
                      style={{
                        overflow: 'hidden',
                        maxHeight: hoveredCard === 'murder_mystery' || isMobile ? '68px' : '0px',
                        opacity: hoveredCard === 'murder_mystery' || isMobile ? 1 : 0,
                        marginTop: hoveredCard === 'murder_mystery' || isMobile ? '12px' : '0px',
                        transition: 'max-height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, margin-top 200ms ease',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openGameServers('murder_mystery');
                      }}
                    >
                      <NoiseBackground gradientColors={STOCK_NOISE_RAINBOW} noiseIntensity={0.22} fullWidth>
                        <button className="noise-bg-inner-btn" style={{ height: '42px' }}>
                          <Play size={14} fill="#ffffff" strokeWidth={0} />
                          <span>Play</span>
                        </button>
                      </NoiseBackground>
                    </div>
                  </div>
                )}

                {matchesHenzia && (
                  <div
                    onMouseEnter={() => setHoveredCard('henzia')}
                    onMouseLeave={() => setHoveredCard(null)}
                    onClick={() => openGameServers('henzia')}
                    style={{
                      width: '324px',
                      borderRadius: '24px',
                      backgroundColor: '#0c0c0c',
                      border: `1px solid ${hoveredCard === 'henzia' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.10)'}`,
                      padding: '12px',
                      cursor: 'pointer',
                      transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease',
                      transform: hoveredCard === 'henzia' ? 'translateY(-3px)' : 'translateY(0)',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '16 / 9',
                        borderRadius: '14px',
                        overflow: 'hidden',
                        backgroundColor: '#161616',
                      }}
                    >
                      <img
                        src="/previews/henzia_cover.jpg"
                        alt="HENZIA — Vice Coast Open World"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          objectPosition: 'center center',
                          transition: 'transform 350ms ease',
                          transform: hoveredCard === 'henzia' ? 'scale(1.03)' : 'scale(1)',
                        }}
                      />
                    </div>

                    <div style={{ padding: '12px 4px 4px' }}>
                      <div style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '-0.025em', color: '#ffffff' }}>
                        HENZIA
                      </div>
                      <div
                        className="tabular-nums"
                        style={{
                          marginTop: '4px',
                          fontSize: '12.5px',
                          color: '#a1a1a1',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <span>Vice Coast · 20 km</span>
                        <span style={{ color: '#666666' }}>·</span>
                        <span>{henziaActivePlayers > 0 ? `${henziaActivePlayers} active` : 'Ready'}</span>
                      </div>
                    </div>

                    <div
                      style={{
                        overflow: 'hidden',
                        maxHeight: hoveredCard === 'henzia' || isMobile ? '68px' : '0px',
                        opacity: hoveredCard === 'henzia' || isMobile ? 1 : 0,
                        marginTop: hoveredCard === 'henzia' || isMobile ? '12px' : '0px',
                        transition: 'max-height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, margin-top 200ms ease',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openGameServers('henzia');
                      }}
                    >
                      <NoiseBackground gradientColors={STOCK_NOISE_RAINBOW} noiseIntensity={0.22} fullWidth>
                        <button className="noise-bg-inner-btn" style={{ height: '42px' }}>
                          <Play size={14} fill="#ffffff" strokeWidth={0} />
                          <span>Play</span>
                        </button>
                      </NoiseBackground>
                    </div>
                  </div>
                )}

                {!matchesMurderMystery && !matchesHenzia && (
                  <div style={{ fontSize: '13.5px', color: '#666666', padding: '16px 0' }}>
                    No experiences match &ldquo;{searchQuery}&rdquo;.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* GAME DETAILS + LIVE PUBLIC SERVER BROWSER + CREATE SERVER  */}
          {/* (Reference Screenshot 4 UX in Pure OLED Black!)            */}
          {/* ========================================================== */}
          {screen === 'servers' && (
            <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
              <button
                onClick={() => setScreen('home')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'none',
                  border: 'none',
                  color: '#a1a1a1',
                  fontSize: '13px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: 0,
                  marginBottom: '18px',
                }}
              >
                <ArrowLeft size={15} />
                <span>Back to Home</span>
              </button>

              {/* Hero Game Banner Card */}
              <div
                style={{
                  borderRadius: '28px',
                  backgroundColor: '#0c0c0c',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  overflow: 'hidden',
                  marginBottom: '26px',
                }}
              >
                <div style={{ position: 'relative', height: '240px', width: '100%' }}>
                  <img
                    src={isHenziaSelected ? '/previews/henzia_cover.jpg' : '/previews/preview_conference.jpg'}
                    alt={isHenziaSelected ? 'HENZIA Vice Coast' : 'Floor 24 Conference'}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: isHenziaSelected ? 'center 56%' : 'center center',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(to top, #0c0c0c 5%, rgba(12,12,12,0.45) 55%, rgba(0,0,0,0.2) 100%)',
                    }}
                  />

                  <div
                    style={{
                      position: 'absolute',
                      left: isMobile ? '16px' : '28px',
                      right: isMobile ? '16px' : '28px',
                      bottom: isMobile ? '16px' : '22px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'flex-end',
                      justifyContent: 'space-between',
                      gap: '14px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
                      <img
                        src={isHenziaSelected ? '/previews/henzia_cover.jpg' : '/previews/cover_lobby.jpg'}
                        alt="Icon"
                        style={{
                          width: '82px',
                          height: '82px',
                          borderRadius: '18px',
                          objectFit: 'cover',
                          objectPosition: isHenziaSelected ? '70% 62%' : 'center center',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                        }}
                      />
                      <div>
                        <h1
                          style={{
                            margin: 0,
                            fontSize: '30px',
                            fontWeight: 600,
                            letterSpacing: '-0.04em',
                            color: '#ffffff',
                          }}
                        >
                          {isHenziaSelected ? 'HENZIA' : 'Murder Mystery'}
                        </h1>
                        <div style={{ fontSize: '13px', color: '#a1a1a1', marginTop: '4px' }}>
                          {isHenziaSelected
                            ? `By henziStudio · 20 km Vice Coast Open World · ${isSupabaseConfigured ? 'EU-Central Realtime' : 'Local'}`
                            : `By henziStudio · Floor 24 Office · ${isSupabaseConfigured ? 'EU-Central Realtime' : 'Local'}`}
                        </div>
                      </div>
                    </div>

                    {/* Primary Actions: Noise Rainbow Quick Play + Create Server */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <button
                        onClick={() => {
                          setCreatedCode(generateRoomCode());
                          setCreateOpen(true);
                        }}
                        className="muzec-white-btn"
                        style={{
                          height: '48px',
                          padding: '0 22px',
                          fontSize: '13.5px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '7px',
                        }}
                      >
                        <Plus size={16} />
                        <span>Create Server</span>
                      </button>

                      <NoiseBackground gradientColors={STOCK_NOISE_RAINBOW} noiseIntensity={0.22} fullWidth={false}>
                        <button
                          onClick={handleQuickPlay}
                          className="noise-bg-inner-btn"
                          style={{ height: '42px', padding: '0 26px' }}
                        >
                          <Play size={14} fill="#ffffff" strokeWidth={0} />
                          <span>Quick Play</span>
                        </button>
                      </NoiseBackground>
                    </div>
                  </div>
                </div>
              </div>

              {/* Join by Invite Code Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  marginBottom: '18px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600, letterSpacing: '-0.025em' }}>
                      Public Servers
                    </h2>
                    <button
                      onClick={() => requestPublicServersRefresh()}
                      title="Refresh servers"
                      style={{
                        height: '26px',
                        padding: '0 10px',
                        borderRadius: '9999px',
                        border: '1px solid rgba(255,255,255,0.10)',
                        backgroundColor: '#0c0c0c',
                        color: '#a1a1a1',
                        fontSize: '11.5px',
                        fontWeight: 500,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        cursor: 'pointer',
                      }}
                    >
                      <RefreshCw size={11} />
                      <span>Auto-refresh</span>
                    </button>
                  </div>
                  <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#666666' }}>
                    Live server list updates automatically · 3D loads only after joining.
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    className="muzec-input tabular-nums"
                    value={directCode}
                    onChange={(e) => setDirectCode(e.target.value.toUpperCase())}
                    placeholder="Enter server code..."
                    style={{ width: '190px', height: '38px', padding: '0 12px', fontSize: '13px', borderRadius: '12px' }}
                  />
                  <button
                    onClick={handleJoinByCode}
                    className="muzec-glass-btn"
                    style={{ height: '38px', padding: '0 16px', borderRadius: '12px', fontSize: '13px', fontWeight: 500 }}
                  >
                    Join Code
                  </button>
                </div>
              </div>

              {/* Public Servers List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {filteredPublicServers.length === 0 ? (
                  <div
                    style={{
                      borderRadius: '20px',
                      backgroundColor: '#0c0c0c',
                      border: '1px solid rgba(255, 255, 255, 0.10)',
                      padding: '32px 24px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '15px', fontWeight: 600, color: '#ffffff' }}>
                      No active public servers right now
                    </div>
                    <div style={{ fontSize: '13px', color: '#666666', marginTop: '4px', marginBottom: '18px' }}>
                      Create a public or private server and share your invite link with friends.
                    </div>
                    <button
                      onClick={() => {
                        setCreatedCode(generateRoomCode());
                        setCreateOpen(true);
                      }}
                      className="muzec-white-btn"
                      style={{ height: '40px', padding: '0 20px', fontSize: '13px', fontWeight: 600 }}
                    >
                      Create Server
                    </button>
                  </div>
                ) : (
                  filteredPublicServers.map((srv) => (
                    <div
                      key={srv.code}
                      style={{
                        borderRadius: '18px',
                        backgroundColor: '#0c0c0c',
                        border: '1px solid rgba(255, 255, 255, 0.10)',
                        padding: '16px 20px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '16px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '12px',
                            backgroundColor: '#161616',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#ffffff',
                          }}
                        >
                          <Globe size={18} />
                        </div>
                        <div>
                          <div style={{ fontSize: '15px', fontWeight: 600, color: '#ffffff' }}>{srv.name}</div>
                          <div className="tabular-nums" style={{ fontSize: '12.5px', color: '#a1a1a1', marginTop: '2px' }}>
                            {isHenziaSelected
                              ? `Host: ${srv.hostName} · Code: ${srv.code} · Free Roam`
                              : `Host: ${srv.hostName} · Code: ${srv.code} · ${srv.fillWithBots ? 'Bots On' : 'PvP Only'} · ${Math.round(srv.roundDuration / 60)}m`}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <span
                          className="tabular-nums"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '13px',
                            fontWeight: 500,
                            color: '#a1a1a1',
                          }}
                        >
                          <Users size={14} />
                          {srv.playerCount} / {srv.maxPlayers}
                        </span>
                        <button
                          onClick={() => enterServer(srv)}
                          className="muzec-white-btn"
                          style={{ height: '38px', padding: '0 20px', fontSize: '13px', fontWeight: 600 }}
                        >
                          Join
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ========================================================== */}
      {/* CREATE SERVER MODAL (Apple iOS Pure OLED Black Sheet)      */}
      {/* ========================================================== */}
      {createOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="muzec-panel animate-reveal"
            style={{
              width: 'min(440px, calc(100vw - 24px))',
              maxHeight: 'calc(100vh - 32px)',
              overflowY: 'auto',
              padding: isMobile ? '20px' : '26px',
              backgroundColor: '#0c0c0c',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600, letterSpacing: '-0.03em' }}>
                Create Server
              </h3>
              <button
                onClick={() => setCreateOpen(false)}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '9999px',
                  border: 'none',
                  backgroundColor: '#161616',
                  color: '#a1a1a1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Server Name */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#666666', marginBottom: '6px' }}>
                Server Name
              </label>
              <input
                className="muzec-input"
                value={srvName}
                onChange={(e) => setSrvName(e.target.value)}
                maxLength={28}
                style={{ height: '42px', padding: '0 14px', fontSize: '14px' }}
              />
            </div>

            {/* Visibility: Public vs Private */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#666666', marginBottom: '6px' }}>
                Visibility
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', padding: '4px', borderRadius: '14px', backgroundColor: '#000000', border: '1px solid rgba(255,255,255,0.10)' }}>
                {[
                  { label: 'Public', val: true, icon: Globe },
                  { label: 'Private (Invite)', val: false, icon: Lock },
                ].map(({ label, val, icon: Icon }) => {
                  const active = srvPublic === val;
                  return (
                    <button
                      key={label}
                      onClick={() => setSrvPublic(val)}
                      style={{
                        height: '34px',
                        borderRadius: '10px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: active ? '#ffffff' : 'transparent',
                        color: active ? '#000000' : '#a1a1a1',
                        fontSize: '12.5px',
                        fontWeight: active ? 600 : 500,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                      }}
                    >
                      <Icon size={13} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Max Players & Round Duration (Murder Mystery only) */}
            <div style={{ display: 'grid', gridTemplateColumns: isHenziaSelected ? '1fr' : '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', color: '#666666', marginBottom: '6px' }}>
                  Max Players
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', padding: '4px', borderRadius: '14px', backgroundColor: '#000000', border: '1px solid rgba(255,255,255,0.10)' }}>
                  {[3, 6, 8, 12].map((n) => (
                    <button
                      key={n}
                      onClick={() => setSrvMaxPlayers(n)}
                      className="tabular-nums"
                      style={{
                        height: '32px',
                        borderRadius: '10px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: srvMaxPlayers === n ? '#ffffff' : 'transparent',
                        color: srvMaxPlayers === n ? '#000000' : '#a1a1a1',
                        fontSize: '12.5px',
                        fontWeight: 600,
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {!isHenziaSelected && (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: '#666666', marginBottom: '6px' }}>
                    Round Time
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px', padding: '4px', borderRadius: '14px', backgroundColor: '#000000', border: '1px solid rgba(255,255,255,0.10)' }}>
                    {[
                      { l: '2m', v: 120 },
                      { l: '3m', v: 180 },
                      { l: '4m', v: 240 },
                    ].map((o) => (
                      <button
                        key={o.v}
                        onClick={() => setSrvDuration(o.v)}
                        className="tabular-nums"
                        style={{
                          height: '32px',
                          borderRadius: '10px',
                          border: 'none',
                          cursor: 'pointer',
                          backgroundColor: srvDuration === o.v ? '#ffffff' : 'transparent',
                          color: srvDuration === o.v ? '#000000' : '#a1a1a1',
                          fontSize: '12.5px',
                          fontWeight: 600,
                        }}
                      >
                        {o.l}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* AI Bots Toggle (Murder Mystery only) */}
            {!isHenziaSelected && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: '14px', backgroundColor: '#000000', border: '1px solid rgba(255,255,255,0.10)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: '#ffffff' }}>Fill empty slots with AI Bots</div>
                  <div style={{ fontSize: '11.5px', color: '#666666' }}>Turn off for pure human PvP matches</div>
                </div>
                <button
                  onClick={() => setSrvFillBots((v) => !v)}
                  style={{
                    height: '28px',
                    padding: '0 12px',
                    borderRadius: '9999px',
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: srvFillBots ? '#ffffff' : '#242424',
                    color: srvFillBots ? '#000000' : '#a1a1a1',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  {srvFillBots ? 'On' : 'Off'}
                </button>
              </div>
            )}

            {/* Shareable Invite Link Preview */}
            <div style={{ padding: '10px 12px', borderRadius: '14px', backgroundColor: '#000000', border: '1px solid rgba(255,255,255,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '11px', color: '#666666' }}>Invite Link (Code: {createdCode})</div>
                <div className="tabular-nums" style={{ fontSize: '12px', color: '#a1a1a1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {inviteUrl}
                </div>
              </div>
              <button
                onClick={handleCopyCreateInvite}
                className="muzec-glass-btn"
                style={{ height: '32px', padding: '0 12px', borderRadius: '10px', fontSize: '12px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}
              >
                {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedLink ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <button
              onClick={handleCreateAndJoin}
              className="muzec-white-btn"
              style={{ height: '46px', fontSize: '14px', fontWeight: 600 }}
            >
              Create &amp; Enter Server
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
