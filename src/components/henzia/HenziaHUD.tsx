import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useGameStore } from '../../game/store';
import { useHenziaStore } from '../../game/henziaStore';
import { henziaRefs } from '../../game/henziaRefs';
import {
  computeRoadGpsRoute,
  CONNECTOR_SEGMENTS,
  DOWNTOWN_X_AVS,
  DOWNTOWN_Z_STS,
  getWorldMapBuildings,
  HENZIA_MISSIONS,
  INTERSTATE_SEGMENTS,
  ISLAND_SEGMENTS,
} from '../../game/henziaWorld';
import { EscapeMenu } from '../EscapeMenu';
import { RobloxChat } from '../RobloxChat';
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
function GtaViMinimap({
  isMobile,
  driving,
  onOpenWorldMap,
}: {
  isMobile: boolean;
  driving: boolean;
  onOpenWorldMap: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const northBadgeRef = useRef<HTMLDivElement>(null);
  const distRef = useRef<HTMLDivElement>(null);

  const cssW = isMobile ? 168 : 232;
  const cssH = isMobile ? 96 : 132;

  useEffect(() => {
    let raf = 0;

    const buildings = getWorldMapBuildings();

    let cachedRouteKey = '';
    let cachedRouteX = Infinity;
    let cachedRouteZ = Infinity;
    let cachedRoute: { points: Array<[number, number]>; distanceM: number } = { points: [], distanceM: 0 };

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

          // 3. Real architectural building footprints matching 3D city skyscrapers, hotels, villas & gas stations!
          for (let i = 0; i < buildings.length; i++) {
            const b = buildings[i];
            const [mx, mz] = toMap(b.x, b.z);
            const bw = b.w * scale;
            const bd = b.d * scale;
            if (mx > W * 2.1 || mx < -W * 2.1 || mz > H * 2.6 || mz < -H * 2.6) continue;
            ctx.fillStyle = b.kind === 'tower' ? '#25272d' : b.kind === 'gas' ? '#49433b' : '#2c2f36';
            ctx.fillRect(mx - bw * 0.5, mz - bd * 0.5, bw, bd);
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

          // 5. Real Road-Following GTA VI Dusty-Rose GPS Route (strictly follows avenues/highways/bridges — NEVER through buildings!)
          const hz = useHenziaStore.getState();
          const mission = HENZIA_MISSIONS.find((m) => m.id === hz.activeMissionId);
          const cp = mission?.checkpoints[hz.missionCheckpointIdx];
          if (cp) {
            const routeKey = `${mission?.id}_${hz.missionCheckpointIdx}`;
            if (
              routeKey !== cachedRouteKey ||
              Math.hypot(fx - cachedRouteX, fz - cachedRouteZ) > 1.5
            ) {
              cachedRouteKey = routeKey;
              cachedRouteX = fx;
              cachedRouteZ = fz;
              cachedRoute = computeRoadGpsRoute(fx, fz, cp.x, cp.z);
            }

            const pts = cachedRoute.points;
            if (pts.length >= 2) {
              const strokeRoute = (color: string, width: number) => {
                ctx.strokeStyle = color;
                ctx.lineWidth = width;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.beginPath();
                const [s0x, s0z] = toMap(pts[0][0], pts[0][1]);
                const offRoadDist = Math.hypot(pts[0][0] - fx, pts[0][1] - fz);
                if (offRoadDist <= 10) {
                  ctx.moveTo(0, 0);
                  if (offRoadDist > 2.2) ctx.lineTo(s0x, s0z);
                } else {
                  ctx.moveTo(s0x, s0z);
                }
                for (let i = 1; i < pts.length; i++) {
                  const [px, pz] = toMap(pts[i][0], pts[i][1]);
                  ctx.lineTo(px, pz);
                }
                ctx.stroke();
              };
              strokeRoute('#16171b', 4.8);
              strokeRoute('#cf6d9a', 3.0);
            }

            // Waypoint pin clamped inside view if distant
            const [tx, tz] = toMap(cp.x, cp.z);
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
              const distM = Math.round(cachedRoute.distanceM || Math.hypot(cp.x - fx, cp.z - fz));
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

          // 6B. 4 World Helicopters — Bright Matte RED Dots with Dark Outlines!
          for (let i = 0; i < henziaRefs.helicopters.length; i++) {
            const h = henziaRefs.helicopters[i];
            const [hx, hz] = toMap(h.x, h.z);
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(hx, hz, 4.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0e0f13';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }

          // 7. Remote multiplayer friends — clean matte pink dot with dark outline (ZERO glow!)
          for (const rv of henziaRefs.remoteVehicles.values()) {
            const [rx, rz] = toMap(rv.x, rv.z);
            ctx.fillStyle = '#ec68a8';
            ctx.beginPath();
            ctx.arc(rx, rz, 4.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0e0f13';
            ctx.lineWidth = 1.6;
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
      onClick={onOpenWorldMap}
      title="Open Map (M)"
      style={{
        position: 'relative',
        width: `${cssW}px`,
        height: `${cssH}px`,
        borderRadius: '10px',
        overflow: 'hidden',
        border: '1.5px solid rgba(255, 255, 255, 0.16)',
        backgroundColor: '#25272c',
        perspective: '440px',
        pointerEvents: 'auto',
        cursor: 'pointer',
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
 * GTA VI Expanded Full-World Map Overlay (Toggled by M key, occupies ~60% of display over darkened screen)
 * - Pure matte cartographic aesthetic (ZERO neon, ZERO glow, ZERO clutter panels!)
 * - Renders ALL real 3D world buildings (Downtown skyscrapers, Ocean Drive hotels/garages, Starfish Island villas,
 *   Gas Stations, Vinewood Hills mansions), full 20 km road/highway/bridge grid, beach/ocean & elevation contours!
 * - Interactive drag-pan & scroll-zoom across the entire 20 km x 20 km Greater Henzia map!
 * - Symmetric blips: YOU = crisp white GPS navigator arrow with dark outline; FRIENDS = matte pink dot with dark outline!
 */
function GtaViWorldMapOverlay({
  isMobile,
  driving,
  onClose,
}: {
  isMobile: boolean;
  driving: boolean;
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Camera pan/zoom state in refs for butter-smooth 60 FPS interaction with zero React re-renders
  const viewRef = useRef({
    centerX: henziaRefs.focusPos.x - 160,
    centerZ: henziaRefs.focusPos.z,
    scale: isMobile ? 0.14 : 0.19, // px per world meter (scroll zooms 0.032..0.62)
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    // Initialize centered cleanly on player so Downtown, Ocean Drive, Bay Bridge & Starfish Island frame immediately!
    viewRef.current.centerX = henziaRefs.focusPos.x;
    viewRef.current.centerZ = henziaRefs.focusPos.z;
    viewRef.current.scale = isMobile ? 0.125 : 0.175;
    viewRef.current.dragging = false;
  }, [isMobile]);

  useEffect(() => {
    let raf = 0;
    const buildings = getWorldMapBuildings();

    let cachedRouteKey = '';
    let cachedRouteX = Infinity;
    let cachedRouteZ = Infinity;
    let cachedRoute: { points: Array<[number, number]>; distanceM: number } = { points: [], distanceM: 0 };

    const districts: Array<{ label: string; x: number; z: number; minScale: number }> = [
      { label: 'DOWNTOWN HENZIA', x: -195, z: -240, minScale: 0.045 },
      { label: 'OCEAN DRIVE', x: 118, z: 460, minScale: 0.08 },
      { label: 'VICE BEACH', x: 192, z: -480, minScale: 0.06 },
      { label: 'BAY BRIDGE', x: 385, z: -58, minScale: 0.065 },
      { label: 'STARFISH ISLAND', x: 785, z: 18, minScale: 0.045 },
      { label: 'INTERSTATE 95', x: -5200, z: 0, minScale: 0.025 },
      { label: 'VINEWOOD HILLS', x: -2450, z: -1850, minScale: 0.025 },
      { label: 'NORTH BAY HIGHLANDS', x: -1650, z: -3400, minScale: 0.025 },
      { label: 'SOUTH PALM COAST', x: -1650, z: 3400, minScale: 0.025 },
    ];

    const render = () => {
      const cv = canvasRef.current;
      const box = containerRef.current;
      if (cv && box) {
        const rect = box.getBoundingClientRect();
        const W = Math.max(200, Math.round(rect.width));
        const H = Math.max(160, Math.round(rect.height));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const tw = Math.round(W * dpr);
        const th = Math.round(H * dpr);
        if (cv.width !== tw || cv.height !== th) {
          cv.width = tw;
          cv.height = th;
        }

        const ctx = cv.getContext('2d');
        if (ctx) {
          const { centerX, centerZ, scale } = viewRef.current;
          const halfW = W * 0.5;
          const halfH = H * 0.5;
          const toScreen = (wx: number, wz: number): [number, number] => [
            halfW + (wx - centerX) * scale,
            halfH + (wz - centerZ) * scale,
          ];

          ctx.save();
          ctx.scale(dpr, dpr);

          // 1. Matte desaturated urban/coastal land base
          ctx.fillStyle = '#383b42';
          ctx.fillRect(0, 0, W, H);

          // 2. Subtle Vinewood Hills & North/South Highlands topographic terrain zones (matte GTA atlas look!)
          const [westHillEdge] = toScreen(-780, 0);
          if (westHillEdge > 0) {
            ctx.fillStyle = '#32363b';
            ctx.fillRect(0, 0, Math.min(W, westHillEdge), H);
          }
          const [deepHillEdge] = toScreen(-1850, 0);
          if (deepHillEdge > 0) {
            ctx.fillStyle = '#2d3137';
            ctx.fillRect(0, 0, Math.min(W, deepHillEdge), H);
          }
          // Subtle topographic contour rings across western highlands
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
          ctx.lineWidth = 1;
          for (let rx = -1400; rx >= -4800; rx -= 1150) {
            for (let rz = -3200; rz <= 3200; rz += 1600) {
              const [cx, cz] = toScreen(rx, rz);
              const radX = 480 * scale;
              const radZ = 640 * scale;
              if (cx + radX < 0 || cx - radX > W || cz + radZ < 0 || cz - radZ > H) continue;
              ctx.beginPath();
              ctx.ellipse(cx, cz, radX, radZ, 0.25, 0, Math.PI * 2);
              ctx.stroke();
              ctx.beginPath();
              ctx.ellipse(cx, cz, radX * 0.62, radZ * 0.62, 0.25, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // 3. Atlantic Ocean + Coastal Shallow Shelf + Golden-Taupe Vice Beach Sand Strip
          const [waterLineX] = toScreen(210, 0);
          const [sandStartX] = toScreen(140, 0);
          const [shallowEndX] = toScreen(340, 0);

          if (waterLineX < W) {
            ctx.fillStyle = '#1f2b36';
            ctx.fillRect(Math.max(0, waterLineX), 0, W - Math.max(0, waterLineX), H);
            // Subtle shallow coastal turquoise-slate shelf contour
            if (shallowEndX > 0 && waterLineX < W) {
              ctx.fillStyle = '#263643';
              ctx.fillRect(Math.max(0, waterLineX), 0, Math.max(0, shallowEndX - Math.max(0, waterLineX)), H);
            }
          }
          if (sandStartX < W && waterLineX > 0) {
            ctx.fillStyle = '#534e43';
            ctx.fillRect(sandStartX, 0, Math.max(1, waterLineX - sandStartX), H);
          }

          // Ocean Drive beachfront promenade boardwalk strip
          const [bwX0, bwZ0] = toScreen(130.6, -2400);
          const [bwX1, bwZ1] = toScreen(140.8, 2400);
          ctx.fillStyle = '#4e4441';
          ctx.fillRect(bwX0, bwZ0, Math.max(1.2, bwX1 - bwX0), bwZ1 - bwZ0);

          // 4. Starfish Island (shallow reef ring + golden beach rim + lush dark matte interior!)
          const [isX, isZ] = toScreen(785, 0);
          ctx.fillStyle = '#263643';
          ctx.beginPath();
          ctx.ellipse(isX, isZ, 265 * scale, 345 * scale, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#534e43';
          ctx.beginPath();
          ctx.ellipse(isX, isZ, 224 * scale, 294 * scale, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#3b413c';
          ctx.beginPath();
          ctx.ellipse(isX, isZ, 196 * scale, 260 * scale, 0, 0, Math.PI * 2);
          ctx.fill();

          // 5. Downtown Henzia Urban Concrete Plazas & Flagship Gas Station Forecourts
          const [dtX0, dtZ0] = toScreen(-460, -915);
          const [dtX1, dtZ1] = toScreen(132, 915);
          ctx.fillStyle = '#3f424a';
          ctx.fillRect(dtX0, dtZ0, dtX1 - dtX0, dtZ1 - dtZ0);

          // North Ocean Drive & West I-95 Gas Station paved forecourts
          const [gs1X0, gs1Z0] = toScreen(64, -988);
          const [gs1X1, gs1Z1] = toScreen(116, -942);
          ctx.fillStyle = '#4a4e57';
          ctx.fillRect(gs1X0, gs1Z0, gs1X1 - gs1X0, gs1Z1 - gs1Z0);

          const [gs2X0, gs2Z0] = toScreen(-555, 96);
          const [gs2X1, gs2Z1] = toScreen(-488, 144);
          ctx.fillRect(gs2X0, gs2Z0, gs2X1 - gs2X0, gs2Z1 - gs2Z0);

          // 6. ALL REAL 3D BUILDINGS (Skyscrapers, Ocean Drive Hotels, Garages, Island Villas, Gas Stations, Hillside Mansions!)
          const shadowOff = Math.max(1, Math.min(3.5, scale * 10));
          for (let i = 0; i < buildings.length; i++) {
            const b = buildings[i];
            const [bx, bz] = toScreen(b.x, b.z);
            const bw = Math.max(1.8, b.w * scale);
            const bd = Math.max(1.8, b.d * scale);
            if (bx + bw < -10 || bx - bw > W + 10 || bz + bd < -10 || bz - bd > H + 10) continue;

            ctx.save();
            ctx.translate(bx, bz);
            if (b.rotY !== 0) ctx.rotate(-b.rotY);

            // Subtle architectural elevation drop-shadow
            if (scale > 0.07) {
              ctx.fillStyle = 'rgba(12, 13, 17, 0.42)';
              ctx.fillRect(-bw * 0.5 + shadowOff, -bd * 0.5 + shadowOff, bw, bd);
            }

            if (b.kind === 'tower') {
              ctx.fillStyle = '#24272e';
              ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
              if (scale > 0.12) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
                ctx.lineWidth = 0.8;
                ctx.strokeRect(-bw * 0.5, -bd * 0.5, bw, bd);
              }
            } else if (b.kind === 'hotel') {
              ctx.fillStyle = '#2d3038';
              ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
            } else if (b.kind === 'garage') {
              ctx.fillStyle = '#323640';
              ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
            } else if (b.kind === 'gas') {
              ctx.fillStyle = '#4c463d';
              ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
            } else {
              ctx.fillStyle = '#2d3238';
              ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
            }
            ctx.restore();
          }

          // 7. Complete 20 km Road, Avenue, Bridge & Interstate 95 Network (Dark Curbs -> Matte Crisp Asphalt)
          const drawRoadNetwork = (strokeStyle: string, widthMul: number) => {
            ctx.strokeStyle = strokeStyle;
            ctx.lineCap = 'square';
            ctx.lineJoin = 'round';

            // Downtown Grid Avenues & Cross Streets
            ctx.lineWidth = Math.max(1.5, 16.5 * scale * widthMul);
            ctx.beginPath();
            for (const ax of DOWNTOWN_X_AVS) {
              const [x1, z1] = toScreen(ax, -900);
              const [x2, z2] = toScreen(ax, 900);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            for (const sz of DOWNTOWN_Z_STS) {
              const [x1, z1] = toScreen(-440, sz);
              const [x2, z2] = toScreen(120, sz);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            ctx.stroke();

            // Ocean Drive North/South, Connectors, Bay Bridge & Starfish Island Perimeter
            ctx.lineWidth = Math.max(1.8, 19.5 * scale * widthMul);
            ctx.beginPath();
            for (const seg of [...CONNECTOR_SEGMENTS, ...ISLAND_SEGMENTS]) {
              const [x1, z1] = toScreen(seg.ax, seg.az);
              const [x2, z2] = toScreen(seg.bx, seg.bz);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            ctx.stroke();

            // 20 km Interstate 95 Ring Expressway
            ctx.lineWidth = Math.max(2.4, 26 * scale * widthMul);
            ctx.beginPath();
            for (const seg of INTERSTATE_SEGMENTS) {
              const [x1, z1] = toScreen(seg.ax, seg.az);
              const [x2, z2] = toScreen(seg.bx, seg.bz);
              ctx.moveTo(x1, z1);
              ctx.lineTo(x2, z2);
            }
            ctx.stroke();
          };

          drawRoadNetwork('#191b20', 1.24);
          drawRoadNetwork('#6c717c', 1.0);

          // Highlighted Interstate 95 & Bridge brighter expressway fill
          ctx.strokeStyle = '#7e8490';
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(1.8, 22 * scale);
          ctx.beginPath();
          for (const seg of INTERSTATE_SEGMENTS) {
            const [x1, z1] = toScreen(seg.ax, seg.az);
            const [x2, z2] = toScreen(seg.bx, seg.bz);
            ctx.moveTo(x1, z1);
            ctx.lineTo(x2, z2);
          }
          ctx.stroke();

          // Bridge cable-stayed pylons markers
          if (scale > 0.08) {
            ctx.fillStyle = '#9ca3af';
            for (const px of [310, 470]) {
              const [sx, sz] = toScreen(px, 0);
              const ph = Math.max(3, 12 * scale);
              ctx.fillRect(sx - 1.5, sz - ph, 3, ph * 2);
            }
          }

          // 8. Understated GTA VI Matte District Labels
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const d of districts) {
            if (scale < d.minScale) continue;
            const [dx, dz] = toScreen(d.x, d.z);
            if (dx < -120 || dx > W + 120 || dz < -40 || dz > H + 40) continue;
            ctx.font = '600 10.5px Inter, system-ui, -apple-system, sans-serif';
            ctx.fillStyle = 'rgba(12, 13, 16, 0.72)';
            ctx.fillText(d.label, dx + 1, dz + 1);
            ctx.fillStyle = 'rgba(226, 230, 238, 0.56)';
            ctx.fillText(d.label, dx, dz);
          }

          // 9. Active Real Road-Following GPS Route (dusty-rose matte line, zero glow!)
          const fx = henziaRefs.focusPos.x;
          const fz = henziaRefs.focusPos.z;
          const heading = henziaRefs.focusYaw;
          const hz = useHenziaStore.getState();
          const mission = HENZIA_MISSIONS.find((m) => m.id === hz.activeMissionId);
          const cp = mission?.checkpoints[hz.missionCheckpointIdx];
          if (cp) {
            const routeKey = `${mission?.id}_${hz.missionCheckpointIdx}`;
            if (routeKey !== cachedRouteKey || Math.hypot(fx - cachedRouteX, fz - cachedRouteZ) > 2.5) {
              cachedRouteKey = routeKey;
              cachedRouteX = fx;
              cachedRouteZ = fz;
              cachedRoute = computeRoadGpsRoute(fx, fz, cp.x, cp.z);
            }
            const pts = cachedRoute.points;
            if (pts.length >= 2) {
              const strokeRoute = (color: string, width: number) => {
                ctx.strokeStyle = color;
                ctx.lineWidth = width;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.beginPath();
                const [s0x, s0z] = toScreen(pts[0][0], pts[0][1]);
                ctx.moveTo(s0x, s0z);
                for (let i = 1; i < pts.length; i++) {
                  const [px, pz] = toScreen(pts[i][0], pts[i][1]);
                  ctx.lineTo(px, pz);
                }
                ctx.stroke();
              };
              strokeRoute('#131418', 5.2);
              strokeRoute('#cf6d9a', 3.2);
            }

            const [cpx, cpz] = toScreen(cp.x, cp.z);
            ctx.fillStyle = '#d96ca0';
            ctx.beginPath();
            ctx.arc(cpx, cpz, 5.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f1014';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }

          // 10. Parked Personal Ferrari Icon when walking on foot
          if (!driving) {
            const [vx, vz] = toScreen(henziaRefs.carPos.x, henziaRefs.carPos.z);
            ctx.fillStyle = '#d4d4d8';
            ctx.fillRect(vx - 4, vz - 5, 8, 10);
            ctx.strokeStyle = '#0e0f13';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(vx - 4, vz - 5, 8, 10);
          }

          // 10B. 4 World Helicopters — Bright Matte RED Dots with Dark Outlines (live moving when flown!)
          for (let i = 0; i < henziaRefs.helicopters.length; i++) {
            const h = henziaRefs.helicopters[i];
            const [hx, hz] = toScreen(h.x, h.z);
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(hx, hz, 6.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0e0f13';
            ctx.lineWidth = 2.2;
            ctx.stroke();
          }

          // 11. FRIEND / OTHER PLAYER BLIPS — Clean Matte Pink Circle with Crisp Dark Outline (ZERO Glow!)
          //     Automatically symmetric: on their screen THEY are the navigator chevron and YOU are the pink dot!
          for (const rv of henziaRefs.remoteVehicles.values()) {
            const [rx, rz] = toScreen(rv.x, rv.z);
            ctx.fillStyle = '#ec68a8';
            ctx.beginPath();
            ctx.arc(rx, rz, 6.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0e0f13';
            ctx.lineWidth = 2.2;
            ctx.stroke();

            if (rv.name) {
              ctx.font = '600 11px Inter, system-ui, -apple-system, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'top';
              ctx.fillStyle = 'rgba(10, 11, 14, 0.88)';
              ctx.fillText(rv.name, rx + 1, rz + 10);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
              ctx.fillText(rv.name, rx, rz + 9);
            }
          }

          // 12. YOUR PLAYER NAVIGATOR ARROW (Crisp White Chevron with Dark Outline pointing exact live heading!)
          const [ux, uz] = toScreen(fx, fz);
          ctx.save();
          ctx.translate(ux, uz);
          ctx.rotate(-heading);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#0c0d11';
          ctx.lineWidth = 2.1;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(0, -9.5);
          ctx.lineTo(7.2, 7.6);
          ctx.lineTo(0, 3.8);
          ctx.lineTo(-7.2, 7.6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          ctx.restore();
        }
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [driving]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    viewRef.current.dragging = true;
    viewRef.current.lastX = e.clientX;
    viewRef.current.lastY = e.clientY;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!viewRef.current.dragging) return;
    const dx = e.clientX - viewRef.current.lastX;
    const dy = e.clientY - viewRef.current.lastY;
    viewRef.current.lastX = e.clientX;
    viewRef.current.lastY = e.clientY;
    viewRef.current.centerX -= dx / viewRef.current.scale;
    viewRef.current.centerZ -= dy / viewRef.current.scale;
    // Clamp pan nicely within the 20 km Greater Henzia map bounds
    viewRef.current.centerX = Math.max(-6400, Math.min(2200, viewRef.current.centerX));
    viewRef.current.centerZ = Math.max(-5600, Math.min(5600, viewRef.current.centerZ));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    viewRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    viewRef.current.scale = Math.max(0.032, Math.min(0.62, viewRef.current.scale * factor));
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    viewRef.current.centerX = henziaRefs.focusPos.x;
    viewRef.current.centerZ = henziaRefs.focusPos.z;
    viewRef.current.scale = isMobile ? 0.125 : 0.175;
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'auto',
      }}
    >
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        style={{
          position: 'relative',
          width: isMobile ? '90vw' : '64vw',
          height: isMobile ? '62vh' : '64vh',
          maxWidth: '1120px',
          maxHeight: '720px',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '1.5px solid rgba(255, 255, 255, 0.16)',
          backgroundColor: '#25272c',
          boxShadow: '0 24px 80px rgba(0, 0, 0, 0.75)',
          cursor: 'grab',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />

        {/* Clean minimal North compass dot (top-right inside map frame) */}
        <div
          style={{
            position: 'absolute',
            top: '12px',
            right: '12px',
            width: '22px',
            height: '22px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(14, 15, 19, 0.88)',
            border: '1px solid rgba(255, 255, 255, 0.24)',
            color: '#ffffff',
            fontSize: '10px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          N
        </div>

        {/* Ultra-minimal unobtrusive key hint in bottom-right */}
        <div
          style={{
            position: 'absolute',
            bottom: '10px',
            right: '12px',
            fontSize: '10.5px',
            fontWeight: 500,
            color: 'rgba(255, 255, 255, 0.45)',
            letterSpacing: '0.01em',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            pointerEvents: 'none',
          }}
        >
          {isMobile ? 'Drag · Tap outside to close' : 'Drag · Scroll to zoom · M to close'}
        </div>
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
  const worldMapOpen = useHenziaStore((s) => s.worldMapOpen);
  const setWorldMapOpen = useHenziaStore((s) => s.setWorldMapOpen);

  const [boardCollapsed, setBoardCollapsed] = useState(true);
  const [copied, setCopied] = useState(false);
  const [enterPrompt, setEnterPrompt] = useState<string | null>(null);

  // Check proximity to own Ferrari driver side, friend's Ferrari passenger seat, or any of the 4 Helicopters!
  useEffect(() => {
    if (mode !== 'on_foot') {
      setEnterPrompt(null);
      return;
    }
    const id = window.setInterval(() => {
      const fx = henziaRefs.footPos.x;
      const fy = henziaRefs.footPos.y;
      const fz = henziaRefs.footPos.z;
      let bestDist = Infinity;
      let bestLabel: string | null = null;

      // 1. Own Ferrari driver seat (strict proximity <= 4.3m)
      const dOwn = Math.hypot(fx - henziaRefs.carPos.x, fz - henziaRefs.carPos.z);
      if (dOwn < 4.3 && dOwn < bestDist) {
        bestDist = dOwn;
        bestLabel = isMobile ? 'Tap — Enter Ferrari' : 'Press F — Enter Ferrari';
      }

      // 2. Friend's Ferrari passenger seat (<= 4.6m)
      for (const rv of henziaRefs.remoteVehicles.values()) {
        const dFriendCar = Math.hypot(fx - rv.carX, fz - rv.carZ);
        if (dFriendCar < 4.6 && dFriendCar < bestDist) {
          bestDist = dFriendCar;
          bestLabel = isMobile
            ? `Tap — Ride with ${rv.name}`
            : `Press F — Ride Passenger (${rv.name})`;
        }
      }

      // 3. Any of the 4 World Helicopters (3 seats each, <= 6.4m)
      for (let i = 0; i < henziaRefs.helicopters.length; i++) {
        const h = henziaRefs.helicopters[i];
        const dHeli = Math.hypot(fx - h.x, fy - h.y, fz - h.z);
        if (dHeli < 6.4 && dHeli < bestDist) {
          const freePilot = !h.pilotId;
          const freePass = !h.seat1Id || !h.seat2Id;
          if (freePilot || freePass) {
            bestDist = dHeli;
            bestLabel = freePilot
              ? isMobile
                ? 'Tap — Fly Helicopter'
                : 'Press F — Fly Helicopter'
              : isMobile
              ? 'Tap — Board Helicopter'
              : 'Press F — Board Helicopter (Passenger)';
          }
        }
      }

      setEnterPrompt(bestLabel);
    }, 180);
    return () => window.clearInterval(id);
  }, [mode, isMobile]);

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
    henziaRefs.requestVehicleToggle?.();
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
      {/* TOP-LEFT: Exact 1:1 henziMurders Dark Round Burger Pill + Roblox-Style Chat Toggle & Window */}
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
      <RobloxChat isMobile={isMobile} pillSize={pillSize} edgePad={edgePad} />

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
      {!escapeMenuOpen && !worldMapOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: `${edgePad}px`,
            left: `${edgePad}px`,
            zIndex: 10,
          }}
        >
          <GtaViMinimap
            isMobile={isMobile}
            driving={mode !== 'on_foot'}
            onOpenWorldMap={() => {
              if (document.pointerLockElement) document.exitPointerLock?.();
              setWorldMapOpen(true);
            }}
          />
        </div>
      )}

      {/* CENTERED 60% SCREEN: GTA VI Expanded Full-World Map on M Key */}
      {worldMapOpen && !escapeMenuOpen && (
        <GtaViWorldMapOverlay
          isMobile={isMobile}
          driving={mode !== 'on_foot'}
          onClose={() => setWorldMapOpen(false)}
        />
      )}

      {/* Subtle Monochrome Context Prompt when on foot near Ferrari / Friend's Ferrari / Helicopter */}
      {enterPrompt && mode === 'on_foot' && !escapeMenuOpen && (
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
          {enterPrompt}
        </button>
      )}

      {/* Subtle Helicopter Flight Controls Hint while piloting */}
      {mode === 'heli_pilot' && !escapeMenuOpen && !isMobile && (
        <div
          style={{
            position: 'absolute',
            bottom: '18px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            padding: '5px 14px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(18, 18, 20, 0.76)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: 'rgba(255,255,255,0.78)',
            fontSize: '11.5px',
            fontWeight: 500,
            pointerEvents: 'none',
          }}
        >
          Space Climb · Shift Descend · WASD Fly · Q/E Yaw · F Exit
        </div>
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
