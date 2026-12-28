import { Suspense, useEffect, useMemo, useRef } from 'react';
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
import { useGameStore } from '../../game/store';
import { CAR_MODEL_SPECS, HenziaSupercar, SupercarHandle } from './HenziaSupercar';
import { OperativeAvatar } from '../OperativeAvatar';
import { Operative } from '../../game/types';

/**
 * Dense Living GTA VI NPC Traffic System + Stealable Cars + Real-Time Metallic Crash Sparks!
 * - 16 hyper-realistic clearcoat GLB traffic cars streaming tightly around the player
 * - Stays rock-steady in lane (ZERO left-right twitching!): brakes smoothly to a full stop when you stand in front,
 *   or triggers brief 1.8s player ragdoll if you step directly under a speeding car that couldn't stop in time
 * - EVERY SINGLE NPC car can be stolen & driven with `F` (instant 0ms boarding, full ±450° steering, doors & physics!)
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
  fixedCoord: number;
  dir: 1 | -1;
  laneOffset: number;
  minCoord: number;
  maxCoord: number;
  baseSpeed: number;
}

const TRAFFIC_LANES: LaneRoute[] = [
  { axis: 'z', fixedCoord: 120, dir: -1, laneOffset: 4.1, minCoord: -2200, maxCoord: 2200, baseSpeed: 15.5 },
  { axis: 'z', fixedCoord: 120, dir: 1, laneOffset: -4.1, minCoord: -2200, maxCoord: 2200, baseSpeed: 15.0 },
  { axis: 'z', fixedCoord: 120, dir: -1, laneOffset: 6.8, minCoord: -2200, maxCoord: 2200, baseSpeed: 13.0 },
  { axis: 'z', fixedCoord: 120, dir: 1, laneOffset: -6.8, minCoord: -2200, maxCoord: 2200, baseSpeed: 13.5 },
  ...DOWNTOWN_X_AVS.filter((ax) => ax < 120).flatMap((ax) => [
    { axis: 'z' as const, fixedCoord: ax, dir: -1 as const, laneOffset: 3.6, minCoord: -880, maxCoord: 880, baseSpeed: 13.8 },
    { axis: 'z' as const, fixedCoord: ax, dir: 1 as const, laneOffset: -3.6, minCoord: -880, maxCoord: 880, baseSpeed: 13.4 },
  ]),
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
    const yaw = lane.dir === -1 ? 0 : Math.PI;
    return { x, z, yaw };
  }
  const x = travelPos;
  const z = lane.fixedCoord + lane.laneOffset;
  const yaw = lane.dir === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
  return { x, z, yaw };
}

function pickBestSpawnNearPlayer(fx: number, fz: number, seed: number): { laneIdx: number; travel: number } {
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
      : Math.abs(Math.floor(seed * 13)) % 4;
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
  playerHitCooldown: number;
}

/** Single Hyper-Realistic NPC Traffic Car (also fully drivable when stolen with `F`!) */
function NpcTrafficCar({ index, npcData }: { index: number; npcData: NpcInternal[] }) {
  const groupRef = useRef<THREE.Group>(null);
  const carRef = useRef<SupercarHandle>(null);
  const spec = TRAFFIC_ROSTER[index % TRAFFIC_ROSTER.length];
  const modelSpec = CAR_MODEL_SPECS[spec.modelKey];

  const mode = useHenziaStore((s) => s.mode);
  const activeRideTargetId = useHenziaStore((s) => s.activeRideTargetId);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const playerId = useGameStore((s) => s.playerId);
  const playerName = useGameStore((s) => s.playerName);
  const playerAccent = useGameStore((s) => s.playerAccent);

  const isLocalDrivingThis = mode === 'driving' && activeRideTargetId === `npc:${index}`;

  const driverOpRef = useRef<Operative>({
    id: playerId,
    name: playerName,
    role: 'innocent',
    isBot: false,
    alive: true,
    position: [0, 0, 0],
    yaw: 0,
    speed: 0,
    weaponEquipped: false,
    crouching: false,
    grounded: true,
    velY: 0,
    accessory: 'none',
    suitAccent: playerAccent,
  });
  driverOpRef.current.id = playerId;
  driverOpRef.current.name = playerName;
  driverOpRef.current.suitAccent = playerAccent;

  useFrame(() => {
    const item = npcData[index];
    const g = groupRef.current;
    if (!item || !g) return;
    const live = item.live;

    g.position.set(live.x, live.y, live.z);
    g.rotation.set(0, live.yaw, 0);

    const lightsOn = live.stolenByLocal ? live.lightsOn : henziaRefs.liveAtmo.nightWeight > 0.28;
    carRef.current?.setTelemetry({
      steerAngle: live.stolenByLocal ? live.steerAngle : live.stunTimer > 0 ? Math.sin(live.stunTimer * 12) * 0.22 : 0,
      steeringWheelRad: live.stolenByLocal ? live.steeringWheelRad : 0,
      doorOpen: live.doorOpen,
      doorOpenR: 0,
      wheelSpin: live.wheelSpin,
      braking: live.braking || live.stunTimer > 0.05,
      reversing: live.reversing,
      lightsOn,
      nitroActive: false,
      pitch: live.pitchShock,
      roll: live.stolenByLocal ? live.roll : Math.max(-0.14, Math.min(0.14, live.spinVel * 0.04)),
      suspensionY: 0,
    });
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

      {/* Real Seated Human Driver gripping ±450° steering wheel when player steals THIS NPC car! */}
      {isLocalDrivingThis && cameraMode === 'tps' && (
        <group position={modelSpec.seatDriver} rotation={[0, Math.PI, 0]} scale={0.88}>
          <Suspense fallback={null}>
            <OperativeAvatar
              operative={driverOpRef.current}
              showLabel={false}
              drivingMode
              getSteeringWheelRad={() => npcData[index]?.live.steeringWheelRad ?? 0}
              getDoorOpen={() => npcData[index]?.live.doorOpen ?? 0}
            />
          </Suspense>
        </group>
      )}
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
        reversing: false,
        steerAngle: 0,
        steeringWheelRad: 0,
        doorOpen: 0,
        lightsOn: false,
        roll: 0,
        stolenByLocal: false,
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

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const fx = henziaRefs.focusPos.x;
    const fz = henziaRefs.focusPos.z;
    const drv = henziaRefs.activeDriveCar;
    const carX = drv.active ? drv.x : henziaRefs.carPos.x;
    const carZ = drv.active ? drv.z : henziaRefs.carPos.z;
    const hzState = useHenziaStore.getState();
    const playerOnFoot = hzState.mode === 'on_foot';
    const footX = henziaRefs.footPos.x;
    const footZ = henziaRefs.footPos.z;

    for (let i = 0; i < npcData.length; i++) {
      const item = npcData[i];
      const live = item.live;

      // 0. If this NPC car was stolen by the player, VehicleController drives it (or it stays parked where you left it until you leave > 140m away!)
      if (live.stolenByLocal) {
        const beingDriven = hzState.mode === 'driving' && hzState.activeRideTargetId === `npc:${live.id}`;
        if (beingDriven) continue;
        // Parked stolen NPC car: decay residual motion & only recycle back to traffic once player goes > 145m away!
        if (Math.hypot(live.kx, live.kz) > 0.05) {
          live.x += live.kx * dt;
          live.z += live.kz * dt;
          const damp = Math.exp(-4.5 * dt);
          live.kx *= damp;
          live.kz *= damp;
          live.pitchShock *= Math.exp(-7 * dt);
        }
        if (Math.hypot(live.x - fx, live.z - fz) > 145) {
          live.stolenByLocal = false;
        }
        continue;
      }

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

      // 2. Rock-Steady In-Lane Braking (ZERO left-right oscillating jitter!)
      if (item.playerHitCooldown > 0) item.playerHitCooldown = Math.max(0, item.playerHitCooldown - dt);
      const laneW0 = laneToWorld(lane, item.travel);
      const baseFwdX = -Math.sin(laneW0.yaw);
      const baseFwdZ = -Math.cos(laneW0.yaw);
      const baseRightX = Math.cos(laneW0.yaw);
      const baseRightZ = -Math.sin(laneW0.yaw);
      let desiredSpd = lane.baseSpeed;
      let braking = false;

      const checkObstacleAhead = (ox: number, oz: number, minGap: number) => {
        const dx = ox - live.x;
        const dz = oz - live.z;
        const along = dx * baseFwdX + dz * baseFwdZ;
        if (along > 0.5 && along < minGap) {
          const lat = Math.abs(dx * baseRightX + dz * baseRightZ);
          if (lat < 2.75) {
            const f = Math.max(0, (along - 6.0) / Math.max(1, minGap - 6.0));
            desiredSpd = Math.min(desiredSpd, lane.baseSpeed * f);
            braking = true;
          }
        }
      };

      // Clean straight-line emergency braking if on-foot player stands in the car's lane!
      // (If player steps out too late at speed > 4.2 m/s, knocks player into brief 1.8s ragdoll!)
      if (playerOnFoot) {
        const pdx = footX - live.x;
        const pdz = footZ - live.z;
        const pAlong = pdx * baseFwdX + pdz * baseFwdZ;
        const pLat = Math.abs(pdx * baseRightX + pdz * baseRightZ);
        if (pAlong > 0.8 && pAlong < 28 && pLat < 2.15) {
          const stopFactor = Math.max(0, (pAlong - 4.4) / 20.0);
          desiredSpd = Math.min(desiredSpd, lane.baseSpeed * stopFactor * stopFactor);
          braking = true;
        }
        // Also brake cleanly if player walks right up to the side door to steal the car!
        if (Math.hypot(pdx, pdz) < 4.8 && live.speed < 8.0) {
          desiredSpd = 0;
          braking = true;
        }

        if (item.playerHitCooldown <= 0 && live.speed > 4.2) {
          const dims = CAR_COLLIDER_DIMS[live.modelKey] ?? CAR_COLLIDER_DIMS.ferrari;
          const pHit = resolveOBBvsCircle2D(live.x, live.z, live.yaw, dims.hw, dims.hl, footX, footZ, 0.44);
          if (pHit.hit) {
            item.playerHitCooldown = 2.4;
            const knock = Math.min(13.0, 4.2 + live.speed * 0.56);
            henziaRefs.pendingPlayerRagdoll = {
              vx: pHit.nx * knock * 0.65 + baseFwdX * live.speed * 0.45,
              vz: pHit.nz * knock * 0.65 + baseFwdZ * live.speed * 0.45,
              intensity: Math.min(0.85, live.speed / 22),
            };
            henziaAudio.playCarCrash(Math.min(0.65, 0.25 + live.speed / 28));
            live.speed *= 0.3;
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

      const accelRate = desiredSpd < live.speed ? (braking ? 18 : 14) : 6.5;
      live.speed += (desiredSpd - live.speed) * Math.min(1, dt * accelRate);
      if (desiredSpd < 0.05 && live.speed < 0.22) live.speed = 0;
      live.braking = braking && live.speed < lane.baseSpeed * 0.92;
      live.wheelSpin -= (live.speed / item.wheelRadius) * dt;

      item.travel += lane.dir * live.speed * dt;

      const w = laneToWorld(lane, item.travel);
      const distPlayer = Math.hypot(w.x - fx, w.z - fz);
      if (distPlayer > 195 || item.travel < lane.minCoord || item.travel > lane.maxCoord) {
        const sp = pickBestSpawnNearPlayer(fx, fz, i * 17 + Math.floor(performance.now() * 0.002));
        const newLane = TRAFFIC_LANES[sp.laneIdx];
        const nw = laneToWorld(newLane, sp.travel);
        if (Math.hypot(nw.x - fx, nw.z - fz) > 42) {
          item.laneIdx = sp.laneIdx;
          item.travel = sp.travel;
          live.x = nw.x;
          live.z = nw.z;
          live.yaw = nw.yaw;
          live.speed = newLane.baseSpeed * 0.85;
          const ng = sampleWorldGround(nw.x, nw.z);
          live.y = Math.max(0.2, ng.y + (ng.surface === 'bridge' ? 0.082 : 0.055));
          continue;
        }
      }

      live.x = w.x;
      live.z = w.z;
      live.yaw = w.yaw;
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
