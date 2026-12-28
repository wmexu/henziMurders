import { Suspense, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { henziaRefs } from '../../game/henziaRefs';
import { DOWNTOWN_X_AVS, sampleWorldGround } from '../../game/henziaWorld';
import { Operative } from '../../game/types';
import { OperativeAvatar } from '../OperativeAvatar';

/**
 * Living GTA VI Street NPC Pedestrians:
 * - 12 real photorealistic human civilians (`character_human.glb` with real Walk / Idle mocap!)
 * - Strolling cleanly along Ocean Drive beach promenade & Downtown concrete sidewalks
 * - Automatically stream around the player (radius 115m) & dodge approaching cars smoothly!
 */

const PED_COUNT = 12;

const PED_PALETTE = [
  '#f43f5e',
  '#38bdf8',
  '#fb923c',
  '#a78bfa',
  '#34d399',
  '#facc15',
  '#e2e8f0',
  '#ec4899',
  '#60a5fa',
  '#4ade80',
  '#f87171',
  '#cbd5e1',
];

interface SidewalkStrip {
  x: number;
  dir: 1 | -1;
  minZ: number;
  maxZ: number;
}

const SIDEWALKS: SidewalkStrip[] = [
  // Ocean Drive East Beachfront Promenade + West Hotel Sidewalk (right next to spawn!)
  { x: 132.4, dir: -1, minCoord: -2200, maxCoord: 2200 } as unknown as SidewalkStrip,
  { x: 135.2, dir: 1, minZ: -2200, maxZ: 2200 },
  { x: 106.8, dir: -1, minZ: -2200, maxZ: 2200 },
  { x: 104.2, dir: 1, minZ: -2200, maxZ: 2200 },
  ...DOWNTOWN_X_AVS.filter((ax) => ax < 120).flatMap((ax) => [
    { x: ax + 10.6, dir: -1 as const, minZ: -860, maxZ: 860 },
    { x: ax - 10.6, dir: 1 as const, minZ: -860, maxZ: 860 },
  ]),
];
// Fix strip 0 bounds cleanly
SIDEWALKS[0] = { x: 132.4, dir: -1, minZ: -2200, maxZ: 2200 };

interface PedState {
  op: Operative;
  stripIdx: number;
  z: number;
  walkSpeed: number;
  pauseTimer: number;
}

export function HenziaNpcPedestrians() {
  const peds = useMemo<PedState[]>(() => {
    return Array.from({ length: PED_COUNT }, (_, i) => {
      const stripIdx = i < 6 ? i % 4 : (i * 2) % SIDEWALKS.length;
      const strip = SIDEWALKS[stripIdx];
      const z = 148 + (i - 5.5) * 18;
      const gy = sampleWorldGround(strip.x, z).y;
      const yaw = strip.dir === -1 ? Math.PI : 0; // OperativeAvatar faces +Z at yaw=0 -> -Z walk = PI
      const walkSpeed = 1.35 + (i % 4) * 0.28;
      return {
        op: {
          id: `npc_ped_${i}`,
          name: '',
          role: 'innocent',
          isBot: true,
          alive: true,
          position: [strip.x, gy, z],
          yaw,
          speed: walkSpeed,
          weaponEquipped: false,
          crouching: false,
          grounded: true,
          velY: 0,
          accessory: 'none',
          suitAccent: PED_PALETTE[i % PED_PALETTE.length],
        },
        stripIdx,
        z,
        walkSpeed,
        pauseTimer: 0,
      };
    });
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const fx = henziaRefs.focusPos.x;
    const fz = henziaRefs.focusPos.z;
    const cx = henziaRefs.carPos.x;
    const cz = henziaRefs.carPos.z;

    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      const strip = SIDEWALKS[p.stripIdx];
      const op = p.op;

      // Recycle pedestrian onto a sidewalk near the player if > 115m away
      if (Math.hypot(op.position[0] - fx, op.position[2] - fz) > 115) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let s = 0; s < SIDEWALKS.length; s++) {
          const d = Math.abs(SIDEWALKS[s].x - fx);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = s;
          }
        }
        // Spread across nearest few sidewalks
        p.stripIdx = (bestIdx + (i % 4)) % SIDEWALKS.length;
        const ns = SIDEWALKS[p.stripIdx];
        const sideSign = i % 2 === 0 ? 1 : -1;
        p.z = Math.max(ns.minZ + 8, Math.min(ns.maxZ - 8, fz + sideSign * (36 + (i % 5) * 14)));
        op.position[0] = ns.x;
        op.position[2] = p.z;
        op.position[1] = sampleWorldGround(ns.x, p.z).y;
        op.yaw = ns.dir === -1 ? Math.PI : 0;
        continue;
      }

      // Gently sidestep / pause if player's speeding car gets close!
      const distCar = Math.hypot(op.position[0] - cx, op.position[2] - cz);
      if (distCar < 5.5 && Math.abs(henziaRefs.speedMs) > 2.5) {
        const pushX = (op.position[0] - cx) / Math.max(0.5, distCar);
        op.position[0] += pushX * 3.8 * dt;
        op.speed = 3.6;
      } else {
        // Return gently to sidewalk center X
        op.position[0] += (strip.x - op.position[0]) * Math.min(1, dt * 2.5);
        p.z += strip.dir * p.walkSpeed * dt;
        if (p.z < strip.minZ || p.z > strip.maxZ) {
          p.z = Math.max(strip.minZ, Math.min(strip.maxZ, p.z));
          p.stripIdx = (p.stripIdx + 1) % SIDEWALKS.length;
        }
        op.position[2] = p.z;
        op.yaw = strip.dir === -1 ? Math.PI : 0;
        op.speed = p.walkSpeed;
      }
      op.position[1] = sampleWorldGround(op.position[0], op.position[2]).y;
    }
  });

  return (
    <group>
      {peds.map((p) => (
        <Suspense key={p.op.id} fallback={null}>
          <OperativeAvatar operative={p.op} showLabel={false} />
        </Suspense>
      ))}
    </group>
  );
}
