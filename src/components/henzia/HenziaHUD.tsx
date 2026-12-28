import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useGameStore } from '../../game/store';
import { useHenziaStore } from '../../game/henziaStore';
import { henziaRefs } from '../../game/henziaRefs';
import {
  CONNECTOR_SEGMENTS,
  DOWNTOWN_X_AVS,
  DOWNTOWN_Z_STS,
  HENZIA_MISSIONS,
  INTERSTATE_SEGMENTS,
  ISLAND_SEGMENTS,
  sampleWorldGround,
} from '../../game/henziaWorld';
import { EscapeMenu } from '../EscapeMenu';
import { useIsMobileDevice } from '../MobileControls';
import { HenziaMobileControls } from './HenziaMobileControls';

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

/**
 * GTA VI-Inspired Matte Wide Rectangular Corner Radar (ZERO Neon, ZERO Glow!)
 * - Clean dark desaturated vector city parcels, crisp light-grey avenues, subtle muted rose GPS line
 * - Subtle 3D perspective tilt while driving, flat crisp top-down while on foot
 * - Tiny dark circular North 'N' indicator on the bezel edge + crisp white player navigation arrow
 */
function GtaViMinimap({ isMobile, driving }: { isMobile: boolean; driving: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const northBadgeRef = useRef<HTMLDivElement>(null);
  const distRef = useRef<HTMLDivElement>(null);

  const cssW = isMobile ? 168 : 232;
  const cssH = isMobile ? 96 : 132;

  useEffect(() => {
    let raf = 0;

    // Precompute Downtown & Ocean Drive matte architectural parcel rectangles once for razor-sharp GTA map detail!
    const parcels: Array<[number, number, number, number]> = [];
    const blockXs: Array<[number, number]> = [
      [-430, -330],
      [-310, -210],
      [-190, -90],
      [-70, 30],
      [50, 108],
    ];
    for (let zi = 0; zi < DOWNTOWN_Z_STS.length - 1; zi++) {
      const z0 = DOWNTOWN_Z_STS[zi] + 12;
      const z1 = DOWNTOWN_Z_STS[zi + 1] - 12;
      const h = z1 - z0;
      for (const [x0, x1] of blockXs) {
        const w = x1 - x0;
        parcels.push([x0 + 4, z0 + 4, w - 8, h * 0.44]);
        parcels.push([x0 + 4, z0 + h * 0.52, w - 8, h * 0.44]);
      }
    }

    const render = () => {
      const cv = canvasRef.current;
      if (cv) {
        const ctx = cv.getContext('2d');
        if (ctx) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const targetW = Math.round(cssW * dpr);
          const targetH = Math.round(cssH * dpr);
          if (cv.width !== targetW || cv.height !== targetH) {
            cv.width = targetW;
            cv.height = targetH;
          }

          ctx.save();
          ctx.scale(dpr, dpr);

          const W = cssW;
          const H = cssH;
          // Player arrow sits in lower third when driving (shows far down the road ahead like GTA VI!)
          const cx = W * 0.5;
          const cy = driving ? H * 0.68 : H * 0.54;
          const scale = driving ? 0.145 : 0.21;

          const fx = henziaRefs.focusPos.x;
          const fz = henziaRefs.focusPos.z;
          const heading = henziaRefs.focusYaw;

          // 1. Matte desaturated urban terrain base (strictly zero glow/neon!)
          ctx.fillStyle = '#3a3c42';
          ctx.fillRect(0, 0, W, H);

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(heading);

          const toMap = (wx: number, wz: number): [number, number] => [(wx - fx) * scale, (wz - fz) * scale];

          // 2. Desaturated slate ocean & muted sand beach strip
          const [coastX] = toMap(155, fz);
          ctx.fillStyle = '#25323e';
          ctx.fillRect(coastX, -W * 4, W * 8, W * 8);

          ctx.fillStyle = '#4c483f';
          ctx.fillRect(coastX - 18 * scale, -W * 4, 24 * scale, W * 8);

          // Starfish Island matte land parcel
          const [ix, iz] = toMap(785, 0);
          ctx.fillStyle = '#3c403c';
          ctx.beginPath();
          ctx.ellipse(ix, iz, 210 * scale, 280 * scale, 0, 0, Math.PI * 2);
          ctx.fill();

          // 3. Individual architectural building parcel footprints (gives genuine GTA V/VI city map richness!)
          ctx.fillStyle = '#2b2d33';
          for (let i = 0; i < parcels.length; i++) {
            const [bx, bz, bw, bh] = parcels[i];
            const [mx, mz] = toMap(bx, bz);
            if (mx > W * 2 || mx + bw * scale < -W * 2 || mz > H * 2.5 || mz + bh * scale < -H * 2.5) continue;
            ctx.fillRect(mx, mz, bw * scale, bh * scale);
          }

          // 4. Road dark curb borders first, then crisp lighter-grey asphalt streets
          const drawRoads = (strokeStyle: string, widthMul: number) => {
            ctx.strokeStyle = strokeStyle;
            ctx.lineCap = 'square';
            ctx.lineJoin = 'round';

            // Downtown Grid
            ctx.lineWidth = Math.max(2.4, 15 * scale * widthMul);
            ctx.beginPath();
            for (const ax of DOWNTOWN_X_AVS) {
              const [x1, z1] = toMap(ax, -900);
              const [x2, z2] = toMap(ax, 900);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            for (const sz of DOWNTOWN_Z_STS) {
              const [x1, z1] = toMap(-440, sz);
              const [x2, z2] = toMap(120, sz);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            ctx.stroke();

            // Ocean Drive, Connectors, Bay Bridge & Island Ring
            ctx.lineWidth = Math.max(2.8, 19 * scale * widthMul);
            ctx.beginPath();
            for (const seg of [...CONNECTOR_SEGMENTS, ...ISLAND_SEGMENTS]) {
              const [x1, z1] = toMap(seg.ax, seg.az);
              const [x2, z2] = toMap(seg.bx, seg.bz);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            ctx.stroke();

            // 20 km Interstate 95 Expressway
            ctx.lineWidth = Math.max(3.6, 25 * scale * widthMul);
            ctx.beginPath();
            for (const seg of INTERSTATE_SEGMENTS) {
              const [x1, z1] = toMap(seg.ax, seg.az);
              const [x2, z2] = toMap(seg.bx, seg.bz);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            ctx.stroke();
          };

          drawRoads('#1d1f24', 1.24);
          drawRoads('#686c75', 1.0);

          // 5. Subtle matte dusty-rose GPS route line & waypoint marker (GTA VI style — strictly zero glow!)
          const hz = useHenziaStore.getState();
          const mission = HENZIA_MISSIONS.find((m) => m.id === hz.activeMissionId);
          const cp = mission?.checkpoints[hz.missionCheckpointIdx];
          if (cp) {
            const [tx, tz] = toMap(cp.x, cp.z);
            ctx.strokeStyle = '#cf6d9a';
            ctx.lineWidth = 3.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(tx, tz);
            ctx.stroke();

            // Waypoint pin clamped inside view if distant
            let bx = tx;
            let bz = tz;
            const limitX = W * 0.44;
            const limitY = H * 0.42;
            const scaleClamp = Math.max(1, Math.abs(bx) / limitX, Math.abs(bz) / limitY);
            bx /= scaleClamp;
            bz /= scaleClamp;

            ctx.fillStyle = '#d96ca0';
            ctx.beginPath();
            ctx.arc(bx, bz, 4.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#111214';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            if (distRef.current) {
              const distM = Math.round(Math.hypot(cp.x - fx, cp.z - fz));
              distRef.current.textContent = distM >= 1000 ? `${(distM / 1000).toFixed(2)} km` : `${distM} m`;
            }
          }

          // 6. Parked personal Ferrari icon when walking on foot!
          if (!driving) {
            const [vx, vz] = toMap(henziaRefs.carPos.x, henziaRefs.carPos.z);
            ctx.fillStyle = '#d4d4d8';
            ctx.fillRect(vx - 3, vz - 4, 6, 8);
            ctx.strokeStyle = '#111214';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(vx - 3, vz - 4, 6, 8);
          }

          // 7. Remote multiplayer players (clean matte white dots with dark outline, zero glow)
          for (const rv of henziaRefs.remoteVehicles.values()) {
            const [rx, rz] = toMap(rv.x, rv.z);
            ctx.fillStyle = '#e5e7eb';
            ctx.beginPath();
            ctx.arc(rx, rz, 3.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#111214';
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }

          ctx.restore();

          // 8. Centered Player Navigation Chevron (crisp white with thin dark outline)
          ctx.save();
          ctx.translate(cx, cy);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#0e0f12';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(5.2, 5.8);
          ctx.lineTo(0, 2.8);
          ctx.lineTo(-5.2, 5.8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // Subtle top gradient fade for GTA VI GPS horizon feel (pure monochrome dark, zero glow!)
          if (driving) {
            const fade = ctx.createLinearGradient(0, 0, 0, H * 0.32);
            fade.addColorStop(0, 'rgba(14, 15, 18, 0.55)');
            fade.addColorStop(1, 'rgba(14, 15, 18, 0)');
            ctx.fillStyle = fade;
            ctx.fillRect(0, 0, W, H * 0.32);
          }

          ctx.restore();

          // Update North 'N' badge position cleanly around the rectangular radar perimeter!
          if (northBadgeRef.current) {
            const nx = Math.sin(heading);
            const ny = -Math.cos(heading);
            const halfW = W * 0.5 - 6;
            const halfH = H * 0.5 - 6;
            const scaleEdge = Math.max(Math.abs(nx) / halfW, Math.abs(ny) / halfH, 1e-4);
            const px = W * 0.5 + nx / scaleEdge;
            const py = H * 0.5 + ny / scaleEdge;
            northBadgeRef.current.style.transform = `translate(${Math.round(px - 8)}px, ${Math.round(py - 8)}px)`;
          }
        }
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [cssW, cssH, driving]);

  return (
    <div
      style={{
        position: 'relative',
        width: `${cssW}px`,
        height: `${cssH}px`,
        borderRadius: '10px',
        overflow: 'hidden',
        border: '1.5px solid rgba(255, 255, 255, 0.16)',
        backgroundColor: '#25272c',
        perspective: '440px',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          transform: driving ? 'rotateX(16deg) scale(1.16) translateY(-4px)' : 'none',
          transformOrigin: 'center bottom',
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* Minimal matte distance readout (top-left inside radar, matching GTA VI reference!) */}
      <div
        ref={distRef}
        className="tabular-nums"
        style={{
          position: 'absolute',
          top: '6px',
          left: '8px',
          fontSize: '10.5px',
          fontWeight: 600,
          color: 'rgba(255, 255, 255, 0.84)',
          letterSpacing: '-0.01em',
          textShadow: '0 1px 2px rgba(0, 0, 0, 0.85)',
          pointerEvents: 'none',
        }}
      />

      {/* Tiny matte dark circular North 'N' indicator on perimeter */}
      <div
        ref={northBadgeRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '16px',
          height: '16px',
          borderRadius: '9999px',
          backgroundColor: '#121316',
          border: '1px solid rgba(255, 255, 255, 0.25)',
          color: '#ffffff',
          fontSize: '9px',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        N
      </div>
    </div>
  );
}

/**
 * HENZIA Clean Minimalist HUD — 100% unified with henziMurders:
 * - Exact henziMurders top-left Burger Pill + EscapeMenu slide-up modal
 * - Exact henziMurders collapsible top-right Players list with Invite link
 * - GTA VI matte wide rectangular corner minimap (bottom-left, ZERO neon, ZERO glow)
 * - ZERO speedometer, ZERO tachometer, ZERO nitro bar, ZERO arcade top bars!
 * - Exact henziMurders transparent monochrome Mobile Controls!
 */
export function HenziaHUD() {
  const isMobile = useIsMobileDevice();
  const {
    playerId,
    playerName,
    activeServer,
    lobbyMembers,
    onlineCount,
    escapeMenuOpen,
    freeCursor,
    setEscapeMenuOpen,
  } = useGameStore();
  const mode = useHenziaStore((s) => s.mode);
  const setMode = useHenziaStore((s) => s.setMode);

  const [boardCollapsed, setBoardCollapsed] = useState(true);
  const [copied, setCopied] = useState(false);
  const [nearCar, setNearCar] = useState(false);

  // Check proximity to Ferrari when on foot for clean monochrome prompt
  useEffect(() => {
    if (mode === 'driving') {
      setNearCar(false);
      return;
    }
    const id = window.setInterval(() => {
      const d = henziaRefs.footPos.distanceTo(henziaRefs.carPos);
      setNearCar(d < 6.5);
    }, 200);
    return () => window.clearInterval(id);
  }, [mode]);

  const handleOpenEscapeMenu = () => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setEscapeMenuOpen(true);
  };

  const handleCopyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?game=henzia&room=${activeServer.code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleVehicle = () => {
    const st = useHenziaStore.getState();
    if (st.mode === 'driving') {
      const leftX = -Math.cos(henziaRefs.carYaw) * 2.55;
      const leftZ = Math.sin(henziaRefs.carYaw) * 2.55;
      const fx = henziaRefs.carPos.x + leftX;
      const fz = henziaRefs.carPos.z + leftZ;
      henziaRefs.footPos.set(fx, Math.max(0.05, sampleWorldGround(fx, fz).y), fz);
      henziaRefs.footYaw = henziaRefs.carYaw;
      setMode('on_foot');
    } else {
      const d = henziaRefs.footPos.distanceTo(henziaRefs.carPos);
      if (d > 8.5) {
        const cx = henziaRefs.footPos.x + Math.cos(henziaRefs.footYaw) * 3.0;
        const cz = henziaRefs.footPos.z - Math.sin(henziaRefs.footYaw) * 3.0;
        henziaRefs.carPos.set(cx, sampleWorldGround(cx, cz).y + 0.075, cz);
        henziaRefs.speedMs = 0;
        henziaRefs.carVel.set(0, 0, 0);
      }
      setMode('driving');
    }
  };

  const pillSize = isMobile ? 38 : 44;
  const edgePad = isMobile ? 10 : 16;
  const friendsOnline = Math.max(0, onlineCount - 1);

  const playerRows = [
    { id: playerId, name: playerName, isMe: true },
    ...lobbyMembers
      .filter((m) => m.id !== playerId)
      .map((m) => ({ id: m.id, name: m.name, isMe: false })),
  ];

  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 20 }}>
      {/* TOP-LEFT: Exact 1:1 henziMurders Dark Round Burger Pill */}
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

      {/* TOP-RIGHT: Exact 1:1 henziMurders Collapsible Players Pill (collapsed by default for clean GTA VI screen!) */}
      <div
        style={{
          position: 'absolute',
          top: `${edgePad}px`,
          right: `${edgePad}px`,
          zIndex: 10,
          width: isMobile ? '178px' : '220px',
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
            {playerRows.map((row) => (
              <div
                key={row.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: isMobile ? '6px 10px' : '7px 12px',
                  borderBottom: row.isMe
                    ? '1.5px solid rgba(255, 255, 255, 0.65)'
                    : '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <span
                  style={{
                    fontSize: isMobile ? '11.5px' : '13px',
                    fontWeight: row.isMe ? 600 : 500,
                    color: '#ffffff',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {row.name}
                </span>
              </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 10px' }}>
              <span style={{ fontSize: isMobile ? '11px' : '12px', fontWeight: 500, color: '#a1a1a1' }}>
                Friends: <span className="tabular-nums" style={{ color: '#ffffff' }}>{friendsOnline}</span>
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
            width: isMobile ? '54px' : '64px',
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

      {/* BOTTOM-LEFT: GTA VI Matte Wide Rectangular Corner Map (ZERO Neon, ZERO Glow!) */}
      {!escapeMenuOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: `${edgePad}px`,
            left: `${edgePad}px`,
            zIndex: 10,
          }}
        >
          <GtaViMinimap isMobile={isMobile} driving={mode === 'driving'} />
        </div>
      )}

      {/* Subtle Monochrome Context Prompt when on foot near vehicle (exact henziMurders style) */}
      {nearCar && mode === 'on_foot' && !escapeMenuOpen && (
        <button
          onClick={handleToggleVehicle}
          style={{
            position: 'absolute',
            bottom: isMobile ? '110px' : '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            pointerEvents: 'auto',
            height: '36px',
            padding: '0 16px',
            borderRadius: '9999px',
            border: '1px solid rgba(255,255,255,0.14)',
            backgroundColor: 'rgba(18, 18, 20, 0.86)',
            backdropFilter: 'blur(12px)',
            color: '#ffffff',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          {isMobile ? 'Tap — Enter Vehicle' : 'Press F — Enter Vehicle'}
        </button>
      )}

      {freeCursor && !escapeMenuOpen && !isMobile && (
        <div
          style={{
            position: 'absolute',
            top: `${edgePad}px`,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            height: '32px',
            padding: '0 14px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(18, 18, 20, 0.84)',
            border: '1px solid rgba(255,255,255,0.12)',
            color: '#a1a1a1',
            fontSize: '12px',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          Cursor Free · Press G to lock
        </div>
      )}

      {/* Exact henziMurders Transparent Mobile Controls */}
      <HenziaMobileControls onToggleVehicle={handleToggleVehicle} />

      {/* Exact henziMurders Slide-Up Escape Menu (People · Settings · Help · Leave/Respawn/Resume) */}
      <EscapeMenu />
    </div>
  );
}
