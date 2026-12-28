import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { henziaRefs, NpcCarLive } from '../../game/henziaRefs';
import { henziaAudio } from '../../game/henziaAudio';
import {
  CAR_COLLIDER_DIMS,
  CarModelKey,
  DOWNTOWN_X_AVS,
  DOWNTOWN_Z_STS,
  resolveOBBvsCircle2D,
  sampleWorldGround,
} from '../../game/henziaWorld';
import { useHenziaStore } from '../../game/henziaStore';
import { HenziaSupercar, SupercarHandle } from './HenziaSupercar';

/**
 * Dense Living GTA VI NPC Traffic System + Real-Time Metallic Crash Spark Particles!
 * - Always streams 16 hyper-realistic clearcoat GLB traffic cars tightly around the player (radius 165m!)
 *   so Ocean Drive, Downtown avenues, Bay Bridge & cross-streets ALWAYS feel busy and alive!
 * - Mixes all 4 hyper-realistic models (Mercedes G63, Lamborghini Aventador, Porsche 918, Ferrari 458)
 *   in diverse authentic Miami clearcoat paints with spinning wheels, headlights at dusk/night, and brake lights!
 * - Exposes live positions & knockback velocities on `henziaRefs.npcCars` for genuine car-to-NPC crash physics!
 */

const NPC_COUNT = 16;

const TRAFFIC_ROSTER: Array<{ modelKey: CarModelKey; paintHex: string }> = [
  { modelKey: 'g63', paintHex: '#181b22' },
  { modelKey: 'porsche918', paintHex: '#dde2e8' },
  { modelKey: 'aventador', paintHex: '#0284c7' },
  { modelKey: 'g63', paintHex: '#e5e7eb' },
  { modelKey: 'ferrari', paintHex: '#eab308' },
  { modelKey: 'porsche918', paintHex: '#1e293b' },
  { modelKey: 'g63', paintHex: '#065f46' },
  { modelKey: 'aventador', paintHex: '#dc2626' },
  { modelKey: 'porsche918', paintHex: '#334155' },
  { modelKey: 'g63', paintHex: '#3f3f46' },
  { modelKey: 'aventador', paintHex: '#f97316' },
  { modelKey: 'ferrari', paintHex: '#f8fafc' },
  { modelKey: 'g63', paintHex: '#1d4ed8' },
  { modelKey: 'porsche918', paintHex: '#b91c1c' },
  { modelKey: 'aventador', paintHex: '#15803d' },
  { modelKey: 'g63', paintHex: '#111318' },
];

interface LaneRoute {
  axis: 'z' | 'x';
  fixedCoord: number; // X for north/south avenues, Z for east/west streets
  dir: 1 | -1;        // +1 or -1 along travel axis
  laneOffset: number; // right-hand lane shift
  minCoord: number;
  maxCoord: number;
  baseSpeed: number;
}

const TRAFFIC_LANES: LaneRoute[] = [
  // Ocean Drive (2 busy northbound + 2 busy southbound lanes right beside player!)
  { axis: 'z', fixedCoord: 120, dir: -1, laneOffset: 4.1, minCoord: -2200, maxCoord: 2200, baseSpeed: 15.5 },
  { axis: 'z', fixedCoord: 120, dir: 1, laneOffset: -4.1, minCoord: -2200, maxCoord: 2200, baseSpeed: 15.0 },
  { axis: 'z', fixedCoord: 120, dir: -1, laneOffset: 6.8, minCoord: -2200, maxCoord: 2200, baseSpeed: 13.0 },
  { axis: 'z', fixedCoord: 120, dir: 1, laneOffset: -6.8, minCoord: -2200, maxCoord: 2200, baseSpeed: 13.5 },
  // Downtown Avenues (both directions)
  ...DOWNTOWN_X_AVS.filter((ax) => ax < 120).flatMap((ax) => [
    { axis: 'z' as const, fixedCoord: ax, dir: -1 as const, laneOffset: 3.6, minCoord: -880, maxCoord: 880, baseSpeed: 13.8 },
    { axis: 'z' as const, fixedCoord: ax, dir: 1 as const, laneOffset: -3.6, minCoord: -880, maxCoord: 880, baseSpeed: 13.4 },
  ]),
  // Downtown Cross Streets + Henzia Bay Bridge (z = 0 extends across bridge to x = 605!)
  { axis: 'x', fixedCoord: 0, dir: 1, laneOffset: 3.8, minCoord: -520, maxCoord: 605, baseSpeed: 18.0 },
  { axis: 'x', fixedCoord: 0, dir: -1, laneOffset: -3.8, minCoord: -520, maxCoord: 605, baseSpeed: 18.0 },
  ...DOWNTOWN_Z_STS.filter((sz) => sz !== 0 && Math.abs(sz) <= 720).flatMap((sz) => [
    { axis: 'x' as const, fixedCoord: sz, dir: 1 as const, laneOffset: 3.4, minCoord: -430, maxCoord: 112, baseSpeed: 12.8 },
    { axis: 'x' as const, fixedCoord: sz, dir: -1 as const, laneOffset: -3.4, minCoord: -430, maxCoord: 112, baseSpeed: 12.8 },
  ]),
];

