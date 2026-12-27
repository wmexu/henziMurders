import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../game/store';
import { FIRE_SPAWN_POINTS } from '../game/mapData';
import { broadcastFireDamage } from '../game/supabaseMultiplayer';

const FLAME_OFFSETS: [number, number, number, number, number][] = [
  // [dx, dz, radius, height, speed]
  [ 0.00,  0.00, 0.34, 1.42, 7.2],
  [ 0.24,  0.14, 0.28, 1.18, 8.4],
  [-0.26,  0.12, 0.29, 1.24, 6.8],
  [ 0.14, -0.24, 0.26, 1.12, 9.1],
  [-0.18, -0.22, 0.27, 1.16, 7.9],
  [ 0.36, -0.05, 0.22, 0.90, 8.8],
  [-0.35, -0.06, 0.23, 0.92, 7.5],
];

const EMBER_SEEDS = Array.from({ length: 8 }, (_, i) => ({
  angle: (i / 8) * Math.PI * 2,
  radius: 0.16 + (i % 3) * 0.14,
  speed: 0.75 + (i % 4) * 0.22,
  phase: i * 0.77,
}));

const SMOKE_SEEDS = Array.from({ length: 5 }, (_, i) => ({
  angle: (i / 5) * Math.PI * 2,
  radius: 0.14 + (i % 2) * 0.14,
  speed: 0.42 + (i % 3) * 0.12,
  phase: i * 1.25,
}));

/**
 * Single dense volumetric 3D office fire cluster (permanently mounted & pooled -> 0ms shader stutter!).
 * Smoothly shrinks, dims, and sputters out over 5 full seconds as extinguisher spray drains health (5 -> 0).
 */
