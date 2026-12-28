import { Suspense, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { henziaRefs } from '../../game/henziaRefs';
import { henziaAudio } from '../../game/henziaAudio';
import {
  CAR_COLLIDER_DIMS,
  DOWNTOWN_X_AVS,
  resolveOBBvsCircle2D,
  sampleWorldGround,
} from '../../game/henziaWorld';
import { Operative } from '../../game/types';
import { OperativeAvatar } from '../OperativeAvatar';

/**
 * Living GTA VI Street NPC Pedestrians with Realistic Car Impact Physics:
 * - Low-speed hit (< 9.0 m/s ≈ 32 km/h): realistically pushed/bumped away from the car bumper, stumbles, then walks on!
 * - Medium / High-speed hit (>= 9.0 m/s): launched with momentum and collapses DEAD onto the pavement (`alive = false`,
 *   identical to Murder Mystery lying pose!), then cleanly despawns from rendering after 10 seconds OR immediately
 *   when the player leaves the area (> 52m away)!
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
  { x: 132.4, dir: -1, minZ: -2200, maxZ: 2200 },
  { x: 135.2, dir: 1, minZ: -2200, maxZ: 2200 },
  { x: 106.8, dir: -1, minZ: -2200, maxZ: 2200 },
  { x: 104.2, dir: 1, minZ: -2200, maxZ: 2200 },
  ...DOWNTOWN_X_AVS.filter((ax) => ax < 120).flatMap((ax) => [
    { x: ax + 10.6, dir: -1 as const, minZ: -860, maxZ: 860 },
    { x: ax - 10.6, dir: 1 as const, minZ: -860, maxZ: 860 },
  ]),
];

interface PedState {
  op: Operative;
  stripIdx: number;
  z: number;
  walkSpeed: number;
  vx: number;
  vz: number;
  pushTimer: number;
  dead: boolean;
  deadTimer: number;
  despawned: boolean;
  respawnCooldown: number;
  hitCooldown: number;
}

export function HenziaNpcPedestrians() {
  const peds = useMemo<PedState[]>(() => {
    return Array.from({ length: PED_COUNT }, (_, i) => {
      const stripIdx = i < 6 ? i % 4 : (i * 2) % SIDEWALKS.length;
      const strip = SIDEWALKS[stripIdx];
      const z = 148 + (i - 5.5) * 18;
      const gy = sampleWorldGround(strip.x, z).y;
      const yaw = strip.dir === -1 ? Math.PI : 0;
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
        vx: 0,
        vz: 0,
        pushTimer: 0,
        dead: false,
        deadTimer: 0,
        despawned: false,
        respawnCooldown: 0,
        hitCooldown: 0,
      };
    });
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const fx = henziaRefs.focusPos.x;
    const fz = henziaRefs.focusPos.z;

    const drv = henziaRefs.activeDriveCar;
    const drvDims = CAR_COLLIDER_DIMS[drv.modelKey] ?? CAR_COLLIDER_DIMS.ferrari;

    const respawnPedFarFromPlayer = (p: PedState, idx: number) => {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let s = 0; s < SIDEWALKS.length; s++) {
        const d = Math.abs(SIDEWALKS[s].x - fx);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = s;
        }
      }
      p.stripIdx = (bestIdx + (idx % 4)) % SIDEWALKS.length;
      const ns = SIDEWALKS[p.stripIdx];
      const sideSign = idx % 2 === 0 ? 1 : -1;
      p.z = Math.max(ns.minZ + 8, Math.min(ns.maxZ - 8, fz + sideSign * (44 + (idx % 5) * 14)));
      p.dead = false;
      p.deadTimer = 0;
      p.despawned = false;
      p.pushTimer = 0;
      p.vx = 0;
      p.vz = 0;
      p.op.alive = true;
      p.op.position[0] = ns.x;
      p.op.position[2] = p.z;
      p.op.position[1] = sampleWorldGround(ns.x, p.z).y;
      p.op.yaw = ns.dir === -1 ? Math.PI : 0;
      p.op.speed = p.walkSpeed;
    };

    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      const op = p.op;
      if (p.hitCooldown > 0) p.hitCooldown = Math.max(0, p.hitCooldown - dt);

      // 0. If despawned from rendering after death, wait briefly then recycle cleanly far down the street
      if (p.despawned) {
        p.respawnCooldown -= dt;
        op.position[1] = -120;
        if (p.respawnCooldown <= 0) {
          respawnPedFarFromPlayer(p, i);
        }
        continue;
      }

      // 1. DEAD STATE (struck at medium/high speed): slide by impact momentum -> lie dead like Murder Mystery ->
      //    despawn out of rendering after 10.0 seconds OR immediately if player leaves > 52m away!
      if (p.dead) {
        p.deadTimer += dt;
        if (Math.hypot(p.vx, p.vz) > 0.1) {
          op.position[0] += p.vx * dt;
          op.position[2] += p.vz * dt;
          const slideDamp = Math.exp(-5.4 * dt);
          p.vx *= slideDamp;
          p.vz *= slideDamp;
          op.position[1] = sampleWorldGround(op.position[0], op.position[2]).y;
        }
        op.speed = 0;
        op.alive = false;

        const distToPlayer = Math.hypot(op.position[0] - fx, op.position[2] - fz);
        if (p.deadTimer >= 10.0 || distToPlayer > 52) {
          p.despawned = true;
          p.respawnCooldown = 2.0;
          op.position[1] = -120; // Immediately removed from visible rendering!
        }
        continue;
      }

      // 2. Exact OBB Car-vs-Pedestrian Impact Check (driven car + live NPC cars!)
      if (p.hitCooldown <= 0) {
        // 2A. Local driven car (Ferrari / G63 / Aventador / Porsche 918 / Friend's car)
        if (drv.active && Math.abs(drv.speedMs) > 1.4) {
          const hit = resolveOBBvsCircle2D(
            drv.x,
            drv.z,
            drv.yaw,
            drvDims.hw,
            drvDims.hl,
            op.position[0],
            op.position[2],
            0.42
          );
          if (hit.hit) {
            const impactSpeed = Math.hypot(drv.vx, drv.vz);
            // Push cleanly outside bumper immediately
            op.position[0] += hit.nx * (hit.overlap + 0.18);
            op.position[2] += hit.nz * (hit.overlap + 0.18);
            p.hitCooldown = 0.45;

            if (impactSpeed >= 9.0) {
              // MEDIUM / HIGH SPEED (>= ~32 km/h) -> FATAL HIT: flies forward & collapses dead (Murder Mystery Death pose)!
              p.dead = true;
              p.deadTimer = 0;
              op.alive = false;
              const fling = Math.min(18, impactSpeed * 0.65);
              p.vx = hit.nx * fling * 0.55 + drv.vx * 0.45;
              p.vz = hit.nz * fling * 0.55 + drv.vz * 0.45;
              op.yaw = Math.atan2(-hit.nx, -hit.nz);
              op.speed = 0;
              henziaAudio.playCarCrash(Math.min(0.55, 0.24 + impactSpeed / 55));
              continue;
            } else {
              // LOW SPEED (1.4..9.0 m/s) -> REALISTIC BUMP / PUSH AWAY without killing!
              const pushSpd = Math.min(6.5, 2.6 + impactSpeed * 0.55);
              p.vx = hit.nx * pushSpd;
              p.vz = hit.nz * pushSpd;
              p.pushTimer = 0.55;
              op.yaw = Math.atan2(p.vx, p.vz);
              henziaAudio.playCarCrash(0.2);
            }
          }
        }
      }

      // 3. Low-speed pushed stumble recovery physics
      if (p.pushTimer > 0) {
        p.pushTimer = Math.max(0, p.pushTimer - dt);
        op.position[0] += p.vx * dt;
        op.position[2] += p.vz * dt;
        const damp = Math.exp(-5.2 * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.z = op.position[2];
        op.speed = Math.hypot(p.vx, p.vz);
        op.position[1] = sampleWorldGround(op.position[0], op.position[2]).y;
        continue;
      }

      // 4. Recycle living pedestrian smoothly onto nearby sidewalk if > 115m away
      if (Math.hypot(op.position[0] - fx, op.position[2] - fz) > 115) {
        respawnPedFarFromPlayer(p, i);
        continue;
      }

      const strip = SIDEWALKS[p.stripIdx];
      // Normal sidewalk stroll
      op.position[0] += (strip.x - op.position[0]) * Math.min(1, dt * 1.8);
      p.z += strip.dir * p.walkSpeed * dt;
      if (p.z < strip.minZ || p.z > strip.maxZ) {
        p.z = Math.max(strip.minZ, Math.min(strip.maxZ, p.z));
        p.stripIdx = (p.stripIdx + 1) % SIDEWALKS.length;
      }
      op.position[2] = p.z;
      op.yaw = strip.dir === -1 ? Math.PI : 0;
      op.speed = p.walkSpeed;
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