function laneToWorld(lane: LaneRoute, travelPos: number): { x: number; z: number; yaw: number } {
  if (lane.axis === 'z') {
    const x = lane.fixedCoord + lane.laneOffset;
    const z = travelPos;
    // Vehicle forward is -Z at yaw = 0 -> dir = -1 => yaw = 0; dir = +1 => yaw = PI
    const yaw = lane.dir === -1 ? 0 : Math.PI;
    return { x, z, yaw };
  }
  const x = travelPos;
  const z = lane.fixedCoord + lane.laneOffset;
  // Forward -Z rotated by yaw = (-sin(yaw), -cos(yaw)):
  // dir = +1 (+X) => yaw = -PI/2; dir = -1 (-X) => yaw = +PI/2
  const yaw = lane.dir === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
  return { x, z, yaw };
}

function pickBestSpawnNearPlayer(fx: number, fz: number, seed: number): { laneIdx: number; travel: number } {
  // Rank lanes close to player (prefer lanes within 140m so streets right next to player stay packed!)
  const candidates: number[] = [];
  for (let i = 0; i < TRAFFIC_LANES.length; i++) {
    const l = TRAFFIC_LANES[i];
    const perpDist = l.axis === 'z' ? Math.abs(fx - l.fixedCoord) : Math.abs(fz - l.fixedCoord);
    const along = l.axis === 'z' ? fz : fx;
    if (perpDist < 155 && along >= l.minCoord - 140 && along <= l.maxCoord + 140) {
      candidates.push(i);
    }
  }
  const laneIdx =
    candidates.length > 0
      ? candidates[Math.abs(Math.floor(seed * 997)) % candidates.length]
      : Math.abs(Math.floor(seed * 13)) % 4; // Fallback Ocean Drive
  const lane = TRAFFIC_LANES[laneIdx];
  const playerAlong = lane.axis === 'z' ? fz : fx;
  const offset = (seed % 2 === 0 ? 1 : -1) * (48 + ((seed * 37) % 105));
  const travel = Math.max(lane.minCoord + 10, Math.min(lane.maxCoord - 10, playerAlong + offset));
  return { laneIdx, travel };
}

interface NpcInternal {
  live: NpcCarLive;
  laneIdx: number;
  travel: number;
  wheelRadius: number;
  avoidOffset: number;
  avoidSteer: number;
  playerHitCooldown: number;
}

/** Single Hyper-Realistic NPC Traffic Car */
function NpcTrafficCar({ index, npcData }: { index: number; npcData: NpcInternal[] }) {
  const groupRef = useRef<THREE.Group>(null);
  const carRef = useRef<SupercarHandle>(null);
  const spec = TRAFFIC_ROSTER[index % TRAFFIC_ROSTER.length];

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const item = npcData[index];
    const g = groupRef.current;
    if (!item || !g) return;
    const live = item.live;

    g.position.set(live.x, live.y, live.z);
    g.rotation.set(0, live.yaw, 0);

    const lightsOn = henziaRefs.liveAtmo.nightWeight > 0.28;
    carRef.current?.setTelemetry({
      steerAngle: live.stunTimer > 0 ? Math.sin(live.stunTimer * 12) * 0.25 : item.avoidSteer,
      steeringWheelRad: 0,
      doorOpen: 0,
      doorOpenR: 0,
      wheelSpin: live.wheelSpin,
      braking: live.braking || live.stunTimer > 0.05,
      reversing: false,
      lightsOn,
      nitroActive: false,
      pitch: live.pitchShock,
      roll: Math.max(-0.14, Math.min(0.14, live.spinVel * 0.04)),
      suspensionY: 0,
    });
    void dt;
  });

  return (
    <group ref={groupRef}>
      <HenziaSupercar
        ref={carRef}
        modelKey={spec.modelKey}
        paintHex={spec.paintHex}
        metalness={0.82}
        roughness={0.16}
        isHero={false}
        castShadows={false}
      />
    </group>
  );
}

