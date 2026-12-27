import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useGameStore } from '../game/store';
import { OperativeAvatar } from './OperativeAvatar';

useGLTF.preload('/models/gold_coin.glb', '/draco/');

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

function DroppedSheriffGun({ position }: { position: [number, number, number] }) {
  const { scene } = useGLTF('/models/weapon_gun.glb', '/draco/');
  const clone = useMemo(() => scene.clone(true), [scene]);
  const ref = useRef<THREE.Group>(null);

  useFrame((state, dt) => {
    if (!ref.current) return;
    ref.current.rotation.y += dt * 1.6;
    ref.current.position.y = position[1] + 0.25 + Math.sin(state.clock.elapsedTime * 3.5) * 0.07;
  });

  return (
    <group ref={ref} position={position}>
      <primitive object={clone} scale={1.7} />
      <pointLight intensity={8} distance={4.5} color="#38bdf8" />
    </group>
  );
}

function FlyingKnife({ position, velocity }: { position: [number, number, number]; velocity: [number, number, number] }) {
  const { scene } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const clone = useMemo(() => scene.clone(true), [scene]);
  const ref = useRef<THREE.Group>(null);
  const yaw = Math.atan2(velocity[0], velocity[2]);

  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.x += dt * 18;
  });

  return (
    <group ref={ref} position={position} rotation={[0, yaw, 0]}>
      <primitive object={clone} scale={1.4} />
      <pointLight intensity={4} distance={2.5} color="#ef4444" />
    </group>
  );
}

function TracerLine({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const geom = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const len = start.distanceTo(end);
    const g = new THREE.CylinderGeometry(0.012, 0.012, len, 6);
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
  const operatives = useGameStore((s) => s.operatives);
  const coins = useGameStore((s) => s.coins);
  const droppedGun = useGameStore((s) => s.droppedGun);
  const thrownKnives = useGameStore((s) => s.thrownKnives);
  const tracers = useGameStore((s) => s.tracers);
  const tickRound = useGameStore((s) => s.tickRound);
  const updateBots = useGameStore((s) => s.updateBots);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    tickRound(dt);
    updateBots(dt);
  });

  return (
    <>
      {/* AI Bots & Live Online Operatives */}
      {operatives.map((op) => (
        <OperativeAvatar key={op.id} operative={op} />
      ))}

      {/* Collectible Spinning Gold Coins */}
      {coins.map((c) => !c.collected && <GoldCoinMesh key={c.id} position={c.position} />)}

      {/* Dropped Sheriff Pistol Beacon */}
      {droppedGun.active && <DroppedSheriffGun position={droppedGun.position} />}

      {/* Flying Thrown Knives */}
      {thrownKnives.map((k) => (
        <FlyingKnife key={k.id} position={k.position} velocity={k.velocity} />
      ))}

      {/* Bullet Tracers */}
      {tracers.map((t) => (
        <TracerLine key={t.id} from={t.from} to={t.to} />
      ))}
    </>
  );
}
