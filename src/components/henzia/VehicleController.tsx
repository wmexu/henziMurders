import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { henziaRefs } from '../../game/henziaRefs';
import { CAR_PAINTS, useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';
import { worldRefs } from '../../game/worldRefs';
import { soundEngine } from '../../game/sound';
import {
  getDistrictName,
  HENZIA_MISSIONS,
  HERO_CAR_SPAWN,
  resolveWorldCollisions,
  sampleWorldGround,
  sampleWorldNormal,
} from '../../game/henziaWorld';
import { henziaAudio } from '../../game/henziaAudio';
import { HenziaSupercar, SupercarHandle } from './HenziaSupercar';
import { OperativeAvatar } from '../OperativeAvatar';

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

  const playerId = useGameStore((s) => s.playerId);
  const playerName = useGameStore((s) => s.playerName);
  const playerAccent = useGameStore((s) => s.playerAccent);
  const playerAccessory = useGameStore((s) => s.playerAccessory);
  const playerCrouching = useGameStore((s) => s.playerCrouching);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const escapeMenuOpen = useGameStore((s) => s.escapeMenuOpen);
  const fov = useGameStore((s) => s.fov);
  const respawnNonce = useGameStore((s) => s.respawnNonce);

  const paint = CAR_PAINTS.find((p) => p.id === carPaintId) ?? CAR_PAINTS[0];

  const carGroupRef = useRef<THREE.Group>(null);
  const supercarRef = useRef<SupercarHandle>(null);
  const smokeInstRef = useRef<THREE.InstancedMesh>(null);

  // Synced React state for local OperativeAvatar when walking on foot (updates smoothly at 30Hz only when on foot!)
  const [footState, setFootState] = useState<{ pos: [number, number, number]; yaw: number; speed: number }>({
    pos: [HERO_CAR_SPAWN.x - 2.6, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z],
    yaw: 0,
    speed: 0,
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

  // GTA VI Rigid-Anchor Camera Angles (ZERO X/Z position lag behind the car!)
  const camYawRef = useRef(HERO_CAR_SPAWN.yaw);
  const camPitchRef = useRef(0.14);
  const lastManualLookAt = useRef(0);
  const smoothCamBaseY = useRef(HERO_CAR_SPAWN.y);
  const smoothLaunchKick = useRef(0);

  // On-foot player physics & footsteps
  const footVelY = useRef(0);
  const footGrounded = useRef(true);
  const currentEyeHeight = useRef(STAND_EYE_HEIGHT);
  const footBobPhase = useRef(0);
  const footStepTimer = useRef(0);
  const avatarSyncAccum = useRef(0);

  // Car steering angular acceleration & suspension pitch smoothing (ZERO vertical bounce!)
  const prevSpeedRef = useRef(0);
  const steerVelRef = useRef(0);
  const wheelSpinVelRef = useRef(0);
  const smoothPitchRef = useRef(0);
  const pitchVelRef = useRef(0);
  const smoothRollRef = useRef(0);
  const smoothNormalRef = useRef(new THREE.Vector3(0, 1, 0));
  const prevDistCheckRef = useRef(0);

  const tmpNormal = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpAlign = useMemo(() => new THREE.Quaternion(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpLookTarget = useMemo(() => new THREE.Vector3(), []);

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
    camPitchRef.current = 0.14;
    smoothCamBaseY.current = HERO_CAR_SPAWN.y;
    useHenziaStore.getState().setMode('driving');
  }, [respawnNonce]);

  // Clear stuck inputs when EscapeMenu opens
  useEffect(() => {
    if (escapeMenuOpen) {
      keys.current = {};
      isDraggingLook.current = false;
      worldRefs.mobileInput.joyX = 0;
      worldRefs.mobileInput.joyY = 0;
      henziaRefs.touchInput.throttle = 0;
      henziaRefs.touchInput.brake = 0;
      henziaRefs.touchInput.steer = 0;
      henziaRefs.touchInput.handbrake = false;
    }
  }, [escapeMenuOpen]);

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
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const st = useGameStore.getState();
      const hz = useHenziaStore.getState();
      henziaAudio.unlock();

      if (e.code === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (performance.now() - lastUnlockAt.current < 160) return;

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

      if (e.code === 'KeyF' || e.code === 'KeyE') {
        if (hz.mode === 'driving') {
          const leftX = -Math.cos(henziaRefs.carYaw) * 2.65;
          const leftZ = Math.sin(henziaRefs.carYaw) * 2.65;
          const safeExit = resolveWorldCollisions(henziaRefs.carPos.x + leftX, henziaRefs.carPos.z + leftZ, 0.6);
          const fx = safeExit.x;
          const fz = safeExit.z;
          const fy = Math.max(0.05, sampleWorldGround(fx, fz).y + 0.05);
          henziaRefs.footPos.set(fx, fy, fz);
          henziaRefs.footYaw = henziaRefs.carYaw;
          henziaRefs.footSpeed = 0;
          camYawRef.current = henziaRefs.carYaw;
          camPitchRef.current = 0.08;
          footVelY.current = 0;
          footGrounded.current = true;
          setFootState({ pos: [fx, fy, fz], yaw: henziaRefs.carYaw, speed: 0 });
          st.setPlayerCrouching(false);
          hz.setMode('on_foot');
        } else {
          const d = henziaRefs.footPos.distanceTo(henziaRefs.carPos);
          if (d < 8.5) {
            st.setPlayerCrouching(false);
            camYawRef.current = henziaRefs.carYaw;
            camPitchRef.current = 0.14;
            hz.setMode('driving');
          } else {
            const cx = henziaRefs.footPos.x + Math.cos(henziaRefs.footYaw) * 3.0;
            const cz = henziaRefs.footPos.z - Math.sin(henziaRefs.footYaw) * 3.0;
            henziaRefs.carPos.set(cx, sampleWorldGround(cx, cz).y + 0.075, cz);
            henziaRefs.speedMs = 0;
            henziaRefs.carVel.set(0, 0, 0);
            st.setPlayerCrouching(false);
            camYawRef.current = henziaRefs.carYaw;
            camPitchRef.current = 0.14;
            hz.setMode('driving');
          }
        }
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

    const onWindowBlur = () => clearAllKeys();
    const onVisibilityChange = () => {
      if (document.hidden) clearAllKeys();
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === gl.domElement;
      const st = useGameStore.getState();
      st.setPointerLocked(locked);

      if (locked) {
        skipNextUnlockMenu.current = false;
        if (st.freeCursor) st.setFreeCursor(false);
        return;
      }

      clearAllKeys();
      if (skipNextUnlockMenu.current || st.freeCursor) {
        skipNextUnlockMenu.current = false;
        return;
      }

      if (st.screen === 'in_server' && st.sceneReady && !st.escapeMenuOpen) {
        lastUnlockAt.current = performance.now();
        st.setEscapeMenuOpen(true);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const st = useGameStore.getState();
      if (st.escapeMenuOpen || st.freeCursor) return;
      const sens = 0.0006 + st.mouseSensitivity * 0.00032;
      const hz = useHenziaStore.getState();
      const maxPitch = hz.mode === 'driving' ? 0.65 : 1.25;
      const minPitch = hz.mode === 'driving' ? -0.08 : -1.25;

      if (document.pointerLockElement === gl.domElement) {
        camYawRef.current -= e.movementX * sens;
        camPitchRef.current = Math.max(minPitch, Math.min(maxPitch, camPitchRef.current + e.movementY * sens * (hz.mode === 'driving' ? 0.85 : -1)));
        lastManualLookAt.current = performance.now();
      } else if (isDraggingLook.current) {
        const dx = e.clientX - lastDragPos.current.x;
        const dy = e.clientY - lastDragPos.current.y;
        lastDragPos.current = { x: e.clientX, y: e.clientY };
        camYawRef.current -= dx * (sens * 1.8);
        camPitchRef.current = Math.max(minPitch, Math.min(maxPitch, camPitchRef.current + dy * (sens * 1.6) * (hz.mode === 'driving' ? 0.85 : -1)));
        lastManualLookAt.current = performance.now();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const st = useGameStore.getState();
      if (st.escapeMenuOpen || !st.sceneReady || st.freeCursor) return;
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
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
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
    const activePlay = !gs.escapeMenuOpen && gs.sceneReady;

    // 1. Consume Mobile Touch Camera Drag smoothly
    const mob = worldRefs.mobileInput;
    if (activePlay && (mob.lookDeltaX !== 0 || mob.lookDeltaY !== 0)) {
      const touchSens = 0.0022 + gs.mouseSensitivity * 0.00052;
      const maxPitch = hz.mode === 'driving' ? 0.65 : 1.25;
      const minPitch = hz.mode === 'driving' ? -0.08 : -1.25;
      camYawRef.current -= mob.lookDeltaX * touchSens;
      camPitchRef.current = Math.max(
        minPitch,
        Math.min(maxPitch, camPitchRef.current + mob.lookDeltaY * touchSens * (hz.mode === 'driving' ? 0.85 : -1))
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
    const drivingActive = activePlay && hz.mode === 'driving';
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

    const nitroActive = wantsBoost && rawThrottle > 0.1 && henziaRefs.nitro > 3;
    if (nitroActive) henziaRefs.nitro = Math.max(0, henziaRefs.nitro - dt * 24);
    else henziaRefs.nitro = Math.min(100, henziaRefs.nitro + dt * 9.5);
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

    // 2. High-Speed 900-Degree Left / 900-Degree Right Cockpit Steering Wheel (-5*PI .. +5*PI = -900 deg .. +900 deg!)
    //    Spins rapidly with crisp angular acceleration & fast return-to-center even at high road speeds!
    const MAX_WHEEL_RAD = Math.PI * 5.0; // Exactly 900 degrees left (+900°) and 900 degrees right (-900°)!
    const targetWheelRad = steerInput * MAX_WHEEL_RAD;
    const wheelStiff = isActivelySteering ? 42.0 : 48.0 + Math.min(35.0, absSpeed * 0.8);
    const wheelDamp = isActivelySteering ? 10.5 : 11.5;
    const wheelAccel = (targetWheelRad - henziaRefs.steeringWheelRad) * wheelStiff - wheelSpinVelRef.current * wheelDamp;
    wheelSpinVelRef.current = Math.max(-44, Math.min(44, wheelSpinVelRef.current + wheelAccel * dt));
    henziaRefs.steeringWheelRad = Math.max(
      -MAX_WHEEL_RAD,
      Math.min(MAX_WHEEL_RAD, henziaRefs.steeringWheelRad + wheelSpinVelRef.current * dt)
    );
    if (!isActivelySteering && Math.abs(henziaRefs.steeringWheelRad) < 0.01 && Math.abs(wheelSpinVelRef.current) < 0.05) {
      henziaRefs.steeringWheelRad = 0;
      wheelSpinVelRef.current = 0;
    }

    const moveFactor = Math.min(1, absSpeed / 4.2);
    const reverseSign = speed >= -0.05 ? 1 : -1;
    const driftTurnBoost = handbrake && absSpeed > 9 ? 1.55 : 1.0;
    const yawDelta = henziaRefs.steerAngle * 2.75 * moveFactor * reverseSign * driftTurnBoost * dt;
    henziaRefs.carYaw += yawDelta;

    const fwdX = -Math.sin(henziaRefs.carYaw);
    const fwdZ = -Math.cos(henziaRefs.carYaw);
    const targetVx = fwdX * speed;
    const targetVz = fwdZ * speed;
    const lateralGrip = handbrake ? 2.4 : groundHere.surface === 'sand' ? 5.2 : 9.8;
    henziaRefs.carVel.x = THREE.MathUtils.lerp(henziaRefs.carVel.x, targetVx, Math.min(1, dt * lateralGrip));
    henziaRefs.carVel.z = THREE.MathUtils.lerp(henziaRefs.carVel.z, targetVz, Math.min(1, dt * lateralGrip));

    const slipMag = Math.hypot(henziaRefs.carVel.x - targetVx, henziaRefs.carVel.z - targetVz);
    const driftIntensity = Math.min(1, Math.max(0, (slipMag - 2.2) / 11));
    henziaRefs.drifting = driftIntensity > 0.15;
    henziaRefs.driftIntensity = driftIntensity;

    const col = resolveWorldCollisions(henziaRefs.carPos.x + henziaRefs.carVel.x * dt, henziaRefs.carPos.z + henziaRefs.carVel.z * dt, 2.05);
    henziaRefs.carPos.x = col.x;
    henziaRefs.carPos.z = col.z;
    if (col.hit) {
      const vn = henziaRefs.carVel.x * col.nx + henziaRefs.carVel.z * col.nz;
      if (vn < 0) {
        henziaRefs.carVel.x -= 1.35 * vn * col.nx;
        henziaRefs.carVel.z -= 1.35 * vn * col.nz;
        speed *= 0.58;
      }
    }

    const groundAfter = sampleWorldGround(henziaRefs.carPos.x, henziaRefs.carPos.z);
    const roadTopOffset =
      groundAfter.surface === 'road' || groundAfter.surface === 'highway' || groundAfter.surface === 'bridge' ? 0.075 : 0.03;
    const targetGroundY = Math.max(-0.35, groundAfter.y + roadTopOffset);
    // Keep ride height dead-level on city pavement (no micro vertical bobbing!)
    henziaRefs.carPos.y =
      groundAfter.surface === 'road' || groundAfter.surface === 'sidewalk'
        ? THREE.MathUtils.lerp(henziaRefs.carPos.y, targetGroundY, Math.min(1, dt * 14))
        : THREE.MathUtils.lerp(henziaRefs.carPos.y, targetGroundY, Math.min(1, dt * 18));

    henziaRefs.wheelSpin -= (speed * dt) / WHEEL_RADIUS;
    henziaRefs.speedMs = speed;
    henziaRefs.speedKmh = Math.abs(speed) * 3.6;
    henziaRefs.throttle = rawThrottle;
    henziaRefs.braking = braking;
    henziaRefs.reversing = reversing;

    const kmh = henziaRefs.speedKmh;
    const gear = speed < -0.3 ? -1 : kmh < 48 ? 1 : kmh < 92 ? 2 : kmh < 142 ? 3 : kmh < 196 ? 4 : kmh < 254 ? 5 : 6;
    henziaRefs.gear = gear;
    const gearBounds = [0, 48, 92, 142, 196, 254, 360];
    const gMin = gear === -1 ? 0 : gearBounds[gear - 1];
    const gMax = gear === -1 ? 65 : gearBounds[gear];
    const gearFrac = Math.max(0, Math.min(1, (kmh - gMin) / Math.max(1, gMax - gMin)));
    henziaRefs.rpm = THREE.MathUtils.lerp(henziaRefs.rpm, 950 + (rawThrottle > 0 || reversing ? 1400 : 0) + gearFrac * 6200, Math.min(1, dt * 10));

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

    if (carGroupRef.current) {
      // On flat city roads/sidewalks, keep chassis normal strictly vertical (0,1,0) so curb edges NEVER bounce/tilt the car!
      if (groundAfter.surface === 'road' || groundAfter.surface === 'sidewalk') {
        tmpNormal.set(0, 1, 0);
      } else {
        sampleWorldNormal(henziaRefs.carPos.x, henziaRefs.carPos.z, tmpNormal);
      }
      smoothNormalRef.current.lerp(tmpNormal, Math.min(1, dt * 8)).normalize();
      tmpAlign.setFromUnitVectors(upVec, smoothNormalRef.current);
      tmpQuat.setFromAxisAngle(upVec, henziaRefs.carYaw);
      carGroupRef.current.position.copy(henziaRefs.carPos);
      carGroupRef.current.quaternion.copy(tmpAlign).multiply(tmpQuat);
    }

    supercarRef.current?.setTelemetry({
      steerAngle: henziaRefs.steerAngle,
      steeringWheelRad: henziaRefs.steeringWheelRad,
      wheelSpin: henziaRefs.wheelSpin,
      braking,
      reversing,
      lightsOn: headlightsOn && (hz.timeOfDay === 'night' || henziaRefs.liveAtmo.nightWeight > 0.35),
      nitroActive,
      pitch: smoothPitchRef.current,
      roll: smoothRollRef.current,
      suspensionY: 0,
    });

    henziaAudio.update(henziaRefs.rpm, rawThrottle, driftIntensity, nitroActive, drivingActive);

    // ------------------------------------------------------------------------
    // 3. REAL ANIMATED ON-FOOT WALK / SPRINT / CROUCH / JUMP (100% henziMurders!)
    // ------------------------------------------------------------------------
    if (hz.mode === 'on_foot') {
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
      const footGround = Math.max(0.04, sampleWorldGround(fc.x, fc.z).y + 0.05);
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
      }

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

      // Sync animated OperativeAvatar props at 30 Hz
      avatarSyncAccum.current += dt;
      if (avatarSyncAccum.current >= 0.032) {
        avatarSyncAccum.current = 0;
        setFootState({
          pos: [henziaRefs.footPos.x, henziaRefs.footPos.y, henziaRefs.footPos.z],
          yaw: henziaRefs.footYaw,
          speed: actualSpeed,
        });
      }
    }

    // Update universal focus point (used by Terrain Streamer, Shadow Tracker, Ocean, Sky, Minimap!)
    if (hz.mode === 'driving') {
      henziaRefs.focusPos.copy(henziaRefs.carPos);
      henziaRefs.focusYaw = henziaRefs.carYaw;
    } else {
      henziaRefs.focusPos.copy(henziaRefs.footPos);
      henziaRefs.focusYaw = camYawRef.current;
    }

    // ------------------------------------------------------------------------
    // 4. REAR-TIRE DRIFT SMOKE PARTICLES
    // ------------------------------------------------------------------------
    if (driftIntensity > 0.18 && hz.mode === 'driving') {
      const rightX = Math.cos(henziaRefs.carYaw);
      const rightZ = -Math.sin(henziaRefs.carYaw);
      for (const side of [-0.84, 0.84]) {
        const p = smokePool[smokeCursorRef.current % SMOKE_COUNT];
        smokeCursorRef.current++;
        p.x = henziaRefs.carPos.x - fwdX * 1.48 + rightX * side + (Math.random() - 0.5) * 0.2;
        p.y = henziaRefs.carPos.y + 0.22;
        p.z = henziaRefs.carPos.z - fwdZ * 1.48 + rightZ * side + (Math.random() - 0.5) * 0.2;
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

    if (hz.mode === 'driving') {
      // Auto-align camera yaw smoothly behind car when driving forward/backward (after 1.1s of no manual mouse look!)
      const manualIdle = performance.now() - lastManualLookAt.current > 1100;
      if (!isDraggingLook.current && manualIdle && absSpeed > 1.2) {
        const targetFollowYaw = speed >= -0.6 ? henziaRefs.carYaw : henziaRefs.carYaw + Math.PI;
        let diff = targetFollowYaw - camYawRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        camYawRef.current += diff * Math.min(1, dt * 4.8);
        camPitchRef.current = THREE.MathUtils.lerp(camPitchRef.current, 0.14, Math.min(1, dt * 3.2));
      }

      // Smooth only vertical ground bounce (NEVER X/Z!) + tiny tasteful 0.35m launch kick!
      smoothCamBaseY.current = THREE.MathUtils.lerp(smoothCamBaseY.current, henziaRefs.carPos.y, Math.min(1, dt * 14));
      const targetKick = Math.max(-0.22, Math.min(0.38, accelMs2 * 0.012));
      smoothLaunchKick.current = THREE.MathUtils.lerp(smoothLaunchKick.current, targetKick, Math.min(1, dt * 6));

      if (cameraMode === 'fps') {
        // Authentic Cockpit / Hood Driver View
        camera.position.set(
          henziaRefs.carPos.x + fwdX * 0.38,
          smoothCamBaseY.current + 1.14,
          henziaRefs.carPos.z + fwdZ * 0.38
        );
        tmpLookTarget.set(
          henziaRefs.carPos.x + fwdX * 32,
          smoothCamBaseY.current + 1.05 - camPitchRef.current * 4,
          henziaRefs.carPos.z + fwdZ * 32
        );
        camera.lookAt(tmpLookTarget);
        persp.fov = THREE.MathUtils.lerp(persp.fov, fov, Math.min(1, dt * 8));
        persp.updateProjectionMatrix();
      } else {
        // TRUE GTA VI LOCKED CHASE CAMERA (exact tight distance & framing from GTA VI references!)
        const orbitFwdX = -Math.sin(camYawRef.current);
        const orbitFwdZ = -Math.cos(camYawRef.current);
        const fixedDist = 5.1 + Math.min(0.42, (henziaRefs.speedKmh / 300) * 0.42) + smoothLaunchKick.current;
        const fixedHeight = 1.84 + camPitchRef.current * 2.55;

        const camX = henziaRefs.carPos.x - orbitFwdX * fixedDist;
        const camZ = henziaRefs.carPos.z - orbitFwdZ * fixedDist;
        const camGround = sampleWorldGround(camX, camZ).y;
        const camY = Math.max(camGround + 0.75, smoothCamBaseY.current + fixedHeight);

        camera.position.set(camX, camY, camZ);
        tmpLookTarget.set(
          henziaRefs.carPos.x + orbitFwdX * 6.5,
          smoothCamBaseY.current + 1.18,
          henziaRefs.carPos.z + orbitFwdZ * 6.5
        );
        camera.lookAt(tmpLookTarget);

        // Subtle GTA VI speed-sense FOV (max +7 deg — NEVER stretches car away!)
        const targetFov = fov + Math.min(7, (henziaRefs.speedKmh / 290) * 6.5) + (nitroActive ? 3.5 : 0);
        persp.fov = THREE.MathUtils.lerp(persp.fov, targetFov, Math.min(1, dt * 6));
        persp.updateProjectionMatrix();
      }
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

  // Local player articulated 2-bone IK OperativeAvatar (identical to henziMurders!)
  const localOperative = useMemo(
    () => ({
      id: playerId,
      name: playerName,
      role: 'innocent' as const,
      isBot: false,
      alive: true,
      position: footState.pos,
      yaw: footState.yaw,
      speed: escapeMenuOpen ? 0 : footState.speed,
      weaponEquipped: false,
      crouching: playerCrouching,
      accessory: playerAccessory,
      suitAccent: playerAccent,
    }),
    [playerId, playerName, footState, escapeMenuOpen, playerCrouching, playerAccessory, playerAccent]
  );

  return (
    <group>
      {/* Hero Ferrari 458 Italia Supercar */}
      <group ref={carGroupRef} position={[HERO_CAR_SPAWN.x, HERO_CAR_SPAWN.y, HERO_CAR_SPAWN.z]}>
        <HenziaSupercar
          ref={supercarRef}
          paintHex={paint.hex}
          metalness={paint.metalness}
          roughness={paint.roughness}
          isHero
        />
      </group>

      {/* Real 2-Bone Analytical IK Walking & Crouching Player Avatar (from henziMurders!) */}
      {mode === 'on_foot' && cameraMode === 'tps' && (
        <OperativeAvatar operative={localOperative} showLabel={false} />
      )}

      {/* Rear Tire Drift Smoke Pool */}
      <instancedMesh ref={smokeInstRef} args={[undefined, undefined, SMOKE_COUNT]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.52, 1]} />
        <meshStandardMaterial color="#e5e7eb" transparent opacity={0.32} roughness={1} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
