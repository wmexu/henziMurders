import * as THREE from 'three';
import { HELICOPTER_SPAWNS, HERO_CAR_SPAWN } from './henziaWorld';
import { AccessoryType } from './types';

export type HenziaMode =
  | 'driving'
  | 'on_foot'
  | 'car_passenger'
  | 'heli_pilot'
  | 'heli_passenger';

export interface HelicopterState {
  id: string;
  name: string;
  liveryHex: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  rotorRpm: number;      // 0..1 smooth turbine spool
  mainRotorSpin: number; // cumulative rad
  tailRotorSpin: number; // cumulative rad
  doorOpenL: number;     // 0..1 left cabin door (Co-Pilot / Rear Passenger)
  doorOpenR: number;     // 0..1 right cockpit door (Pilot)
  pilotId: string | null;
  seat1Id: string | null;
  seat2Id: string | null;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  lastNetUpdate: number;
}

export interface RemoteVehicleState {
  id: string;
  name: string;
  color: string;
  suitAccent: string;
  accessory: AccessoryType;
  mode: HenziaMode;
  rideTargetId?: string | null; // Friend playerId (for car_passenger) or heliId (for heli_pilot / heli_passenger)
  rideSeatIdx?: number;         // 0 = driver/pilot, 1 = co-pilot/car passenger, 2 = rear heli cabin
  // Active player focus position (used by minimap & world map!)
  x: number;
  y: number;
  z: number;
  yaw: number;
  // Separate persistent Ferrari 458 position so the car stays parked where the player exited it!
  carX: number;
  carY: number;
  carZ: number;
  carYaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steer: number;
  steeringWheelRad?: number;
  doorOpen?: number;
  doorOpenR?: number;
  /** Temporary passenger-door open signal sent to a friend's Ferrari when boarding/exiting their Seat 2! */
  boardingCarId?: string | null;
  boardingCarDoorR?: number;
  wheelSpin: number;
  braking: boolean;
  lights: boolean;
  crouching?: boolean;
  grounded?: boolean;
  velY?: number;
  lastSeen: number;
}

export function createInitialHelicopters(): HelicopterState[] {
  return HELICOPTER_SPAWNS.map((sp) => ({
    id: sp.id,
    name: sp.name,
    liveryHex: sp.liveryHex,
    x: sp.x,
    y: sp.y,
    z: sp.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: sp.yaw,
    pitch: 0,
    roll: 0,
    rotorRpm: 0,
    mainRotorSpin: 0,
    tailRotorSpin: 0,
    doorOpenL: 0,
    doorOpenR: 0,
    pilotId: null,
    seat1Id: null,
    seat2Id: null,
    spawnX: sp.x,
    spawnY: sp.y,
    spawnZ: sp.z,
    spawnYaw: sp.yaw,
    lastNetUpdate: 0,
  }));
}

export const henziaRefs = {
  // Authoritative Personal Ferrari 458 State (60 FPS)
  carPos: new THREE.Vector3(HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z),
  carVel: new THREE.Vector3(0, 0, 0),
  carYaw: HERO_CAR_SPAWN.yaw,
  carPitch: 0,
  carRoll: 0,
  speedMs: 0,
  speedKmh: 0,
  rpm: 950,
  gear: 1,
  steerAngle: 0,
  steeringWheelRad: 0,
  doorOpen: 0,
  doorOpenR: 0,
  /** When boarding/exiting a friend's Ferrari passenger door, holds that friend's ID & live door angle 0..1 */
  boardingCarId: null as string | null,
  boardingCarDoorR: 0,
  wheelSpin: 0,
  throttle: 0,
  braking: false,
  reversing: false,
  drifting: false,
  driftIntensity: 0,
  nitro: 100,
  nitroActive: false,
  suspensionBounce: 0,

  // Active passenger / helicopter ride references (zero React churn!)
  activeRideTargetId: null as string | null,
  activeSeatIdx: 0,

  // 4 Real World Helicopters (3 seats each, synced via Supabase Realtime!)
  helicopters: createInitialHelicopters(),

  // On-foot player position
  footPos: new THREE.Vector3(HERO_CAR_SPAWN.x - 3.2, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z),
  footYaw: 0,
  footSpeed: 0,
  footGrounded: true,
  footVelY: 0,

  // Active focal point (car / helicopter / friend car / on-foot)
  focusPos: new THREE.Vector3(HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z),
  focusYaw: HERO_CAR_SPAWN.yaw,

  // Interactive mouse-orbit camera look offset
  camOrbitYaw: 0,
  camOrbitPitch: 0.14,
  camLastDragTime: 0,

  // Volumetric GodRays Sun Mesh ref
  sunMesh: null as THREE.Mesh | null,

  // Smooth 9-minute Day -> Sunset -> Night continuous cycle state
  cycleClockSec: 0,
  liveAtmo: {
    sunDir: new THREE.Vector3(-0.48, 0.44, -0.76).normalize(),
    sunColor: new THREE.Color('#fff0d4'),
    skyHorizon: new THREE.Color('#e2d7c8'),
    skyZenith: new THREE.Color('#1b4986'),
    fogColor: new THREE.Color('#c7d5e2'),
    fogNear: 580,
    fogFar: 4200,
    nightWeight: 0,
  },

  // Mobile / Touch input bridge
  touchInput: {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    nitro: false,
    heliUp: false,
    heliDown: false,
  },

  // Unified proximity-based enter/exit & car-respawn callbacks registered by VehicleController
  requestVehicleToggle: null as (() => void) | null,
  requestCarRespawn: null as (() => void) | null,

  // Remote multiplayer vehicles map
  remoteVehicles: new Map<string, RemoteVehicleState>(),
};
