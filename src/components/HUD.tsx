import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Flame } from 'lucide-react';
import { useGameStore } from '../game/store';
import { broadcastDiscoStart, broadcastGunPickup } from '../game/supabaseMultiplayer';
import { FIRE_EXTINGUISHER_STATIONS } from '../game/mapData';
import { EscapeMenu } from './EscapeMenu';
import { RobloxChat } from './RobloxChat';
import { MobileControls, useIsMobileDevice } from './MobileControls';

function BurgerIcon() {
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

function KnifeGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 3L9 13l2 2 9-8a1.4 1.4 0 0 0-1-4z" />
      <path d="M9 13l-5 5 2 2 5-5" />
    </svg>
  );
}

function PistolGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8h15l2 2v3h-9l-2 6H6l1.5-6H3V8z" />
      <path d="M10 13v2" />
    </svg>
  );
}

function ExtinguisherGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="8" width="8" height="12" rx="3" />
      <path d="M12 8V5" />
      <path d="M9 5h6" />
      <path d="M15 5l3 2v4" />
    </svg>
  );
}

function formatTime(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function HUD() {
  const isMobile = useIsMobileDevice();
  const {
    phase,
    phaseTimer,
    roundTimeLeft,
    weaponsUnlockIn,
    itemsUnlocked,
    playerName,
    playerRole,
    playerAlive,
    playerPos,
    weaponEquipped,
    activeSlot,
    hasExtinguisher,
    fireAlarmActive,
    fires,
    fireBurnLevel,
    spectateTargetId,
    totalScore,
    roundWinner,
    roundReason,
    roundStats,
    damageFlash,
    pointerLocked,
    freeCursor,
    escapeMenuOpen,
    onlineCount,
    hostId,
    playerId,
    activeServer,
    operatives,
    droppedGun,
    setEscapeMenuOpen,
    startDiscoLobby,
    toggleInventorySlot1,
    toggleInventorySlot2,
    pickupExtinguisher,
    pickupDroppedGun,
    cycleSpectateTarget,
  } = useGameStore();

  const [boardCollapsed, setBoardCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isMobile) setBoardCollapsed(true);
  }, [isMobile]);

  const isHost = hostId === playerId;
  const friendsOnline = Math.max(0, onlineCount - 1);

  const nearDroppedGun =
    phase === 'playing' &&
    droppedGun.active &&
    playerAlive &&
    playerRole === 'innocent' &&
    Math.hypot(playerPos[0] - droppedGun.position[0], playerPos[2] - droppedGun.position[2]) < 2.4;

  const nearExtinguisher =
    playerAlive &&
    fireAlarmActive &&
    !hasExtinguisher &&
    FIRE_EXTINGUISHER_STATIONS.some(
      (ext) => Math.hypot(playerPos[0] - ext.pos[0], playerPos[2] - ext.pos[2]) < 2.8
    );

  const remainingFires = fireAlarmActive ? fires.filter((f) => !f.extinguished).length : 0;

  const spectateTarget = !playerAlive
    ? operatives.find((o) => o.id === spectateTargetId && o.alive) || operatives.find((o) => o.alive) || null
    : null;

  const roleTitle =
    playerRole === 'murderer' ? 'Murderer' : playerRole === 'sheriff' ? 'Sheriff' : 'Innocent';
  const roleSubtitle =
    playerRole === 'murderer'
      ? 'Knife unlocks in 5 seconds. Press 1 to equip.'
      : playerRole === 'sheriff'
      ? 'Service Pistol unlocks in 5 seconds. Press 1 to equip.'
      : 'Stay alive on Floor 24 and collect coins.';

  const handleCopyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${activeServer.code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleHostStart = () => {
    if (!isHost) return;
    startDiscoLobby();
    broadcastDiscoStart();
  };

  const handleOpenEscapeMenu = () => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setEscapeMenuOpen(true);
  };

  const handleContextUseClick = () => {
    if (nearDroppedGun) {
      pickupDroppedGun();
      broadcastGunPickup(playerId, playerName);
    } else if (nearExtinguisher) {
      pickupExtinguisher();
    }
  };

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

  const timerLabel =
    phase === 'waiting_host'
      ? 'Lobby'
      : phase === 'disco_lobby'
      ? `DISKOTEKA · ${formatTime(phaseTimer)}`
      : phase === 'blackout'
      ? '...'
      : phase === 'role_reveal'
      ? formatTime(roundTimeLeft)
      : phase === 'round_over'
      ? `Next · ${Math.max(1, Math.ceil(phaseTimer))}s`
      : formatTime(roundTimeLeft);

  const hasWeaponSlot =
    (phase === 'playing' || phase === 'role_reveal') &&
    playerAlive &&
    (playerRole === 'murderer' || playerRole === 'sheriff');

  const hasExtinguisherSlot = playerAlive && fireAlarmActive && hasExtinguisher;
  const showHotbar = (hasWeaponSlot || hasExtinguisherSlot) && !escapeMenuOpen;

  const pillSize = isMobile ? 38 : 44;
  const edgePad = isMobile ? 10 : 16;
  const slotSize = isMobile ? 54 : 64;

  const contextPromptLabel = nearDroppedGun
    ? isMobile
      ? 'Tap — Pick up Pistol'
      : 'Press E — Pick up Pistol'
    : nearExtinguisher
    ? isMobile
      ? 'Tap — Take Fire Extinguisher'
      : 'Press E — Take Fire Extinguisher'
    : null;

  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 20 }}>
      {/* Dramatic pitch-black blackout veil */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: '#000000',
          opacity: phase === 'blackout' ? 0.94 : 0,
          transition: phase === 'blackout' ? 'opacity 140ms ease-in' : 'opacity 70ms ease-out',
          pointerEvents: 'none',
        }}
      />

      {/* Ambient warm orange office fire heat tint + progressive 10-second searing fire burn vignette! */}
      {(fireAlarmActive || fireBurnLevel > 0.01) && phase !== 'blackout' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            backgroundColor: `rgba(255, 92, 12, ${Math.min(0.62, (fireAlarmActive ? 0.07 : 0) + fireBurnLevel * 0.52)})`,
            boxShadow:
              fireBurnLevel > 0.02
                ? `inset 0 0 ${Math.round(70 + fireBurnLevel * 150)}px rgba(255, 68, 0, ${Math.min(0.95, 0.25 + fireBurnLevel * 0.72)})`
                : 'none',
            transition: 'background-color 120ms linear',
          }}
        />
      )}

      {/* Subtle damage flash */}
      {damageFlash > 0.01 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: `rgba(140, 20, 20, ${damageFlash * 0.35})`,
          }}
        />
      )}

      {/* TOP-LEFT: 1:1 Reference Dark Round Burger Pill (zIndex: 10 above mobile drag zones!) */}
      <div style={{ position: 'absolute', top: `${edgePad}px`, left: `${edgePad}px`, zIndex: 10, pointerEvents: 'auto' }}>
        <button
          onClick={handleOpenEscapeMenu}
          aria-label="Menu"
          style={{
            width: `${pillSize}px`,
            height: `${pillSize}px`,
            borderRadius: '9999px',
            backgroundColor: 'rgba(18, 18, 20, 0.88)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <BurgerIcon />
        </button>
      </div>

      {/* TOP-LEFT ROBLOX CHAT PILL + MINI SCROLLABLE CHAT WINDOW (opens instantly on click or / key!) */}
      {phase !== 'blackout' && (
        <RobloxChat isMobile={isMobile} pillSize={pillSize} edgePad={edgePad} />
      )}

      {/* TOP-CENTER: Clean Minimal Timer Pill (shows live fire count cleanly during fire emergency!) */}
      {phase !== 'blackout' && (
        <div
          className="tabular-nums"
          style={{
            position: 'absolute',
            top: `${edgePad}px`,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            height: `${pillSize}px`,
            padding: isMobile ? '0 16px' : '0 22px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(18, 18, 20, 0.88)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            fontSize: isMobile ? '13.5px' : '15.5px',
            fontWeight: 600,
            letterSpacing: '-0.02em',
            color: '#ffffff',
            whiteSpace: 'nowrap',
          }}
        >
          <span>{timerLabel}</span>
          {fireAlarmActive && remainingFires > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                paddingLeft: '10px',
                borderLeft: '1px solid rgba(255,255,255,0.16)',
                color: '#ff9642',
                fontSize: isMobile ? '12px' : '13px',
              }}
            >
              <Flame size={13} />
              <span>{remainingFires}</span>
            </span>
          )}
        </div>
      )}

      {/* TOP-RIGHT: 1:1 Collapsible MM2 Player Leaderboard (zIndex: 10 — Invite & Minimize 100% clickable on phone!) */}
      <div
        style={{
          position: 'absolute',
          top: `${edgePad}px`,
          right: `${edgePad}px`,
          zIndex: 10,
          width: isMobile ? '178px' : '232px',
          pointerEvents: 'auto',
          touchAction: 'manipulation',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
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
                  padding: isMobile ? '5px 10px' : '7px 12px',
                  borderBottom: row.isMe
                    ? '1.5px solid rgba(255, 255, 255, 0.65)'
                    : '1px solid rgba(255, 255, 255, 0.07)',
                  opacity: row.alive ? 1 : 0.42,
                }}
              >
                <span
                  style={{
                    fontSize: isMobile ? '11.5px' : '13px',
                    fontWeight: row.isMe ? 600 : 500,
                    color: '#ffffff',
                    letterSpacing: '-0.015em',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: isMobile ? '120px' : '165px',
                  }}
                >
                  {row.name}
                </span>
                <span
                  className="tabular-nums"
                  style={{
                    minWidth: '22px',
                    height: '22px',
                    padding: '0 5px',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(255, 255, 255, 0.09)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    color: '#ffffff',
                  }}
                >
                  {row.level}
                </span>
              </div>
            ))}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '7px 10px',
              }}
            >
              <span style={{ fontSize: isMobile ? '11px' : '12px', fontWeight: 500, color: '#a1a1a1' }}>
                Friends:{' '}
                <span className="tabular-nums" style={{ color: '#ffffff' }}>
                  {friendsOnline}
                </span>
              </span>
              <button
                onClick={handleCopyInvite}
                style={{
                  height: '22px',
                  padding: '0 9px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: copied ? '#ffffff' : 'rgba(255, 255, 255, 0.14)',
                  color: copied ? '#000000' : '#ffffff',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {copied ? 'Copied' : 'Invite'}
              </button>
            </div>
          </div>
        )}

        <button
          onClick={() => setBoardCollapsed((v) => !v)}
          aria-label={boardCollapsed ? 'Show Players' : 'Hide Players'}
          style={{
            marginTop: boardCollapsed ? 0 : '4px',
            alignSelf: boardCollapsed ? 'flex-end' : 'center',
            width: isMobile ? '54px' : '72px',
            height: isMobile ? '26px' : '22px',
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

      {/* HOST-ONLY START BAR IN SERVER WAITING LOBBY (zIndex: 10 — Invite & Start Game 100% clickable on phone!) */}
      {phase === 'waiting_host' && !escapeMenuOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: hasExtinguisherSlot ? (isMobile ? '78px' : '90px') : '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '7px 9px 7px 14px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(18, 18, 20, 0.90)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            maxWidth: 'calc(100vw - 24px)',
          }}
        >
          {!isMobile && (
            <span style={{ fontSize: '13px', fontWeight: 500, color: '#a1a1a1', whiteSpace: 'nowrap' }}>
              {activeServer.name} · <span className="tabular-nums" style={{ color: '#ffffff' }}>{activeServer.code}</span>
            </span>
          )}

          <button
            onClick={handleCopyInvite}
            style={{
              height: '32px',
              padding: '0 11px',
              borderRadius: '9999px',
              border: 'none',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              color: '#ffffff',
              fontSize: '12px',
              fontWeight: 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer',
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Invite'}</span>
          </button>

          {isHost ? (
            <button
              onClick={handleHostStart}
              className="muzec-white-btn"
              style={{ height: '32px', padding: '0 16px', fontSize: '12.5px', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              Start Game
            </button>
          ) : (
            <span style={{ fontSize: '12px', color: '#666666', padding: '0 8px', whiteSpace: 'nowrap' }}>
              Waiting for Host...
            </span>
          )}
        </div>
      )}

      {/* ROLE REVEAL CARD */}
      {phase === 'role_reveal' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.45)',
          }}
        >
          <div className="muzec-panel animate-reveal" style={{ padding: '26px 38px', textAlign: 'center', minWidth: '280px' }}>
            <div style={{ fontSize: '12px', fontWeight: 500, color: '#a1a1a1', marginBottom: '4px' }}>Your Role</div>
            <div style={{ fontSize: '36px', fontWeight: 600, letterSpacing: '-0.04em', color: '#ffffff' }}>
              {roleTitle}
            </div>
            <div style={{ fontSize: '13px', color: '#a1a1a1', marginTop: '8px' }}>{roleSubtitle}</div>
          </div>
        </div>
      )}

      {/* 3-SECOND AUTOMATIC ROUND SUMMARY TABLE */}
      {phase === 'round_over' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.58)',
            padding: '16px',
          }}
        >
          <div className="muzec-panel animate-reveal" style={{ width: 'min(400px, 100%)', padding: '24px' }}>
            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '12px', color: '#a1a1a1', fontWeight: 500 }}>Round Over</div>
              <div style={{ fontSize: '28px', fontWeight: 600, letterSpacing: '-0.035em', color: '#ffffff', marginTop: '2px' }}>
                {roundWinner === 'innocents' ? 'Innocents Win' : 'Murderer Wins'}
              </div>
              <div style={{ fontSize: '13px', color: '#a1a1a1', marginTop: '4px' }}>{roundReason}</div>
            </div>

            <div
              style={{
                borderRadius: '14px',
                backgroundColor: '#000000',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                overflow: 'hidden',
              }}
            >
              {roundStats.slice(0, 6).map((row, idx) => (
                <div
                  key={row.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderBottom: idx < Math.min(roundStats.length, 6) - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 500, color: row.alive ? '#ffffff' : '#666666' }}>
                      {row.name}
                    </span>
                    <span style={{ fontSize: '11px', color: '#a1a1a1', textTransform: 'capitalize' }}>
                      {row.role}
                    </span>
                  </div>
                  <span className="tabular-nums" style={{ fontSize: '12.5px', fontWeight: 500, color: '#a1a1a1' }}>
                    {formatTime(row.survivedSec)}
                  </span>
                </div>
              ))}
            </div>

            <div className="tabular-nums" style={{ textAlign: 'center', fontSize: '12px', color: '#666666', marginTop: '12px' }}>
              Disco lobby starting in {Math.max(1, Math.ceil(phaseTimer))}s...
            </div>
          </div>
        </div>
      )}

      {/* SPECTATOR MODE BAR (zIndex: 10 — Q/E buttons 100% clickable on phone!) */}
      {!playerAlive && phase === 'playing' && !escapeMenuOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '6px 10px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(18, 18, 20, 0.88)',
            backdropFilter: 'blur(14px)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
          }}
        >
          <button
            onClick={() => cycleSpectateTarget(-1)}
            aria-label="Previous Player"
            style={{
              height: '32px',
              padding: '0 10px',
              borderRadius: '9999px',
              border: 'none',
              backgroundColor: 'rgba(255,255,255,0.09)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <ChevronLeft size={14} />
            <span>Q</span>
          </button>

          <div style={{ padding: '0 6px', textAlign: 'center', minWidth: '120px' }}>
            <div style={{ fontSize: '10px', color: '#a1a1a1', fontWeight: 500 }}>Spectating</div>
            <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#ffffff' }}>
              {spectateTarget ? spectateTarget.name : 'Floor 24'}
            </div>
          </div>

          <button
            onClick={() => cycleSpectateTarget(1)}
            aria-label="Next Player"
            style={{
              height: '32px',
              padding: '0 10px',
              borderRadius: '9999px',
              border: 'none',
              backgroundColor: 'rgba(255,255,255,0.09)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>E</span>
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* ROBLOX-STYLE BOTTOM-CENTER INVENTORY HOTBAR (zIndex: 12 — [1] & [2] 100% clickable on phone!) */}
      {showHotbar && (
        <div
          style={{
            position: 'absolute',
            bottom: 'max(14px, env(safe-area-inset-bottom))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 12,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {hasWeaponSlot && (
            <button
              onClick={toggleInventorySlot1}
              style={{
                position: 'relative',
                width: `${slotSize}px`,
                height: `${slotSize}px`,
                borderRadius: '14px',
                backgroundColor: 'rgba(18, 18, 20, 0.88)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border:
                  itemsUnlocked && activeSlot === 'weapon' && weaponEquipped
                    ? '2px solid #ffffff'
                    : '1px solid rgba(255, 255, 255, 0.14)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '3px',
                cursor: itemsUnlocked ? 'pointer' : 'default',
                opacity: itemsUnlocked ? 1 : 0.6,
                transition: 'border-color 120ms ease, transform 120ms ease',
                transform: itemsUnlocked && activeSlot === 'weapon' && weaponEquipped ? 'translateY(-3px)' : 'translateY(0)',
              }}
            >
              <span
                className="tabular-nums"
                style={{
                  position: 'absolute',
                  top: '4px',
                  left: '7px',
                  fontSize: '10.5px',
                  fontWeight: 600,
                  color: '#a1a1a1',
                }}
              >
                1
              </span>
              {!itemsUnlocked ? (
                <span className="tabular-nums" style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff' }}>
                  {Math.ceil(weaponsUnlockIn)}s
                </span>
              ) : (
                <>
                  {playerRole === 'murderer' ? <KnifeGlyph /> : <PistolGlyph />}
                  <span style={{ fontSize: '10px', fontWeight: 500, color: '#ffffff' }}>
                    {playerRole === 'murderer' ? 'Knife' : 'Pistol'}
                  </span>
                </>
              )}
            </button>
          )}

          {hasExtinguisherSlot && (
            <button
              onClick={toggleInventorySlot2}
              style={{
                position: 'relative',
                width: `${slotSize}px`,
                height: `${slotSize}px`,
                borderRadius: '14px',
                backgroundColor: 'rgba(18, 18, 20, 0.88)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border:
                  activeSlot === 'extinguisher'
                    ? '2px solid #ffffff'
                    : '1px solid rgba(255, 255, 255, 0.14)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '3px',
                cursor: 'pointer',
                transition: 'border-color 120ms ease, transform 120ms ease',
                transform: activeSlot === 'extinguisher' ? 'translateY(-3px)' : 'translateY(0)',
              }}
            >
              <span
                className="tabular-nums"
                style={{
                  position: 'absolute',
                  top: '4px',
                  left: '7px',
                  fontSize: '10.5px',
                  fontWeight: 600,
                  color: '#a1a1a1',
                }}
              >
                2
              </span>
              <ExtinguisherGlyph />
              <span style={{ fontSize: '9.5px', fontWeight: 500, color: '#ffffff' }}>Foam</span>
            </button>
          )}
        </div>
      )}

      {/* CONTEXT INTERACT PILL (zIndex: 12 — tappable on phone!) */}
      {contextPromptLabel && !escapeMenuOpen && phase !== 'blackout' && (
        <button
          onClick={handleContextUseClick}
          style={{
            position: 'absolute',
            bottom: showHotbar ? (isMobile ? '82px' : '92px') : '72px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 12,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            height: '36px',
            padding: '0 16px',
            borderRadius: '9999px',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            backgroundColor: 'rgba(18, 18, 20, 0.88)',
            backdropFilter: 'blur(12px)',
            display: 'inline-flex',
            alignItems: 'center',
            fontSize: '12.5px',
            fontWeight: 500,
            color: '#ffffff',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {contextPromptLabel}
        </button>
      )}

      {/* Minimal pure-white center dot crosshair (zero glow) */}
      {(pointerLocked || isMobile) && !freeCursor && playerAlive && !escapeMenuOpen && phase !== 'blackout' && (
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

      {/* FULL ROBLOX-STYLE TRANSPARENT MOBILE CONTROLS */}
      <MobileControls />

      {/* 300ms BOTTOM SLIDE-UP ESCAPE MENU */}
      <EscapeMenu />
    </div>
  );
}
