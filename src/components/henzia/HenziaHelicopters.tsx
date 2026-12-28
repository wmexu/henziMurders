import { Suspense, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { henziaRefs } from '../../game/henziaRefs';
import { useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';
import { HELICOPTER_SPAWNS } from '../../game/henziaWorld';
import { Operative } from '../../game/types';
import { OperativeAvatar } from '../OperativeAvatar';

useGLTF.preload('/models/helicopter.glb', '/draco/');

// Exact measured AW101 cockpit seat coordinates in Three.js space (matching `rig_helicopter.py`!)
const HELI_SEATS: ReadonlyArray<{ pos: [number, number, number]; anim: 'HeliPilot' | 'PassengerSeat' }> = [
  { pos: [0.44, 0.80, -2.42], anim: 'HeliPilot' },      // Seat 0: Pilot (front right)
  { pos: [-0.44, 0.80, -2.42], anim: 'PassengerSeat' }, // Seat 1: Co-Pilot (front left)
  { pos: [0.0, 0.80, -1.32], anim: 'PassengerSeat' },   // Seat 2: Rear Cabin Passenger
];

/** Concrete Aviation Helipad Apron with crisp yellow 'H' circle & corner perimeter beacon lights */
function HelipadApron({ x, y, z, yaw }: { x: number; y: number; z: number; yaw: number }) {
  const padTex = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 512;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#3b3e45';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle concrete aggregate noise
    for (let i = 0; i < 3600; i++) {
      const rx = (i * 197) % 512;
      const ry = (i * 353) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(rx, ry, 3, 3);
    }
    // Outer white safety ring + inner aviation yellow ring
    ctx.strokeStyle = 'rgba(235, 238, 242, 0.82)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(256, 256, 234, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#e6b422';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(256, 256, 188, 0, Math.PI * 2);
    ctx.stroke();

    // Bold Aviation 'H'
    ctx.fillStyle = '#e6b422';
    ctx.fillRect(172, 140, 34, 232);
    ctx.fillRect(306, 140, 34, 232);
    ctx.fillRect(172, 239, 168, 34);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <cylinderGeometry args={[12.2, 12.6, 0.16, 36]} />
        <meshStandardMaterial map={padTex} roughness={0.9} metalness={0.05} />
      </mesh>
      {[
        [-8.6, -8.6],
        [8.6, -8.6],
        [-8.6, 8.6],
        [8.6, 8.6],
      ].map(([cx, cz], idx) => (
        <mesh key={idx} position={[cx, 0.12, cz]}>
          <cylinderGeometry args={[0.18, 0.22, 0.22, 8]} />
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Single Live AW101 3-Seat Helicopter Instance with Spinning Rotors, Motion-Blur Discs & Live Occupants! */
function HelicopterUnit({ index }: { index: number }) {
  const gltf = useGLTF('/models/helicopter.glb', '/draco/');
  const rootRef = useRef<THREE.Group>(null);
  const bodyTiltRef = useRef<THREE.Group>(null);

  const mode = useHenziaStore((s) => s.mode);
  const activeRideTargetId = useHenziaStore((s) => s.activeRideTargetId);
  const activeSeatIdx = useHenziaStore((s) => s.activeSeatIdx);
  const remotePlayerIds = useHenziaStore((s) => s.remotePlayerIds);

  const playerId = useGameStore((s) => s.playerId);
  const playerName = useGameStore((s) => s.playerName);
  const playerAccent = useGameStore((s) => s.playerAccent);
  const cameraMode = useGameStore((s) => s.cameraMode);

  const heliInit = henziaRefs.helicopters[index];
  const heliId = heliInit.id;

  const rig = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const tint = new THREE.Color(heliInit.liveryHex);
    const whiteRef = new THREE.Color('#e8ecf2');
    const liveryBlend = tint.clone().lerp(whiteRef, 0.22);

    let mainBlurMat: THREE.MeshStandardMaterial | null = null;
    let tailBlurMat: THREE.MeshStandardMaterial | null = null;

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const n = (m.name || '').toLowerCase();
        m.castShadow = n === 'heli_fuselage';
        m.receiveShadow = true;

        const mat = m.material as THREE.MeshStandardMaterial;
        if (!mat || !mat.isMeshStandardMaterial) return;
        const cm = mat.clone();

        if (n === 'heli_fuselage') {
          cm.color.copy(liveryBlend);
          cm.metalness = 0.42;
          cm.roughness = 0.28;
          cm.envMapIntensity = 1.35;
        } else if (n === 'heli_glass') {
          cm.transparent = true;
          cm.opacity = 0.36;
          cm.roughness = 0.06;
          cm.metalness = 0.2;
          cm.depthWrite = false;
        } else if (n === 'main_rotor_blur') {
          cm.transparent = true;
          cm.opacity = 0;
          cm.depthWrite = false;
          cm.side = THREE.DoubleSide;
          mainBlurMat = cm;
        } else if (n === 'tail_rotor_blur') {
          cm.transparent = true;
          cm.opacity = 0;
          cm.depthWrite = false;
          cm.side = THREE.DoubleSide;
          tailBlurMat = cm;
        }
        m.material = cm;
      }
    });

    const mainRotor = clone.getObjectByName('main_rotor') || null;
    const tailRotor = clone.getObjectByName('tail_rotor') || null;
    const mainBlades = clone.getObjectByName('main_rotor_blades') || null;
    const doorL = clone.getObjectByName('door_heli_l') || null;
    const doorR = clone.getObjectByName('door_heli_r') || null;

    return {
      scene: clone,
      mainRotor,
      tailRotor,
      mainBlades,
      doorL,
      doorR,
      mainBlurMat: mainBlurMat as THREE.MeshStandardMaterial | null,
      tailBlurMat: tailBlurMat as THREE.MeshStandardMaterial | null,
    };
  }, [gltf.scene, heliInit.liveryHex]);

  // Smooth remote visual interpolation when piloted by a friend
  const smoothPos = useRef(new THREE.Vector3(heliInit.x, heliInit.y, heliInit.z));
  const smoothYaw = useRef(heliInit.yaw);
  const smoothPitch = useRef(0);
  const smoothRoll = useRef(0);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const h = henziaRefs.helicopters[index];
    const g = rootRef.current;
    const tilt = bodyTiltRef.current;
    if (!h || !g || !tilt) return;

    // Destroyed helicopter explosion cooldown -> cleanly respawns upright back on its home helipad after 12s!
    if (h.destroyed) {
      g.visible = false;
      if (performance.now() * 0.001 >= h.destroyedUntil) {
        h.destroyed = false;
        h.x = h.spawnX;
        h.y = h.spawnY;
        h.z = h.spawnZ;
        h.yaw = h.spawnYaw;
        h.pitch = 0;
        h.roll = 0;
        h.vx = 0;
        h.vy = 0;
        h.vz = 0;
        h.rotorRpm = 0;
        smoothPos.current.set(h.x, h.y, h.z);
        smoothYaw.current = h.yaw;
        g.visible = true;
      }
      return;
    }
    g.visible = true;

    const isLocalPilot =
      useHenziaStore.getState().mode === 'heli_pilot' &&
      useHenziaStore.getState().activeRideTargetId === h.id;

    // Spin down idle unmanned helicopters smoothly so rotors look physical!
    if (!isLocalPilot) {
      const hasRemotePilot = Boolean(h.pilotId && h.pilotId !== playerId);
      if (!hasRemotePilot && h.rotorRpm > 0) {
        h.rotorRpm = Math.max(0, h.rotorRpm - dt * 0.28);
      }
      // Smoothly track authoritative network coordinates when flown by a friend
      const alpha = Math.min(1, dt * 14);
      smoothPos.current.x = THREE.MathUtils.lerp(smoothPos.current.x, h.x, alpha);
      smoothPos.current.y = THREE.MathUtils.lerp(smoothPos.current.y, h.y, alpha);
      smoothPos.current.z = THREE.MathUtils.lerp(smoothPos.current.z, h.z, alpha);
      let dy = h.yaw - smoothYaw.current;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      smoothYaw.current += dy * alpha;
      smoothPitch.current = THREE.MathUtils.lerp(smoothPitch.current, h.pitch, alpha);
      smoothRoll.current = THREE.MathUtils.lerp(smoothRoll.current, h.roll, alpha);
    } else {
      smoothPos.current.set(h.x, h.y, h.z);
      smoothYaw.current = h.yaw;
      smoothPitch.current = h.pitch;
      smoothRoll.current = h.roll;
    }

    // Advance spinning main & tail rotors cleanly according to live turbine RPM (0..1)!
    h.mainRotorSpin += h.rotorRpm * 24.5 * dt;
    h.tailRotorSpin += h.rotorRpm * 48.0 * dt;

    g.position.copy(smoothPos.current);
    g.rotation.set(0, smoothYaw.current, 0);
    tilt.rotation.set(smoothPitch.current, 0, smoothRoll.current);

    if (rig.mainRotor) rig.mainRotor.rotation.y = h.mainRotorSpin;
    if (rig.tailRotor) rig.tailRotor.rotation.x = h.tailRotorSpin;
    // Real hinged helicopter side cabin doors swing cleanly outward 68 degrees during boarding/exiting!
    if (rig.doorL) rig.doorL.rotation.y = -h.doorOpenL * 1.18;
    if (rig.doorR) rig.doorR.rotation.y = h.doorOpenR * 1.18;

    // Crossfade realistic spinning rotor motion-blur disc smoothly above 45% RPM!
    const blurAmt = THREE.MathUtils.smoothstep(h.rotorRpm, 0.42, 0.92);
    if (rig.mainBlurMat) rig.mainBlurMat.opacity = blurAmt * 0.44;
    if (rig.tailBlurMat) rig.tailBlurMat.opacity = blurAmt * 0.46;
  });

  // Resolve up to 3 seated occupants (local player + online friends!) for this helicopter
  const localSeatedHere =
    (mode === 'heli_pilot' || mode === 'heli_passenger') && activeRideTargetId === heliId;

  const seatOccupants: Array<{ seatIdx: number; op: Operative; isLocal: boolean }> = [];
  if (localSeatedHere && cameraMode === 'tps') {
    seatOccupants.push({
      seatIdx: Math.max(0, Math.min(2, activeSeatIdx)),
      isLocal: true,
      op: {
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
      },
    });
  }

  for (const rid of remotePlayerIds) {
    const rv = henziaRefs.remoteVehicles.get(rid);
    if (!rv) continue;
    if ((rv.mode === 'heli_pilot' || rv.mode === 'heli_passenger') && rv.rideTargetId === heliId) {
      const sIdx = Math.max(0, Math.min(2, rv.rideSeatIdx ?? (rv.mode === 'heli_pilot' ? 0 : 1)));
      if (!seatOccupants.some((o) => o.seatIdx === sIdx)) {
        seatOccupants.push({
          seatIdx: sIdx,
          isLocal: false,
          op: {
            id: rv.id,
            name: rv.name,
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
            suitAccent: rv.suitAccent || '#ef4444',
          },
        });
      }
    }
  }

  return (
    <group ref={rootRef} position={[heliInit.x, heliInit.y, heliInit.z]} rotation={[0, heliInit.yaw, 0]}>
      <group ref={bodyTiltRef}>
        <primitive object={rig.scene} />

        {/* Render ALL 3 visible human seats (Pilot gripping cyclic/collective + Co-pilot + Rear Cabin Passenger!) */}
        {seatOccupants.map(({ seatIdx, op, isLocal }) => {
          const seat = HELI_SEATS[seatIdx] ?? HELI_SEATS[0];
          return (
            <group key={op.id} position={seat.pos} rotation={[0, Math.PI, 0]} scale={0.84}>
              <Suspense fallback={null}>
                <OperativeAvatar operative={op} showLabel={false} forcedAnimState={seat.anim} />
              </Suspense>
              {!isLocal && (
                <Html position={[0, 2.2, 0]} center distanceFactor={28} style={{ pointerEvents: 'none' }}>
                  <div
                    style={{
                      padding: '3px 10px',
                      borderRadius: '9999px',
                      background: 'rgba(0,0,0,0.72)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      color: '#fff',
                      fontSize: '11px',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {op.name}
                  </div>
                </Html>
              )}
            </group>
          );
        })}
      </group>
    </group>
  );
}

/** Dramatic 3D Helicopter Fireball + Shockwave Ring + Rising Smoke Plume + Embers Explosion VFX! */
function HelicopterExplosionsFX() {
  const fireballRef = useRef<THREE.InstancedMesh>(null);
  const smokeRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(() => {
    const now = performance.now() * 0.001;
    while (henziaRefs.explosions.length > 0 && now - henziaRefs.explosions[0].startTime > 5.5) {
      henziaRefs.explosions.shift();
    }

    let fbCount = 0;
    let smCount = 0;
    let rgCount = 0;
    let maxFlash = 0;
    let fx = 0;
    let fy = 0;
    let fz = 0;

    for (let e = 0; e < henziaRefs.explosions.length; e++) {
      const ev = henziaRefs.explosions[e];
      const age = now - ev.startTime;
      if (age < 0 || age > 5.5) continue;

      // Intense flash light during first 0.7s
      if (age < 0.75) {
        const fl = (1 - age / 0.75) * (1 - age / 0.75) * 420;
        if (fl > maxFlash) {
          maxFlash = fl;
          fx = ev.x;
          fy = ev.y + 2;
          fz = ev.z;
        }
      }

      // Expanding fiery plasma spheres (0..1.9s)
      if (age < 1.9 && fireballRef.current) {
        const t = age / 1.9;
        for (let k = 0; k < 6 && fbCount < 36; k++) {
          const ang = (k / 6) * Math.PI * 2 + ev.id;
          const spread = k === 0 ? 0 : (1.2 + t * 5.2);
          const sc = Math.max(0.01, (k === 0 ? 5.6 : 3.4) * Math.sin(Math.min(1, t * 1.25) * Math.PI) * (1 - t * 0.45));
          dummy.position.set(
            ev.x + Math.cos(ang) * spread,
            ev.y + t * 5.5 + (k % 2) * 1.4,
            ev.z + Math.sin(ang) * spread
          );
          dummy.rotation.set(age * 2 + k, ang, age * 1.5);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          fireballRef.current.setMatrixAt(fbCount++, dummy.matrix);
        }
      }

      // Shockwave blast ring (0..0.95s)
      if (age < 0.95 && ringRef.current && rgCount < 6) {
        const t = age / 0.95;
        const r = 1.5 + t * 22.0;
        dummy.position.set(ev.x, ev.y + 0.5, ev.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(r, r, Math.max(0.05, 1 - t));
        dummy.updateMatrix();
        ringRef.current.setMatrixAt(rgCount++, dummy.matrix);
      }

      // Rising billowing dark smoke plume (0.15..5.5s)
      if (age > 0.12 && smokeRef.current) {
        const t = (age - 0.12) / 5.38;
        for (let k = 0; k < 8 && smCount < 48; k++) {
          const ang = k * 2.1 + ev.id;
          const rise = t * (16 + k * 2.4);
          const puffR = (2.2 + t * 7.8) * (1 - Math.max(0, t - 0.72) / 0.28);
          if (puffR <= 0.05) continue;
          dummy.position.set(
            ev.x + Math.cos(ang) * (1.2 + t * 4.5),
            ev.y + rise,
            ev.z + Math.sin(ang) * (1.2 + t * 4.5)
          );
          dummy.rotation.set(age * 0.5 + k, ang, 0);
          dummy.scale.setScalar(puffR);
          dummy.updateMatrix();
          smokeRef.current.setMatrixAt(smCount++, dummy.matrix);
        }
      }
    }

    if (fireballRef.current) {
      fireballRef.current.count = fbCount;
      fireballRef.current.instanceMatrix.needsUpdate = true;
    }
    if (smokeRef.current) {
      smokeRef.current.count = smCount;
      smokeRef.current.instanceMatrix.needsUpdate = true;
    }
    if (ringRef.current) {
      ringRef.current.count = rgCount;
      ringRef.current.instanceMatrix.needsUpdate = true;
    }
    if (flashLightRef.current) {
      flashLightRef.current.intensity = maxFlash;
      flashLightRef.current.position.set(fx, fy, fz);
    }
  });

  return (
    <group>
      <pointLight ref={flashLightRef} intensity={0} distance={95} decay={1.6} color="#ff7a1a" />
      <instancedMesh ref={fireballRef} args={[undefined, undefined, 36]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#ff6a00" transparent opacity={0.92} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[undefined, undefined, 6]} frustumCulled={false}>
        <ringGeometry args={[0.82, 1.0, 32]} />
        <meshBasicMaterial color="#ffd080" transparent opacity={0.72} side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={smokeRef} args={[undefined, undefined, 48]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#18181b" roughness={1} transparent opacity={0.68} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

/** All 4 World Helicopters + Concrete Aviation Helipads + Explosion VFX across Greater Henzia! */
export function HenziaHelicopters() {
  return (
    <group>
      {HELICOPTER_SPAWNS.map((sp) => (
        <HelipadApron key={`pad_${sp.id}`} x={sp.x} y={sp.y} z={sp.z} yaw={sp.yaw} />
      ))}
      {HELICOPTER_SPAWNS.map((sp, i) => (
        <HelicopterUnit key={sp.id} index={i} />
      ))}
      <HelicopterExplosionsFX />
    </group>
  );
}
