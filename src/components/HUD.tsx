import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useGameStore } from '../game/store';
import { soundEngine } from '../game/sound';
import {
  broadcastRoundStart,
  connectRoom,
  isSupabaseConfigured,
  updatePresenceName,
} from '../game/supabaseMultiplayer';
import { Role } from '../game/types';
import { NoiseBackground, STOCK_NOISE_RAINBOW } from './ui/NoiseBackground';

/** Crisp 1:1 thin 3-line hamburger SVG matching reference screenshot */
function BurgerIcon({ open }: { open: boolean }) {
  if (open) {
    return <X size={18} strokeWidth={1.8} color="#ffffff" />;
  }
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="#ffffff"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line x1="3" y1="5.5" x2="17" y2="5.5" />
      <line x1="3" y1="10" x2="17" y2="10" />
      <line x1="3" y1="14.5" x2="17" y2="14.5" />
    </svg>
  );
}

export function HUD() {
  const {
    phase,
    playerName,
    playerRole,
    preferredRole,
    playerAlive,
    playerPos,
    coinsCollected,
    totalScore,
    roundTimeLeft,
    roundWinner,
    roundReason,
    damageFlash,
    pointerLocked,
    cameraMode,
    graphicsQuality,
    roomCode,
    onlineConnected,
    onlineCount,
    pingMs,
    lobbyMembers,
    hostId,
    playerId,
    fillWithBots,
    operatives,
    droppedGun,
    setPlayerName,
    setPreferredRole,
    toggleFillWithBots,
    setRoomCode,
    toggleCameraMode,
    toggleGraphicsQuality,
    startRound,
    returnToMenu,
  } = useGameStore();

  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [burgerOpen, setBurgerOpen] = useState(false);
  const [boardCollapsed, setBoardCollapsed] = useState(false);

  // Auto-connect to Supabase Realtime Presence immediately on lobby open / room change
  useEffect(() => {
    if (isSupabaseConfigured) {
      connectRoom(roomCode);
    }
  }, [roomCode]);

  // Close burger drawer when pointer locks into gameplay
  useEffect(() => {
    if (pointerLocked) {
      setBurgerOpen(false);
    }
  }, [pointerLocked]);

  const isHost = hostId === playerId;
  const mins = Math.floor(roundTimeLeft / 60);
  const secs = Math.floor(roundTimeLeft % 60);
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  const nearDroppedGun =
    droppedGun.active &&
    playerAlive &&
    playerRole === 'innocent' &&
    Math.hypot(playerPos[0] - droppedGun.position[0], playerPos[2] - droppedGun.position[2]) < 2.4;

  const roleTitle =
    playerRole === 'murderer' ? 'Murderer' : playerRole === 'sheriff' ? 'Sheriff' : 'Innocent';
  const roleSubtitle =
    playerRole === 'murderer'
      ? 'Eliminate all operatives on Floor 24.'
      : playerRole === 'sheriff'
      ? 'Identify and neutralize the Murderer.'
      : 'Survive Floor 24 and collect coins.';

  const safeLockCanvas = () => {
    setBurgerOpen(false);
    const canvas = document.querySelector('canvas');
    try {
      const res = canvas?.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          useGameStore.getState().setPointerLocked(true);
        });
      }
    } catch {
      useGameStore.getState().setPointerLocked(true);
    }
  };

  const handleMuteToggle = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleCopyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleEnterGame = () => {
    connectRoom(roomCode);
    const payload = startRound();
    broadcastRoundStart(payload);
    safeLockCanvas();
  };

  const handleNextRound = () => {
    const payload = startRound();
    broadcastRoundStart(payload);
    safeLockCanvas();
  };

  const handleBurgerToggle = () => {
    if (!burgerOpen) {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      setBurgerOpen(true);
    } else {
      setBurgerOpen(false);
      safeLockCanvas();
    }
  };

  // Build unified player list for top-right collapsible MM2 leaderboard (Screenshot 3)
  const leaderboardRows = [
    {
      id: playerId,
      name: playerName,
      level: Math.max(1, Math.floor(totalScore / 50) + 1),
      isMe: true,
      alive: playerAlive,
    },
    ...operatives.map((op, i) => ({
      id: op.id,
      name: op.name,
      level: [45, 24, 19, 15, 12, 9][i % 6],
      isMe: false,
      alive: op.alive,
    })),
  ].sort((a, b) => b.level - a.level);

  const friendsOnline = Math.max(0, onlineCount - 1);

  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 20 }}>
      {/* Subtle dark-red edge fade only on local elimination (zero neon glow) */}
      {damageFlash > 0.01 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: `rgba(140, 20, 20, ${damageFlash * 0.35})`,
          }}
        />
      )}

      {/* ================================================================= */}
      {/* 1. LOBBY / START MENU (MUZEC PURE OLED BLACK + APPLE iOS RADII +  */}
      {/*    NOISE RAINBOW BUTTON EXCLUSIVELY FOR LOBBY CTA)                */}
      {/* ================================================================= */}
      {phase === 'menu' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            padding: '36px 48px',
            background: 'rgba(0, 0, 0, 0.36)',
            pointerEvents: 'auto',
          }}
        >
          <div
            className="muzec-panel animate-reveal"
            style={{
              width: '408px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
            }}
          >
            {/* Header */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    height: '28px',
                    padding: '0 12px',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(255, 255, 255, 0.075)',
                    fontSize: '12px',
                    fontWeight: 500,
                    color: '#a1a1a1',
                    letterSpacing: '-0.01em',
                  }}
                >
                  <span style={{ color: '#ffffff', fontWeight: 600 }}>Floor 24</span>
                  <span style={{ color: '#666666' }}>·</span>
                  <span className="tabular-nums">
                    {onlineConnected
                      ? pingMs !== null
                        ? `EU · ${pingMs}ms`
                        : 'EU · Live'
                      : 'Offline'}
                  </span>
                </span>

                <button
                  onClick={toggleGraphicsQuality}
                  className="muzec-glass-btn"
                  style={{
                    height: '28px',
                    padding: '0 11px',
                    fontSize: '11.5px',
                    fontWeight: 500,
                    color: '#a1a1a1',
                  }}
                >
                  {graphicsQuality === 'ultra' ? 'Ultra' : 'Balanced'}
                </button>
              </div>

              <h1
                style={{
                  margin: 0,
                  fontSize: '36px',
                  fontWeight: 600,
                  letterSpacing: '-0.045em',
                  lineHeight: 1.02,
                  color: '#ffffff',
                }}
              >
                henziMurders
              </h1>
              <p
                style={{
                  margin: '8px 0 0',
                  fontSize: '14px',
                  lineHeight: 1.5,
                  color: '#a1a1a1',
                  letterSpacing: '-0.015em',
                }}
              >
                Corporate floor murder mystery. Real-time multiplayer on Floor 24.
              </p>
            </div>

            {/* Codename Input */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: '#666666',
                  marginBottom: '6px',
                }}
              >
                Operative name
              </label>
              <input
                className="muzec-input"
                value={playerName}
                onChange={(e) => {
                  setPlayerName(e.target.value);
                  void updatePresenceName(e.target.value);
                }}
                placeholder="Agent Max"
                style={{
                  height: '44px',
                  padding: '0 14px',
                  fontSize: '14px',
                  fontWeight: 500,
                }}
              />
            </div>

            {/* Apple iOS Segmented Control for Role */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: '#666666',
                  marginBottom: '6px',
                }}
              >
                Role
              </label>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '4px',
                  padding: '4px',
                  borderRadius: '16px',
                  backgroundColor: '#0c0c0c',
                  border: '1px solid rgba(255, 255, 255, 0.10)',
                }}
              >
                {(['random', 'murderer', 'sheriff', 'innocent'] as const).map((r) => {
                  const active = preferredRole === r;
                  return (
                    <button
                      key={r}
                      onClick={() => setPreferredRole(r as Role | 'random')}
                      style={{
                        height: '34px',
                        borderRadius: '12px',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: active ? 600 : 500,
                        textTransform: 'capitalize',
                        backgroundColor: active ? '#ffffff' : 'transparent',
                        color: active ? '#000000' : '#a1a1a1',
                        transition: 'background-color 150ms ease, color 150ms ease',
                      }}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Room & Presence Card (Apple iOS concentric radius: 16px outer -> 12px inner) */}
            <div className="muzec-elevated" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '12px', fontWeight: 500, color: '#a1a1a1' }}>Room</span>
                <button
                  onClick={toggleFillWithBots}
                  style={{
                    height: '24px',
                    padding: '0 10px',
                    borderRadius: '9999px',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    backgroundColor: fillWithBots ? '#ffffff' : 'transparent',
                    color: fillWithBots ? '#000000' : '#a1a1a1',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {fillWithBots ? 'Bots On' : 'PvP Only'}
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  className="muzec-input tabular-nums"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value)}
                  style={{
                    flex: 1,
                    height: '38px',
                    padding: '0 12px',
                    borderRadius: '12px',
                    fontSize: '13px',
                    fontWeight: 600,
                  }}
                />
                <button
                  onClick={handleCopyInvite}
                  className="muzec-glass-btn"
                  style={{
                    height: '38px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12.5px',
                    fontWeight: 500,
                  }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Copied' : 'Invite'}</span>
                </button>
              </div>

              <div style={{ fontSize: '12px', color: '#666666', display: 'flex', justifyContent: 'space-between' }}>
                <span>
                  Online ({lobbyMembers.length}):{' '}
                  <span style={{ color: '#a1a1a1', fontWeight: 500 }}>
                    {lobbyMembers
                      .slice(0, 3)
                      .map((m) => (m.id === hostId ? `${m.name} (Host)` : m.name))
                      .join(', ')}
                    {lobbyMembers.length > 3 ? ` +${lobbyMembers.length - 3}` : ''}
                  </span>
                </span>
              </div>
            </div>

            {/* PRIMARY LOBBY CTA — EXACT MUZEC NOISE RAINBOW BORDER BUTTON (LOBBY ONLY!) */}
            <NoiseBackground gradientColors={STOCK_NOISE_RAINBOW} noiseIntensity={0.2} fullWidth>
              <button onClick={handleEnterGame} className="noise-bg-inner-btn">
                <Play size={15} fill="#ffffff" strokeWidth={0} />
                <span>
                  {onlineCount > 1 && isHost ? `Start Match (${onlineCount})` : 'Enter Floor 24'}
                </span>
              </button>
            </NoiseBackground>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. MINIMAL ROLE REVEAL OVERLAY (PURE BLACK, ZERO GLOW/NEON)       */}
      {/* ================================================================= */}
      {phase === 'role_reveal' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
          }}
        >
          <div
            className="muzec-panel animate-reveal"
            style={{
              padding: '32px 48px',
              textAlign: 'center',
              minWidth: '320px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 500, color: '#a1a1a1', marginBottom: '6px' }}>
              Your Role
            </div>
            <div
              style={{
                fontSize: '42px',
                fontWeight: 600,
                letterSpacing: '-0.04em',
                color: '#ffffff',
                lineHeight: 1.05,
              }}
            >
              {roleTitle}
            </div>
            <p style={{ margin: '10px 0 0', fontSize: '14px', color: '#a1a1a1' }}>{roleSubtitle}</p>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 3. ULTRA-CLEAN IN-GAME HUD                                        */}
      {/*    ONLY:                                                          */}
      {/*    - Top-Left: 1:1 Reference Burger Pill (rgba(18,18,20,0.88))    */}
      {/*    - Top-Center: Clean Minimal Timer Pill                         */}
      {/*    - Top-Right: 1:1 Collapsible MM2 Player Leaderboard            */}
      {/*    ALL old HUD clutter removed!                                   */}
      {/* ================================================================= */}
      {(phase === 'playing' || phase === 'role_reveal') && (
        <>
          {/* TOP-LEFT: 1:1 Reference Dark Round Burger Pill (Screenshot 1 & 2 exact color, alpha, radius) */}
          <div
            style={{
              position: 'absolute',
              top: '16px',
              left: '16px',
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '8px',
            }}
          >
            <button
              onClick={handleBurgerToggle}
              aria-label="Menu"
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '9999px',
                backgroundColor: 'rgba(18, 18, 20, 0.88)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'background-color 150ms ease, transform 120ms ease',
              }}
            >
              <BurgerIcon open={burgerOpen} />
            </button>

            {/* Clean Apple iOS / Muzec Pure-Black Menu Popover when Burger is toggled */}
            {burgerOpen && (
              <div
                className="animate-reveal"
                style={{
                  width: '268px',
                  padding: '14px',
                  borderRadius: '22px',
                  backgroundColor: 'rgba(12, 12, 14, 0.90)',
                  backdropFilter: 'blur(28px)',
                  WebkitBackdropFilter: 'blur(28px)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                {/* Compact status summary inside burger menu */}
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '14px',
                    backgroundColor: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '11px', color: '#666666', fontWeight: 500 }}>Role</div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff' }}>{roleTitle}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', color: '#666666', fontWeight: 500 }}>Coins · Ping</div>
                    <div className="tabular-nums" style={{ fontSize: '13px', fontWeight: 500, color: '#a1a1a1' }}>
                      {coinsCollected} · {pingMs !== null ? `${pingMs}ms` : 'Local'}
                    </div>
                  </div>
                </div>

                {/* Quick settings row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                  <button
                    onClick={toggleCameraMode}
                    style={{
                      height: '36px',
                      borderRadius: '12px',
                      border: 'none',
                      backgroundColor: 'rgba(255, 255, 255, 0.075)',
                      color: '#ffffff',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    View: {cameraMode.toUpperCase()}
                  </button>
                  <button
                    onClick={handleMuteToggle}
                    style={{
                      height: '36px',
                      borderRadius: '12px',
                      border: 'none',
                      backgroundColor: 'rgba(255, 255, 255, 0.075)',
                      color: '#ffffff',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                    <span>{muted ? 'Muted' : 'Sound'}</span>
                  </button>
                </div>

                <button
                  onClick={toggleGraphicsQuality}
                  style={{
                    height: '34px',
                    borderRadius: '12px',
                    border: 'none',
                    backgroundColor: 'rgba(255, 255, 255, 0.06)',
                    color: '#a1a1a1',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Graphics: {graphicsQuality === 'ultra' ? 'Ultra (N8AO)' : 'Balanced'}
                </button>

                <div style={{ height: '1px', backgroundColor: 'rgba(255, 255, 255, 0.08)' }} />

                <button
                  onClick={safeLockCanvas}
                  className="muzec-white-btn"
                  style={{ height: '38px', fontSize: '13px', fontWeight: 600 }}
                >
                  Resume
                </button>

                <button
                  onClick={() => {
                    setBurgerOpen(false);
                    returnToMenu();
                  }}
                  style={{
                    height: '36px',
                    borderRadius: '9999px',
                    border: 'none',
                    backgroundColor: 'rgba(255, 255, 255, 0.075)',
                    color: '#a1a1a1',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Leave to Lobby
                </button>
              </div>
            )}
          </div>

          {/* TOP-CENTER: Clean Minimalist Timer Pill (1:1 color/transparency/radius) */}
          <div
            className="tabular-nums"
            style={{
              position: 'absolute',
              top: '16px',
              left: '50%',
              transform: 'translateX(-50%)',
              height: '44px',
              padding: '0 22px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(18, 18, 20, 0.88)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '16px',
              fontWeight: 600,
              letterSpacing: '-0.02em',
              color: '#ffffff',
            }}
          >
            {timeStr}
          </div>

          {/* TOP-RIGHT: 1:1 Collapsible MM2 Player Leaderboard (Screenshot 3 matched in Geist + Apple iOS dark surface) */}
          <div
            style={{
              position: 'absolute',
              top: '16px',
              right: '16px',
              width: '232px',
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            {!boardCollapsed && (
              <div
                style={{
                  width: '100%',
                  borderRadius: '16px',
                  backgroundColor: 'rgba(18, 18, 20, 0.78)',
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  overflow: 'hidden',
                }}
              >
                {leaderboardRows.map((row) => (
                  <div
                    key={row.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 12px',
                      borderBottom: row.isMe
                        ? '1.5px solid rgba(255, 255, 255, 0.65)'
                        : '1px solid rgba(255, 255, 255, 0.07)',
                      opacity: row.alive ? 1 : 0.42,
                    }}
                  >
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: row.isMe ? 600 : 500,
                        color: '#ffffff',
                        letterSpacing: '-0.015em',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '165px',
                      }}
                    >
                      {row.name}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{
                        minWidth: '24px',
                        height: '24px',
                        padding: '0 5px',
                        borderRadius: '9999px',
                        backgroundColor: 'rgba(255, 255, 255, 0.09)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#ffffff',
                      }}
                    >
                      {row.level}
                    </span>
                  </div>
                ))}

                {/* Friends Playing + Invite Footer Row */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', fontWeight: 500, color: '#a1a1a1' }}>
                    Friends Playing: <span className="tabular-nums" style={{ color: '#ffffff' }}>{friendsOnline}</span>
                  </span>
                  <button
                    onClick={handleCopyInvite}
                    style={{
                      height: '24px',
                      padding: '0 10px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: copied ? '#ffffff' : 'rgba(255, 255, 255, 0.14)',
                      color: copied ? '#000000' : '#ffffff',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'background-color 150ms ease, color 150ms ease',
                    }}
                  >
                    {copied ? 'Copied' : 'Invite'}
                  </button>
                </div>
              </div>
            )}

            {/* Collapse / Expand Chevron Tab (exact ^ tab under leaderboard) */}
            <button
              onClick={() => setBoardCollapsed((v) => !v)}
              aria-label={boardCollapsed ? 'Show Players' : 'Hide Players'}
              style={{
                marginTop: boardCollapsed ? 0 : '4px',
                width: '72px',
                height: '22px',
                borderRadius: '9999px',
                border: 'none',
                backgroundColor: 'rgba(18, 18, 20, 0.78)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {boardCollapsed ? <ChevronDown size={14} strokeWidth={2.2} /> : <ChevronUp size={14} strokeWidth={2.2} />}
            </button>
          </div>

          {/* Ultra-minimal crisp pure-white center dot crosshair (zero glow) */}
          {pointerLocked && playerAlive && !burgerOpen && (
            <div
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: '5px',
                height: '5px',
                borderRadius: '9999px',
                backgroundColor: '#ffffff',
                boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.75)',
              }}
            />
          )}

          {/* Minimal pickup prompt ONLY when standing next to dropped Sheriff pistol */}
          {nearDroppedGun && (
            <div
              style={{
                position: 'absolute',
                bottom: '44px',
                left: '50%',
                transform: 'translateX(-50%)',
                height: '38px',
                padding: '0 18px',
                borderRadius: '9999px',
                backgroundColor: 'rgba(18, 18, 20, 0.88)',
                backdropFilter: 'blur(12px)',
                display: 'inline-flex',
                alignItems: 'center',
                fontSize: '13px',
                fontWeight: 600,
                color: '#ffffff',
              }}
            >
              Press E to pick up Pistol
            </div>
          )}

          {/* Minimal click-to-resume prompt only when unlocked & burger is closed */}
          {!pointerLocked && phase === 'playing' && !burgerOpen && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.35)',
                pointerEvents: 'auto',
              }}
              onClick={safeLockCanvas}
            >
              <div
                className="muzec-panel"
                style={{
                  padding: '24px 28px',
                  textAlign: 'center',
                  width: '300px',
                  cursor: 'pointer',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ fontSize: '17px', fontWeight: 600, color: '#ffffff', letterSpacing: '-0.02em' }}>
                  Paused
                </div>
                <div style={{ fontSize: '13px', color: '#a1a1a1', marginTop: '4px', marginBottom: '18px' }}>
                  Click resume to return to Floor 24
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    onClick={safeLockCanvas}
                    className="muzec-white-btn"
                    style={{ height: '42px', fontSize: '13.5px', fontWeight: 600 }}
                  >
                    Resume
                  </button>
                  <button
                    onClick={returnToMenu}
                    className="muzec-glass-btn"
                    style={{ height: '40px', fontSize: '13px', fontWeight: 500, color: '#a1a1a1' }}
                  >
                    Lobby
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* 4. ROUND OVER SUMMARY (PURE BLACK APPLE iOS CARD, ZERO GLOW)      */}
      {/* ================================================================= */}
      {phase === 'round_over' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.62)',
            pointerEvents: 'auto',
          }}
        >
          <div
            className="muzec-panel animate-reveal"
            style={{ width: '380px', padding: '28px', textAlign: 'center' }}
          >
            <div style={{ fontSize: '12px', fontWeight: 500, color: '#a1a1a1', marginBottom: '6px' }}>
              Round Complete
            </div>
            <h2
              style={{
                margin: '0 0 8px',
                fontSize: '30px',
                fontWeight: 600,
                letterSpacing: '-0.035em',
                color: '#ffffff',
              }}
            >
              {roundWinner === 'innocents' ? 'Innocents Win' : 'Murderer Wins'}
            </h2>
            <p style={{ margin: '0 0 22px', fontSize: '13.5px', color: '#a1a1a1', lineHeight: 1.5 }}>
              {roundReason}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '20px' }}>
              <div className="muzec-elevated" style={{ padding: '12px' }}>
                <div style={{ fontSize: '11.5px', color: '#666666', fontWeight: 500 }}>Coins</div>
                <div className="tabular-nums" style={{ fontSize: '22px', fontWeight: 600, color: '#ffffff', marginTop: '2px' }}>
                  {coinsCollected}
                </div>
              </div>
              <div className="muzec-elevated" style={{ padding: '12px' }}>
                <div style={{ fontSize: '11.5px', color: '#666666', fontWeight: 500 }}>Score</div>
                <div className="tabular-nums" style={{ fontSize: '22px', fontWeight: 600, color: '#ffffff', marginTop: '2px' }}>
                  {totalScore}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={handleNextRound}
                className="muzec-white-btn"
                style={{
                  flex: 1,
                  height: '44px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                }}
              >
                <RotateCcw size={14} />
                <span>Next Round</span>
              </button>
              <button
                onClick={returnToMenu}
                className="muzec-glass-btn"
                style={{
                  height: '44px',
                  padding: '0 18px',
                  fontSize: '13.5px',
                  fontWeight: 500,
                }}
              >
                Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
