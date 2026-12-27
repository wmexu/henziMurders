import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Crosshair, Flame, Footprints, PersonStanding, Send } from 'lucide-react';
import { useGameStore } from '../game/store';
import { worldRefs } from '../game/worldRefs';

export function useIsMobileDevice() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth <= 900
    );
  });

  useEffect(() => {
    const check = () => {
      setIsMobile(
        window.matchMedia('(pointer: coarse)').matches ||
          navigator.maxTouchPoints > 0 ||
          window.innerWidth <= 900
      );
    };
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  return isMobile;
}

interface ThumbState {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
}

const MAX_JOY_RADIUS = 42;

/**
 * Full Roblox-style minimalist transparent Mobile Touch Controls:
 * - Left 30% width × bottom 50% height invisible dynamic thumbstick (appears smoothly on touch)
 * - Right side smooth multi-touch camera drag look
 * - Minimalist transparent right-side buttons (Jump, Crouch, Run, Cam, and contextual Attack/Shoot/Spray!)
 * - Strictly pure transparent monochrome (ZERO glow, ZERO neon, ZERO gradient!)
 */
export function MobileControls() {
  const isMobile = useIsMobileDevice();
  const {
    playerAlive,
    playerRole,
    playerCrouching,
    activeSlot,
    weaponEquipped,
    itemsUnlocked,
    fireAlarmActive,
    hasExtinguisher,
    escapeMenuOpen,
    phase,
    toggleCrouch,
    toggleCameraMode,
    setSprayingExtinguisher,
  } = useGameStore();

  const [thumb, setThumb] = useState<ThumbState>({
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
  });
  const [sprintOn, setSprintOn] = useState(false);

  const joyTouchId = useRef<number | null>(null);
  const lookTouchId = useRef<number | null>(null);
  const lastLookPos = useRef({ x: 0, y: 0 });
  const thumbOrigin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (escapeMenuOpen) {
      joyTouchId.current = null;
      lookTouchId.current = null;
      worldRefs.mobileInput.joyX = 0;
      worldRefs.mobileInput.joyY = 0;
      worldRefs.mobileInput.sprayingHeld = false;
      setThumb((t) => (t.active ? { ...t, active: false } : t));
    }
  }, [escapeMenuOpen]);

  if (!isMobile || escapeMenuOpen || phase === 'blackout') return null;

  const holdingExt = activeSlot === 'extinguisher' && fireAlarmActive && hasExtinguisher;
  const holdingWeapon =
    activeSlot === 'weapon' && itemsUnlocked && weaponEquipped && playerRole !== 'innocent' && phase === 'playing';
  const showPrimaryBtn = playerAlive && (holdingExt || holdingWeapon);
  const showThrowBtn = playerAlive && holdingWeapon && playerRole === 'murderer';

  // Left 30% width × Bottom 50% height invisible dynamic thumbstick handlers
  const onJoyTouchStart = (e: React.TouchEvent) => {
    if (joyTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    joyTouchId.current = t.identifier;
    thumbOrigin.current = { x: t.clientX, y: t.clientY };
    setThumb({
      active: true,
      originX: t.clientX,
      originY: t.clientY,
      knobX: 0,
      knobY: 0,
    });
  };

  const onJoyTouchMove = (e: React.TouchEvent) => {
    if (joyTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        const dx = t.clientX - thumbOrigin.current.x;
        const dy = t.clientY - thumbOrigin.current.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(MAX_JOY_RADIUS, dist);
        const angle = Math.atan2(dy, dx);
        const kx = dist > 0.01 ? Math.cos(angle) * clamped : 0;
        const ky = dist > 0.01 ? Math.sin(angle) * clamped : 0;

        worldRefs.mobileInput.joyX = kx / MAX_JOY_RADIUS;
        worldRefs.mobileInput.joyY = -ky / MAX_JOY_RADIUS; // Up on screen = +1 forward!

        setThumb({
          active: true,
          originX: thumbOrigin.current.x,
          originY: thumbOrigin.current.y,
          knobX: kx,
          knobY: ky,
        });
        break;
      }
    }
  };

  const onJoyTouchEnd = (e: React.TouchEvent) => {
    if (joyTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        worldRefs.mobileInput.joyX = 0;
        worldRefs.mobileInput.joyY = 0;
        setThumb((prev) => ({ ...prev, active: false, knobX: 0, knobY: 0 }));
        break;
      }
    }
  };

  // Right-side touch drag camera look
  const onLookTouchStart = (e: React.TouchEvent) => {
    if (lookTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    lookTouchId.current = t.identifier;
    lastLookPos.current = { x: t.clientX, y: t.clientY };
  };

  const onLookTouchMove = (e: React.TouchEvent) => {
    if (lookTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        worldRefs.mobileInput.lookDeltaX += t.clientX - lastLookPos.current.x;
        worldRefs.mobileInput.lookDeltaY += t.clientY - lastLookPos.current.y;
        lastLookPos.current = { x: t.clientX, y: t.clientY };
        break;
      }
    }
  };

  const onLookTouchEnd = (e: React.TouchEvent) => {
    if (lookTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  };

  const toggleMobileSprint = () => {
    const next = !sprintOn;
    setSprintOn(next);
    worldRefs.mobileInput.sprintActive = next;
  };

  const btnBase: React.CSSProperties = {
    borderRadius: '9999px',
    backgroundColor: 'rgba(18, 18, 20, 0.44)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    border: '1px solid rgba(255, 255, 255, 0.18)',
    color: '#ffffff',
    display: 'inline-flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '2px',
    touchAction: 'none',
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    cursor: 'pointer',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 24 }}>
      {/* LEFT 30% WIDTH × BOTTOM 50% HEIGHT: Invisible Roblox Dynamic Thumbstick Zone */}
      {playerAlive && (
        <div
          onTouchStart={onJoyTouchStart}
          onTouchMove={onJoyTouchMove}
          onTouchEnd={onJoyTouchEnd}
          onTouchCancel={onJoyTouchEnd}
          style={{
            position: 'fixed',
            left: 0,
            bottom: 0,
            width: '30vw',
            height: '50vh',
            pointerEvents: 'auto',
            touchAction: 'none',
          }}
        />
      )}

      {/* RIGHT 70% SCREEN: Smooth Touch Camera Drag Zone */}
      <div
        onTouchStart={onLookTouchStart}
        onTouchMove={onLookTouchMove}
        onTouchEnd={onLookTouchEnd}
        onTouchCancel={onLookTouchEnd}
        style={{
          position: 'fixed',
          left: '30vw',
          right: 0,
          top: '64px',
          bottom: 0,
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      />

      {/* DYNAMIC TRANSPARENT ROBLOX THUMBSTICK VISUAL (Only visible while touching!) */}
      {thumb.active && (
        <div
          style={{
            position: 'fixed',
            left: thumb.originX - 54,
            top: thumb.originY - 54,
            width: '108px',
            height: '108px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(255, 255, 255, 0.10)',
            border: '1.5px solid rgba(255, 255, 255, 0.24)',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 54 - 23 + thumb.knobX,
              top: 54 - 23 + thumb.knobY,
              width: '46px',
              height: '46px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(255, 255, 255, 0.36)',
              border: '1px solid rgba(255, 255, 255, 0.48)',
            }}
          />
        </div>
      )}

      {/* RIGHT-SIDE MINIMALIST TRANSPARENT ROBLOX ACTION CLUSTER (iPad & iPhone safe-area padded, zero double-tap!) */}
      {playerAlive && (
        <div
          style={{
            position: 'fixed',
            right: 'max(16px, env(safe-area-inset-right))',
            bottom: 'max(22px, env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '10px',
            pointerEvents: 'none',
          }}
        >
          {/* Top Utility Row: Camera Mode + Run + Crouch */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', pointerEvents: 'auto' }}>
            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleCameraMode();
              }}
              onClick={toggleCameraMode}
              aria-label="Camera"
              style={{ ...btnBase, width: '44px', height: '44px' }}
            >
              <Camera size={16} strokeWidth={1.8} />
              <span style={{ fontSize: '8.5px', fontWeight: 500, opacity: 0.85 }}>Cam</span>
            </button>

            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleMobileSprint();
              }}
              onClick={toggleMobileSprint}
              aria-label="Run"
              style={{
                ...btnBase,
                width: '48px',
                height: '48px',
                border: sprintOn ? '1.5px solid #ffffff' : '1px solid rgba(255, 255, 255, 0.18)',
                backgroundColor: sprintOn ? 'rgba(255, 255, 255, 0.22)' : 'rgba(18, 18, 20, 0.44)',
              }}
            >
              <Footprints size={16} strokeWidth={1.8} />
              <span style={{ fontSize: '9px', fontWeight: 500 }}>Run</span>
            </button>

            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleCrouch();
              }}
              onClick={toggleCrouch}
              aria-label="Crouch"
              style={{
                ...btnBase,
                width: '48px',
                height: '48px',
                border: playerCrouching ? '1.5px solid #ffffff' : '1px solid rgba(255, 255, 255, 0.18)',
                backgroundColor: playerCrouching ? 'rgba(255, 255, 255, 0.22)' : 'rgba(18, 18, 20, 0.44)',
              }}
            >
              <PersonStanding size={16} strokeWidth={1.8} />
              <span style={{ fontSize: '9px', fontWeight: 500 }}>Crouch</span>
            </button>
          </div>

          {/* Primary Combat / Spray & Jump Row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', pointerEvents: 'auto' }}>
            {showThrowBtn && (
              <button
                onTouchStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  worldRefs.mobileInput.secondaryQueued = true;
                }}
                onClick={() => {
                  worldRefs.mobileInput.secondaryQueued = true;
                }}
                aria-label="Throw Knife"
                style={{ ...btnBase, width: '48px', height: '48px' }}
              >
                <Send size={16} strokeWidth={1.8} />
                <span style={{ fontSize: '8.5px', fontWeight: 500 }}>Throw</span>
              </button>
            )}

            {showPrimaryBtn && (
              <button
                onTouchStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (holdingExt) {
                    worldRefs.mobileInput.sprayingHeld = true;
                    setSprayingExtinguisher(true);
                  } else {
                    worldRefs.mobileInput.primaryQueued = true;
                  }
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (holdingExt) {
                    worldRefs.mobileInput.sprayingHeld = false;
                    setSprayingExtinguisher(false);
                  }
                }}
                onTouchCancel={() => {
                  worldRefs.mobileInput.sprayingHeld = false;
                  setSprayingExtinguisher(false);
                }}
                onMouseDown={() => {
                  if (holdingExt) {
                    worldRefs.mobileInput.sprayingHeld = true;
                    setSprayingExtinguisher(true);
                  } else {
                    worldRefs.mobileInput.primaryQueued = true;
                  }
                }}
                onMouseUp={() => {
                  if (holdingExt) {
                    worldRefs.mobileInput.sprayingHeld = false;
                    setSprayingExtinguisher(false);
                  }
                }}
                aria-label={holdingExt ? 'Spray Extinguisher' : playerRole === 'sheriff' ? 'Shoot' : 'Slash'}
                style={{
                  ...btnBase,
                  width: '62px',
                  height: '62px',
                  border: '1.5px solid rgba(255, 255, 255, 0.34)',
                  backgroundColor: 'rgba(255, 255, 255, 0.14)',
                }}
              >
                {holdingExt ? <Flame size={20} strokeWidth={1.8} /> : <Crosshair size={20} strokeWidth={1.8} />}
                <span style={{ fontSize: '9.5px', fontWeight: 600 }}>
                  {holdingExt ? 'Spray' : playerRole === 'sheriff' ? 'Shoot' : 'Slash'}
                </span>
              </button>
            )}

            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                worldRefs.mobileInput.jumpQueued = true;
              }}
              onClick={() => {
                worldRefs.mobileInput.jumpQueued = true;
              }}
              aria-label="Jump"
              style={{ ...btnBase, width: '64px', height: '64px' }}
            >
              <ArrowUp size={24} strokeWidth={1.9} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
