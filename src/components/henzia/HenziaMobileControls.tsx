import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Car, DoorOpen, Footprints, PersonStanding } from 'lucide-react';
import { useGameStore } from '../../game/store';
import { useHenziaStore } from '../../game/henziaStore';
import { worldRefs } from '../../game/worldRefs';
import { henziaRefs } from '../../game/henziaRefs';
import { useIsMobileDevice } from '../MobileControls';

interface ThumbState {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
}

const MAX_JOY_RADIUS = 42;

/**
 * Exact 1:1 henziMurders minimalist transparent monochrome Mobile Touch Controls adapted for HENZIA:
 * - Left 30vw x 50vh invisible dynamic transparent thumbstick (walk/crouch on foot, steer + throttle in car)
 * - Right side smooth multi-touch camera drag look
 * - Pure transparent monochrome buttons (zero neon, zero glow!):
 *   - On Foot: Cam, Run, Crouch, Jump, + Enter Car when near car
 *   - Driving: Cam, Exit Car, Brake/Rev, Drift, Gas
 */
export function HenziaMobileControls({ onToggleVehicle }: { onToggleVehicle: () => void }) {
  const isMobile = useIsMobileDevice();
  const escapeMenuOpen = useGameStore((s) => s.escapeMenuOpen);
  const playerCrouching = useGameStore((s) => s.playerCrouching);
  const toggleCrouch = useGameStore((s) => s.toggleCrouch);
  const toggleCameraMode = useGameStore((s) => s.toggleCameraMode);
  const mode = useHenziaStore((s) => s.mode);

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
      henziaRefs.touchInput.throttle = 0;
      henziaRefs.touchInput.brake = 0;
      henziaRefs.touchInput.steer = 0;
      henziaRefs.touchInput.handbrake = false;
      henziaRefs.touchInput.nitro = false;
      henziaRefs.touchInput.heliUp = false;
      henziaRefs.touchInput.heliDown = false;
      setThumb((t) => (t.active ? { ...t, active: false } : t));
    }
  }, [escapeMenuOpen]);

  if (!isMobile || escapeMenuOpen) return null;

  const onJoyTouchStart = (e: React.TouchEvent) => {
    if (joyTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    joyTouchId.current = t.identifier;
    thumbOrigin.current = { x: t.clientX, y: t.clientY };
    setThumb({ active: true, originX: t.clientX, originY: t.clientY, knobX: 0, knobY: 0 });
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

        const nx = kx / MAX_JOY_RADIUS;
        const ny = -ky / MAX_JOY_RADIUS; // Up = +1 forward
        worldRefs.mobileInput.joyX = nx;
        worldRefs.mobileInput.joyY = ny;
        henziaRefs.touchInput.steer = -nx; // Left stick = +steer left

        setThumb({ active: true, originX: thumbOrigin.current.x, originY: thumbOrigin.current.y, knobX: kx, knobY: ky });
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
        henziaRefs.touchInput.steer = 0;
        setThumb((prev) => ({ ...prev, active: false, knobX: 0, knobY: 0 }));
        break;
      }
    }
  };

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
    <>
      {/* Left 30vw x 50vh invisible dynamic thumbstick zone (sits cleanly above minimap!) */}
      <div
        onTouchStart={onJoyTouchStart}
        onTouchMove={onJoyTouchMove}
        onTouchEnd={onJoyTouchEnd}
        onTouchCancel={onJoyTouchEnd}
        style={{
          position: 'fixed',
          left: 0,
          bottom: '110px',
          width: '34vw',
          height: '48vh',
          zIndex: 1,
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      />

      {/* Right-side smooth multi-touch camera look zone */}
      <div
        onTouchStart={onLookTouchStart}
        onTouchMove={onLookTouchMove}
        onTouchEnd={onLookTouchEnd}
        onTouchCancel={onLookTouchEnd}
        style={{
          position: 'fixed',
          left: '34vw',
          right: 0,
          top: 0,
          bottom: 0,
          zIndex: 1,
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      />

      {/* Dynamic transparent thumbstick visual */}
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
            zIndex: 8,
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

      {/* Right-side minimalist transparent action cluster (matches henziMurders 1:1!) */}
      <div
        style={{
          position: 'fixed',
          right: 'max(16px, env(safe-area-inset-right))',
          bottom: 'max(20px, env(safe-area-inset-bottom))',
          zIndex: 12,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '10px',
          pointerEvents: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', pointerEvents: 'auto' }}>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              toggleCameraMode();
            }}
            aria-label="Camera"
            style={{ ...btnBase, width: '44px', height: '44px' }}
          >
            <Camera size={16} strokeWidth={1.8} />
            <span style={{ fontSize: '8.5px', fontWeight: 500, opacity: 0.85 }}>Cam</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleVehicle();
            }}
            aria-label={mode !== 'on_foot' ? 'Exit Vehicle' : 'Enter Vehicle'}
            style={{ ...btnBase, width: '48px', height: '48px' }}
          >
            {mode !== 'on_foot' ? <DoorOpen size={16} strokeWidth={1.8} /> : <Car size={16} strokeWidth={1.8} />}
            <span style={{ fontSize: '8.5px', fontWeight: 500 }}>{mode !== 'on_foot' ? 'Exit' : 'Enter'}</span>
          </button>

          {mode === 'on_foot' && (
            <>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  toggleMobileSprint();
                }}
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
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  toggleCrouch();
                }}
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
            </>
          )}
        </div>

        {/* Bottom Primary Row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', pointerEvents: 'auto' }}>
          {mode === 'heli_pilot' ? (
            <>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  henziaRefs.touchInput.heliDown = true;
                }}
                onPointerUp={() => {
                  henziaRefs.touchInput.heliDown = false;
                }}
                onPointerCancel={() => {
                  henziaRefs.touchInput.heliDown = false;
                }}
                onPointerLeave={() => {
                  henziaRefs.touchInput.heliDown = false;
                }}
                style={{ ...btnBase, width: '58px', height: '58px' }}
              >
                <span style={{ fontSize: '10px', fontWeight: 600 }}>Down</span>
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  henziaRefs.touchInput.heliUp = true;
                }}
                onPointerUp={() => {
                  henziaRefs.touchInput.heliUp = false;
                }}
                onPointerCancel={() => {
                  henziaRefs.touchInput.heliUp = false;
                }}
                onPointerLeave={() => {
                  henziaRefs.touchInput.heliUp = false;
                }}
                style={{
                  ...btnBase,
                  width: '66px',
                  height: '66px',
                  border: '1.5px solid rgba(255, 255, 255, 0.34)',
                  backgroundColor: 'rgba(255, 255, 255, 0.14)',
                }}
              >
                <ArrowUp size={22} strokeWidth={1.9} />
                <span style={{ fontSize: '9px', fontWeight: 600 }}>Climb</span>
              </button>
            </>
          ) : mode === 'driving' ? (
            <>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  henziaRefs.touchInput.handbrake = true;
                }}
                onPointerUp={() => {
                  henziaRefs.touchInput.handbrake = false;
                }}
                onPointerCancel={() => {
                  henziaRefs.touchInput.handbrake = false;
                }}
                onPointerLeave={() => {
                  henziaRefs.touchInput.handbrake = false;
                }}
                style={{ ...btnBase, width: '50px', height: '50px' }}
              >
                <span style={{ fontSize: '9.5px', fontWeight: 600 }}>Drift</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  henziaRefs.touchInput.brake = 1;
                }}
                onPointerUp={() => {
                  henziaRefs.touchInput.brake = 0;
                }}
                onPointerCancel={() => {
                  henziaRefs.touchInput.brake = 0;
                }}
                onPointerLeave={() => {
                  henziaRefs.touchInput.brake = 0;
                }}
                style={{ ...btnBase, width: '58px', height: '58px' }}
              >
                <span style={{ fontSize: '10px', fontWeight: 600 }}>Brake</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  henziaRefs.touchInput.throttle = 1;
                }}
                onPointerUp={() => {
                  henziaRefs.touchInput.throttle = 0;
                }}
                onPointerCancel={() => {
                  henziaRefs.touchInput.throttle = 0;
                }}
                onPointerLeave={() => {
                  henziaRefs.touchInput.throttle = 0;
                }}
                style={{
                  ...btnBase,
                  width: '66px',
                  height: '66px',
                  border: '1.5px solid rgba(255, 255, 255, 0.34)',
                  backgroundColor: 'rgba(255, 255, 255, 0.14)',
                }}
              >
                <ArrowUp size={22} strokeWidth={1.9} />
                <span style={{ fontSize: '9px', fontWeight: 600 }}>Gas</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                worldRefs.mobileInput.jumpQueued = true;
              }}
              aria-label="Jump"
              style={{ ...btnBase, width: '64px', height: '64px' }}
            >
              <ArrowUp size={24} strokeWidth={1.9} />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
