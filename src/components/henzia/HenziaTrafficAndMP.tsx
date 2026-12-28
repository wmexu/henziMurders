import { Suspense, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { HenziaMode, henziaRefs } from '../../game/henziaRefs';
import { CAR_PAINTS, useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';
import { HENZIA_MISSIONS, sampleWorldGround } from '../../game/henziaWorld';
import { AccessoryType, Operative } from '../../game/types';
import { HenziaSupercar, SupercarHandle } from './HenziaSupercar';
import { OperativeAvatar } from '../OperativeAvatar';

/**
 * Remote online player synced via Supabase Realtime Broadcast (20Hz lerp/slerp):
 * - When DRIVING: renders their live painted Ferrari 458 with spinning/steering wheels, lights & nameplate.
 * - When ON FOOT: keeps their painted Ferrari parked right where they exited it AND renders their full
 *   2-bone IK animated OperativeAvatar (walking, sprinting, crouching, jumping, exact accessory & tie color)
 *   with nameplate smoothly tracking the character!
 */
function RemotePlayerCar({ id }: { id: string }) {
  const carGroupRef = useRef<THREE.Group>(null);
  const footLabelRef = useRef<THREE.Group>(null);
  const carRef = useRef<SupercarHandle>(null);

  const smoothCarPos = useRef(new THREE.Vector3());
  const smoothCarYaw = useRef(0);
  const smoothFootPos = useRef(new THREE.Vector3());
  const initCarRef = useRef(false);
  const initFootRef = useRef(false);

  const initial = henziaRefs.remoteVehicles.get(id);
  const initialColor = initial?.color || '#d40d1d';
  const initialPaint = CAR_PAINTS.find((p) => p.hex.toLowerCase() === initialColor.toLowerCase());

  const lastColorRef = useRef(initialColor);
  const lastNameRef = useRef(initial?.name || 'Driver');
  const lastModeRef = useRef<HenziaMode>(initial?.mode || 'driving');
  const lastAccentRef = useRef(initial?.suitAccent || '#ef4444');
  const lastAccRef = useRef<AccessoryType>(initial?.accessory || 'none');

  const [displayName, setDisplayName] = useState(initial?.name || 'Driver');
  const [remoteMode, setRemoteMode] = useState<HenziaMode>(initial?.mode || 'driving');
  const [avatarStyle, setAvatarStyle] = useState<{ suitAccent: string; accessory: AccessoryType }>({
    suitAccent: initial?.suitAccent || '#ef4444',
    accessory: initial?.accessory || 'none',
  });

  const localMode = useHenziaStore((s) => s.mode);
  const localRideTarget = useHenziaStore((s) => s.activeRideTargetId);
  const remoteIds = useHenziaStore((s) => s.remotePlayerIds);
  const localPlayerId = useGameStore((s) => s.playerId);
  const localPlayerName = useGameStore((s) => s.playerName);
  const localPlayerAccent = useGameStore((s) => s.playerAccent);
  const cameraMode = useGameStore((s) => s.cameraMode);

  // Mutable Operative object read at 60 FPS inside OperativeAvatar.useFrame with ZERO React re-renders!
  const operativeRef = useRef<Operative>({
    id,
    name: initial?.name || 'Driver',
    role: 'innocent',
    isBot: false,
    alive: true,
    position: [initial?.x ?? 0, initial?.y ?? 1.6, initial?.z ?? 0],
    yaw: initial?.yaw ?? 0,
    speed: 0,
    weaponEquipped: false,
    crouching: Boolean(initial?.crouching),
    grounded: initial?.grounded ?? true,
    velY: initial?.velY ?? 0,
    accessory: 'none',
    suitAccent: initial?.suitAccent || '#ef4444',
  });

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const rv = henziaRefs.remoteVehicles.get(id);
    if (!rv) return;

    // 1. Live multiplayer car paint sync (instant repaint whenever remote player changes paint in Settings!)
    if (rv.color && rv.color !== lastColorRef.current && carRef.current) {
      lastColorRef.current = rv.color;
      const matched = CAR_PAINTS.find((p) => p.hex.toLowerCase() === rv.color.toLowerCase());
      carRef.current.setPaint(rv.color, matched?.metalness ?? 0.84, matched?.roughness ?? 0.14);
    }

    if (rv.name && rv.name !== lastNameRef.current) {
      lastNameRef.current = rv.name;
      operativeRef.current.name = rv.name;
      setDisplayName(rv.name);
    }

    if (rv.suitAccent !== lastAccentRef.current || rv.accessory !== lastAccRef.current) {
      lastAccentRef.current = rv.suitAccent;
      lastAccRef.current = rv.accessory;
      operativeRef.current.suitAccent = rv.suitAccent;
      operativeRef.current.accessory = 'none';
      setAvatarStyle({ suitAccent: rv.suitAccent, accessory: 'none' });
    }

    if (rv.mode !== lastModeRef.current) {
      lastModeRef.current = rv.mode;
      if (rv.mode === 'on_foot') {
        // Snap foot position & yaw cleanly on exit so character steps straight out of the car (no flying lerp!)
        smoothFootPos.current.set(rv.x, rv.y, rv.z);
        operativeRef.current.position = [rv.x, rv.y, rv.z];
        operativeRef.current.yaw = rv.yaw;
        operativeRef.current.speed = Math.abs(rv.speed);
        operativeRef.current.crouching = Boolean(rv.crouching);
        operativeRef.current.grounded = rv.grounded ?? true;
        operativeRef.current.velY = rv.velY ?? 0;
        initFootRef.current = true;
      }
      setRemoteMode(rv.mode);
    }

    // 2. Smoothly update the remote player's Ferrari 458 (drives when driving, stays parked when on_foot!)
    const localDrivingThisFriendCar =
      useHenziaStore.getState().mode === 'driving' &&
      useHenziaStore.getState().activeRideTargetId === `friend:${id}`;
    const alpha = Math.min(1, dt * 14);
    if (!initCarRef.current || localDrivingThisFriendCar) {
      smoothCarPos.current.set(rv.carX, rv.carY, rv.carZ);
      smoothCarYaw.current = rv.carYaw;
      initCarRef.current = true;
    } else {
      smoothCarPos.current.x = THREE.MathUtils.lerp(smoothCarPos.current.x, rv.carX, alpha);
      smoothCarPos.current.y = THREE.MathUtils.lerp(smoothCarPos.current.y, rv.carY, alpha);
      smoothCarPos.current.z = THREE.MathUtils.lerp(smoothCarPos.current.z, rv.carZ, alpha);
      let dy = rv.carYaw - smoothCarYaw.current;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      smoothCarYaw.current += dy * alpha;
    }

    if (carGroupRef.current) {
      carGroupRef.current.position.copy(smoothCarPos.current);
      carGroupRef.current.rotation.set(0, smoothCarYaw.current, 0);
    }

    // Compute live passenger door swing on this friend's Ferrari (driven by YOU or any friend boarding Seat 2!)
    let passDoorR = rv.doorOpenR ?? 0;
    if (henziaRefs.boardingCarId === id && henziaRefs.boardingCarDoorR > passDoorR) {
      passDoorR = henziaRefs.boardingCarDoorR;
    }
    for (const other of henziaRefs.remoteVehicles.values()) {
      if (other.boardingCarId === id && (other.boardingCarDoorR ?? 0) > passDoorR) {
        passDoorR = other.boardingCarDoorR ?? 0;
      }
    }

    const drivingNow = rv.mode === 'driving' || localDrivingThisFriendCar;
    carRef.current?.setTelemetry({
      steerAngle: drivingNow ? rv.steer : 0,
      steeringWheelRad: drivingNow ? (rv.steeringWheelRad ?? rv.steer * 10) : 0,
      doorOpen: rv.doorOpen ?? 0,
      doorOpenR: passDoorR,
      wheelSpin: rv.wheelSpin,
      braking: drivingNow ? rv.braking : false,
      reversing: drivingNow ? rv.speed < -0.5 : false,
      lightsOn: rv.lights,
      nitroActive: false,
      pitch: drivingNow ? rv.pitch : 0,
      roll: drivingNow ? rv.roll : 0,
      suspensionY: 0,
    });

    // 3. When ON FOOT, feed live walking/sprinting/crouching coordinates directly to OperativeAvatar!
    if (rv.mode === 'on_foot') {
      const op = operativeRef.current;
      op.position[0] = rv.x;
      op.position[1] = rv.y;
      op.position[2] = rv.z;
      op.yaw = rv.yaw;
      op.speed = Math.abs(rv.speed);
      op.crouching = Boolean(rv.crouching);
      op.grounded = rv.grounded ?? true;
      op.velY = rv.velY ?? 0;

      if (!initFootRef.current) {
        smoothFootPos.current.set(rv.x, rv.y, rv.z);
        initFootRef.current = true;
      } else {
        smoothFootPos.current.x = THREE.MathUtils.lerp(smoothFootPos.current.x, rv.x, alpha);
        smoothFootPos.current.y = THREE.MathUtils.lerp(smoothFootPos.current.y, rv.y, alpha);
        smoothFootPos.current.z = THREE.MathUtils.lerp(smoothFootPos.current.z, rv.z, alpha);
      }
      if (footLabelRef.current) {
        footLabelRef.current.position.set(
          smoothFootPos.current.x,
          smoothFootPos.current.y + (rv.crouching ? 1.55 : 2.12),
          smoothFootPos.current.z
        );
      }
    }
  });

  // Sync style fields on mutable ref when avatarStyle triggers re-render (clean GTA VI human in HENZIA)
  operativeRef.current.suitAccent = avatarStyle.suitAccent;
  operativeRef.current.accessory = 'none';

  // Resolve optional Ferrari passenger riding in Seat 2 (right bucket seat of this friend's Ferrari!)
  let passengerOp: Operative | null = null;
  let passengerIsLocal = false;
  if (localMode === 'car_passenger' && localRideTarget === id && cameraMode === 'tps') {
    passengerIsLocal = true;
    passengerOp = {
      id: localPlayerId,
      name: localPlayerName,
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
      suitAccent: localPlayerAccent,
    };
  } else {
    for (const rid of remoteIds) {
      const other = henziaRefs.remoteVehicles.get(rid);
      if (other && other.mode === 'car_passenger' && other.rideTargetId === id) {
        passengerOp = {
          id: other.id,
          name: other.name,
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
          suitAccent: other.suitAccent || '#ef4444',
        };
        break;
      }
    }
  }

  const isLocalDrivingThisCar = localMode === 'driving' && localRideTarget === `friend:${id}`;
  const isDrivingOwnCar = remoteMode === 'driving' && !initial?.rideTargetId;
  const isOnFoot = remoteMode === 'on_foot';

  const localThiefOp: Operative | null =
    isLocalDrivingThisCar && cameraMode === 'tps'
      ? {
          id: localPlayerId,
          name: localPlayerName,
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
          suitAccent: localPlayerAccent,
        }
      : null;

  return (
    <group>
      {/* Remote player's painted Ferrari 458 (drives with them, or stays parked when they exit!) */}
      <group ref={carGroupRef}>
        <HenziaSupercar
          ref={carRef}
          paintHex={initialColor}
          metalness={initialPaint?.metalness ?? 0.84}
          roughness={initialPaint?.roughness ?? 0.14}
          isHero={false}
        />
        {isDrivingOwnCar && (
          <>
            <group position={[-0.346, 0.0, -0.025]} rotation={[0, Math.PI, 0]} scale={0.88}>
              <Suspense fallback={null}>
                <OperativeAvatar
                  operative={operativeRef.current}
                  showLabel={false}
                  drivingMode
                  getSteeringWheelRad={() => henziaRefs.remoteVehicles.get(id)?.steeringWheelRad ?? 0}
                  getDoorOpen={() => henziaRefs.remoteVehicles.get(id)?.doorOpen ?? 0}
                />
              </Suspense>
            </group>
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
          </>
        )}

        {localThiefOp && (
          <group position={[-0.346, 0.0, -0.025]} rotation={[0, Math.PI, 0]} scale={0.88}>
            <Suspense fallback={null}>
              <OperativeAvatar
                operative={localThiefOp}
                showLabel={false}
                drivingMode
                getSteeringWheelRad={() => henziaRefs.steeringWheelRad}
                getDoorOpen={() => henziaRefs.remoteVehicles.get(id)?.doorOpen ?? 0}
              />
            </Suspense>
          </group>
        )}

        {/* Right-Hand Passenger Bucket Seat (allows a 2nd player to ride inside a friend's Ferrari 458 Spider!) */}
        {passengerOp && (
          <group position={[0.346, 0.0, -0.025]} rotation={[0, Math.PI, 0]} scale={0.88}>
            <Suspense fallback={null}>
              <OperativeAvatar operative={passengerOp} showLabel={false} forcedAnimState="PassengerSeat" />
            </Suspense>
            {!passengerIsLocal && (
              <Html position={[0, 2.25, 0]} center distanceFactor={28} style={{ pointerEvents: 'none' }}>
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
                  {passengerOp.name}
                </div>
              </Html>
            )}
          </group>
        )}
      </group>

      {/* Remote player's real animated character when walking/crouching on foot! */}
      {isOnFoot && (
        <>
          <Suspense fallback={null}>
            <OperativeAvatar operative={operativeRef.current} showLabel={false} />
          </Suspense>
          <group ref={footLabelRef}>
            <Html center distanceFactor={22} style={{ pointerEvents: 'none' }}>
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
        </>
      )}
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

/** Real online multiplayer Ferraris + On-Foot Operatives + Waypoint only (ZERO fake bot traffic cars!) */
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
