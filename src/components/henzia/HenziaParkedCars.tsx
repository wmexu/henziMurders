import { Suspense, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { henziaRefs } from '../../game/henziaRefs';
import { useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';
import { CAR_MODEL_SPECS, HenziaSupercar, SupercarHandle } from './HenziaSupercar';
import { OperativeAvatar } from '../OperativeAvatar';
import { Operative } from '../../game/types';

/**
 * 3 Brand-New Hyper-Realistic Parked Roadside Cars (`Mercedes-AMG G63`, `Lamborghini Aventador`, `Porsche 918 Spyder`):
 * - Every single car supports 100% of Ferrari's exact mechanics:
 *   hinged left/right doors, ±450° steering wheel spin, real human driver gripping & turning the wheel,
 *   4 spinning & steering wheels, acceleration squat & braking dive, nitro flames, headlights & brake lights!
 */
function ParkedCarUnit({ index }: { index: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const carRef = useRef<SupercarHandle>(null);

  const mode = useHenziaStore((s) => s.mode);
  const activeRideTargetId = useHenziaStore((s) => s.activeRideTargetId);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const playerId = useGameStore((s) => s.playerId);
  const playerName = useGameStore((s) => s.playerName);
  const playerAccent = useGameStore((s) => s.playerAccent);

  const init = henziaRefs.parkedCars[index];
  const spec = CAR_MODEL_SPECS[init.modelKey];

  const isLocalDrivingThis = mode === 'driving' && activeRideTargetId === init.id;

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

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const c = henziaRefs.parkedCars[index];
    const g = groupRef.current;
    if (!c || !g) return;

    // Gentle residual crash knockback settle when hit while parked
    if (!isLocalDrivingThis && Math.hypot(c.vx, c.vz) > 0.05) {
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      const damp = Math.exp(-4.5 * dt);
      c.vx *= damp;
      c.vz *= damp;
      c.pitch *= Math.exp(-7 * dt);
    }

    g.position.set(c.x, c.y, c.z);
    g.rotation.set(0, c.yaw, 0);

    carRef.current?.setTelemetry({
      steerAngle: c.steerAngle,
      steeringWheelRad: c.steeringWheelRad,
      doorOpen: c.doorOpen,
      doorOpenR: c.doorOpenR,
      wheelSpin: c.wheelSpin,
      braking: c.braking,
      reversing: c.reversing,
      lightsOn: c.lightsOn,
      nitroActive: c.nitroActive,
      pitch: c.pitch,
      roll: c.roll,
      suspensionY: 0,
    });
  });

  return (
    <group ref={groupRef} position={[init.x, init.y, init.z]} rotation={[0, init.yaw, 0]}>
      <HenziaSupercar
        ref={carRef}
        modelKey={init.modelKey}
        paintHex={init.paintHex}
        metalness={init.metalness}
        roughness={init.roughness}
        isHero={isLocalDrivingThis}
      />

      {/* Real Human Driver seated cleanly inside G63 / Aventador / Porsche 918 gripping its ±450° steering wheel! */}
      {isLocalDrivingThis && cameraMode === 'tps' && (
        <group position={spec.seatDriver} rotation={[0, Math.PI, 0]} scale={0.88}>
          <Suspense fallback={null}>
            <OperativeAvatar
              operative={driverOpRef.current}
              showLabel={false}
              drivingMode
              getSteeringWheelRad={() => henziaRefs.parkedCars[index]?.steeringWheelRad ?? 0}
              getDoorOpen={() => henziaRefs.parkedCars[index]?.doorOpen ?? 0}
            />
          </Suspense>
        </group>
      )}
    </group>
  );
}

export function HenziaParkedCars() {
  return (
    <group>
      {henziaRefs.parkedCars.map((c, i) => (
        <ParkedCarUnit key={c.id} index={i} />
      ))}
    </group>
  );
}
