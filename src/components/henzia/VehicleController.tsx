import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { henziaRefs } from '../../game/henziaRefs';
import { CAR_PAINTS, useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';
import { worldRefs } from '../../game/worldRefs';
import { soundEngine } from '../../game/sound';
import {
  checkHelicopterBuildingCollision,
  getDistrictName,
  HENZIA_MISSIONS,
  HERO_CAR_SPAWN,
  resolveWorldCollisions,
  sampleWorldGround,
  SurfaceType,
} from '../../game/henziaWorld';

/** Exact visual surface height matching rendered road ribbons, bridge deck, sidewalks & terrain */
function sampleVisualSurface(wx: number, wz: number): { y: number; surface: SurfaceType } {
  const g = sampleWorldGround(wx, wz);
  const deckOffset =
    g.surface === 'bridge'
      ? 0.082
      : g.surface === 'highway'
      ? 0.076
      : g.surface === 'road'
      ? 0.048
      : g.surface === 'sidewalk'
      ? 0.012
      : 0.020;
  return { y: Math.max(-0.35, g.y + deckOffset), surface: g.surface };
}

// Authentic Ferrari 458 Italia 7-Speed F1-DCT Redline Speeds per Gear (9,000 RPM Redline!)
const FERRARI_GEAR_MAX_KMH = [0, 64, 102, 145, 192, 242, 294, 352];
import { henziaAudio } from '../../game/henziaAudio';
import { chatFocusBridge } from '../../game/chatStore';
import { syncHelicopterOccupants } from '../../game/henziaMultiplayer';
import { CAR_MODEL_SPECS, HenziaSupercar, SupercarHandle } from './HenziaSupercar';
import { AnimState, OperativeAvatar } from '../OperativeAvatar';
import { Operative } from '../../game/types';

const WHEEL_RADIUS = 0.358;
const MAX_FORWARD_MS = 82;   // ~295 km/h
const MAX_NITRO_MS = 96;     // ~345 km/h
const MAX_REVERSE_MS = -17;  // ~61 km/h

const WALK_SPEED = 4.35;
const SPRINT_SPEED = 6.65;
const CROUCH_SPEED = 2.25;
const JUMP_IMPULSE = 6.6;
const GRAVITY = -19.5;
const STAND_EYE_HEIGHT = 1.62;
const CROUCH_EYE_HEIGHT = 1.04;

const SMOKE_COUNT = 26;

/**
 * HENZIA Flagship Controller — 100% Unified with henziMurders + Authentic GTA VI Camera & Physics:
 * - Locked GTA VI Chase Camera (anchored rigidly to carPos -> NEVER drags backward at 300 km/h!)
 * - Exact henziMurders Pointer Lock, Mouse Sensitivity, FOV, Escape Menu, Free Cursor (G), First/Third Person (V)
 * - Real 2-bone analytical IK animated walking & crouching player (OperativeAvatar + Crouch C + Jump Space + Footsteps!)
 * - Full henziMurders Mobile Touch Thumbstick & Look integration!
 */
export function VehicleController() {
  const { camera, gl } = useThree();
  const mode = useHenziaStore((s) => s.mode);
  const carPaintId = useHenziaStore((s) => s.carPaintId);
  const headlightsOn = useHenziaStore((s) => s.headlightsOn);
  const remotePlayerIds = useHenziaStore((s) => s.remotePlayerIds);

  const playerId = useGameStore((s) => s.playerId);
  const playerName = useGameStore((s) => s.playerName);
  const playerAccent = useGameStore((s) => s.playerAccent);
  const playerCrouching = useGameStore((s) => s.playerCrouching);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const escapeMenuOpen = useGameStore((s) => s.escapeMenuOpen);
  const fov = useGameStore((s) => s.fov);
  const respawnNonce = useGameStore((s) => s.respawnNonce);

  const paint = CAR_PAINTS.find((p) => p.id === carPaintId) ?? CAR_PAINTS[0];

  const carGroupRef = useRef<THREE.Group>(null);
  const supercarRef = useRef<SupercarHandle>(null);
  const smokeInstRef = useRef<THREE.InstancedMesh>(null);

  // Zero-rerender mutable Operative object read directly by OperativeAvatar.useFrame at 60+ FPS!
  const localOperativeRef = useRef({
    id: playerId,
    name: playerName,
    role: 'innocent' as const,
    isBot: false,
    alive: true,
    position: [HERO_CAR_SPAWN.x - 2.6, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z] as [number, number, number],
    yaw: 0,
    speed: 0,
    weaponEquipped: false,
    crouching: playerCrouching,
    grounded: true,
    velY: 0,
    accessory: 'none' as const,
    suitAccent: playerAccent,
  });
  localOperativeRef.current.id = playerId;
  localOperativeRef.current.name = playerName;
  localOperativeRef.current.crouching = playerCrouching;
  localOperativeRef.current.suitAccent = playerAccent;

  const syncLocalOp = (x: number, y: number, z: number, yaw: number, speed: number, grounded: boolean, velY: number) => {
    const op = localOperativeRef.current;
    op.position[0] = x;
    op.position[1] = y;
    op.position[2] = z;
    op.yaw = yaw;
    op.speed = speed;
    op.grounded = grounded;
    op.velY = velY;
  };

  // Unified GTA VI Door-Opening & Boarding/Exiting Cinematic Sequence State
  // Covers ALL vehicles & ALL seats: Own Ferrari (Driver), Friend's Ferrari (Passenger), & ALL 4 Helicopters (Seats 0/1/2)!
  const [vehicleTrans, setVehicleTrans] = useState<'none' | 'entering' | 'exiting'>('none');
  const [transSeated, setTransSeated] = useState(false);
  const [transClip, setTransClip] = useState<AnimState | null>(null);
  const [transScale, setTransScale] = useState(1.0);
  const transRef = useRef<{
    kind: 'none' | 'entering' | 'exiting';
    targetKind: 'own_car' | 'parked_car' | 'friend_car' | 'heli';
    targetId: string | null;
    targetSeatIdx: number;
    t: number;
    startPos: THREE.Vector3;
    doorPos: THREE.Vector3;
    seatPos: THREE.Vector3;
    startYaw: number;
    doorYaw: number;
    seatYaw: number;
    openSfxPlayed: boolean;
    closeSfxPlayed: boolean;
    seatedSwitched: boolean;
  }>({
    kind: 'none',
    targetKind: 'own_car',
    targetId: null,
    targetSeatIdx: 0,
    t: 0,
    startPos: new THREE.Vector3(),
    doorPos: new THREE.Vector3(),
    seatPos: new THREE.Vector3(),
    startYaw: 0,
    doorYaw: 0,
    seatYaw: 0,
    openSfxPlayed: false,
    closeSfxPlayed: false,
    seatedSwitched: false,
  });

  const smokePool = useMemo(
    () =>
      Array.from({ length: SMOKE_COUNT }, () => ({
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.65,
      })),
    []
  );
  const smokeCursorRef = useRef(0);
  const smokeDummy = useMemo(() => new THREE.Object3D(), []);

  // Input & camera refs
  const keys = useRef<Record<string, boolean>>({});
  const isDraggingLook = useRef(false);
  const lastDragPos = useRef({ x: 0, y: 0 });
  const lastUnlockAt = useRef(0);
  const skipNextUnlockMenu = useRef(false);
  const suppressAutoMenuUntil = useRef(0);
  const unlockMenuTimerRef = useRef<number | null>(null);

  // GTA VI / Roblox Spherical Orbit Camera Angles (ZERO up/down inversion! Negative pitch = slightly looking down!)
  const camYawRef = useRef(HERO_CAR_SPAWN.yaw);
  const camPitchRef = useRef(-0.14);
  const lastManualLookAt = useRef(0);
  const smoothCamBaseY = useRef(HERO_CAR_SPAWN.y);
  const smoothLaunchKick = useRef(0);
  const nitroDepletedRef = useRef(false);
  const nitroCooldownRef = useRef(0);

  // On-foot player physics & footsteps
  const footVelY = useRef(0);
  const footGrounded = useRef(true);
  const currentEyeHeight = useRef(STAND_EYE_HEIGHT);
  const footBobPhase = useRef(0);
  const footStepTimer = useRef(0);

  // Car steering angular acceleration & suspension pitch smoothing (ZERO vertical bounce!)
  const prevSpeedRef = useRef(0);
  const steerVelRef = useRef(0);
  const wheelSpinVelRef = useRef(0);
  const smoothPitchRef = useRef(0);
  const pitchVelRef = useRef(0);
  const smoothRollRef = useRef(0);
  const smoothNormalRef = useRef(new THREE.Vector3(0, 1, 0));
  const prevDistCheckRef = useRef(0);
  const activeGearRef = useRef(1);
  const shiftBlipRef = useRef(0);
  const lastCrashSfxAt = useRef(0);

  const tmpNormal = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpAlign = useMemo(() => new THREE.Quaternion(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpLookTarget = useMemo(() => new THREE.Vector3(), []);
  const tmpFrontVec = useMemo(() => new THREE.Vector3(), []);
  const tmpRightVec = useMemo(() => new THREE.Vector3(), []);
  const tmpCarQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpWheelLocal = useMemo(() => new THREE.Vector3(), []);

  // Reset car & player cleanly when clicking Respawn in EscapeMenu
  useEffect(() => {
    henziaRefs.carPos.set(HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z);
    henziaRefs.carVel.set(0, 0, 0);
    henziaRefs.carYaw = HERO_CAR_SPAWN.yaw;
    henziaRefs.speedMs = 0;
    henziaRefs.speedKmh = 0;
    henziaRefs.carPitch = 0;
    henziaRefs.carRoll = 0;
    henziaRefs.footPos.set(HERO_CAR_SPAWN.x - 2.6, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z);
    henziaRefs.footYaw = HERO_CAR_SPAWN.yaw;
    henziaRefs.footSpeed = 0;
    camYawRef.current = HERO_CAR_SPAWN.yaw;
    camPitchRef.current = -0.14;
    smoothCamBaseY.current = HERO_CAR_SPAWN.y;
    nitroDepletedRef.current = false;
    nitroCooldownRef.current = 0;
    activeGearRef.current = 1;
    shiftBlipRef.current = 0;
    henziaRefs.doorOpen = 0;
    henziaRefs.doorOpenR = 0;
    henziaRefs.boardingCarId = null;
    henziaRefs.boardingCarDoorR = 0;
    transRef.current.kind = 'none';
    setVehicleTrans('none');
    setTransSeated(false);
    setTransClip(null);
    setTransScale(1.0);
    useHenziaStore.getState().setMode('driving', null, 0);
    syncHelicopterOccupants();
  }, [respawnNonce]);

  // Unified GTA VI Proximity-Only Enter / Exit Trigger (`F` / `E` & Mobile button — NEVER teleports a car!)
  const triggerVehicleToggleRef = useRef<() => void>(() => {});
  triggerVehicleToggleRef.current = () => {
    if (transRef.current.kind !== 'none') return;
    const st = useGameStore.getState();
    const hz = useHenziaStore.getState();
    henziaAudio.unlock();
    st.setPlayerCrouching(false);

    // Helper: compute live world door & seat anchors for ANY vehicle (own Ferrari, parked AMG/Lambo/Porsche, friend Ferrari, or any Helicopter seat!)
    const computeLiveAnchors = (
      tKind: 'own_car' | 'parked_car' | 'friend_car' | 'heli',
      tId: string | null,
      seatIdx: number,
      outSeat: THREE.Vector3,
      outDoor: THREE.Vector3
    ): { vehicleYaw: number; seatedClip: AnimState; seatScale: number } => {
      if (tKind === 'own_car') {
        const yw = henziaRefs.carYaw;
        const lx = -Math.cos(yw);
        const lz = Math.sin(yw);
        const fx = -Math.sin(yw);
        const fz = -Math.cos(yw);
        outSeat.set(henziaRefs.carPos.x + lx * 0.346 - fx * 0.025, henziaRefs.carPos.y, henziaRefs.carPos.z + lz * 0.346 - fz * 0.025);
        const sd = resolveWorldCollisions(henziaRefs.carPos.x + lx * 1.58 - fx * 0.14, henziaRefs.carPos.z + lz * 1.58 - fz * 0.14, 0.52);
        outDoor.set(sd.x, Math.max(0.05, sampleVisualSurface(sd.x, sd.z).y), sd.z);
        return { vehicleYaw: yw, seatedClip: 'Drive', seatScale: 0.88 };
      }
      if (tKind === 'parked_car') {
        const pc = tId ? henziaRefs.parkedCars.find((item) => item.id === tId) : null;
        const spec = CAR_MODEL_SPECS[pc?.modelKey ?? 'g63'];
        const px = pc ? pc.x : henziaRefs.focusPos.x;
        const py = pc ? pc.y : henziaRefs.focusPos.y;
        const pz = pc ? pc.z : henziaRefs.focusPos.z;
        const yw = pc ? pc.yaw : henziaRefs.focusYaw;
        const rx = Math.cos(yw);
        const rz = -Math.sin(yw);
        const fx = -Math.sin(yw);
        const fz = -Math.cos(yw);
        const [sx, sy, sz] = spec.seatDriver;
        outSeat.set(px + rx * sx - fx * sz, py + sy, pz + rz * sx - fz * sz);
        const sd = resolveWorldCollisions(px - rx * spec.doorOffsetX - fx * 0.14, pz - rz * spec.doorOffsetX - fz * 0.14, 0.52);
        outDoor.set(sd.x, Math.max(0.05, sampleVisualSurface(sd.x, sd.z).y), sd.z);
        return { vehicleYaw: yw, seatedClip: 'Drive', seatScale: 0.88 };
      }
      if (tKind === 'friend_car') {
        const rv = tId ? henziaRefs.remoteVehicles.get(tId) : null;
        const cx = rv ? rv.carX : henziaRefs.focusPos.x;
        const cy = rv ? rv.carY : henziaRefs.focusPos.y;
        const cz = rv ? rv.carZ : henziaRefs.focusPos.z;
        const yw = rv ? rv.carYaw : henziaRefs.focusYaw;
        const rx = Math.cos(yw);
        const rz = -Math.sin(yw);
        const fx = -Math.sin(yw);
        const fz = -Math.cos(yw);
        outSeat.set(cx + rx * 0.346 - fx * 0.025, cy, cz + rz * 0.346 - fz * 0.025);
        const sd = resolveWorldCollisions(cx + rx * 1.62 - fx * 0.14, cz + rz * 1.62 - fz * 0.14, 0.52);
        outDoor.set(sd.x, Math.max(0.05, sampleVisualSurface(sd.x, sd.z).y), sd.z);
        return { vehicleYaw: yw, seatedClip: 'PassengerSeat', seatScale: 0.88 };
      }
      // Helicopter (3 seats: 0=Pilot front-right, 1=Co-Pilot front-left, 2=Rear Cabin left)
      const h = tId ? henziaRefs.helicopters.find((item) => item.id === tId) : null;
      const hx = h ? h.x : henziaRefs.focusPos.x;
      const hy = h ? h.y : henziaRefs.focusPos.y;
      const hzP = h ? h.z : henziaRefs.focusPos.z;
      const yw = h ? h.yaw : henziaRefs.focusYaw;
      const rx = Math.cos(yw);
      const rz = -Math.sin(yw);
      const fx = -Math.sin(yw);
      const fz = -Math.cos(yw);
      const localSeat =
        seatIdx === 0 ? [0.44, 0.80, -2.42] : seatIdx === 1 ? [-0.44, 0.80, -2.42] : [0.0, 0.80, -1.32];
      // Transform local [sx, sy, sz] where +X=right, -Z=forward into world space:
      const fwdDist = -localSeat[2];
      outSeat.set(hx + rx * localSeat[0] + fx * fwdDist, hy + localSeat[1], hzP + rz * localSeat[0] + fz * fwdDist);
      const sideSign = seatIdx === 0 ? 1 : -1;
      const doorFwd = seatIdx === 2 ? 1.35 : 2.15;
      const sd = resolveWorldCollisions(hx + rx * (sideSign * 2.15) + fx * doorFwd, hzP + rz * (sideSign * 2.15) + fz * doorFwd, 0.55);
      const gY = Math.max(0.05, sampleVisualSurface(sd.x, sd.z).y);
      outDoor.set(sd.x, Math.max(gY, hy), sd.z);
      return { vehicleYaw: yw, seatedClip: seatIdx === 0 ? 'HeliPilot' : 'PassengerSeat', seatScale: 0.84 };
    };

    // A. EXIT FROM CURRENT CAR (Own Ferrari OR Parked AMG G63 / Aventador / Porsche 918) -> full hinged left door exit animation!
    if (hz.mode === 'driving') {
      const tr = transRef.current;
      const isParked = Boolean(hz.activeRideTargetId);
      const tKind: 'own_car' | 'parked_car' = isParked ? 'parked_car' : 'own_car';
      const info = computeLiveAnchors(tKind, hz.activeRideTargetId, 0, tr.seatPos, tr.doorPos);
      tr.kind = 'exiting';
      tr.targetKind = tKind;
      tr.targetId = hz.activeRideTargetId;
      tr.targetSeatIdx = 0;
      tr.t = 0;
      tr.startPos.copy(tr.seatPos);
      tr.startYaw = info.vehicleYaw + Math.PI;
      tr.seatYaw = info.vehicleYaw + Math.PI;
      tr.doorYaw = info.vehicleYaw + Math.PI;
      tr.openSfxPlayed = false;
      tr.closeSfxPlayed = false;
      tr.seatedSwitched = false;
      setTransSeated(true);
      setTransClip('Drive');
      setTransScale(0.88);
      syncLocalOp(tr.seatPos.x, tr.seatPos.y, tr.seatPos.z, tr.seatYaw, 0, true, 0);
      setVehicleTrans('exiting');
      return;
    }

    // B. EXIT FROM FRIEND'S FERRARI (Passenger right door) -> full hinged right door exit animation!
    if (hz.mode === 'car_passenger') {
      const tr = transRef.current;
      const info = computeLiveAnchors('friend_car', hz.activeRideTargetId, 1, tr.seatPos, tr.doorPos);
      tr.kind = 'exiting';
      tr.targetKind = 'friend_car';
      tr.targetId = hz.activeRideTargetId;
      tr.targetSeatIdx = 1;
      tr.t = 0;
      tr.startPos.copy(tr.seatPos);
      tr.startYaw = info.vehicleYaw + Math.PI;
      tr.seatYaw = info.vehicleYaw + Math.PI;
      tr.doorYaw = info.vehicleYaw + Math.PI;
      tr.openSfxPlayed = false;
      tr.closeSfxPlayed = false;
      tr.seatedSwitched = false;
      setTransSeated(true);
      setTransClip('PassengerSeat');
      setTransScale(0.88);
      syncLocalOp(tr.seatPos.x, tr.seatPos.y, tr.seatPos.z, tr.seatYaw, 0, true, 0);
      setVehicleTrans('exiting');
      return;
    }

    // C. EXIT FROM HELICOPTER (Pilot or Passenger) -> full side cabin door exit animation (or mid-air bailout!)
    if (hz.mode === 'heli_pilot' || hz.mode === 'heli_passenger') {
      const h = hz.activeRideTargetId ? henziaRefs.helicopters.find((x) => x.id === hz.activeRideTargetId) : null;
      const groundAtHeli = h ? Math.max(0.05, sampleVisualSurface(h.x, h.z).y) : 1.6;
      const midAirBailout = Boolean(h && h.y > groundAtHeli + 1.8);

      if (midAirBailout && h) {
        // Mid-air bailout: swing cabin door open & drop cleanly into free-fall!
        const sideSign = hz.activeSeatIdx === 0 ? 1 : -1;
        if (sideSign > 0) h.doorOpenR = 1;
        else h.doorOpenL = 1;
        const sideX = Math.cos(h.yaw) * sideSign;
        const sideZ = -Math.sin(h.yaw) * sideSign;
        const ex = h.x + sideX * 2.6;
        const ez = h.z + sideZ * 2.6;
        henziaRefs.footPos.set(ex, h.y + 0.5, ez);
        henziaRefs.footYaw = h.yaw + Math.PI;
        henziaRefs.footSpeed = 0;
        footVelY.current = -1.2;
        footGrounded.current = false;
        syncLocalOp(ex, h.y + 0.5, ez, henziaRefs.footYaw, 0, false, -1.2);
        henziaAudio.playDoorOpen();
        hz.setMode('on_foot', null, 0);
        syncHelicopterOccupants();
        return;
      }

      const tr = transRef.current;
      const info = computeLiveAnchors('heli', hz.activeRideTargetId, hz.activeSeatIdx, tr.seatPos, tr.doorPos);
      tr.kind = 'exiting';
      tr.targetKind = 'heli';
      tr.targetId = hz.activeRideTargetId;
      tr.targetSeatIdx = hz.activeSeatIdx;
      tr.t = 0;
      tr.startPos.copy(tr.seatPos);
      tr.startYaw = info.vehicleYaw + Math.PI;
      tr.seatYaw = info.vehicleYaw + Math.PI;
      tr.doorYaw = info.vehicleYaw + Math.PI;
      tr.openSfxPlayed = false;
      tr.closeSfxPlayed = false;
      tr.seatedSwitched = false;
      setTransSeated(true);
      setTransClip(info.seatedClip);
      setTransScale(0.84);
      syncLocalOp(tr.seatPos.x, tr.seatPos.y, tr.seatPos.z, tr.seatYaw, 0, true, 0);
      setVehicleTrans('exiting');
      return;
    }

    // D. ON FOOT -> STRICT PROXIMITY BOARDING WITH FULL GTA VI DOOR-OPENING & CLIMB-IN ANIMATION FOR ALL VEHICLES!
    const fx = henziaRefs.footPos.x;
    const fy = henziaRefs.footPos.y;
    const fz = henziaRefs.footPos.z;

    type Candidate =
      | { kind: 'own_car'; dist: number }
      | { kind: 'parked_car'; dist: number; carId: string }
      | { kind: 'friend_car'; dist: number; friendId: string }
      | { kind: 'heli'; dist: number; heliId: string; seatIdx: number };

    let best: Candidate | null = null;

    const dOwn = Math.hypot(fx - henziaRefs.carPos.x, fz - henziaRefs.carPos.z);
    if (dOwn <= 4.3) {
      best = { kind: 'own_car', dist: dOwn };
    }

    // Check 3 Brand-New Parked Roadside Cars (Mercedes-AMG G63, Lamborghini Aventador, Porsche 918 Spyder!)
    for (let i = 0; i < henziaRefs.parkedCars.length; i++) {
      const pc = henziaRefs.parkedCars[i];
      const dParked = Math.hypot(fx - pc.x, fz - pc.z);
      if (dParked <= 4.6 && (!best || dParked < best.dist)) {
        best = { kind: 'parked_car', dist: dParked, carId: pc.id };
      }
    }

    for (const rv of henziaRefs.remoteVehicles.values()) {
      const dFriend = Math.hypot(fx - rv.carX, fz - rv.carZ);
      if (dFriend <= 4.6 && (!best || dFriend < best.dist)) {
        let taken = false;
        for (const other of henziaRefs.remoteVehicles.values()) {
          if (other.mode === 'car_passenger' && other.rideTargetId === rv.id) taken = true;
        }
        if (!taken) {
          best = { kind: 'friend_car', dist: dFriend, friendId: rv.id };
        }
      }
    }

    syncHelicopterOccupants();
    for (let i = 0; i < henziaRefs.helicopters.length; i++) {
      const h = henziaRefs.helicopters[i];
      if (h.destroyed) continue;
      const dHeli = Math.hypot(fx - h.x, fy - h.y, fz - h.z);
      if (dHeli <= 6.4 && (!best || dHeli < best.dist)) {
        const freeSeat = !h.pilotId ? 0 : !h.seat1Id ? 1 : !h.seat2Id ? 2 : -1;
        if (freeSeat !== -1) {
          best = { kind: 'heli', dist: dHeli, heliId: h.id, seatIdx: freeSeat };
        }
      }
    }

    if (!best) return; // Far from any vehicle -> F does NOTHING!

    const tKind = best.kind;
    const tId =
      best.kind === 'parked_car'
        ? best.carId
        : best.kind === 'friend_car'
        ? best.friendId
        : best.kind === 'heli'
        ? best.heliId
        : null;
    const tSeat = best.kind === 'friend_car' ? 1 : best.kind === 'heli' ? best.seatIdx : 0;

    const tr = transRef.current;
    const info = computeLiveAnchors(tKind, tId, tSeat, tr.seatPos, tr.doorPos);
    tr.kind = 'entering';
    tr.targetKind = tKind;
    tr.targetId = tId;
    tr.targetSeatIdx = tSeat;
    tr.t = 0;
    tr.startPos.copy(henziaRefs.footPos);
    tr.startYaw = henziaRefs.footYaw;
    tr.doorYaw = Math.atan2(tr.seatPos.x - tr.doorPos.x, tr.seatPos.z - tr.doorPos.z);
    tr.seatYaw = info.vehicleYaw + Math.PI;
    tr.openSfxPlayed = false;
    tr.closeSfxPlayed = false;
    tr.seatedSwitched = false;
    setTransSeated(false);
    setTransClip('Walk');
    setTransScale(1.0);
    setVehicleTrans('entering');
  };

  // Dedicated `R` Key — Respawn / Summon Personal Ferrari 458 cleanly nearby upright on the road!
  const triggerCarRespawnRef = useRef<() => void>(() => {});
  triggerCarRespawnRef.current = () => {
    if (transRef.current.kind !== 'none') return;
    const hz = useHenziaStore.getState();
    henziaAudio.unlock();
    if (hz.mode === 'driving') {
      const safe = resolveWorldCollisions(henziaRefs.carPos.x, henziaRefs.carPos.z, 2.2);
      henziaRefs.carPos.set(safe.x, sampleVisualSurface(safe.x, safe.z).y, safe.z);
      henziaRefs.speedMs = 0;
      henziaRefs.speedKmh = 0;
      henziaRefs.carVel.set(0, 0, 0);
      henziaRefs.carPitch = 0;
      henziaRefs.carRoll = 0;
      smoothPitchRef.current = 0;
      smoothRollRef.current = 0;
    } else if (hz.mode === 'on_foot') {
      const fwdX = -Math.sin(camYawRef.current);
      const fwdZ = -Math.cos(camYawRef.current);
      const targetX = henziaRefs.footPos.x + fwdX * 4.2;
      const targetZ = henziaRefs.footPos.z + fwdZ * 4.2;
      const safe = resolveWorldCollisions(targetX, targetZ, 2.2);
      henziaRefs.carPos.set(safe.x, sampleVisualSurface(safe.x, safe.z).y, safe.z);
      henziaRefs.carYaw = camYawRef.current + Math.PI * 0.5;
      henziaRefs.speedMs = 0;
      henziaRefs.speedKmh = 0;
      henziaRefs.carVel.set(0, 0, 0);
      henziaRefs.carPitch = 0;
      henziaRefs.carRoll = 0;
      henziaAudio.playIgnitionBark();
    }
  };

  useEffect(() => {
    henziaRefs.requestVehicleToggle = () => triggerVehicleToggleRef.current();
    henziaRefs.requestCarRespawn = () => triggerCarRespawnRef.current();
    return () => {
      henziaRefs.requestVehicleToggle = null;
      henziaRefs.requestCarRespawn = null;
    };
  }, []);

  // Clear stuck inputs when EscapeMenu or World Map opens
  const worldMapOpen = useHenziaStore((s) => s.worldMapOpen);
  useEffect(() => {
    if (escapeMenuOpen || worldMapOpen) {
      keys.current = {};
      isDraggingLook.current = false;
      worldRefs.mobileInput.joyX = 0;
      worldRefs.mobileInput.joyY = 0;
      henziaRefs.touchInput.throttle = 0;
      henziaRefs.touchInput.brake = 0;
      henziaRefs.touchInput.steer = 0;
      henziaRefs.touchInput.handbrake = false;
    }
    if (escapeMenuOpen && useHenziaStore.getState().worldMapOpen) {
      useHenziaStore.getState().setWorldMapOpen(false);
    }
  }, [escapeMenuOpen, worldMapOpen]);

  // Keyboard + henziMurders exact Pointer Lock / Escape / Free Cursor / Crouch / Vehicle toggle
  useEffect(() => {
    const clearAllKeys = () => {
      keys.current = {};
      isDraggingLook.current = false;
    };

    const lockEscapeKeyboard = () => {
      try {
        if (document.fullscreenElement) {
          const kb = (navigator as Navigator & { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard;
          kb?.lock?.(['Escape']).catch(() => {});
        }
      } catch {
        // ignore
      }
    };

    const safeRequestLock = () => {
      try {
        const res = gl.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // ignore
      }
    };

    const restoreFullscreenIfWanted = () => {
      const st = useGameStore.getState();
      if (st.wantsFullscreen && !document.fullscreenElement) {
        try {
          const el = document.documentElement as HTMLElement & {
            webkitRequestFullscreen?: () => Promise<void> | void;
          };
          const res = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
          if (res && typeof (res as Promise<void>).then === 'function') {
            (res as Promise<void>).then(lockEscapeKeyboard).catch(() => {});
          }
        } catch {
          // ignore
        }
      } else {
        lockEscapeKeyboard();
      }
    };

    lockEscapeKeyboard();

    const onKeyDown = (e: KeyboardEvent) => {
      // Never pop Escape Menu on screenshots (Win+Shift+S / PrintScreen), Alt+Tab, Meta, or Slash chat!
      if (
        e.code === 'PrintScreen' ||
        e.code === 'MetaLeft' ||
        e.code === 'MetaRight' ||
        e.code === 'AltLeft' ||
        e.code === 'AltRight' ||
        e.code === 'Slash' ||
        e.key === '/' ||
        e.metaKey ||
        e.altKey
      ) {
        suppressAutoMenuUntil.current = performance.now() + 1200;
        if (e.code === 'Slash' || e.key === '/') return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const st = useGameStore.getState();
      const hz = useHenziaStore.getState();
      henziaAudio.unlock();

      if (e.code === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (performance.now() - lastUnlockAt.current < 160) return;

        // If the GTA VI expanded world map is open, Escape cleanly closes the map first!
        if (hz.worldMapOpen) {
          hz.setWorldMapOpen(false);
          restoreFullscreenIfWanted();
          safeRequestLock();
          return;
        }

        const nextOpen = !st.escapeMenuOpen;
        if (nextOpen) {
          clearAllKeys();
          st.setFreeCursor(false);
          st.setEscapeMenuOpen(true);
          if (document.pointerLockElement) {
            skipNextUnlockMenu.current = true;
            document.exitPointerLock?.();
          }
        } else {
          st.setEscapeMenuOpen(false);
          st.setFreeCursor(false);
          restoreFullscreenIfWanted();
          safeRequestLock();
        }
        return;
      }

      if (st.escapeMenuOpen) {
        if (e.repeat) return;
        if (e.code === 'KeyL') {
          clearAllKeys();
          st.leaveServer();
        } else if (e.code === 'KeyR') {
          clearAllKeys();
          st.respawnLocalPlayer();
          restoreFullscreenIfWanted();
          safeRequestLock();
        }
        return;
      }

      // M key toggles the GTA VI Expanded 60% Full World Map!
      if (e.code === 'KeyM') {
        if (e.repeat) return;
        e.preventDefault();
        if (hz.worldMapOpen) {
          hz.setWorldMapOpen(false);
          restoreFullscreenIfWanted();
          safeRequestLock();
        } else {
          clearAllKeys();
          hz.setWorldMapOpen(true);
          if (document.pointerLockElement) {
            skipNextUnlockMenu.current = true;
            document.exitPointerLock?.();
          }
        }
        return;
      }

      if (hz.worldMapOpen) {
        return;
      }

      if (e.code === 'KeyG') {
        if (e.repeat) return;
        if (st.freeCursor) {
          st.setFreeCursor(false);
          skipNextUnlockMenu.current = false;
          safeRequestLock();
        } else {
          clearAllKeys();
          st.setFreeCursor(true);
          skipNextUnlockMenu.current = true;
          if (document.pointerLockElement) document.exitPointerLock?.();
        }
        return;
      }

      keys.current[e.code] = true;
      if (e.repeat) return;

      if (e.code === 'KeyF') {
        triggerVehicleToggleRef.current();
      } else if (e.code === 'KeyE' && hz.mode !== 'heli_pilot') {
        triggerVehicleToggleRef.current();
      } else if (e.code === 'KeyR') {
        triggerCarRespawnRef.current();
      } else if (e.code === 'KeyV') {
        st.toggleCameraMode();
      } else if (e.code === 'KeyC') {
        if (hz.mode === 'on_foot') {
          st.toggleCrouch();
        }
      } else if (e.code === 'KeyT') {
        hz.cycleTimeOfDay();
      } else if (e.code === 'KeyL') {
        hz.toggleHeadlights();
      } else if (e.code === 'Space' && hz.mode === 'on_foot') {
        if (st.playerCrouching) st.setPlayerCrouching(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };

    const suppressAutoMenu = () => {
      clearAllKeys();
      suppressAutoMenuUntil.current = performance.now() + 1400;
      if (unlockMenuTimerRef.current !== null) {
        window.clearTimeout(unlockMenuTimerRef.current);
        unlockMenuTimerRef.current = null;
      }
    };

    const onWindowBlur = () => suppressAutoMenu();
    const onVisibilityChange = () => {
      if (document.hidden) suppressAutoMenu();
    };
    const onPageHide = () => suppressAutoMenu();

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === gl.domElement;
      const st = useGameStore.getState();
      st.setPointerLocked(locked);

      if (unlockMenuTimerRef.current !== null) {
        window.clearTimeout(unlockMenuTimerRef.current);
        unlockMenuTimerRef.current = null;
      }

      if (locked) {
        skipNextUnlockMenu.current = false;
        if (st.freeCursor) st.setFreeCursor(false);
        return;
      }

      clearAllKeys();
      const now = performance.now();
      if (
        skipNextUnlockMenu.current ||
        chatFocusBridge.skipNextUnlockMenu ||
        chatFocusBridge.chatInputActive ||
        now < chatFocusBridge.suppressUnlockUntil ||
        now < suppressAutoMenuUntil.current ||
        document.hidden ||
        !document.hasFocus() ||
        st.freeCursor ||
        useHenziaStore.getState().worldMapOpen
      ) {
        skipNextUnlockMenu.current = false;
        chatFocusBridge.skipNextUnlockMenu = false;
        return;
      }

      // Defer 75ms so OS screenshot (Win+Shift+S), Alt+Tab, tab switch, or tab close ALWAYS triggers blur/hidden first
      // and NEVER pops up the Escape Menu! Only an intentional in-focus Escape press opens the menu.
      unlockMenuTimerRef.current = window.setTimeout(() => {
        unlockMenuTimerRef.current = null;
        const cur = useGameStore.getState();
        const t = performance.now();
        if (
          document.pointerLockElement === gl.domElement ||
          document.hidden ||
          !document.hasFocus() ||
          t < suppressAutoMenuUntil.current ||
          t < chatFocusBridge.suppressUnlockUntil ||
          chatFocusBridge.chatInputActive ||
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement ||
          cur.freeCursor ||
          useHenziaStore.getState().worldMapOpen
        ) {
          return;
        }
        if (cur.screen === 'in_server' && cur.sceneReady && !cur.escapeMenuOpen) {
          lastUnlockAt.current = t;
          cur.setEscapeMenuOpen(true);
        }
      }, 75);
    };

    const onMouseMove = (e: MouseEvent) => {
      const st = useGameStore.getState();
      const hz = useHenziaStore.getState();
      if (st.escapeMenuOpen || st.freeCursor || hz.worldMapOpen) return;
      const sens = 0.0006 + st.mouseSensitivity * 0.00032;
      const isVehCam = hz.mode !== 'on_foot';
      // 100% Exact Roblox Camera Pitch everywhere (ZERO up/down inversion!):
      //   Mouse UP (movementY < 0) -> camPitch INCREASES -> look UP toward sky & skyscrapers!
      //   Mouse DOWN (movementY > 0) -> camPitch DECREASES -> look DOWN toward car & street!
      const maxPitch = isVehCam ? 0.62 : 1.25;
      const minPitch = isVehCam ? -0.92 : -1.25;

      if (document.pointerLockElement === gl.domElement) {
        camYawRef.current -= e.movementX * sens;
        camPitchRef.current = Math.max(minPitch, Math.min(maxPitch, camPitchRef.current - e.movementY * sens));
        lastManualLookAt.current = performance.now();
      } else if (isDraggingLook.current) {
        const dx = e.clientX - lastDragPos.current.x;
        const dy = e.clientY - lastDragPos.current.y;
        lastDragPos.current = { x: e.clientX, y: e.clientY };
        camYawRef.current -= dx * (sens * 1.8);
        camPitchRef.current = Math.max(minPitch, Math.min(maxPitch, camPitchRef.current - dy * (sens * 1.6)));
        lastManualLookAt.current = performance.now();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const st = useGameStore.getState();
      if (st.escapeMenuOpen || !st.sceneReady || st.freeCursor || useHenziaStore.getState().worldMapOpen) return;
      if ((e.target as HTMLElement) !== gl.domElement) return;
      henziaAudio.unlock();

      if (document.pointerLockElement !== gl.domElement) {
        restoreFullscreenIfWanted();
        safeRequestLock();
        if (e.button === 0) {
          isDraggingLook.current = true;
          lastDragPos.current = { x: e.clientX, y: e.clientY };
        }
      }
    };

    const onMouseUp = () => {
      isDraggingLook.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (unlockMenuTimerRef.current !== null) {
        window.clearTimeout(unlockMenuTimerRef.current);
        unlockMenuTimerRef.current = null;
      }
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [gl]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const gs = useGameStore.getState();
    const hz = useHenziaStore.getState();
    const activePlay = !gs.escapeMenuOpen && !hz.worldMapOpen && gs.sceneReady;

    // 1. Consume Mobile Touch Camera Drag smoothly (exact Roblox non-inverted pitch!)
    const mob = worldRefs.mobileInput;
    if (activePlay && (mob.lookDeltaX !== 0 || mob.lookDeltaY !== 0)) {
      const touchSens = 0.0022 + gs.mouseSensitivity * 0.00052;
      const isVeh = hz.mode !== 'on_foot';
      const maxPitch = isVeh ? 0.62 : 1.25;
      const minPitch = isVeh ? -0.92 : -1.25;
      camYawRef.current -= mob.lookDeltaX * touchSens;
      camPitchRef.current = Math.max(
        minPitch,
        Math.min(maxPitch, camPitchRef.current - mob.lookDeltaY * touchSens)
      );
      mob.lookDeltaX = 0;
      mob.lookDeltaY = 0;
      lastManualLookAt.current = performance.now();
    }

    // ------------------------------------------------------------------------
    // 2. REALISTIC SUPERCAR PHYSICS (FORWARD, SMOOTH REVERSE, STEERING, DRIFT!)
    // ------------------------------------------------------------------------
    const k = keys.current;
    const touch = henziaRefs.touchInput;
    const inTrans = transRef.current.kind !== 'none';
    const drivingActive = activePlay && hz.mode === 'driving' && !inTrans;
    const joyGas = drivingActive && mob.joyY > 0.12 ? mob.joyY : 0;
    const joyBrake = drivingActive && mob.joyY < -0.12 ? -mob.joyY : 0;

    const rawThrottle = drivingActive ? Math.max(k.KeyW || k.ArrowUp ? 1 : 0, touch.throttle, joyGas) : 0;
    const rawBrake = drivingActive ? Math.max(k.KeyS || k.ArrowDown ? 1 : 0, touch.brake, joyBrake) : 0;
    const steerLeft = drivingActive ? (k.KeyA || k.ArrowLeft ? 1 : 0) : 0;
    const steerRight = drivingActive ? (k.KeyD || k.ArrowRight ? 1 : 0) : 0;
    const steerInput = Math.max(-1, Math.min(1, steerLeft - steerRight + touch.steer));
    const handbrake = drivingActive && Boolean(k.Space || touch.handbrake);
    const wantsBoost = drivingActive && Boolean(k.ShiftLeft || k.ShiftRight || touch.nitro);

    let speed = henziaRefs.speedMs;
    const absSpeed = Math.abs(speed);

    // Hysteresis-latched Nitro boost: NEVER flickers or shakes camera when holding Shift on empty tank!
    if (!wantsBoost) {
      if (henziaRefs.nitro >= 16) nitroDepletedRef.current = false;
    } else if (nitroDepletedRef.current && henziaRefs.nitro >= 32) {
      nitroDepletedRef.current = false;
    }
    const canBoost = wantsBoost && rawThrottle > 0.1 && !nitroDepletedRef.current && henziaRefs.nitro > 0.5;
    const nitroActive = canBoost;
    if (nitroActive) {
      henziaRefs.nitro = Math.max(0, henziaRefs.nitro - dt * 24);
      nitroCooldownRef.current = 0.85;
      if (henziaRefs.nitro <= 0.5) {
        henziaRefs.nitro = 0;
        nitroDepletedRef.current = true;
      }
    } else {
      if (nitroCooldownRef.current > 0) {
        nitroCooldownRef.current = Math.max(0, nitroCooldownRef.current - dt);
      } else if (!wantsBoost || nitroDepletedRef.current) {
        henziaRefs.nitro = Math.min(100, henziaRefs.nitro + dt * 11.0);
      }
    }
    henziaRefs.nitroActive = nitroActive;

    const maxSpeed = nitroActive ? MAX_NITRO_MS : MAX_FORWARD_MS;
    let braking = false;
    let reversing = false;

    if (rawThrottle > 0) {
      if (speed < -0.5) {
        speed = Math.min(0, speed + 36 * dt);
        braking = true;
      } else {
        const speedRatio = Math.max(0, speed / maxSpeed);
        const torque = (28.5 * (1.0 - speedRatio * 0.60) + (nitroActive ? 16.5 : 0)) * rawThrottle;
        speed = Math.min(maxSpeed, speed + torque * dt);
      }
    } else if (rawBrake > 0) {
      if (speed > 0.7) {
        speed = Math.max(0, speed - 38.0 * rawBrake * dt);
        braking = true;
      } else {
        speed = Math.max(MAX_REVERSE_MS, speed - 13.5 * rawBrake * dt);
        reversing = true;
      }
    } else {
      const drag = (0.42 + absSpeed * 0.014) * dt;
      if (Math.abs(speed) <= drag * 2) speed = 0;
      else speed -= Math.sign(speed) * (2.6 + absSpeed * 0.085) * dt;
    }

    if (handbrake && absSpeed > 0.5) {
      speed -= Math.sign(speed) * 14.5 * dt;
      braking = true;
    }

    const groundHere = sampleWorldGround(henziaRefs.carPos.x, henziaRefs.carPos.z);
    if (groundHere.surface === 'sand' || groundHere.surface === 'hills') {
      speed *= Math.max(0.92, 1 - dt * 0.45);
    } else if (groundHere.surface === 'water') {
      speed *= Math.max(0.85, 1 - dt * 2.2);
    }

    if (inTrans && absSpeed > 0.15) {
      // Smoothly bring Ferrari to a halt during door-opening exit animation!
      speed *= Math.max(0, 1 - dt * 7.5);
      if (Math.abs(speed) < 0.15) speed = 0;
      braking = true;
    }

    // ------------------------------------------------------------------------
    // 2A. UNIFIED GTA VI DOOR-OPENING + BOARDING / EXITING ANIMATION TIMELINE!
    //     Works identically for Own Ferrari (Driver), Friend's Ferrari (Passenger), AND ALL 4 Helicopters (3 Seats)!
    // ------------------------------------------------------------------------
    const tr = transRef.current;

    const refreshActiveTransAnchors = (): {
      vehYaw: number;
      seatedClip: AnimState;
      targetScale: number;
      applyDoor: (val: number) => void;
    } => {
      if (tr.targetKind === 'own_car') {
        const yw = henziaRefs.carYaw;
        const lx = -Math.cos(yw);
        const lz = Math.sin(yw);
        const fx = -Math.sin(yw);
        const fz = -Math.cos(yw);
        tr.seatPos.set(henziaRefs.carPos.x + lx * 0.346 - fx * 0.025, henziaRefs.carPos.y, henziaRefs.carPos.z + lz * 0.346 - fz * 0.025);
        const so = resolveWorldCollisions(henziaRefs.carPos.x + lx * 1.62 - fx * 0.14, henziaRefs.carPos.z + lz * 1.62 - fz * 0.14, 0.52);
        tr.doorPos.set(so.x, Math.max(0.05, sampleVisualSurface(so.x, so.z).y), so.z);
        return {
          vehYaw: yw,
          seatedClip: 'Drive',
          targetScale: 0.88,
          applyDoor: (v) => {
            henziaRefs.doorOpen = v;
          },
        };
      }
      if (tr.targetKind === 'parked_car') {
        const pc = tr.targetId ? henziaRefs.parkedCars.find((item) => item.id === tr.targetId) : null;
        const spec = CAR_MODEL_SPECS[pc?.modelKey ?? 'g63'];
        const px = pc ? pc.x : henziaRefs.focusPos.x;
        const py = pc ? pc.y : henziaRefs.focusPos.y;
        const pz = pc ? pc.z : henziaRefs.focusPos.z;
        const yw = pc ? pc.yaw : henziaRefs.focusYaw;
        const rx = Math.cos(yw);
        const rz = -Math.sin(yw);
        const fx = -Math.sin(yw);
        const fz = -Math.cos(yw);
        const [sx, sy, sz] = spec.seatDriver;
        tr.seatPos.set(px + rx * sx - fx * sz, py + sy, pz + rz * sx - fz * sz);
        const so = resolveWorldCollisions(px - rx * spec.doorOffsetX - fx * 0.14, pz - rz * spec.doorOffsetX - fz * 0.14, 0.52);
        tr.doorPos.set(so.x, Math.max(0.05, sampleVisualSurface(so.x, so.z).y), so.z);
        return {
          vehYaw: yw,
          seatedClip: 'Drive',
          targetScale: 0.88,
          applyDoor: (v) => {
            if (pc) pc.doorOpen = v;
          },
        };
      }
      if (tr.targetKind === 'friend_car') {
        const rv = tr.targetId ? henziaRefs.remoteVehicles.get(tr.targetId) : null;
        const cx = rv ? rv.carX : henziaRefs.focusPos.x;
        const cy = rv ? rv.carY : henziaRefs.focusPos.y;
        const cz = rv ? rv.carZ : henziaRefs.focusPos.z;
        const yw = rv ? rv.carYaw : henziaRefs.focusYaw;
        const rx = Math.cos(yw);
        const rz = -Math.sin(yw);
        const fx = -Math.sin(yw);
        const fz = -Math.cos(yw);
        tr.seatPos.set(cx + rx * 0.346 - fx * 0.025, cy, cz + rz * 0.346 - fz * 0.025);
        const so = resolveWorldCollisions(cx + rx * 1.66 - fx * 0.14, cz + rz * 1.66 - fz * 0.14, 0.52);
        tr.doorPos.set(so.x, Math.max(0.05, sampleVisualSurface(so.x, so.z).y), so.z);
        return {
          vehYaw: yw,
          seatedClip: 'PassengerSeat',
          targetScale: 0.88,
          applyDoor: (v) => {
            henziaRefs.boardingCarId = v > 0.005 ? tr.targetId : null;
            henziaRefs.boardingCarDoorR = v;
          },
        };
      }
      const h = tr.targetId ? henziaRefs.helicopters.find((item) => item.id === tr.targetId) : null;
      const hx = h ? h.x : henziaRefs.focusPos.x;
      const hy = h ? h.y : henziaRefs.focusPos.y;
      const hzP = h ? h.z : henziaRefs.focusPos.z;
      const yw = h ? h.yaw : henziaRefs.focusYaw;
      const rx = Math.cos(yw);
      const rz = -Math.sin(yw);
      const fx = -Math.sin(yw);
      const fz = -Math.cos(yw);
      const sIdx = tr.targetSeatIdx;
      const localSeat = sIdx === 0 ? [0.44, 0.80, -2.42] : sIdx === 1 ? [-0.44, 0.80, -2.42] : [0.0, 0.80, -1.32];
      const fwdDist = -localSeat[2];
      tr.seatPos.set(hx + rx * localSeat[0] + fx * fwdDist, hy + localSeat[1], hzP + rz * localSeat[0] + fz * fwdDist);
      const sideSign = sIdx === 0 ? 1 : -1;
      const doorFwd = sIdx === 2 ? 1.35 : 2.15;
      const so = resolveWorldCollisions(hx + rx * (sideSign * 2.18) + fx * doorFwd, hzP + rz * (sideSign * 2.18) + fz * doorFwd, 0.55);
      tr.doorPos.set(so.x, Math.max(0.05, sampleVisualSurface(so.x, so.z).y), so.z);
      return {
        vehYaw: yw,
        seatedClip: sIdx === 0 ? 'HeliPilot' : 'PassengerSeat',
        targetScale: 0.84,
        applyDoor: (v) => {
          if (!h) return;
          if (sideSign > 0) h.doorOpenR = v;
          else h.doorOpenL = v;
        },
      };
    };

    if (tr.kind === 'entering') {
      tr.t += dt;
      const info = refreshActiveTransAnchors();
      tr.seatYaw = info.vehYaw + Math.PI;
      tr.doorYaw = Math.atan2(tr.seatPos.x - tr.doorPos.x, tr.seatPos.z - tr.doorPos.z);

      // 0.00..0.38s: Walk smoothly right up to open vehicle door while hinged door swings open!
      // 0.38..0.90s: Duck into CrouchIdle -> climb over sill / up helicopter step -> settle into seat pose!
      // 0.90..1.24s: Seated inside vehicle while door pulls cleanly shut!
      const openCurve = THREE.MathUtils.smoothstep(tr.t, 0.03, 0.36);
      const closeCurve = THREE.MathUtils.smoothstep(tr.t, 0.92, 1.21);
      info.applyDoor(Math.max(0, Math.min(1, openCurve * (1 - closeCurve))));

      if (!tr.openSfxPlayed && tr.t >= 0.04) {
        tr.openSfxPlayed = true;
        henziaAudio.playDoorOpen();
      }
      if (!tr.closeSfxPlayed && tr.t >= 1.12) {
        tr.closeSfxPlayed = true;
        henziaAudio.playDoorClose();
        if (tr.targetKind === 'own_car' || tr.targetKind === 'parked_car') henziaAudio.playIgnitionBark();
      }

      if (tr.t < 0.38) {
        const u = THREE.MathUtils.smoothstep(tr.t, 0, 0.38);
        henziaRefs.footPos.lerpVectors(tr.startPos, tr.doorPos, u);
        let dy = tr.doorYaw - tr.startYaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        henziaRefs.footYaw = tr.startYaw + dy * u;
        henziaRefs.footSpeed = 2.6;
        setTransScale(1.0);
        syncLocalOp(henziaRefs.footPos.x, henziaRefs.footPos.y, henziaRefs.footPos.z, henziaRefs.footYaw, 2.6, true, 0);
      } else if (tr.t < 0.90) {
        const u = THREE.MathUtils.smoothstep(tr.t, 0.38, 0.90);
        if (u > 0.50 && !tr.seatedSwitched) {
          tr.seatedSwitched = true;
          setTransClip(info.seatedClip);
        } else if (u <= 0.50) {
          setTransClip('CrouchIdle');
        }
        henziaRefs.footPos.lerpVectors(tr.doorPos, tr.seatPos, u);
        // Natural step-over-sill / helicopter cabin step arc!
        henziaRefs.footPos.y += Math.sin(u * Math.PI) * (tr.targetKind === 'heli' ? 0.24 : 0.12);
        let dy = tr.seatYaw - tr.doorYaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        henziaRefs.footYaw = tr.doorYaw + dy * u;
        henziaRefs.footSpeed = 0;
        setTransScale(THREE.MathUtils.lerp(1.0, info.targetScale, u));
        syncLocalOp(henziaRefs.footPos.x, henziaRefs.footPos.y, henziaRefs.footPos.z, henziaRefs.footYaw, 0, true, 0);
      } else {
        // Seated inside vehicle while door slams shut!
        if (!transSeated) setTransSeated(true);
        setTransClip(info.seatedClip);
        setTransScale(info.targetScale);
        // For friend Ferrari or helicopter, commit seat mode right as door starts closing so character sits cleanly inside vehicle hierarchy!
        if (tr.targetKind === 'friend_car' && hz.mode !== 'car_passenger') {
          hz.setMode('car_passenger', tr.targetId, 1);
        } else if (tr.targetKind === 'parked_car' && hz.mode !== 'driving') {
          hz.setMode('driving', tr.targetId, 0);
        } else if (tr.targetKind === 'heli' && hz.mode === 'on_foot') {
          hz.setMode(tr.targetSeatIdx === 0 ? 'heli_pilot' : 'heli_passenger', tr.targetId, tr.targetSeatIdx);
          syncHelicopterOccupants();
        }
      }

      if (tr.t >= 1.24) {
        info.applyDoor(0);
        const doneKind = tr.targetKind;
        const doneId = tr.targetId;
        const doneSeat = tr.targetSeatIdx;
        tr.kind = 'none';
        setVehicleTrans('none');
        setTransSeated(false);
        setTransClip(null);
        setTransScale(1.0);
        if (doneKind === 'own_car') {
          henziaRefs.activeCarId = 'own';
          henziaRefs.activeCarModelKey = 'ferrari';
          camYawRef.current = henziaRefs.carYaw;
          camPitchRef.current = -0.14;
          hz.setMode('driving', null, 0);
        } else if (doneKind === 'parked_car' && doneId) {
          const pc = henziaRefs.parkedCars.find((c) => c.id === doneId);
          henziaRefs.activeCarId = doneId;
          henziaRefs.activeCarModelKey = pc?.modelKey ?? 'g63';
          henziaRefs.speedMs = pc?.speedMs ?? 0;
          henziaRefs.carVel.set(pc?.vx ?? 0, 0, pc?.vz ?? 0);
          camYawRef.current = pc?.yaw ?? info.vehYaw;
          camPitchRef.current = -0.14;
          hz.setMode('driving', doneId, 0);
        } else if (doneKind === 'friend_car') {
          camYawRef.current = info.vehYaw;
          camPitchRef.current = -0.14;
          hz.setMode('car_passenger', doneId, 1);
        } else {
          camYawRef.current = info.vehYaw;
          camPitchRef.current = -0.22;
          hz.setMode(doneSeat === 0 ? 'heli_pilot' : 'heli_passenger', doneId, doneSeat);
          syncHelicopterOccupants();
        }
      }
    } else if (tr.kind === 'exiting') {
      tr.t += dt;
      const info = refreshActiveTransAnchors();
      tr.seatYaw = info.vehYaw + Math.PI;

      const openCurve = THREE.MathUtils.smoothstep(tr.t, 0.02, 0.34);
      const closeCurve = THREE.MathUtils.smoothstep(tr.t, 0.84, 1.12);
      info.applyDoor(Math.max(0, Math.min(1, openCurve * (1 - closeCurve))));

      if (!tr.openSfxPlayed && tr.t >= 0.03) {
        tr.openSfxPlayed = true;
        henziaAudio.playDoorOpen();
      }
      if (!tr.closeSfxPlayed && tr.t >= 1.04) {
        tr.closeSfxPlayed = true;
        henziaAudio.playDoorClose();
      }

      if (tr.t >= 0.34 && !tr.seatedSwitched) {
        tr.seatedSwitched = true;
        henziaRefs.footPos.copy(tr.seatPos);
        henziaRefs.footYaw = tr.seatYaw;
        setTransClip(info.seatedClip);
        setTransScale(info.targetScale);
        syncLocalOp(tr.seatPos.x, tr.seatPos.y, tr.seatPos.z, tr.seatYaw, 0, true, 0);
        setTransSeated(false);
        // Release remote vehicle / helicopter seat smoothly right as character steps out into world!
        if (tr.targetKind !== 'own_car') {
          hz.setMode('on_foot', null, 0);
          syncHelicopterOccupants();
        }
      }

      if (tr.t >= 0.34 && tr.t < 0.86) {
        const u = THREE.MathUtils.smoothstep(tr.t, 0.34, 0.86);
        henziaRefs.footPos.lerpVectors(tr.seatPos, tr.doorPos, u);
        henziaRefs.footPos.y += Math.sin(u * Math.PI) * (tr.targetKind === 'heli' ? 0.22 : 0.12);
        henziaRefs.footYaw = tr.seatYaw;
        henziaRefs.footSpeed = u > 0.35 && u < 0.85 ? 1.8 : 0;

        if (u > 0.82) setTransClip('Idle');
        else if (u > 0.44) setTransClip('Walk');
        else if (u > 0.05) setTransClip('CrouchIdle');

        setTransScale(THREE.MathUtils.lerp(info.targetScale, 1.0, u));
        syncLocalOp(henziaRefs.footPos.x, henziaRefs.footPos.y, henziaRefs.footPos.z, henziaRefs.footYaw, henziaRefs.footSpeed, true, 0);
      } else if (tr.t >= 0.86) {
        henziaRefs.footPos.copy(tr.doorPos);
        henziaRefs.footYaw = tr.seatYaw;
        henziaRefs.footSpeed = 0;
        syncLocalOp(tr.doorPos.x, tr.doorPos.y, tr.doorPos.z, henziaRefs.footYaw, 0, true, 0);
        setTransClip('Idle');
        setTransScale(1.0);
      }

      if (tr.t >= 1.14) {
        info.applyDoor(0);
        tr.kind = 'none';
        henziaRefs.footPos.copy(tr.doorPos);
        henziaRefs.footYaw = tr.seatYaw;
        henziaRefs.footSpeed = 0;
        footVelY.current = 0;
        footGrounded.current = true;
        henziaRefs.footGrounded = true;
        henziaRefs.footVelY = 0;
        camYawRef.current = info.vehYaw;
        camPitchRef.current = 0.08;
        syncLocalOp(tr.doorPos.x, tr.doorPos.y, tr.doorPos.z, henziaRefs.footYaw, 0, true, 0);
        setVehicleTrans('none');
        setTransSeated(false);
        setTransClip(null);
        setTransScale(1.0);
        hz.setMode('on_foot', null, 0);
        syncHelicopterOccupants();
      }
    } else {
      if (henziaRefs.doorOpen > 0.001) henziaRefs.doorOpen = Math.max(0, henziaRefs.doorOpen - dt * 4);
      if (henziaRefs.boardingCarDoorR > 0.001) {
        henziaRefs.boardingCarDoorR = Math.max(0, henziaRefs.boardingCarDoorR - dt * 4);
        if (henziaRefs.boardingCarDoorR <= 0.001) henziaRefs.boardingCarId = null;
      }
      for (let i = 0; i < henziaRefs.helicopters.length; i++) {
        const hh = henziaRefs.helicopters[i];
        if (hh.doorOpenL > 0.001) hh.doorOpenL = Math.max(0, hh.doorOpenL - dt * 2.5);
        if (hh.doorOpenR > 0.001) hh.doorOpenR = Math.max(0, hh.doorOpenR - dt * 2.5);
      }
      for (let i = 0; i < henziaRefs.parkedCars.length; i++) {
        const pc = henziaRefs.parkedCars[i];
        if (pc.doorOpen > 0.001) pc.doorOpen = Math.max(0, pc.doorOpen - dt * 4);
      }
    }

    // Active Driven Car Target (either Personal Ferrari OR one of the 3 New Parked Cars: G63 / Aventador / Porsche 918!)
    const activeParked =
      hz.mode === 'driving' && hz.activeRideTargetId
        ? henziaRefs.parkedCars.find((c) => c.id === hz.activeRideTargetId) || null
        : null;
    const activeWheelRadius = activeParked ? CAR_MODEL_SPECS[activeParked.modelKey].wheelRadius : WHEEL_RADIUS;
    const drivePosX = activeParked ? activeParked.x : henziaRefs.carPos.x;
    const drivePosY = activeParked ? activeParked.y : henziaRefs.carPos.y;
    const drivePosZ = activeParked ? activeParked.z : henziaRefs.carPos.z;
    let driveYaw = activeParked ? activeParked.yaw : henziaRefs.carYaw;

    // 1. Snappy, Fast Front-Wheel Steering Rack (responsive lock-to-lock, zero sluggish lag!)
    const maxSteerVisual = 0.56 * (1.0 - Math.min(0.56, absSpeed / 105));
    const targetSteer = steerInput * maxSteerVisual;
    const isActivelySteering = Math.abs(steerInput) > 0.05;
    const steerStiffness = isActivelySteering ? 185.0 : 120.0 + Math.min(60.0, absSpeed * 1.1);
    const steerDamping = isActivelySteering ? 24.0 : 19.0;
    const steerAccel = (targetSteer - henziaRefs.steerAngle) * steerStiffness - steerVelRef.current * steerDamping;
    steerVelRef.current += steerAccel * dt;
    henziaRefs.steerAngle = Math.max(-maxSteerVisual, Math.min(maxSteerVisual, henziaRefs.steerAngle + steerVelRef.current * dt));
    if (!isActivelySteering && Math.abs(henziaRefs.steerAngle) < 0.002 && Math.abs(steerVelRef.current) < 0.01) {
      henziaRefs.steerAngle = 0;
      steerVelRef.current = 0;
    }

    // 2. TRUE GTA VI ±450° REAL HUMAN-HAND STEERING WHEEL KINEMATICS (-2.5π .. +2.5π = -450° .. +450°!)
    //    Models real human arm acceleration (42 rad/s²), authentic peak hand-over-hand speed (11.6 rad/s ≈ 665°/s),
    //    and critically-damped precision approach deceleration (ZERO robotic snap, ZERO rubber-band overshoot!)
    const MAX_WHEEL_RAD = Math.PI * 2.5; // Exactly 450° left (+450°) and 450° right (-450°)!
    const highSpeedLockScale = handbrake ? 1.0 : 1.0 - Math.min(0.58, Math.max(0, (absSpeed - 28) / 88));
    const targetWheelRad = steerInput * MAX_WHEEL_RAD * highSpeedLockScale;
    const wheelErr = targetWheelRad - henziaRefs.steeringWheelRad;
    const absWheelErr = Math.abs(wheelErr);

    const maxHandSpeed = isActivelySteering
      ? 8.4 // ~480 deg/s natural weighted Ferrari hydraulic human hand speed (zero robotic snapping!)
      : 5.2 + Math.min(6.4, absSpeed * 0.24);
    const handAccel = isActivelySteering ? 28.0 : 26.0 + Math.min(22.0, absSpeed * 0.5);
    const handDecel = isActivelySteering ? 32.0 : 30.0;

    const desiredHandVel =
      absWheelErr > 0.002 ? Math.sign(wheelErr) * Math.min(maxHandSpeed, Math.sqrt(2 * handDecel * absWheelErr)) : 0;
    const maxDv = handAccel * dt;
    const dv = Math.max(-maxDv, Math.min(maxDv, desiredHandVel - wheelSpinVelRef.current));
    wheelSpinVelRef.current += dv;
    henziaRefs.steeringWheelRad = Math.max(
      -MAX_WHEEL_RAD,
      Math.min(MAX_WHEEL_RAD, henziaRefs.steeringWheelRad + wheelSpinVelRef.current * dt)
    );
    if (absWheelErr < 0.004 && Math.abs(wheelSpinVelRef.current) < 0.06) {
      henziaRefs.steeringWheelRad = targetWheelRad;
      wheelSpinVelRef.current = 0;
    }

    const moveFactor = Math.min(1, absSpeed / 4.2);
    const reverseSign = speed >= -0.05 ? 1 : -1;
    const driftTurnBoost = handbrake && absSpeed > 9 ? 1.55 : 1.0;
    const yawDelta = henziaRefs.steerAngle * 2.75 * moveFactor * reverseSign * driftTurnBoost * dt;
    driveYaw += yawDelta;
    if (activeParked) activeParked.yaw = driveYaw;
    else henziaRefs.carYaw = driveYaw;

    const fwdX = -Math.sin(driveYaw);
    const fwdZ = -Math.cos(driveYaw);
    const targetVx = fwdX * speed;
    const targetVz = fwdZ * speed;
    const lateralGrip = handbrake ? 2.4 : groundHere.surface === 'sand' ? 5.2 : 9.8;
    henziaRefs.carVel.x = THREE.MathUtils.lerp(henziaRefs.carVel.x, targetVx, Math.min(1, dt * lateralGrip));
    henziaRefs.carVel.z = THREE.MathUtils.lerp(henziaRefs.carVel.z, targetVz, Math.min(1, dt * lateralGrip));

    const slipMag = Math.hypot(henziaRefs.carVel.x - targetVx, henziaRefs.carVel.z - targetVz);
    const driftIntensity = Math.min(1, Math.max(0, (slipMag - 2.2) / 11));
    henziaRefs.drifting = driftIntensity > 0.15;
    henziaRefs.driftIntensity = driftIntensity;

    const col = resolveWorldCollisions(drivePosX + henziaRefs.carVel.x * dt, drivePosZ + henziaRefs.carVel.z * dt, 2.05);
    let nextCarX = col.x;
    let nextCarZ = col.z;
    if (col.hit) {
      const vn = henziaRefs.carVel.x * col.nx + henziaRefs.carVel.z * col.nz;
      if (vn < 0) {
        henziaRefs.carVel.x -= 1.35 * vn * col.nx;
        henziaRefs.carVel.z -= 1.35 * vn * col.nz;
        speed *= 0.58;
        if (Math.abs(vn) > 5.5 && performance.now() - lastCrashSfxAt.current > 240) {
          lastCrashSfxAt.current = performance.now();
          const intensity = Math.min(1, Math.abs(vn) / 28);
          henziaAudio.playCarCrash(intensity);
          henziaRefs.spawnCrashSparks(nextCarX - col.nx * 1.6, drivePosY + 0.65, nextCarZ - col.nz * 1.6, intensity);
          pitchVelRef.current -= 1.15 * intensity;
        }
      }
    }

    // ------------------------------------------------------------------------
    // 2A-CRASH. REAL CAR-TO-NPC, CAR-TO-FRIEND & CAR-TO-PARKED-CAR CRASH PHYSICS!
    //           Real momentum transfer, NPC spin/knockback, sparks, chassis shock & crash SFX!
    // ------------------------------------------------------------------------
    if (hz.mode === 'driving') {
      const nowMs = performance.now();
      const applyCarCrashFeedback = (ox: number, oz: number, nx: number, nz: number, relImpact: number) => {
        const intensity = Math.min(1, Math.max(0.22, relImpact / 26));
        henziaRefs.carVel.x += nx * Math.min(14, relImpact * 0.45);
        henziaRefs.carVel.z += nz * Math.min(14, relImpact * 0.45);
        speed *= Math.max(0.35, 1 - intensity * 0.52);
        pitchVelRef.current -= 1.5 * intensity;
        if (nowMs - lastCrashSfxAt.current > 180) {
          lastCrashSfxAt.current = nowMs;
          henziaAudio.playCarCrash(intensity);
          henziaRefs.spawnCrashSparks((nextCarX + ox) * 0.5, drivePosY + 0.68, (nextCarZ + oz) * 0.5, intensity);
        }
      };

      // 1) Collisions against ALL 16 Live NPC Traffic Cars (physical knockback + spin!)
      for (let i = 0; i < henziaRefs.npcCars.length; i++) {
        const npc = henziaRefs.npcCars[i];
        const dx = nextCarX - npc.x;
        const dz = nextCarZ - npc.z;
        const dist = Math.hypot(dx, dz);
        const minSep = 3.65;
        if (dist > 0.001 && dist < minSep) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minSep - dist;
          nextCarX += nx * overlap * 0.45;
          nextCarZ += nz * overlap * 0.45;
          npc.x -= nx * overlap * 0.65;
          npc.z -= nz * overlap * 0.65;

          const npcVx = -Math.sin(npc.yaw) * npc.speed + npc.kx;
          const npcVz = -Math.cos(npc.yaw) * npc.speed + npc.kz;
          const relVn = (henziaRefs.carVel.x - npcVx) * (-nx) + (henziaRefs.carVel.z - npcVz) * (-nz);
          if (relVn > 1.8) {
            const impulse = Math.min(28, relVn * 1.15 + 3.5);
            npc.kx = -nx * impulse;
            npc.kz = -nz * impulse;
            const sideTorque = (fwdX * nz - fwdZ * nx) * Math.min(4.8, relVn * 0.24);
            npc.spinVel = sideTorque;
            npc.stunTimer = Math.min(3.2, 1.1 + relVn * 0.08);
            npc.pitchShock = -0.14;
            applyCarCrashFeedback(npc.x, npc.z, nx, nz, relVn);
          }
        }
      }

      // 2) Collisions against ALL Online Friends' Cars!
      for (const rv of henziaRefs.remoteVehicles.values()) {
        const dx = nextCarX - rv.carX;
        const dz = nextCarZ - rv.carZ;
        const dist = Math.hypot(dx, dz);
        const minSep = 3.65;
        if (dist > 0.001 && dist < minSep) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minSep - dist;
          nextCarX += nx * overlap * 0.92;
          nextCarZ += nz * overlap * 0.92;
          const relVn = -(henziaRefs.carVel.x * nx + henziaRefs.carVel.z * nz);
          if (relVn > 1.8) {
            applyCarCrashFeedback(rv.carX, rv.carZ, nx, nz, relVn);
          }
        }
      }

      // 3) Collisions against Other Parked Roadside Cars (and personal Ferrari if driving a parked car!)
      for (let i = 0; i < henziaRefs.parkedCars.length; i++) {
        const pc = henziaRefs.parkedCars[i];
        if (activeParked && pc.id === activeParked.id) continue;
        const dx = nextCarX - pc.x;
        const dz = nextCarZ - pc.z;
        const dist = Math.hypot(dx, dz);
        const minSep = 3.65;
        if (dist > 0.001 && dist < minSep) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minSep - dist;
          nextCarX += nx * overlap * 0.6;
          nextCarZ += nz * overlap * 0.6;
          pc.x -= nx * overlap * 0.45;
          pc.z -= nz * overlap * 0.45;
          const relVn = -(henziaRefs.carVel.x * nx + henziaRefs.carVel.z * nz);
          if (relVn > 1.8) {
            pc.vx = -nx * Math.min(12, relVn * 0.55);
            pc.vz = -nz * Math.min(12, relVn * 0.55);
            pc.pitch = -0.10;
            applyCarCrashFeedback(pc.x, pc.z, nx, nz, relVn);
          }
        }
      }
      if (activeParked) {
        const dx = nextCarX - henziaRefs.carPos.x;
        const dz = nextCarZ - henziaRefs.carPos.z;
        const dist = Math.hypot(dx, dz);
        const minSep = 3.65;
        if (dist > 0.001 && dist < minSep) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minSep - dist;
          nextCarX += nx * overlap * 0.7;
          nextCarZ += nz * overlap * 0.7;
          const relVn = -(henziaRefs.carVel.x * nx + henziaRefs.carVel.z * nz);
          if (relVn > 1.8) {
            applyCarCrashFeedback(henziaRefs.carPos.x, henziaRefs.carPos.z, nx, nz, relVn);
          }
        }
      }
    }

    if (activeParked) {
      activeParked.x = nextCarX;
      activeParked.z = nextCarZ;
      activeParked.vx = henziaRefs.carVel.x;
      activeParked.vz = henziaRefs.carVel.z;
    } else {
      henziaRefs.carPos.x = nextCarX;
      henziaRefs.carPos.z = nextCarZ;
    }

    // ------------------------------------------------------------------------
    // 2B. EXACT 4-WHEEL BRIDGE / HIGHWAY / TERRAIN CONTACT SOLVER
    // ------------------------------------------------------------------------
    const rightX = Math.cos(driveYaw);
    const rightZ = -Math.sin(driveYaw);
    const cx = nextCarX;
    const cz = nextCarZ;

    const gCenter = sampleVisualSurface(cx, cz);
    const gFL = sampleVisualSurface(cx + fwdX * 1.155 - rightX * 0.83, cz + fwdZ * 1.155 - rightZ * 0.83);
    const gFR = sampleVisualSurface(cx + fwdX * 1.155 + rightX * 0.83, cz + fwdZ * 1.155 + rightZ * 0.83);
    const gRL = sampleVisualSurface(cx - fwdX * 1.495 - rightX * 0.83, cz - fwdZ * 1.495 - rightZ * 0.83);
    const gRR = sampleVisualSurface(cx - fwdX * 1.495 + rightX * 0.83, cz - fwdZ * 1.495 + rightZ * 0.83);

    const anyBridge =
      gCenter.surface === 'bridge' ||
      gFL.surface === 'bridge' ||
      gFR.surface === 'bridge' ||
      gRL.surface === 'bridge' ||
      gRR.surface === 'bridge';
    const allFlatUrban =
      !anyBridge &&
      (gCenter.surface === 'road' || gCenter.surface === 'sidewalk') &&
      (gFL.surface === 'road' || gFL.surface === 'sidewalk') &&
      (gFR.surface === 'road' || gFR.surface === 'sidewalk') &&
      (gRL.surface === 'road' || gRL.surface === 'sidewalk') &&
      (gRR.surface === 'road' || gRR.surface === 'sidewalk');

    if (allFlatUrban) {
      tmpNormal.set(0, 1, 0);
    } else {
      const frontAvgY = (gFL.y + gFR.y) * 0.5;
      const rearAvgY = (gRL.y + gRR.y) * 0.5;
      const leftAvgY = (gFL.y + gRL.y) * 0.5;
      const rightAvgY = (gFR.y + gRR.y) * 0.5;
      // Exact 4-wheel contact plane vectors (cross(right, forward) = +Y up!)
      tmpFrontVec.set(fwdX * 2.65, frontAvgY - rearAvgY, fwdZ * 2.65);
      tmpRightVec.set(rightX * 1.66, rightAvgY - leftAvgY, rightZ * 1.66);
      tmpNormal.crossVectors(tmpRightVec, tmpFrontVec).normalize();
      if (tmpNormal.y < 0.25) tmpNormal.set(0, 1, 0);
    }

    // Track bridge arch slope immediately (ZERO nose-dive lag on bridge climb/descent!)
    if (anyBridge) {
      smoothNormalRef.current.lerp(tmpNormal, Math.min(1, dt * 32)).normalize();
    } else {
      smoothNormalRef.current.lerp(tmpNormal, Math.min(1, dt * 12)).normalize();
    }

    tmpAlign.setFromUnitVectors(upVec, smoothNormalRef.current);
    tmpQuat.setFromAxisAngle(upVec, driveYaw);
    tmpCarQuat.copy(tmpAlign).multiply(tmpQuat);

    // Compute exact minimum Y so ALL 4 rotated tires sit >= their exact bridge/road surface (0.00m penetration!)
    let requiredY = gCenter.y;
    const wheelContacts: Array<[number, number, number]> = [
      [-0.83, -1.155, gFL.y],
      [0.83, -1.155, gFR.y],
      [-0.83, 1.495, gRL.y],
      [0.83, 1.495, gRR.y],
    ];
    for (let wi = 0; wi < 4; wi++) {
      const [lx, lz, surfY] = wheelContacts[wi];
      tmpWheelLocal.set(lx, 0, lz).applyQuaternion(tmpCarQuat);
      const neededCenterY = surfY - tmpWheelLocal.y;
      if (neededCenterY > requiredY) requiredY = neededCenterY;
    }

    const nextCarY =
      anyBridge || gCenter.surface === 'highway'
        ? requiredY
        : Math.max(requiredY - 0.005, THREE.MathUtils.lerp(drivePosY, requiredY, Math.min(1, dt * 16)));

    if (activeParked) {
      activeParked.y = nextCarY;
      activeParked.wheelSpin -= (speed * dt) / activeWheelRadius;
      activeParked.speedMs = speed;
    } else {
      henziaRefs.carPos.y = nextCarY;
      henziaRefs.wheelSpin -= (speed * dt) / activeWheelRadius;
    }
    henziaRefs.speedMs = speed;
    henziaRefs.speedKmh = Math.abs(speed) * 3.6;
    henziaRefs.throttle = rawThrottle;
    henziaRefs.braking = braking;
    henziaRefs.reversing = reversing;

    // ------------------------------------------------------------------------
    // 2C. AUTHENTIC FERRARI 458 ITALIA 7-SPEED F1-DCT GEARBOX & MECHANICAL RPM
    // ------------------------------------------------------------------------
    const kmh = henziaRefs.speedKmh;
    let gear = activeGearRef.current;
    if (speed < -0.35) {
      gear = -1;
    } else {
      if (gear < 1) gear = 1;
      // Upshift cleanly near 8,850 RPM redline (earlier at light throttle cruise!)
      const upRatio = rawThrottle > 0.55 ? 0.985 : 0.72;
      while (gear < 7 && kmh > FERRARI_GEAR_MAX_KMH[gear] * upRatio) {
        gear++;
      }
      // Downshift with realistic hysteresis + Ferrari rev-match auto-blip!
      const downRatio = braking ? 0.62 : rawThrottle > 0.65 ? 0.58 : 0.44;
      while (gear > 1 && kmh < FERRARI_GEAR_MAX_KMH[gear - 1] * downRatio) {
        gear--;
        if (kmh > 26) shiftBlipRef.current = 1150;
      }
      if (kmh < 6) gear = 1;
    }
    activeGearRef.current = gear;
    henziaRefs.gear = gear;

    shiftBlipRef.current = Math.max(0, shiftBlipRef.current - dt * 6500);

    let targetRpm: number;
    if (gear === -1) {
      targetRpm = 1150 + (kmh / 65) * 4800 + (reversing ? 450 : 0);
    } else {
      const mechRpm = (kmh / FERRARI_GEAR_MAX_KMH[gear]) * 8950;
      // Launch clutch slip below 24 km/h + drift wheelspin flare + rev-match downshift blip!
      const clutchSlip = gear === 1 && kmh < 24 && rawThrottle > 0.1 ? (1 - kmh / 24) * rawThrottle * 2450 : 0;
      const wheelspinFlare = driftIntensity * rawThrottle * 1150;
      const idleFloor = 1040 + (rawThrottle > 0.05 && kmh < 2 ? rawThrottle * 2600 : 0);
      targetRpm = Math.min(9050, Math.max(idleFloor, mechRpm + clutchSlip + wheelspinFlare + shiftBlipRef.current));
    }
    const rpmTrackRate = targetRpm > henziaRefs.rpm ? 14 : 9.5;
    henziaRefs.rpm = THREE.MathUtils.lerp(henziaRefs.rpm, targetRpm, Math.min(1, dt * rpmTrackRate));

    // Smooth Physical Acceleration Squat (+pitch nose up) & Braking Dive (-pitch nose down) — ZERO vertical tractor bouncing!
    const accelMs2 = (speed - prevSpeedRef.current) / Math.max(dt, 0.001);
    prevSpeedRef.current = speed;
    const targetPitch = Math.max(-0.045, Math.min(0.038, accelMs2 * 0.00125));
    // Critically damped spring-damper for silky realistic chassis weight transfer forward/back!
    const pitchAccel = (targetPitch - smoothPitchRef.current) * 46.0 - pitchVelRef.current * 13.5;
    pitchVelRef.current += pitchAccel * dt;
    smoothPitchRef.current = Math.max(-0.048, Math.min(0.042, smoothPitchRef.current + pitchVelRef.current * dt));
    smoothRollRef.current = THREE.MathUtils.lerp(
      smoothRollRef.current,
      Math.max(-0.038, Math.min(0.038, -henziaRefs.steerAngle * Math.min(1, absSpeed / 26) * 0.085)),
      Math.min(1, dt * 7)
    );
    henziaRefs.carPitch = smoothPitchRef.current;
    henziaRefs.carRoll = smoothRollRef.current;

    const liveLightsOn = headlightsOn && (hz.timeOfDay === 'night' || henziaRefs.liveAtmo.nightWeight > 0.35);

    if (activeParked) {
      // Feed 100% identical Ferrari telemetry straight into the driven AMG G63 / Aventador / Porsche 918!
      activeParked.steerAngle = henziaRefs.steerAngle;
      activeParked.steeringWheelRad = henziaRefs.steeringWheelRad;
      activeParked.braking = braking;
      activeParked.reversing = reversing;
      activeParked.lightsOn = liveLightsOn;
      activeParked.nitroActive = nitroActive;
      activeParked.pitch = smoothPitchRef.current;
      activeParked.roll = smoothRollRef.current;
    } else if (carGroupRef.current) {
      carGroupRef.current.position.copy(henziaRefs.carPos);
      carGroupRef.current.quaternion.copy(tmpCarQuat);
    }

    // Check if any online friend is opening OUR Ferrari's right-hand passenger door!
    let myPassDoorR = 0;
    for (const rv of henziaRefs.remoteVehicles.values()) {
      if (rv.boardingCarId === gs.playerId && (rv.boardingCarDoorR ?? 0) > myPassDoorR) {
        myPassDoorR = rv.boardingCarDoorR ?? 0;
      }
    }
    henziaRefs.doorOpenR = myPassDoorR;

    supercarRef.current?.setTelemetry({
      steerAngle: activeParked ? 0 : henziaRefs.steerAngle,
      steeringWheelRad: activeParked ? 0 : henziaRefs.steeringWheelRad,
      doorOpen: henziaRefs.doorOpen,
      doorOpenR: myPassDoorR,
      wheelSpin: henziaRefs.wheelSpin,
      braking: activeParked ? false : braking,
      reversing: activeParked ? false : reversing,
      lightsOn: activeParked ? false : liveLightsOn,
      nitroActive: activeParked ? false : nitroActive,
      pitch: activeParked ? 0 : smoothPitchRef.current,
      roll: activeParked ? 0 : smoothRollRef.current,
      suspensionY: 0,
    });

    const distToCar = hz.mode === 'driving' ? 0 : henziaRefs.focusPos.distanceTo(henziaRefs.carPos);
    henziaAudio.update(
      henziaRefs.rpm,
      rawThrottle,
      driftIntensity,
      nitroActive,
      drivingActive,
      gear,
      kmh,
      gs.escapeMenuOpen,
      distToCar
    );

    // ------------------------------------------------------------------------
    // 2D. REALISTIC GTA VI HELICOPTER FLIGHT PHYSICS (WHEN PILOTING ANY OF THE 4 HELIS!)
    // ------------------------------------------------------------------------
    let nearestHeliDist = 9999;
    let nearestHeliRpm = 0;
    let nearestHeliLoad = 0;
    let nearestHeliSpeedKmh = 0;

    if (hz.mode === 'heli_pilot' && hz.activeRideTargetId) {
      const h = henziaRefs.helicopters.find((x) => x.id === hz.activeRideTargetId);
      if (h) {
        // 1. Turbine spool-up (0 -> 1 over ~2.1s)
        h.rotorRpm = Math.min(1, h.rotorRpm + dt * 0.48);

        const climbIn = activePlay ? (k.Space || touch.heliUp ? 1 : 0) : 0;
        const descendIn = activePlay ? (k.ShiftLeft || k.ShiftRight || k.KeyC || touch.heliDown ? 1 : 0) : 0;
        const pitchFwdIn = activePlay ? Math.max(k.KeyW || k.ArrowUp ? 1 : 0, mob.joyY > 0.1 ? mob.joyY : 0) : 0;
        const pitchBackIn = activePlay ? Math.max(k.KeyS || k.ArrowDown ? 1 : 0, mob.joyY < -0.1 ? -mob.joyY : 0) : 0;
        const bankLeftIn = activePlay ? Math.max(k.KeyA || k.ArrowLeft ? 1 : 0, mob.joyX < -0.1 ? -mob.joyX : 0) : 0;
        const bankRightIn = activePlay ? Math.max(k.KeyD || k.ArrowRight ? 1 : 0, mob.joyX > 0.1 ? mob.joyX : 0) : 0;
        const yawLeftIn = activePlay && k.KeyQ ? 1 : 0;
        const yawRightIn = activePlay && k.KeyE ? 1 : 0;

        const pitchInput = pitchFwdIn - pitchBackIn; // +1 = pitch nose down forward
        const bankInput = bankLeftIn - bankRightIn;  // +1 = roll left & turn left
        const yawInput = yawLeftIn - yawRightIn;

        const groundY = Math.max(0.78, sampleWorldGround(h.x, h.z).y);
        const airborne = h.y > groundY + 0.35;

        // Smooth aerodynamic cyclic pitch & bank roll (auto-levels gently when neutral!)
        const targetPitch = airborne ? -pitchInput * 0.38 : 0;
        const targetRoll = airborne ? bankInput * 0.44 : 0;
        h.pitch = THREE.MathUtils.lerp(h.pitch, targetPitch, Math.min(1, dt * 4.2));
        h.roll = THREE.MathUtils.lerp(h.roll, targetRoll, Math.min(1, dt * 4.5));

        // Coordinated banking turn + crisp Q/E tail-rotor hover yaw!
        const yawRate = (airborne ? bankInput * 1.15 : 0) + yawInput * 1.65;
        h.yaw += yawRate * Math.min(1, h.rotorRpm * 1.4) * dt;

        // Collective vertical lift (only lifts off once turbine RPM >= 0.60!)
        const liftReady = THREE.MathUtils.smoothstep(h.rotorRpm, 0.56, 0.92);
        const collective = climbIn - descendIn;
        if (liftReady > 0.05) {
          const targetVy = collective > 0 ? collective * 18.5 * liftReady : collective < 0 ? collective * 15.0 : 0;
          h.vy = THREE.MathUtils.lerp(h.vy, targetVy, Math.min(1, dt * 3.4));
        } else {
          h.vy = Math.max(-12, h.vy - 18 * dt);
        }

        // Tilted rotor thrust vector -> real forward/backward/lateral helicopter acceleration + aerodynamic drag!
        const hFwdX = -Math.sin(h.yaw);
        const hFwdZ = -Math.cos(h.yaw);
        const hRightX = Math.cos(h.yaw);
        const hRightZ = -Math.sin(h.yaw);
        const forwardThrust = -Math.sin(h.pitch) * 64.0 * liftReady;
        const lateralThrust = -Math.sin(h.roll) * 28.0 * liftReady;
        if (airborne) {
          h.vx += (hFwdX * forwardThrust + hRightX * lateralThrust) * dt;
          h.vz += (hFwdZ * forwardThrust + hRightZ * lateralThrust) * dt;
          const airDrag = Math.exp(-0.92 * dt);
          h.vx *= airDrag;
          h.vz *= airDrag;
          // Cap top airspeed realistically at ~215 km/h (60 m/s)
          const hSpd = Math.hypot(h.vx, h.vz);
          if (hSpd > 60) {
            h.vx = (h.vx / hSpd) * 60;
            h.vz = (h.vz / hSpd) * 60;
          }
        } else {
          h.vx *= Math.max(0, 1 - dt * 8);
          h.vz *= Math.max(0, 1 - dt * 8);
        }

        // Integrate position + clamp to 20km world & ceiling (420m) + REAL 3D BUILDING COLLISION & EXPLOSION!
        const prevHx = h.x;
        const prevHy = h.y;
        const prevHz = h.z;
        h.x = Math.max(-9600, Math.min(9600, h.x + h.vx * dt));
        h.z = Math.max(-9600, Math.min(9600, h.z + h.vz * dt));
        h.y = Math.min(420, h.y + h.vy * dt);

        const nextGround = Math.max(0.78, sampleWorldGround(h.x, h.z).y);
        const bldHit = checkHelicopterBuildingCollision(h.x, h.y, h.z, 4.6);
        const hardGroundSlam = h.y <= nextGround + 0.1 && (h.vy < -14.5 || Math.hypot(h.vx, h.vz) > 36);

        if (bldHit.hit || hardGroundSlam) {
          // DRAMATIC HELICOPTER BUILDING CRASH EXPLOSION! (NEVER flies through buildings!)
          const expX = bldHit.hit ? prevHx : h.x;
          const expY = bldHit.hit ? prevHy + 1.5 : nextGround + 1.5;
          const expZ = bldHit.hit ? prevHz : h.z;
          henziaAudio.playExplosion();
          henziaRefs.spawnExplosion(expX, expY, expZ);
          h.destroyed = true;
          h.destroyedUntil = performance.now() * 0.001 + 12.0;
          h.vx = 0;
          h.vy = 0;
          h.vz = 0;
          h.rotorRpm = 0;
          h.pitch = 0.28;
          h.roll = -0.35;

          // Safely place player on nearby street ground watching the burning wreckage!
          const safeSpot = resolveWorldCollisions(expX + 14, expZ + 14, 1.2);
          const safeY = Math.max(0.2, sampleVisualSurface(safeSpot.x, safeSpot.z).y);
          henziaRefs.footPos.set(safeSpot.x, safeY, safeSpot.z);
          henziaRefs.footYaw = Math.atan2(expX - safeSpot.x, expZ - safeSpot.z);
          henziaRefs.footSpeed = 0;
          footVelY.current = 0;
          footGrounded.current = true;
          syncLocalOp(safeSpot.x, safeY, safeSpot.z, henziaRefs.footYaw, 0, true, 0);
          hz.setMode('on_foot', null, 0);
          syncHelicopterOccupants();
        } else if (h.y <= nextGround) {
          h.y = nextGround;
          if (h.vy < 0) h.vy = 0;
          h.pitch = THREE.MathUtils.lerp(h.pitch, 0, Math.min(1, dt * 10));
          h.roll = THREE.MathUtils.lerp(h.roll, 0, Math.min(1, dt * 10));
        }

        nearestHeliDist = 0;
        nearestHeliRpm = h.rotorRpm;
        nearestHeliLoad = Math.abs(collective) * 0.65 + Math.abs(pitchInput) * 0.35;
        nearestHeliSpeedKmh = Math.hypot(h.vx, h.vz) * 3.6;
      }
    } else {
      // Spatial rotor audio for nearby spinning helicopters (e.g. when riding as passenger or watching a friend take off!)
      for (let i = 0; i < henziaRefs.helicopters.length; i++) {
        const h = henziaRefs.helicopters[i];
        if (h.rotorRpm < 0.02) continue;
        const d = Math.hypot(henziaRefs.focusPos.x - h.x, henziaRefs.focusPos.y - h.y, henziaRefs.focusPos.z - h.z);
        if (d < nearestHeliDist) {
          nearestHeliDist = d;
          nearestHeliRpm = h.rotorRpm;
          nearestHeliLoad = 0.45;
          nearestHeliSpeedKmh = 60;
        }
      }
    }
    henziaAudio.updateHelicopter(
      nearestHeliRpm,
      nearestHeliLoad,
      nearestHeliSpeedKmh,
      nearestHeliDist,
      gs.escapeMenuOpen
    );

    // ------------------------------------------------------------------------
    // 3. REAL ANIMATED ON-FOOT WALK / SPRINT / CROUCH / JUMP (100% henziMurders!)
    // ------------------------------------------------------------------------
    if (hz.mode === 'on_foot' && !inTrans) {
      let moveX = 0;
      let moveZ = 0;
      if (activePlay) {
        if (k.KeyW || k.ArrowUp) moveZ -= 1;
        if (k.KeyS || k.ArrowDown) moveZ += 1;
        if (k.KeyA || k.ArrowLeft) moveX -= 1;
        if (k.KeyD || k.ArrowRight) moveX += 1;
        if (Math.abs(mob.joyX) > 0.04 || Math.abs(mob.joyY) > 0.04) {
          moveX += mob.joyX;
          moveZ -= mob.joyY;
        }
      }

      const sprinting = Boolean(k.ShiftLeft || k.ShiftRight || mob.sprintActive);
      const mag = Math.hypot(moveX, moveZ);
      if (activePlay && sprinting && gs.playerCrouching && mag > 0.08) {
        gs.setPlayerCrouching(false);
      }
      const isCrouching = useGameStore.getState().playerCrouching;
      const moveSpeed = isCrouching ? CROUCH_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;

      let vx = 0;
      let vz = 0;
      if (mag > 0.02) {
        const clampedMag = Math.min(1, mag);
        const nx = (moveX / mag) * clampedMag;
        const nz = (moveZ / mag) * clampedMag;
        const sinY = Math.sin(camYawRef.current);
        const cosY = Math.cos(camYawRef.current);
        vx = (nx * cosY + nz * sinY) * moveSpeed;
        vz = (-nx * sinY + nz * cosY) * moveSpeed;
        // Turn player avatar cleanly in direction of movement (like GTA / Roblox TPS!)
        const wishBodyYaw = Math.atan2(vx, vz);
        let dYaw = wishBodyYaw - henziaRefs.footYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        henziaRefs.footYaw += dYaw * Math.min(1, dt * 14);
      } else if (cameraMode === 'fps') {
        henziaRefs.footYaw = camYawRef.current + Math.PI;
      }

      // Apply movement + crisp world building collision
      const fc = resolveWorldCollisions(henziaRefs.footPos.x + vx * dt, henziaRefs.footPos.z + vz * dt, 0.52);
      henziaRefs.footPos.x = fc.x;
      henziaRefs.footPos.z = fc.z;

      // Vertical Jump & Gravity onto continuous 20km terrain/roads/bridge!
      const footGround = Math.max(0.04, sampleVisualSurface(fc.x, fc.z).y);
      const wantJump = Boolean(k.Space || mob.jumpQueued);
      mob.jumpQueued = false;
      if (activePlay && wantJump && footGrounded.current) {
        if (isCrouching) {
          gs.setPlayerCrouching(false);
        } else {
          footVelY.current = JUMP_IMPULSE;
          footGrounded.current = false;
        }
      }

      footVelY.current += GRAVITY * dt;
      henziaRefs.footPos.y += footVelY.current * dt;
      if (henziaRefs.footPos.y <= footGround) {
        henziaRefs.footPos.y = footGround;
        footVelY.current = 0;
        footGrounded.current = true;
      } else if (henziaRefs.footPos.y > footGround + 0.18) {
        footGrounded.current = false;
      }
      henziaRefs.footGrounded = footGrounded.current;
      henziaRefs.footVelY = footVelY.current;

      const actualSpeed = activePlay ? Math.hypot(vx, vz) : 0;
      henziaRefs.footSpeed = actualSpeed;

      // Smooth eye height crouch transition + realistic footsteps!
      const targetEye = isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
      currentEyeHeight.current += (targetEye - currentEyeHeight.current) * Math.min(1, dt * 13);

      if (actualSpeed > 0.45 && footGrounded.current) {
        footBobPhase.current += dt * (isCrouching ? 6.4 : sprinting ? 12.2 : 8.6);
        footStepTimer.current += dt;
        const interval = isCrouching ? 0.68 : sprinting ? 0.34 : 0.48;
        if (footStepTimer.current >= interval) {
          footStepTimer.current = 0;
          if (!isCrouching) soundEngine.playFootstep(true);
        }
      } else {
        footBobPhase.current = 0;
      }

      // Sync live transform directly into mutable ref (ZERO React re-renders per second!)
      syncLocalOp(
        henziaRefs.footPos.x,
        henziaRefs.footPos.y,
        henziaRefs.footPos.z,
        henziaRefs.footYaw,
        gs.escapeMenuOpen ? 0 : actualSpeed,
        footGrounded.current,
        footVelY.current
      );
      localOperativeRef.current.crouching = isCrouching;
    }

    // Update universal focus point (used by Terrain Streamer, Shadow Tracker, Ocean, Sky, Minimap, Multiplayer!)
    if (hz.mode === 'driving') {
      if (activeParked) {
        henziaRefs.focusPos.set(activeParked.x, activeParked.y, activeParked.z);
        henziaRefs.focusYaw = activeParked.yaw;
      } else {
        henziaRefs.focusPos.copy(henziaRefs.carPos);
        henziaRefs.focusYaw = henziaRefs.carYaw;
      }
    } else if (hz.mode === 'car_passenger') {
      const rv = hz.activeRideTargetId ? henziaRefs.remoteVehicles.get(hz.activeRideTargetId) : null;
      if (rv) {
        henziaRefs.focusPos.set(rv.carX, rv.carY, rv.carZ);
        henziaRefs.focusYaw = rv.carYaw;
      } else {
        // Friend disconnected -> exit safely onto street!
        const sy = Math.max(0.05, sampleVisualSurface(henziaRefs.focusPos.x, henziaRefs.focusPos.z).y);
        henziaRefs.footPos.set(henziaRefs.focusPos.x, sy, henziaRefs.focusPos.z);
        hz.setMode('on_foot', null, 0);
      }
    } else if (hz.mode === 'heli_pilot' || hz.mode === 'heli_passenger') {
      const h = hz.activeRideTargetId ? henziaRefs.helicopters.find((x) => x.id === hz.activeRideTargetId) : null;
      if (h) {
        henziaRefs.focusPos.set(h.x, h.y, h.z);
        henziaRefs.focusYaw = h.yaw;
      } else {
        hz.setMode('on_foot', null, 0);
      }
    } else {
      henziaRefs.focusPos.copy(henziaRefs.footPos);
      henziaRefs.focusYaw = camYawRef.current;
    }

    // ------------------------------------------------------------------------
    // 4. REAR-TIRE DRIFT SMOKE PARTICLES
    // ------------------------------------------------------------------------
    if (driftIntensity > 0.18 && hz.mode === 'driving') {
      const rightX = Math.cos(driveYaw);
      const rightZ = -Math.sin(driveYaw);
      for (const side of [-0.84, 0.84]) {
        const p = smokePool[smokeCursorRef.current % SMOKE_COUNT];
        smokeCursorRef.current++;
        p.x = nextCarX - fwdX * 1.48 + rightX * side + (Math.random() - 0.5) * 0.2;
        p.y = nextCarY + 0.22;
        p.z = nextCarZ - fwdZ * 1.48 + rightZ * side + (Math.random() - 0.5) * 0.2;
        p.vx = (Math.random() - 0.5) * 1.4;
        p.vy = 0.75 + Math.random() * 0.8;
        p.vz = (Math.random() - 0.5) * 1.4;
        p.life = 0.6;
        p.maxLife = 0.6;
      }
    }
    if (smokeInstRef.current) {
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const p = smokePool[i];
        if (p.life > 0) {
          p.life -= dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          const prog = 1 - Math.max(0, p.life / p.maxLife);
          smokeDummy.position.set(p.x, p.y, p.z);
          smokeDummy.scale.setScalar(Math.max(0.001, (0.3 + prog * 1.2) * (1 - prog * 0.55)));
        } else {
          smokeDummy.position.set(0, -100, 0);
          smokeDummy.scale.setScalar(0.001);
        }
        smokeDummy.updateMatrix();
        smokeInstRef.current.setMatrixAt(i, smokeDummy.matrix);
      }
      smokeInstRef.current.instanceMatrix.needsUpdate = true;
    }

    // ------------------------------------------------------------------------
    // 5. ROCKSTAR / GTA VI RIGID-ANCHORED CHASE CAMERA & ON-FOOT FPS/TPS CAMERA
    //    (ZERO position lag at 300 km/h! Car stays tight & bold in lower center!)
    // ------------------------------------------------------------------------
    const persp = camera as THREE.PerspectiveCamera;

    if (hz.mode === 'driving' || hz.mode === 'car_passenger') {
      const targetCarPos = henziaRefs.focusPos;
      const targetCarYaw = henziaRefs.focusYaw;
      const cFwdX = -Math.sin(targetCarYaw);
      const cFwdZ = -Math.cos(targetCarYaw);

      // Auto-align camera yaw smoothly behind car when driving forward/backward (after 1.1s of no manual mouse look!)
      const manualIdle = performance.now() - lastManualLookAt.current > 1100;
      if (hz.mode === 'driving' && !isDraggingLook.current && manualIdle && absSpeed > 1.2) {
        const targetFollowYaw = speed >= -0.6 ? targetCarYaw : targetCarYaw + Math.PI;
        let diff = targetFollowYaw - camYawRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        camYawRef.current += diff * Math.min(1, dt * 4.8);
        camPitchRef.current = THREE.MathUtils.lerp(camPitchRef.current, -0.14, Math.min(1, dt * 3.2));
      }

      smoothCamBaseY.current = THREE.MathUtils.lerp(smoothCamBaseY.current, targetCarPos.y, Math.min(1, dt * 14));
      const targetKick = hz.mode === 'driving' ? Math.max(-0.22, Math.min(0.38, accelMs2 * 0.012)) : 0;
      smoothLaunchKick.current = THREE.MathUtils.lerp(smoothLaunchKick.current, targetKick, Math.min(1, dt * 6));

      const camEuler = new THREE.Euler(camPitchRef.current, camYawRef.current, 0, 'YXZ');

      if (cameraMode === 'fps') {
        const seatSide = hz.mode === 'car_passenger' ? 0.34 : -0.34;
        const cRightX = Math.cos(targetCarYaw);
        const cRightZ = -Math.sin(targetCarYaw);
        camera.position.set(
          targetCarPos.x + cFwdX * 0.22 + cRightX * seatSide,
          smoothCamBaseY.current + 1.12,
          targetCarPos.z + cFwdZ * 0.22 + cRightZ * seatSide
        );
        camera.quaternion.setFromEuler(camEuler);
        persp.fov = THREE.MathUtils.lerp(persp.fov, fov, Math.min(1, dt * 8));
        persp.updateProjectionMatrix();
      } else {
        // 100% ROBLOX NON-INVERTED SPHERICAL ORBIT CHASE CAMERA!
        const backDir = new THREE.Vector3(0, 0, 1).applyEuler(camEuler);
        const fixedDist = 5.25 + Math.min(0.42, (henziaRefs.speedKmh / 300) * 0.42) + smoothLaunchKick.current;
        const anchorY = smoothCamBaseY.current + 1.32;

        const camX = targetCarPos.x + backDir.x * fixedDist;
        const camZ = targetCarPos.z + backDir.z * fixedDist;
        const camGround = sampleWorldGround(camX, camZ).y;
        const camY = Math.max(camGround + 0.55, anchorY + backDir.y * fixedDist);

        camera.position.set(camX, camY, camZ);
        camera.quaternion.setFromEuler(camEuler);

        const targetFov = fov + (hz.mode === 'driving' ? Math.min(7, (henziaRefs.speedKmh / 290) * 6.5) + (nitroActive ? 3.5 : 0) : 0);
        persp.fov = THREE.MathUtils.lerp(persp.fov, targetFov, Math.min(1, dt * 6));
        persp.updateProjectionMatrix();
      }
    } else if (hz.mode === 'heli_pilot' || hz.mode === 'heli_passenger') {
      // Wide Cinematic Roblox Non-Inverted Helicopter Orbit Camera!
      const h = hz.activeRideTargetId ? henziaRefs.helicopters.find((x) => x.id === hz.activeRideTargetId) : null;
      const hx = h ? h.x : henziaRefs.focusPos.x;
      const hy = h ? h.y : henziaRefs.focusPos.y;
      const hzPos = h ? h.z : henziaRefs.focusPos.z;
      const hyaw = h ? h.yaw : henziaRefs.focusYaw;

      const manualIdle = performance.now() - lastManualLookAt.current > 1200;
      if (hz.mode === 'heli_pilot' && !isDraggingLook.current && manualIdle) {
        let diff = hyaw - camYawRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        camYawRef.current += diff * Math.min(1, dt * 3.4);
        camPitchRef.current = THREE.MathUtils.lerp(camPitchRef.current, -0.22, Math.min(1, dt * 2.5));
      }

      const heliEuler = new THREE.Euler(camPitchRef.current, camYawRef.current, 0, 'YXZ');

      if (cameraMode === 'fps') {
        const hFwdX = -Math.sin(hyaw);
        const hFwdZ = -Math.cos(hyaw);
        camera.position.set(hx + hFwdX * 2.55, hy + 1.92, hzPos + hFwdZ * 2.55);
        camera.quaternion.setFromEuler(heliEuler);
      } else {
        const backDir = new THREE.Vector3(0, 0, 1).applyEuler(heliEuler);
        const heliDist = 15.6;
        const anchorY = hy + 2.3;
        const camX = hx + backDir.x * heliDist;
        const camZ = hzPos + backDir.z * heliDist;
        const camGround = sampleWorldGround(camX, camZ).y;
        const camY = Math.max(camGround + 1.2, anchorY + backDir.y * heliDist);
        camera.position.set(camX, camY, camZ);
        camera.quaternion.setFromEuler(heliEuler);
      }
      persp.fov = THREE.MathUtils.lerp(persp.fov, fov + 5, Math.min(1, dt * 6));
      persp.updateProjectionMatrix();
    } else {
      // Exact henziMurders First-Person / Third-Person On-Foot Camera with Crouch & Walk Bob!
      const isCrouching = useGameStore.getState().playerCrouching;
      const bobAmp = isCrouching ? 0.014 : 0.032;
      const bobOffset = henziaRefs.footSpeed > 0.45 && footGrounded.current ? Math.sin(footBobPhase.current) * bobAmp : 0;
      const euler = new THREE.Euler(camPitchRef.current, camYawRef.current, 0, 'YXZ');

      if (cameraMode === 'fps') {
        camera.position.set(henziaRefs.footPos.x, henziaRefs.footPos.y + currentEyeHeight.current + bobOffset, henziaRefs.footPos.z);
        camera.quaternion.setFromEuler(euler);
      } else {
        const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler);
        const rightDir = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, camYawRef.current, 0));
        const anchorY = henziaRefs.footPos.y + currentEyeHeight.current - 0.12;
        const camX = henziaRefs.footPos.x + backDir.x * 2.8 + rightDir.x * 0.42;
        const camZ = henziaRefs.footPos.z + backDir.z * 2.8 + rightDir.z * 0.42;
        const camGround = sampleWorldGround(camX, camZ).y;
        const camY = Math.max(camGround + 0.45, anchorY + backDir.y * 2.8 + 0.2);
        camera.position.set(camX, camY, camZ);
        camera.quaternion.setFromEuler(euler);
      }
      if (Math.abs(persp.fov - fov) > 0.1) {
        persp.fov = THREE.MathUtils.lerp(persp.fov, fov, Math.min(1, dt * 8));
        persp.updateProjectionMatrix();
      }
    }

    // ------------------------------------------------------------------------
    // 6. DISTRICT TRACKER & CHECKPOINT ADVANCE
    // ------------------------------------------------------------------------
    prevDistCheckRef.current += dt;
    if (prevDistCheckRef.current > 0.4) {
      prevDistCheckRef.current = 0;
      const dName = getDistrictName(henziaRefs.focusPos.x, henziaRefs.focusPos.z);
      if (dName !== hz.district) hz.setDistrict(dName);

      const mission = HENZIA_MISSIONS.find((m) => m.id === hz.activeMissionId);
      const cp = mission?.checkpoints[hz.missionCheckpointIdx];
      if (cp) {
        const distSq = (henziaRefs.focusPos.x - cp.x) ** 2 + (henziaRefs.focusPos.z - cp.z) ** 2;
        if (distSq < 18 * 18) {
          henziaAudio.playCheckpointChime();
          hz.advanceCheckpoint();
        }
      }
    }
  });

  // Check if an online friend is riding in YOUR Ferrari 458's right-hand passenger bucket seat!
  let ownCarPassenger: Operative | null = null;
  for (const rid of remotePlayerIds) {
    const rv = henziaRefs.remoteVehicles.get(rid);
    if (rv && rv.mode === 'car_passenger' && rv.rideTargetId === playerId) {
      ownCarPassenger = {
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
      };
      break;
    }
  }

  const activeRideTargetId = useHenziaStore((s) => s.activeRideTargetId);
  const showSeatedDriver =
    cameraMode === 'tps' &&
    ((mode === 'driving' && !activeRideTargetId && vehicleTrans === 'none') ||
      (vehicleTrans !== 'none' && transSeated && transRef.current.targetKind === 'own_car'));
  const showWalkingAvatar =
    cameraMode === 'tps' &&
    ((mode === 'on_foot' && vehicleTrans === 'none') || (vehicleTrans !== 'none' && !transSeated));

  return (
    <group>
      {/* Hero Ferrari 458 Italia Supercar + Hinged Driver Door + Exact Blender-Baked ±450° Hand-Over-Hand Driver + Passenger Seat! */}
      <group ref={carGroupRef} position={[HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z]}>
        <HenziaSupercar
          ref={supercarRef}
          paintHex={paint.hex}
          metalness={paint.metalness}
          roughness={paint.roughness}
          isHero
        />
        {showSeatedDriver && (
          <group position={[-0.346, 0.0, -0.025]} rotation={[0, Math.PI, 0]} scale={0.88}>
            <Suspense fallback={null}>
              <OperativeAvatar
                operative={localOperativeRef.current}
                showLabel={false}
                drivingMode
                getSteeringWheelRad={() => henziaRefs.steeringWheelRad}
                getDoorOpen={() => henziaRefs.doorOpen}
              />
            </Suspense>
          </group>
        )}
        {ownCarPassenger && (
          <group position={[0.346, 0.0, -0.025]} rotation={[0, Math.PI, 0]} scale={0.88}>
            <Suspense fallback={null}>
              <OperativeAvatar operative={ownCarPassenger} showLabel={false} forcedAnimState="PassengerSeat" />
            </Suspense>
          </group>
        )}
      </group>

      {/* Real Studio Civilian Mocap Photorealistic Human Avatar (Walk · Jog · Run · Crouch · Jump · Fall · Door Entry!) */}
      {showWalkingAvatar && (
        <Suspense fallback={null}>
          <OperativeAvatar
            operative={localOperativeRef.current}
            showLabel={false}
            forcedAnimState={vehicleTrans !== 'none' ? transClip : null}
            avatarScale={vehicleTrans !== 'none' ? transScale : 1.0}
          />
        </Suspense>
      )}

      {/* Rear Tire Drift Smoke Pool */}
      <instancedMesh ref={smokeInstRef} args={[undefined, undefined, SMOKE_COUNT]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.52, 1]} />
        <meshStandardMaterial color="#e5e7eb" transparent opacity={0.32} roughness={1} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
