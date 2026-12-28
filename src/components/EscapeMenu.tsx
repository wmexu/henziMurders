import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, HelpCircle, Minus, Plus, Settings, Users } from 'lucide-react';
import { useGameStore } from '../game/store';
import { disconnectRoom } from '../game/supabaseMultiplayer';
import { disconnectHenziaRoom, broadcastHenziaTimeOfDay } from '../game/henziaMultiplayer';
import { henziaAudio } from '../game/henziaAudio';
import { henziaRefs } from '../game/henziaRefs';
import { CAR_PAINTS, useHenziaStore } from '../game/henziaStore';

type MenuTab = 'people' | 'settings' | 'help';

const FOV_OPTIONS = [60, 66, 75, 85];

const CONTROLS_HELP = [
  { keys: 'W A S D', action: 'Move' },
  { keys: 'Shift', action: 'Sprint' },
  { keys: 'C', action: 'Crouch (Toggle)' },
  { keys: 'Space', action: 'Jump / Stand Up' },
  { keys: '1 / 2', action: 'Equip Knife/Pistol (1) or Extinguisher (2)' },
  { keys: 'Left Click', action: 'Slash / Shoot / Hold to Spray Extinguisher' },
  { keys: 'Right Click', action: 'Throw Knife (Murderer)' },
  { keys: 'E', action: 'Interact (Extinguisher / Gun / Next Spectate)' },
  { keys: 'Q', action: 'Previous Spectate Player (When Dead)' },
  { keys: 'G', action: 'Free Cursor / Lock Cursor' },
  { keys: 'V', action: 'Switch First / Third Person' },
  { keys: 'Esc', action: 'Open / Close Menu' },
];

const HENZIA_CONTROLS_HELP = [
  { keys: 'W A S D', action: 'Drive / Walk' },
  { keys: 'Shift', action: 'Sprint / Boost' },
  { keys: 'Space', action: 'Handbrake Drift / Jump' },
  { keys: 'F', action: 'Enter / Exit Vehicle' },
  { keys: 'C', action: 'Crouch (On Foot)' },
  { keys: 'V', action: 'Switch First / Third Person' },
  { keys: 'L', action: 'Toggle Headlights' },
  { keys: 'H', action: 'Car Horn (Tap / Hold)' },
  { keys: 'T', action: 'Cycle Time of Day (Host)' },
  { keys: 'G', action: 'Free Cursor / Lock Cursor' },
  { keys: 'Esc', action: 'Open / Close Menu' },
];

/**
 * 300ms bottom slide-up Roblox-inspired Escape Menu in pure OLED Black / Muzec / Apple iOS styling.
 * Strict requirements:
 * - Slides up from bottom in 300ms on Escape or Burger click
 * - Only 3 tabs: People (plain list, NO avatar cards, NO Invite, NO Mute All), Settings (only real settings), Help (real controls)
 * - Pure black/neutral surfaces — zero blue tint, zero glow!
 */