function PooledFireCluster({ index, position }: { index: number; position: [number, number, number] }) {
  const rootRef = useRef<THREE.Group>(null);
  const outerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const innerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const emberRefs = useRef<(THREE.Mesh | null)[]>([]);
  const smokeRefs = useRef<(THREE.Mesh | null)[]>([]);
  const baseGlowRef = useRef<THREE.Mesh>(null);
  const igniteGrow = useRef(0);

  const flameGeo = useMemo(() => new THREE.ConeGeometry(1, 1, 7, 1, false), []);
  const sphereGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const emberGeo = useMemo(() => new THREE.OctahedronGeometry(0.032, 0), []);
  const baseGeo = useMemo(() => new THREE.CircleGeometry(0.68, 18), []);

  const matOuter = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ff4b08',
        transparent: true,
        opacity: 0.86,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );

  const matMid = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ff9618',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );

  const matCore = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fff1a6',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );

  const matSmoke = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#231b18',
        roughness: 0.95,
        metalness: 0.0,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    []
  );

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = useGameStore.getState();
    const fire = st.fires[index];
    const active = Boolean(st.fireAlarmActive && fire && fire.ignited && !fire.extinguished);

    if (!rootRef.current) return;

    if (!active) {
      igniteGrow.current = 0;
      rootRef.current.visible = false;
      return;
    }

    rootRef.current.visible = true;
    igniteGrow.current = Math.min(1, igniteGrow.current + dt * 2.4);
    const healthRatio = Math.max(0.05, fire.health / fire.maxHealth);
    // Smoothly shrinks and weakens over the 5 seconds of extinguishing!
    const lifeScale = igniteGrow.current * Math.pow(healthRatio, 0.68);
    const t = state.clock.elapsedTime + index * 1.73;

    rootRef.current.scale.set(
      0.55 + 0.45 * lifeScale,
      Math.max(0.06, lifeScale),
      0.55 + 0.45 * lifeScale
    );

    // Undulating multi-layered flame tongues
    for (let i = 0; i < FLAME_OFFSETS.length; i++) {
      const [dx, dz, rad, h, spd] = FLAME_OFFSETS[i];
      const om = outerRefs.current[i];
      if (om) {
        const flickY = 0.82 + 0.34 * Math.sin(t * spd + i * 1.9) + 0.14 * Math.cos(t * spd * 1.7);
        const swayX = Math.sin(t * (spd * 0.55) + i) * 0.07;
        const swayZ = Math.cos(t * (spd * 0.48) + i * 2) * 0.07;
        const curH = h * flickY;
        om.position.set(dx + swayX, curH * 0.5, dz + swayZ);
        om.scale.set(rad * (0.9 + 0.15 * Math.sin(t * spd)), curH, rad * (0.9 + 0.15 * Math.cos(t * spd)));
        om.rotation.set(swayZ * 2.1, t * 0.6 + i, -swayX * 2.1);
      }
      const im = innerRefs.current[i];
      if (im) {
        const flickY = 0.8 + 0.32 * Math.cos(t * (spd * 1.15) + i * 2.3);
        const curH = h * 0.62 * flickY;
        im.position.set(dx * 0.65, curH * 0.46, dz * 0.65);
        im.scale.set(rad * 0.56, curH, rad * 0.56);
      }
    }

    // Glowing floor ember pool
    if (baseGlowRef.current) {
      const pulse = 0.92 + 0.12 * Math.sin(t * 9.5);
      baseGlowRef.current.scale.set(pulse, pulse, 1);
    }

    // Rising glowing ember sparks
    for (let i = 0; i < EMBER_SEEDS.length; i++) {
      const em = emberRefs.current[i];
      if (!em) continue;
      const seed = EMBER_SEEDS[i];
      const prog = ((t * seed.speed + seed.phase) % 1 + 1) % 1;
      const swirl = seed.angle + prog * 3.4;
      const rad = seed.radius * (1 + prog * 0.8);
      em.position.set(Math.cos(swirl) * rad, 0.18 + prog * 1.95, Math.sin(swirl) * rad);
      const s = Math.sin(prog * Math.PI) * 1.15;
      em.scale.setScalar(Math.max(0.01, s));
    }

    // Dense rising dark-smoke puffs above each fire
    for (let i = 0; i < SMOKE_SEEDS.length; i++) {
      const sm = smokeRefs.current[i];
      if (!sm) continue;
      const seed = SMOKE_SEEDS[i];
      const prog = ((t * seed.speed + seed.phase) % 1 + 1) % 1;
      const ang = seed.angle + prog * 1.6;
      const rad = seed.radius + prog * 0.25;
      sm.position.set(Math.cos(ang) * rad, 0.85 + prog * 1.75, Math.sin(ang) * rad);
      const puffScale = (0.22 + prog * 0.42) * Math.sin(prog * Math.PI);
      sm.scale.setScalar(Math.max(0.01, puffScale));
      sm.rotation.set(t * 0.5 + i, t * 0.3, 0);
    }
  });

  return (
    <group ref={rootRef} position={position} visible={false}>
      {/* Glowing scorched molten floor core */}
      <mesh ref={baseGlowRef} geometry={baseGeo} material={matOuter} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]} />

      {/* 7 dense outer/mid flame tongues + 7 bright inner core flames */}
      {FLAME_OFFSETS.map((_, i) => (
        <group key={i}>
          <mesh
            ref={(el) => {
              outerRefs.current[i] = el;
            }}
            geometry={flameGeo}
            material={i % 2 === 0 ? matOuter : matMid}
          />
          <mesh
            ref={(el) => {
              innerRefs.current[i] = el;
            }}
            geometry={flameGeo}
            material={matCore}
          />
        </group>
      ))}

      {/* Rising ember sparks */}
      {EMBER_SEEDS.map((_, i) => (
        <mesh
          key={`em_${i}`}
          ref={(el) => {
            emberRefs.current[i] = el;
          }}
          geometry={emberGeo}
          material={matCore}
        />
      ))}

      {/* Billowing heat smoke plume */}
      {SMOKE_SEEDS.map((_, i) => (
        <mesh
          key={`sm_${i}`}
          ref={(el) => {
            smokeRefs.current[i] = el;
          }}
          geometry={sphereGeo}
          material={matSmoke}
        />
      ))}
    </group>
  );
}

interface SmokeParticle {
  alive: boolean;
  age: number;
  maxAge: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotSpeed: number;
}

const MAX_SPRAY_PUFFS = 64;

/**
 * Dense volumetric white/grey Fire Extinguisher CO2 foam/smoke jet stream
 * + exact 5-second progressive extinguishing beam synced over Supabase Realtime!
 */