/** GPU Instanced Metallic Crash Sparks bursting dynamically on Car-to-NPC & Car-to-Friend impacts! */
function CrashSparksFX() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const MAX_SPARKS = 96;

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const now = performance.now() * 0.001;
    // Prune expired spark bursts
    while (henziaRefs.crashSparks.length > 0 && now - henziaRefs.crashSparks[0].startTime > 0.65) {
      henziaRefs.crashSparks.shift();
    }

    let idx = 0;
    for (let e = 0; e < henziaRefs.crashSparks.length && idx < MAX_SPARKS; e++) {
      const ev = henziaRefs.crashSparks[e];
      const age = now - ev.startTime;
      const frac = age / 0.65;
      if (frac >= 1) continue;
      const countPerBurst = Math.min(18, Math.round(10 + ev.intensity * 8));
      for (let p = 0; p < countPerBurst && idx < MAX_SPARKS; p++) {
        const s1 = Math.sin(ev.id * 91.7 + p * 17.3) * 43758.5453;
        const r1 = s1 - Math.floor(s1);
        const s2 = Math.sin(ev.id * 41.3 + p * 53.1) * 43758.5453;
        const r2 = s2 - Math.floor(s2);
        const ang = r1 * Math.PI * 2;
        const spd = (3.5 + r2 * 8.5) * (0.65 + ev.intensity * 0.6);
        const vy0 = 2.8 + r1 * 5.2;
        const px = ev.x + Math.cos(ang) * spd * age;
        const py = Math.max(0.05, ev.y + vy0 * age - 9.2 * age * age);
        const pz = ev.z + Math.sin(ang) * spd * age;
        const sc = (1 - frac) * (0.65 + r2 * 0.7);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(ang, r2 * 6.28, age * 14);
        dummy.scale.set(0.05 * sc, 0.05 * sc, 0.24 * sc);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    mesh.count = idx;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_SPARKS]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffcf5c" toneMapped={false} />
    </instancedMesh>
  );
}