export function EscapeMenu() {
  const {
    escapeMenuOpen,
    setEscapeMenuOpen,
    playerId,
    playerName,
    playerAlive,
    hostId,
    activeServer,
    lobbyMembers,
    operatives,
    masterVolume,
    mouseSensitivity,
    fov,
    cameraMode,
    graphicsQuality,
    setMasterVolume,
    setMouseSensitivity,
    setFov,
    setCameraMode,
    setGraphicsQuality,
    setWantsFullscreen,
    setFreeCursor,
    respawnLocalPlayer,
    leaveServer,
  } = useGameStore();

  const isHenzia = activeServer.gameId === 'henzia';
  const isHost = hostId === playerId;
  const timeOfDay = useHenziaStore((s) => s.timeOfDay);
  const cycleTimeOfDay = useHenziaStore((s) => s.cycleTimeOfDay);
  const handleHostCycleTime = () => {
    if (!isHost) return;
    cycleTimeOfDay();
    const nextTod = useHenziaStore.getState().timeOfDay;
    broadcastHenziaTimeOfDay(nextTod, henziaRefs.cycleClockSec);
  };
  const carPaintId = useHenziaStore((s) => s.carPaintId);
  const setCarPaint = useHenziaStore((s) => s.setCarPaint);
  const currentPaint = CAR_PAINTS.find((p) => p.id === carPaintId) ?? CAR_PAINTS[0];

  const cyclePaint = (dir: number) => {
    const idx = CAR_PAINTS.findIndex((p) => p.id === carPaintId);
    const next = CAR_PAINTS[(idx + dir + CAR_PAINTS.length) % CAR_PAINTS.length];
    if (next) setCarPaint(next.id);
  };

  const [tab, setTab] = useState<MenuTab>('people');
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      const kb = (navigator as Navigator & {
        keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
      }).keyboard;
      if (fs) {
        kb?.lock?.(['Escape']).catch(() => {});
      } else {
        kb?.unlock?.();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement) {
        setWantsFullscreen(false);
        document.exitFullscreen?.().catch?.(() => {});
      } else {
        setWantsFullscreen(true);
        const el = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        const res = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
        if (res && typeof (res as Promise<void>).then === 'function') {
          (res as Promise<void>)
            .then(() => {
              const kb = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard;
              kb?.lock?.(['Escape']).catch(() => {});
            })
            .catch(() => {});
        }
      }
    } catch {
      // Ignore browser fullscreen restriction
    }
  };

  const safeLockAndClose = () => {
    const st = useGameStore.getState();
    setEscapeMenuOpen(false);
    setFreeCursor(false);

    // If user wanted fullscreen and browser exited it on Esc, restore fullscreen cleanly right on click!
    if (st.wantsFullscreen && !document.fullscreenElement) {
      try {
        const el = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        const fsRes = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
        if (fsRes && typeof (fsRes as Promise<void>).then === 'function') {
          (fsRes as Promise<void>)
            .then(() => {
              const kb = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard;
              kb?.lock?.(['Escape']).catch(() => {});
            })
            .catch(() => {});
        }
      } catch {
        // ignore
      }
    }

    // Request pointer lock cleanly + retry shortly if browser had brief post-Esc cooldown
    const attemptLock = () => {
      const canvas = document.querySelector('canvas');
      if (!canvas) return;
      try {
        const res = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Brief Chrome post-ESC pointerlock cooldown fallback: mark pending lock so next click locks seamlessly
          });
        }
      } catch {
        // ignore
      }
    };
    attemptLock();
    window.setTimeout(() => {
      const cur = useGameStore.getState();
      if (!cur.escapeMenuOpen && !cur.freeCursor && !document.pointerLockElement) {
        attemptLock();
      }
    }, 180);
  };

  const handleLeave = () => {
    disconnectRoom();
    disconnectHenziaRoom();
    henziaAudio.stop();
    leaveServer();
  };

  const handleRespawn = () => {
    respawnLocalPlayer();
    safeLockAndClose();
  };

  const cycleFov = (dir: number) => {
    const idx = FOV_OPTIONS.indexOf(fov);
    const nextIdx = (idx + dir + FOV_OPTIONS.length) % FOV_OPTIONS.length;
    setFov(FOV_OPTIONS[nextIdx]);
  };

  const peopleList = isHenzia
    ? [
        { id: playerId, name: playerName, isMe: true, isHost: hostId === playerId, isBot: false, alive: true },
        ...lobbyMembers
          .filter((m) => m.id !== playerId)
          .map((m) => ({
            id: m.id,
            name: m.name,
            isMe: false,
            isHost: hostId === m.id,
            isBot: false,
            alive: true,
          })),
      ]
    : [
        { id: playerId, name: playerName, isMe: true, isHost: hostId === playerId, isBot: false, alive: playerAlive },
        ...operatives.map((o) => ({
          id: o.id,
          name: o.name,
          isMe: false,
          isHost: hostId === o.id,
          isBot: o.isBot,
          alive: o.alive,
        })),
      ];

  const activeControls = isHenzia ? HENZIA_CONTROLS_HELP : CONTROLS_HELP;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: escapeMenuOpen ? 'rgba(0, 0, 0, 0.56)' : 'rgba(0, 0, 0, 0)',
        pointerEvents: escapeMenuOpen ? 'auto' : 'none',
        transition: 'background-color 300ms ease',
      }}
      onClick={safeLockAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(760px, calc(100vw - 32px))',
          height: 'min(540px, calc(100vh - 48px))',
          borderRadius: '24px',
          backgroundColor: 'rgba(12, 12, 14, 0.94)',
          backdropFilter: 'blur(32px)',
          WebkitBackdropFilter: 'blur(32px)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transform: escapeMenuOpen ? 'translateY(0)' : 'translateY(105vh)',
          opacity: escapeMenuOpen ? 1 : 0,
          transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
        }}
      >
        {/* TOP TAB HEADER: People · Settings · Help (NO Gallery, NO Report!) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.10)',
            padding: '0 16px',
            flexShrink: 0,
          }}
        >
          {(
            [
              { id: 'people', label: 'People', icon: Users },
              { id: 'settings', label: 'Settings', icon: Settings },
              { id: 'help', label: 'Help', icon: HelpCircle },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                style={{
                  height: '56px',
                  background: 'none',
                  border: 'none',
                  borderBottom: active ? '2px solid #ffffff' : '2px solid transparent',
                  color: active ? '#ffffff' : '#888888',
                  fontSize: '14px',
                  fontWeight: active ? 600 : 500,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  transition: 'color 150ms ease, border-color 150ms ease',
                }}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB CONTENT BODY */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {/* 1. PEOPLE TAB — Pure clean list of current players (no avatar previews, no Join/Invite, no Mute All) */}
          {tab === 'people' && (
            <div>
              <div style={{ fontSize: '15px', fontWeight: 600, color: '#ffffff', marginBottom: '12px' }}>
                In this server ({peopleList.length})
              </div>
              <div
                style={{
                  borderRadius: '16px',
                  backgroundColor: '#000000',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  overflow: 'hidden',
                }}
              >
                {peopleList.map((p, idx) => (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderBottom:
                        idx < peopleList.length - 1 ? '1px solid rgba(255, 255, 255, 0.07)' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '14px', fontWeight: p.isMe ? 600 : 500, color: '#ffffff' }}>
                        {p.name}
                      </span>
                      {p.isMe && (
                        <span
                          style={{
                            fontSize: '11px',
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            backgroundColor: '#161616',
                            color: '#a1a1a1',
                          }}
                        >
                          You
                        </span>
                      )}
                      {p.isHost && (
                        <span
                          style={{
                            fontSize: '11px',
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            backgroundColor: '#ffffff',
                            color: '#000000',
                            fontWeight: 600,
                          }}
                        >
                          Host
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '12px', color: '#666666' }}>
                      {p.isBot ? 'AI Bot' : 'Player'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. SETTINGS TAB — Reference Screenshot 2 exact clean rows (ONLY real working settings!) */}
          {tab === 'settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Audio Section */}
              <div>
                <div style={{ fontSize: '15px', fontWeight: 600, color: '#ffffff', marginBottom: '10px' }}>
                  Audio
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    borderRadius: '14px',
                    backgroundColor: '#161616',
                  }}
                >
                  <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Volume</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      onClick={() => setMasterVolume(masterVolume - 1)}
                      aria-label="Decrease volume"
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '9999px',
                        border: '1px solid rgba(255,255,255,0.22)',
                        backgroundColor: 'transparent',
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Minus size={14} />
                    </button>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {Array.from({ length: 10 }).map((_, idx) => {
                        const filled = idx < masterVolume;
                        return (
                          <button
                            key={idx}
                            onClick={() => setMasterVolume(idx + 1)}
                            aria-label={`Volume ${idx + 1}`}
                            style={{
                              width: '22px',
                              height: '20px',
                              borderRadius: '4px',
                              border: 'none',
                              cursor: 'pointer',
                              backgroundColor: filled ? '#ffffff' : '#2a2a2e',
                              transition: 'background-color 120ms ease',
                            }}
                          />
                        );
                      })}
                    </div>
                    <button
                      onClick={() => setMasterVolume(masterVolume + 1)}
                      aria-label="Increase volume"
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '9999px',
                        border: '1px solid rgba(255,255,255,0.22)',
                        backgroundColor: 'transparent',
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Camera & Controls Section */}
              <div>
                <div style={{ fontSize: '15px', fontWeight: 600, color: '#ffffff', marginBottom: '10px' }}>
                  Camera &amp; Graphics
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {/* Mouse Sensitivity 10-step bar */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      backgroundColor: '#0c0c0c',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Mouse Sensitivity</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <button
                        onClick={() => setMouseSensitivity(mouseSensitivity - 1)}
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '9999px',
                          border: '1px solid rgba(255,255,255,0.22)',
                          backgroundColor: 'transparent',
                          color: '#ffffff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Minus size={14} />
                      </button>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {Array.from({ length: 10 }).map((_, idx) => (
                          <button
                            key={idx}
                            onClick={() => setMouseSensitivity(idx + 1)}
                            style={{
                              width: '22px',
                              height: '20px',
                              borderRadius: '4px',
                              border: 'none',
                              cursor: 'pointer',
                              backgroundColor: idx < mouseSensitivity ? '#ffffff' : '#2a2a2e',
                            }}
                          />
                        ))}
                      </div>
                      <button
                        onClick={() => setMouseSensitivity(mouseSensitivity + 1)}
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '9999px',
                          border: '1px solid rgba(255,255,255,0.22)',
                          backgroundColor: 'transparent',
                          color: '#ffffff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Camera Mode selector */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      backgroundColor: '#0c0c0c',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Camera Mode</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', width: '260px', justifyContent: 'space-between' }}>
                      <button
                        onClick={() => setCameraMode(cameraMode === 'fps' ? 'tps' : 'fps')}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#e5e5e5' }}>
                        {cameraMode === 'fps' ? 'First Person' : 'Third Person'}
                      </span>
                      <button
                        onClick={() => setCameraMode(cameraMode === 'fps' ? 'tps' : 'fps')}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Field of View */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      backgroundColor: '#0c0c0c',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Field of View</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', width: '260px', justifyContent: 'space-between' }}>
                      <button
                        onClick={() => cycleFov(-1)}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <span className="tabular-nums" style={{ fontSize: '13.5px', fontWeight: 500, color: '#e5e5e5' }}>
                        {fov}°
                      </span>
                      <button
                        onClick={() => cycleFov(1)}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Fullscreen toggle */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      backgroundColor: '#0c0c0c',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Fullscreen</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', width: '260px', justifyContent: 'space-between' }}>
                      <button
                        onClick={toggleFullscreen}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#e5e5e5' }}>
                        {isFullscreen ? 'On' : 'Off'}
                      </span>
                      <button
                        onClick={toggleFullscreen}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Graphics Quality */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      backgroundColor: '#0c0c0c',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Graphics Quality</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', width: '260px', justifyContent: 'space-between' }}>
                      <button
                        onClick={() => setGraphicsQuality(graphicsQuality === 'ultra' ? 'balanced' : 'ultra')}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#e5e5e5' }}>
                        {graphicsQuality === 'ultra' ? 'Ultra (N8AO + Bloom)' : 'Balanced'}
                      </span>
                      <button
                        onClick={() => setGraphicsQuality(graphicsQuality === 'ultra' ? 'balanced' : 'ultra')}
                        style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>

                  {/* HENZIA-only pure monochrome environment & vehicle rows (inside Settings, zero HUD clutter!) */}
                  {isHenzia && (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 14px',
                          borderRadius: '14px',
                          backgroundColor: '#0c0c0c',
                          border: '1px solid rgba(255,255,255,0.08)',
                          opacity: isHost ? 1 : 0.58,
                        }}
                      >
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>
                          Time of Day {!isHost && <span style={{ fontSize: '11.5px', color: '#888888', marginLeft: '6px' }}>(Host only)</span>}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', width: '260px', justifyContent: 'space-between' }}>
                          <button
                            onClick={handleHostCycleTime}
                            disabled={!isHost}
                            style={{ background: 'none', border: 'none', color: isHost ? '#ffffff' : '#555555', cursor: isHost ? 'pointer' : 'not-allowed', display: 'flex' }}
                          >
                            <ChevronLeft size={18} />
                          </button>
                          <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#e5e5e5', textTransform: 'capitalize' }}>
                            {timeOfDay}
                          </span>
                          <button
                            onClick={handleHostCycleTime}
                            disabled={!isHost}
                            style={{ background: 'none', border: 'none', color: isHost ? '#ffffff' : '#555555', cursor: isHost ? 'pointer' : 'not-allowed', display: 'flex' }}
                          >
                            <ChevronRight size={18} />
                          </button>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 14px',
                          borderRadius: '14px',
                          backgroundColor: '#0c0c0c',
                          border: '1px solid rgba(255,255,255,0.08)',
                        }}
                      >
                        <span style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>Vehicle Paint</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', width: '260px', justifyContent: 'space-between' }}>
                          <button
                            onClick={() => cyclePaint(-1)}
                            style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                          >
                            <ChevronLeft size={18} />
                          </button>
                          <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#e5e5e5' }}>
                            {currentPaint.name}
                          </span>
                          <button
                            onClick={() => cyclePaint(1)}
                            style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
                          >
                            <ChevronRight size={18} />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. HELP TAB — Exact Game Controls */}
          {tab === 'help' && (
            <div>
              <div style={{ fontSize: '15px', fontWeight: 600, color: '#ffffff', marginBottom: '12px' }}>
                Controls
              </div>
              <div
                style={{
                  borderRadius: '16px',
                  backgroundColor: '#000000',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  overflow: 'hidden',
                }}
              >
                {activeControls.map((item, idx) => (
                  <div
                    key={item.keys}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '11px 16px',
                      borderBottom:
                        idx < activeControls.length - 1 ? '1px solid rgba(255, 255, 255, 0.07)' : 'none',
                    }}
                  >
                    <span style={{ fontSize: '13.5px', color: '#a1a1a1' }}>{item.action}</span>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '8px',
                        backgroundColor: '#161616',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#ffffff',
                      }}
                    >
                      {item.keys}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* BOTTOM ACTION FOOTER: [L] Leave · [R] Respawn · [ESC] Resume (Pure Black / White — ZERO blue!) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '10px',
            padding: '16px 20px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            flexShrink: 0,
          }}
        >
          <button
            onClick={handleLeave}
            style={{
              height: '44px',
              borderRadius: '12px',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              backgroundColor: '#161616',
              color: '#ffffff',
              fontSize: '13.5px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
            }}
          >
            <span style={{ padding: '2px 6px', borderRadius: '5px', border: '1px solid rgba(255,255,255,0.28)', fontSize: '11px' }}>
              L
            </span>
            <span>Leave</span>
          </button>

          <button
            onClick={handleRespawn}
            style={{
              height: '44px',
              borderRadius: '12px',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              backgroundColor: '#161616',
              color: '#ffffff',
              fontSize: '13.5px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
            }}
          >
            <span style={{ padding: '2px 6px', borderRadius: '5px', border: '1px solid rgba(255,255,255,0.28)', fontSize: '11px' }}>
              R
            </span>
            <span>Respawn</span>
          </button>

          <button
            onClick={safeLockAndClose}
            style={{
              height: '44px',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: '#ffffff',
              color: '#000000',
              fontSize: '13.5px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
            }}
          >
            <span style={{ padding: '2px 6px', borderRadius: '5px', border: '1px solid rgba(0,0,0,0.35)', fontSize: '10px', fontWeight: 700 }}>
              ESC
            </span>
            <span>Resume</span>
          </button>
        </div>
      </div>
    </div>
  );
}