function ExtinguisherSmokeStream() {
  const { camera } = useThree();
  const instRef = useRef<THREE.InstancedMesh>(null);
  const emitAccum = useRef(0);
  const netBroadcastAccum = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpRight = useMemo(() => new THREE.Vector3(), []);
  const tmpUp = useMemo(() => new THREE.Vector3(), []);
  const tmpToFire = useMemo(() => new THREE.Vector3(), []);

  const particles = useMemo<SmokeParticle[]>(
    () =>
      Array.from({ length: MAX_SPRAY_PUFFS }, () => ({
        alive: false,
        age: 0,
        maxAge: 0.85,
        pos: new THREE.Vector3(0, -50, 0),
        vel: new THREE.Vector3(),
        rotSpeed: 1.5,
      })),
    []
  );

  const puffGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 2), []);
  const puffMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#eceff4',
        roughness: 0.92,
        metalness: 0.0,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    []
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = useGameStore.getState();
    const spraying = st.isSprayingExtinguisher && st.playerAlive && st.fireAlarmActive && st.activeSlot === 'extinguisher';

    // 1. Emit thick dense CO2 smoke puffs straight from extinguisher nozzle!
    if (spraying) {
      camera.getWorldDirection(tmpDir).normalize();
      tmpRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

      emitAccum.current += dt;
      while (emitAccum.current >= 0.016) {
        emitAccum.current -= 0.016;
        const slot = particles.find((p) => !p.alive) || particles[Math.floor(Math.random() * MAX_SPRAY_PUFFS)];
        slot.alive = true;
        slot.age = 0;
        slot.maxAge = 0.68 + Math.random() * 0.32;

        // Start right at the nozzle tip (front-right in FPS, or hand-forward in TPS!)
        if (st.cameraMode === 'fps') {
          slot.pos
            .copy(camera.position)
            .addScaledVector(tmpDir, 0.56)
            .addScaledVector(tmpRight, 0.20)
            .addScaledVector(tmpUp, -0.14);
        } else {
          const sinY = Math.sin(st.playerYaw);
          const cosY = Math.cos(st.playerYaw);
          slot.pos.set(
            st.playerPos[0] - sinY * 0.72 + cosY * 0.25,
            st.playerPos[1] + (st.playerCrouching ? 0.86 : 1.24),
            st.playerPos[2] - cosY * 0.72 - sinY * 0.25
          );
        }

        const spread = 0.14;
        slot.vel
          .copy(tmpDir)
          .multiplyScalar(8.8 + Math.random() * 2.2)
          .addScaledVector(tmpRight, (Math.random() - 0.5) * spread * 8)
          .addScaledVector(tmpUp, (Math.random() - 0.35) * spread * 7);
        slot.rotSpeed = (Math.random() - 0.5) * 4;
      }

      // 2. Check aimed fires within extinguisher range (5.2m) & drain 1.0/sec (exact 5.0 seconds to extinguish!)
      netBroadcastAccum.current += dt;
      const shouldBroadcast = netBroadcastAccum.current >= 0.18;
      if (shouldBroadcast) netBroadcastAccum.current = 0;

      for (const f of st.fires) {
        if (!f.ignited || f.extinguished) continue;
        tmpToFire.set(f.position[0] - camera.position.x, 0.55 - camera.position.y, f.position[2] - camera.position.z);
        const dist = tmpToFire.length();
        if (dist > 5.4) continue;
        const proj = tmpToFire.dot(tmpDir);
        if (proj < 0.2) continue;
        // Perpendicular distance from spray beam centerline to fire core
        const perpSq = Math.max(0, dist * dist - proj * proj);
        const hitRadius = 1.25;
        if (perpSq <= hitRadius * hitRadius) {
          const res = st.damageFire(f.id, dt);
          if (res && (res.extinguished || shouldBroadcast)) {
            broadcastFireDamage(f.id, res.health, res.extinguished);
          }
        }
      }
    } else {
      emitAccum.current = 0;
    }

    // 3. Simulate billowing CO2 smoke clouds & update InstancedMesh GPU matrix buffer
    const mesh = instRef.current;
    if (!mesh) return;
    let anyAlive = false;

    for (let i = 0; i < MAX_SPRAY_PUFFS; i++) {
      const p = particles[i];
      if (!p.alive) {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.alive = false;
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      anyAlive = true;
      // Pressurized drag deceleration + gentle buoyancy billow
      p.vel.multiplyScalar(Math.max(0.5, 1 - dt * 2.8));
      p.vel.y += dt * 0.55;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.12) {
        p.pos.y = 0.12;
        p.vel.y = Math.abs(p.vel.y) * 0.25;
      }

      const t = p.age / p.maxAge;
      const puffRadius = (0.065 + t * 0.52) * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.88 + 0.12);
      dummy.position.copy(p.pos);
      dummy.rotation.set(p.age * p.rotSpeed, p.age * p.rotSpeed * 0.7, 0);
      dummy.scale.setScalar(Math.max(0.01, puffRadius));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.visible = anyAlive;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={instRef} args={[puffGeo, puffMat, MAX_SPRAY_PUFFS]} frustumCulled={false} visible={false} />;
}

export function FireEmergencySystem() {
  return (
    <>
      {FIRE_SPAWN_POINTS.map((pos, idx) => (
        <PooledFireCluster key={`fire_${idx}`} index={idx} position={pos} />
      ))}
      <ExtinguisherSmokeStream />
    </>
  );
}
