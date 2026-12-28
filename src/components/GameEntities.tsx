import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useGameStore } from '../game/store';
import {
  broadcastBlackoutStart,
  broadcastDiscoStart,
  broadcastElimination,
  broadcastGunPickup,
  broadcastRoundOver,
  broadcastRoundStart,
  broadcastShot,
} from '../game/supabaseMultiplayer';
import { OperativeAvatar } from './OperativeAvatar';
import { FireEmergencySystem } from './FireEmergencySystem';
import { worldRefs } from '../game/worldRefs';

const _botRay = new THREE.Raycaster();
const _botOrigin = new THREE.Vector3();
const _botDir = new THREE.Vector3();

function hasBotLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
  const occluders = worldRefs.occlusionMeshes;
  if (occluders.length === 0) return true;
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.25) return true;
  _botOrigin.set(ax, 1.25, az);
  _botDir.set(dx / dist, 0, dz / dist);
  _botRay.set(_botOrigin, _botDir);
  _botRay.near = 0.15;
  _botRay.far = Math.max(0.2, dist - 0.25);
  return _botRay.intersectObjects(occluders, false).length === 0;
}

function isBotStepBlocked(ax: number, az: number, dirX: number, dirZ: number, checkDist = 0.55): boolean {
  const occluders = worldRefs.occlusionMeshes;
  if (occluders.length === 0) return false;
  _botOrigin.set(ax, 0.72, az);
  _botDir.set(dirX, 0, dirZ);
  _botRay.set(_botOrigin, _botDir);
  _botRay.near = 0.05;
  _botRay.far = checkDist;
  return _botRay.intersectObjects(occluders, false).length > 0;
}

// NOTE: No top-level useGLTF.preload() — loads cleanly after joining server!

function GoldCoinMesh({ position }: { position: [number, number, number] }) {
  const { scene } = useGLTF('/models/gold_coin.glb', '/draco/');
  const clone = useMemo(() => scene.clone(true), [scene]);
  const ref = useRef<THREE.Group>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);

  useFrame((state, dt) => {
    if (!ref.current) return;
    ref.current.rotation.y += dt * 2.2;
    ref.current.position.y = position[1] + Math.sin(state.clock.elapsedTime * 2.8 + phase) * 0.08;
  });

  return (
    <group ref={ref} position={position}>
      <primitive object={clone} scale={0.95} />
    </group>
  );
}

/**
 * Permanently mounted Dropped Sheriff Pistol + pooled PointLight (intensity=0 when hidden!).
 * Eliminates the 2-second GLSL shader recompile freeze when Murderer kills Sheriff!
 */
function PooledDroppedSheriffGun() {
  const { scene } = useGLTF('/models/weapon_gun.glb', '/draco/');
  const clone = useMemo(() => scene.clone(true), [scene]);
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state, dt) => {
    const dg = useGameStore.getState().droppedGun;
    if (groupRef.current) {
      groupRef.current.visible = dg.active;
      if (dg.active) {
        groupRef.current.position.set(
          dg.position[0],
          dg.position[1] + 0.25 + Math.sin(state.clock.elapsedTime * 3.5) * 0.07,
          dg.position[2]
        );
        groupRef.current.rotation.y += dt * 1.6;
      }
    }
    if (lightRef.current) {
      lightRef.current.intensity = dg.active ? 7 : 0;
      if (dg.active) {
        lightRef.current.position.set(dg.position[0], dg.position[1] + 0.45, dg.position[2]);
      }
    }
  });

  return (
    <>
      <group ref={groupRef} visible={false}>
        <primitive object={clone} scale={1.45} />
      </group>
      <pointLight ref={lightRef} position={[0, -10, 0]} intensity={0} distance={4.5} color="#ffffff" />
    </>
  );
}

function FlyingKnife({
  position,
  velocity,
}: {
  position: [number, number, number];
  velocity: [number, number, number];
}) {
  const { scene } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const clone = useMemo(() => scene.clone(true), [scene]);
  const ref = useRef<THREE.Group>(null);
  const yaw = Math.atan2(velocity[0], velocity[2]);

  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.x += dt * 16;
  });

  return (
    <group ref={ref} position={position} rotation={[0, yaw, 0]}>
      <primitive object={clone} scale={1.3} />
    </group>
  );
}

function TracerLine({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const geom = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const len = start.distanceTo(end);
    const g = new THREE.CylinderGeometry(0.011, 0.011, len, 6);
    g.rotateX(Math.PI / 2);
    return { g, mid: start.clone().add(end).multiplyScalar(0.5), end };
  }, [from, to]);

  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (ref.current) ref.current.lookAt(geom.end);
  });

  return (
    <mesh ref={ref} position={geom.mid} geometry={geom.g}>
      <meshBasicMaterial color="#fde047" toneMapped={false} />
    </mesh>
  );
}

export function GameEntities() {
  // Pre-load gameplay GLBs inside Server <Suspense> (ONLY after joining a server, zero mid-round stutter!)
  useGLTF('/models/gold_coin.glb', '/draco/');
  useGLTF('/models/character_agent.glb?v=4', '/draco/');
  useGLTF('/models/weapon_knife.glb', '/draco/');
  useGLTF('/models/weapon_gun.glb', '/draco/');
  useGLTF('/models/fire_extinguisher.glb', '/draco/');

  const operatives = useGameStore((s) => s.operatives);
  const coins = useGameStore((s) => s.coins);
  const phase = useGameStore((s) => s.phase);
  const thrownKnives = useGameStore((s) => s.thrownKnives);
  const tracers = useGameStore((s) => s.tracers);
  const tickGameLoop = useGameStore((s) => s.tickGameLoop);
  const updateBots = useGameStore((s) => s.updateBots);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    tickGameLoop(dt, {
      onHostStartBlackout: broadcastBlackoutStart,
      onHostStartRound: broadcastRoundStart,
      onHostStartDisco: broadcastDiscoStart,
      onRoundOver: broadcastRoundOver,
      onThrownKnifeKill: (targetId, killerName) => broadcastElimination(targetId, killerName, 'thrown_knife'),
    });
    updateBots(dt, {
      hasLineOfSight: hasBotLineOfSight,
      isStepBlocked: isBotStepBlocked,
      onBotShot: broadcastShot,
      onBotElimination: (targetId, killerName, method) => broadcastElimination(targetId, killerName, method),
      onBotGunPickup: broadcastGunPickup,
      onRoundOver: broadcastRoundOver,
    });
  });

  return (
    <>
      {operatives.map((op) => (
        <OperativeAvatar key={op.id} operative={op} />
      ))}

      {phase === 'playing' &&
        coins.map((c) => !c.collected && <GoldCoinMesh key={c.id} position={c.position} />)}

      {/* Permanently pooled Dropped Sheriff Gun (0ms kill frame stutter!) */}
      <PooledDroppedSheriffGun />

      {/* 10 Dense Interactive Office Fires + Volumetric CO2 Extinguisher Smoke Stream */}
      <FireEmergencySystem />

      {thrownKnives.map((k) => (
        <FlyingKnife key={k.id} position={k.position} velocity={k.velocity} />
      ))}

      {tracers.map((t) => (
        <TracerLine key={t.id} from={t.from} to={t.to} />
      ))}
    </>
  );
}