export function HenziaNpcTraffic() {
  const npcData = useMemo<NpcInternal[]>(() => {
    const arr: NpcInternal[] = [];
    for (let i = 0; i < NPC_COUNT; i++) {
      const roster = TRAFFIC_ROSTER[i % TRAFFIC_ROSTER.length];
      // Initial placement right along Ocean Drive & nearby Downtown avenues so traffic is visible INSTANTLY at spawn!
      const laneIdx = i < 6 ? i % 4 : (i * 3) % Math.min(12, TRAFFIC_LANES.length);
      const lane = TRAFFIC_LANES[laneIdx];
      const travel = i < 6 ? 148 + (i - 2.5) * 42 : -180 + (i - 6) * 58;
      const w = laneToWorld(lane, travel);
      const g = sampleWorldGround(w.x, w.z);
      const live: NpcCarLive = {
        id: i,
        modelKey: roster.modelKey,
        paintHex: roster.paintHex,
        x: w.x,
        y: g.y + 0.055,
        z: w.z,
        yaw: w.yaw,
        speed: lane.baseSpeed,
        targetSpeed: lane.baseSpeed,
        wheelSpin: 0,
        braking: false,
        kx: 0,
        kz: 0,
        spinVel: 0,
        stunTimer: 0,
        pitchShock: 0,
      };
      arr.push({
        live,
        laneIdx,
        travel,
        wheelRadius: roster.modelKey === 'g63' ? 0.395 : 0.355,
        avoidOffset: 0,
        avoidSteer: 0,
        playerHitCooldown: 0,
      });
    }
    return arr;
  }, []);

  useEffect(() => {
    henziaRefs.npcCars = npcData.map((d) => d.live);
    return () => {
      henziaRefs.npcCars = [];
    };
  }, [npcData]);

  // Master 60 FPS Traffic Simulation & Recycling Loop around player
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const fx = henziaRefs.focusPos.x;
    const fz = henziaRefs.focusPos.z;
    const drv = henziaRefs.activeDriveCar;
    const carX = drv.active ? drv.x : henziaRefs.carPos.x;
    const carZ = drv.active ? drv.z : henziaRefs.carPos.z;
    const playerOnFoot = useHenziaStore.getState().mode === 'on_foot';
    const footX = henziaRefs.footPos.x;
    const footZ = henziaRefs.footPos.z;

    for (let i = 0; i < npcData.length; i++) {
      const item = npcData[i];
      const live = item.live;

      // 1. If knocked by a player/friend crash impulse, physically skid, spin & settle!
      if (live.stunTimer > 0 || Math.hypot(live.kx, live.kz) > 0.25) {
        live.stunTimer = Math.max(0, live.stunTimer - dt);
        live.x += live.kx * dt;
        live.z += live.kz * dt;
        live.yaw += live.spinVel * dt;
        const damp = Math.exp(-3.4 * dt);
        live.kx *= damp;
        live.kz *= damp;
        live.spinVel *= Math.exp(-4.2 * dt);
        live.pitchShock *= Math.exp(-6.5 * dt);
        live.speed = Math.hypot(live.kx, live.kz);
        live.braking = true;
        const g = sampleWorldGround(live.x, live.z);
        live.y = Math.max(0.2, g.y + (g.surface === 'bridge' ? 0.082 : 0.055));
        // Once settled far from player or after stun finishes, smoothly recycle back into traffic
        if (live.stunTimer <= 0 && Math.hypot(live.kx, live.kz) <= 0.3) {
          const distP = Math.hypot(live.x - fx, live.z - fz);
          if (distP > 95) {
            const sp = pickBestSpawnNearPlayer(fx, fz, i + performance.now() * 0.01);
            item.laneIdx = sp.laneIdx;
            item.travel = sp.travel;
            const w = laneToWorld(TRAFFIC_LANES[sp.laneIdx], sp.travel);
            live.x = w.x;
            live.z = w.z;
            live.yaw = w.yaw;
          }
        }
        continue;
      }

      live.pitchShock *= Math.exp(-7 * dt);
      const lane = TRAFFIC_LANES[item.laneIdx];

      // 2. Smart Braking + Lateral Swerving around on-foot Player, player cars, parked cars & traffic ahead!
      if (item.playerHitCooldown > 0) item.playerHitCooldown = Math.max(0, item.playerHitCooldown - dt);
      const laneW0 = laneToWorld(lane, item.travel);
      const baseFwdX = -Math.sin(laneW0.yaw);
      const baseFwdZ = -Math.cos(laneW0.yaw);
      const baseRightX = Math.cos(laneW0.yaw);
      const baseRightZ = -Math.sin(laneW0.yaw);
      let desiredSpd = lane.baseSpeed;
      let braking = false;
      let targetAvoid = 0;

      const checkObstacleAhead = (ox: number, oz: number, minGap: number) => {
        const dx = ox - live.x;
        const dz = oz - live.z;
        const along = dx * baseFwdX + dz * baseFwdZ;
        if (along > 0.5 && along < minGap) {
          const lat = Math.abs(dx * baseRightX + dz * baseRightZ);
          if (lat < 2.8) {
            const f = Math.max(0, (along - 6.2) / Math.max(1, minGap - 6.2));
            desiredSpd = Math.min(desiredSpd, lane.baseSpeed * f);
            braking = true;
          }
        }
      };

      // Smart On-Foot Player Detection:
      //  - If player walks directly in front of the NPC car's lane corridor (up to 30m ahead), NPC BRAKES HARD & swerves slightly!
      //  - If player jumps out too close and NPC can't stop in time (speed > 3.8 m/s & OBB hit), knocks player into a 1.8s ragdoll!
      if (playerOnFoot) {
        const pdx = footX - live.x;
        const pdz = footZ - live.z;
        const pAlong = pdx * baseFwdX + pdz * baseFwdZ;
        const pLat = pdx * baseRightX + pdz * baseRightZ;
        if (pAlong > 1.2 && pAlong < 30 && Math.abs(pLat) < 2.35) {
          // Emergency brake + gentle swerve away from player's side!
          const stopFactor = Math.max(0, (pAlong - 4.8) / 22.0);
          desiredSpd = Math.min(desiredSpd, lane.baseSpeed * stopFactor * stopFactor);
          braking = true;
          if (pAlong < 24 && Math.abs(pLat) < 1.9) {
            targetAvoid = pLat >= 0 ? -2.3 : 2.3;
          }
        }

        // Exact OBB-vs-Player check: if NPC couldn't stop in time, knock player down into brief ragdoll!
        if (item.playerHitCooldown <= 0 && live.speed > 3.8) {
          const dims = CAR_COLLIDER_DIMS[live.modelKey] ?? CAR_COLLIDER_DIMS.ferrari;
          const pHit = resolveOBBvsCircle2D(live.x, live.z, live.yaw, dims.hw, dims.hl, footX, footZ, 0.45);
          if (pHit.hit) {
            item.playerHitCooldown = 2.2;
            const knock = Math.min(13.5, 4.2 + live.speed * 0.58);
            henziaRefs.pendingPlayerRagdoll = {
              vx: pHit.nx * knock * 0.65 + baseFwdX * live.speed * 0.45,
              vz: pHit.nz * knock * 0.65 + baseFwdZ * live.speed * 0.45,
              intensity: Math.min(0.85, live.speed / 22),
            };
            henziaAudio.playCarCrash(Math.min(0.65, 0.25 + live.speed / 28));
            live.speed *= 0.35;
            live.braking = true;
            live.pitchShock = -0.09;
          }
        }
      }

      checkObstacleAhead(carX, carZ, 22);
      for (let p = 0; p < henziaRefs.parkedCars.length; p++) {
        checkObstacleAhead(henziaRefs.parkedCars[p].x, henziaRefs.parkedCars[p].z, 19);
      }
      for (let j = 0; j < npcData.length; j++) {
        if (j === i) continue;
        checkObstacleAhead(npcData[j].live.x, npcData[j].live.z, 18);
      }

      const prevAvoid = item.avoidOffset;
      item.avoidOffset += (targetAvoid - item.avoidOffset) * Math.min(1, dt * (targetAvoid !== 0 ? 3.8 : 2.0));
      const avoidVel = (item.avoidOffset - prevAvoid) / Math.max(dt, 0.001);
      item.avoidSteer = Math.max(-0.32, Math.min(0.32, -avoidVel * 0.09));

      const accelRate = desiredSpd < live.speed ? (braking ? 18 : 14) : 6.5;
      live.speed += (desiredSpd - live.speed) * Math.min(1, dt * accelRate);
      live.braking = braking && live.speed < lane.baseSpeed * 0.92;
      live.wheelSpin -= (live.speed / item.wheelRadius) * dt;

      item.travel += lane.dir * live.speed * dt;

      // 3. Recycle cleanly onto nearby busy road if car travels > 195m away from player or reaches lane end!
      const wBase = laneToWorld(lane, item.travel);
      const wx = wBase.x + baseRightX * item.avoidOffset;
      const wz = wBase.z + baseRightZ * item.avoidOffset;
      const wYaw = wBase.yaw + Math.max(-0.22, Math.min(0.22, -avoidVel * 0.045));
      const distPlayer = Math.hypot(wx - fx, wz - fz);
      if (distPlayer > 195 || item.travel < lane.minCoord || item.travel > lane.maxCoord) {
        const sp = pickBestSpawnNearPlayer(fx, fz, i * 17 + Math.floor(performance.now() * 0.002));
        const newLane = TRAFFIC_LANES[sp.laneIdx];
        const nw = laneToWorld(newLane, sp.travel);
        // Never pop right on top of player!
        if (Math.hypot(nw.x - fx, nw.z - fz) > 42) {
          item.laneIdx = sp.laneIdx;
          item.travel = sp.travel;
          item.avoidOffset = 0;
          item.avoidSteer = 0;
          live.x = nw.x;
          live.z = nw.z;
          live.yaw = nw.yaw;
          live.speed = newLane.baseSpeed * 0.85;
          const ng = sampleWorldGround(nw.x, nw.z);
          live.y = Math.max(0.2, ng.y + (ng.surface === 'bridge' ? 0.082 : 0.055));
          continue;
        }
      }

      live.x = wx;
      live.z = wz;
      live.yaw = wYaw;
      const g = sampleWorldGround(live.x, live.z);
      live.y = Math.max(0.2, g.y + (g.surface === 'bridge' ? 0.082 : 0.055));
    }
  });

  return (
    <group>
      {npcData.map((d) => (
        <NpcTrafficCar key={d.live.id} index={d.live.id} npcData={npcData} />
      ))}
      <CrashSparksFX />
    </group>
  );
}
