import { useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { henziaRefs } from '../../game/henziaRefs';
import { CAR_PAINTS, useHenziaStore } from '../../game/henziaStore';
import { HENZIA_MISSIONS, sampleWorldGround } from '../../game/henziaWorld';
import { HenziaSupercar, SupercarHandle } from './HenziaSupercar';

/** Remote online player synced via Supabase Realtime Broadcast (20Hz lerp/slerp + live paint sync!) */
function RemotePlayerCar({ id }: { id: string }) {
  const groupRef = useRef<THREE.Group>(null);
  const carRef = useRef<SupercarHandle>(null);
  const smoothPos = useRef(new THREE.Vector3());
  const smoothYaw = useRef(0);
  const initRef = useRef(false);

  const initial = henziaRefs.remoteVehicles.get(id);
  const initialColor = initial?.color || '#d40d1d';
  const initialPaint = CAR_PAINTS.find((p) => p.hex.toLowerCase() === initialColor.toLowerCase());
  const lastColorRef = useRef(initialColor);
  const lastNameRef = useRef(initial?.name || 'Driver');
  const [displayName, setDisplayName] = useState(initial?.name || 'Driver');

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const rv = henziaRefs.remoteVehicles.get(id);
    if (!rv || !groupRef.current) return;

    // Live multiplayer car paint sync (instant repaint whenever remote player changes paint in Settings!)
    if (rv.color && rv.color !== lastColorRef.current && carRef.current) {
      lastColorRef.current = rv.color;
      const matched = CAR_PAINTS.find((p) => p.hex.toLowerCase() === rv.color.toLowerCase());
      carRef.current.setPaint(rv.color, matched?.metalness ?? 0.84, matched?.roughness ?? 0.14);
    }

    if (rv.name && rv.name !== lastNameRef.current) {
      lastNameRef.current = rv.name;
      setDisplayName(rv.name);
    }

    if (!initRef.current) {
      smoothPos.current.set(rv.x, rv.y, rv.z);
      smoothYaw.current = rv.yaw;
      initRef.current = true;
    } else {
      const alpha = Math.min(1, dt * 14);
      smoothPos.current.x = THREE.MathUtils.lerp(smoothPos.current.x, rv.x, alpha);
      smoothPos.current.y = THREE.MathUtils.lerp(smoothPos.current.y, rv.y, alpha);
      smoothPos.current.z = THREE.MathUtils.lerp(smoothPos.current.z, rv.z, alpha);
      let dy = rv.yaw - smoothYaw.current;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      smoothYaw.current += dy * alpha;
    }

    groupRef.current.position.copy(smoothPos.current);
    groupRef.current.rotation.set(0, smoothYaw.current, 0);

    carRef.current?.setTelemetry({
      steerAngle: rv.steer,
      wheelSpin: rv.wheelSpin,
      braking: rv.braking,
      reversing: rv.speed < -0.5,
      lightsOn: rv.lights,
      nitroActive: false,
      pitch: rv.pitch,
      roll: rv.roll,
      suspensionY: 0,
    });
  });

  return (
    <group ref={groupRef}>
      <HenziaSupercar
        ref={carRef}
        paintHex={initialColor}
        metalness={initialPaint?.metalness ?? 0.84}
        roughness={initialPaint?.roughness ?? 0.14}
        isHero={false}
      />
      <Html position={[0, 2.35, 0]} center distanceFactor={28} style={{ pointerEvents: 'none' }}>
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
          {displayName}
        </div>
      </Html>
    </group>
  );
}

/** Subtle GTA VI-style minimalist thin waypoint beacon */
function ActiveMissionBeacon() {
  const activeMissionId = useHenziaStore((s) => s.activeMissionId);
  const cpIdx = useHenziaStore((s) => s.missionCheckpointIdx);

  const mission = HENZIA_MISSIONS.find((m) => m.id === activeMissionId);
  const cp = mission?.checkpoints[cpIdx];
  if (!cp) return null;
  const groundY = sampleWorldGround(cp.x, cp.z).y;

  return (
    <group position={[cp.x, groundY + 0.14, cp.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[5.2, 6.0, 48]} />
        <meshBasicMaterial color="#d46b9a" side={THREE.DoubleSide} transparent opacity={0.78} />
      </mesh>
      <mesh position={[0, 14, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 28, 8]} />
        <meshBasicMaterial color="#d46b9a" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh position={[0, 28.6, 0]}>
        <sphereGeometry args={[0.85, 14, 14]} />
        <meshBasicMaterial color="#e074a6" />
      </mesh>
    </group>
  );
}

/** Real online multiplayer Ferraris + Waypoint only (ZERO fake bot traffic cars!) */
export function HenziaTrafficAndMP() {
  const remoteIds = useHenziaStore((s) => s.remotePlayerIds);

  return (
    <group>
      {remoteIds.map((rid) => (
        <RemotePlayerCar key={rid} id={rid} />
      ))}
      <ActiveMissionBeacon />
    </group>
  );
}
