import * as THREE from 'three';
import { HERO_CAR_SPAWN } from './henziaWorld';

/**
 * Zero-React-Re-render 60 FPS live telemetry & transforms shared between
 * VehicleController, Chase Camera, Shadow Tracker, Ocean/Terrain Streamer,
 * Supabase 20 Hz Broadcaster, and Canvas Minimap HUD.
 */
import { AccessoryType } from './types';

export interface RemoteVehicleState {
  id: string;
  name: string;
  color: string;
  suitAccent: string;
  accessory: AccessoryType;
  mode: 'driving' | 'on_foot';
  // Active player focus position (car when driving, character when on foot — used by minimap & world map!)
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
  wheelSpin: number;
  braking: boolean;
  lights: boolean;
  crouching?: boolean;
  lastSeen: number;
}

export const henziaRefs = {
  // Authoritative Vehicle World State (60 FPS)
  carPos: new THREE.Vector3(HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z),
  carVel: new THREE.Vector3(0, 0, 0),
  carYaw: HERO_CAR_SPAWN.yaw,
  carPitch: 0,
  carRoll: 0,
  speedMs: 0,          // signed forward velocity (m/s)
  speedKmh: 0,         // abs speed (km/h)
  rpm: 950,            // 900 .. 8500 RPM
  gear: 1,             // -1 = R, 1..6
  steerAngle: 0,       // front wheel visual steering angle (rad)
  steeringWheelRad: 0, // cockpit steering wheel rotation (-5*PI .. +5*PI => -900 deg .. +900 deg!)
  wheelSpin: 0,        // cumulative tire rotation (rad)
  throttle: 0,
  braking: false,
  reversing: false,
  drifting: false,
  driftIntensity: 0,
  nitro: 100,          // 0..100
  nitroActive: false,
  suspensionBounce: 0,

  // On-foot player position (when exited from car via F)
  footPos: new THREE.Vector3(HERO_CAR_SPAWN.x - 3.2, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z),
  footYaw: 0,
  footSpeed: 0,

  // Active focal point (car when driving, player when on foot)
  focusPos: new THREE.Vector3(HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z),
  focusYaw: HERO_CAR_SPAWN.yaw,

  // Interactive mouse-orbit camera look offset (resets smoothly when driving)
  camOrbitYaw: 0,
  camOrbitPitch: 0.14,
  camLastDragTime: 0,

  // Volumetric GodRays Sun Mesh ref (passed to Postprocessing EffectComposer!)
  sunMesh: null as THREE.Mesh | null,

  // Smooth 9-minute Day (3m) -> Sunset (3m) -> Night (3m) continuous cycle state (60 FPS, zero React churn!)
  cycleClockSec: 0, // 0..180 Day, 180..360 Sunset, 360..540 Night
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
  },

  // Remote multiplayer vehicles map (mutated smoothly without React churn!)
  remoteVehicles: new Map<string, RemoteVehicleState>(),
};
