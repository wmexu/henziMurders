import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CapsuleCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import { useGameStore } from '../game/store';
import { soundEngine } from '../game/sound';
import {
  broadcastCoinCollect,
  broadcastElimination,
  broadcastFireAlarm,
  broadcastGunPickup,
  broadcastKnifeThrow,
  broadcastRoundOver,
  broadcastShot,
} from '../game/supabaseMultiplayer';
import { FIRE_ALARM_POS, FIRE_EXTINGUISHER_STATIONS, getRoomNameAt } from '../game/mapData';
import { worldRefs } from '../game/worldRefs';
import { chatFocusBridge } from '../game/chatStore';
import { OperativeAvatar } from './OperativeAvatar';

const WALK_SPEED = 4.35;
const SPRINT_SPEED = 6.45;
const CROUCH_SPEED = 2.25;
const JUMP_IMPULSE = 6.2;
const STAND_EYE_HEIGHT = 1.62;
const CROUCH_EYE_HEIGHT = 1.04;

function FPSRightHand({ mode }: { mode: 'knife' | 'pistol' | 'extinguisher' }) {
  const isKnife = mode === 'knife';
  const isExt = mode === 'extinguisher';
  const palmPos: [number, number, number] = isExt
    ? [0.012, 0.04, 0.085]
    : isKnife
    ? [0.015, -0.022, 0.026]
    : [0.004, -0.006, 0.084];
  const thumbPos: [number, number, number] = isExt
    ? [-0.016, 0.068, 0.072]
    : isKnife
    ? [-0.016, 0.002, 0.014]
    : [-0.022, 0.014, 0.070];
  const fingersPos: [number, number, number] = isExt
    ? [-0.012, 0.036, 0.072]
    : isKnife
    ? [-0.014, -0.024, 0.014]
    : [-0.016, -0.010, 0.068];
  const cuffPos: [number, number, number] = isExt
    ? [0.045, -0.008, 0.165]
    : isKnife
    ? [0.042, -0.056, 0.105]
    : [0.024, -0.036, 0.165];
  const sleevePos: [number, number, number] = isExt
    ? [0.095, -0.075, 0.31]
    : isKnife
    ? [0.088, -0.118, 0.255]
    : [0.065, -0.095, 0.315];
  const sleeveRot: [number, number, number] = isKnife ? [1.18, 0.26, -0.22] : [1.24, 0.18, -0.18];

  return (
    <group>
      <mesh position={palmPos} scale={[0.82, 0.92, 1.08]} castShadow>
        <sphereGeometry args={[0.031, 14, 12]} />
        <meshStandardMaterial color="#c49376" roughness={0.56} metalness={0.0} />
      </mesh>
      <mesh position={fingersPos} rotation={[0.15, 0.12, 0.08]} scale={[0.76, 1.05, 0.85]} castShadow>
        <capsuleGeometry args={[0.015, 0.026, 6, 10]} />
        <meshStandardMaterial color="#b9876a" roughness={0.58} metalness={0.0} />
      </mesh>
      <mesh position={thumbPos} rotation={[0.85, 0.25, -0.35]} castShadow>
        <capsuleGeometry args={[0.011, 0.028, 6, 10]} />
        <meshStandardMaterial color="#c49376" roughness={0.55} metalness={0.0} />
      </mesh>
      <mesh position={cuffPos} rotation={sleeveRot}>
        <cylinderGeometry args={[0.034, 0.037, 0.036, 16]} />
        <meshStandardMaterial color="#e4e7ec" roughness={0.62} metalness={0.0} />
      </mesh>
      <mesh position={sleevePos} rotation={sleeveRot}>
        <cylinderGeometry args={[0.042, 0.052, 0.28, 16]} />
        <meshStandardMaterial color="#161820" roughness={0.70} metalness={0.04} />
      </mesh>
    </group>
  );
}

export function PlayerController() {
  const { camera, gl } = useThree();
  const bodyRef = useRef<RapierRigidBody>(null);
  const viewmodelRef = useRef<THREE.Group>(null);
  const muzzleLightRef = useRef<THREE.PointLight>(null);

  const playerRole = useGameStore((s) => s.playerRole);
  const playerAlive = useGameStore((s) => s.playerAlive);
  const playerCrouching = useGameStore((s) => s.playerCrouching);
  const escapeMenuOpen = useGameStore((s) => s.escapeMenuOpen);
  const weaponEquipped = useGameStore((s) => s.weaponEquipped);
  const activeSlot = useGameStore((s) => s.activeSlot);
  const isSprayingExtinguisher = useGameStore((s) => s.isSprayingExtinguisher);
  const itemsUnlocked = useGameStore((s) => s.itemsUnlocked);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const playerPos = useGameStore((s) => s.playerPos);
  const playerName = useGameStore((s) => s.playerName);
  const playerId = useGameStore((s) => s.playerId);
  const playerAccessory = useGameStore((s) => s.playerAccessory);
  const respawnNonce = useGameStore((s) => s.respawnNonce);
  const fov = useGameStore((s) => s.fov);

  const { scene: knifeGltf } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const { scene: gunGltf } = useGLTF('/models/weapon_gun.glb', '/draco/');
  const { scene: extGltf } = useGLTF('/models/fire_extinguisher.glb', '/draco/');

  const viewKnife = useMemo(() => knifeGltf.clone(true), [knifeGltf]);
  const viewGun = useMemo(() => gunGltf.clone(true), [gunGltf]);
  const viewExt = useMemo(() => extGltf.clone(true), [extGltf]);

  const keys = useRef<Record<string, boolean>>({});
  const isDraggingLook = useRef(false);
  const lastDragPos = useRef({ x: 0, y: 0 });
  const lastUnlockAt = useRef(0);
  const skipNextUnlockMenu = useRef(false);
  const suppressAutoMenuUntil = useRef(0);
  const unlockMenuTimerRef = useRef<number | null>(null);
  const yaw = useRef(Math.PI);
  const pitch = useRef(0);
  const currentEyeHeight = useRef(STAND_EYE_HEIGHT);
  const bobPhase = useRef(0);
  const stepTimer = useRef(0);
  const recoil = useRef(0);
  const slashProgress = useRef(0);
  const muzzleFlashTimer = useRef(0);
  const moveSpeedRef = useRef(0);
  const specCamPos = useRef(new THREE.Vector3(0, 2, 3));

  // Sync PerspectiveCamera FOV live from Settings menu
  useEffect(() => {
    const pCam = camera as THREE.PerspectiveCamera;
    if (pCam && pCam.isPerspectiveCamera && pCam.fov !== fov) {
      pCam.fov = fov;
      pCam.updateProjectionMatrix();
    }
  }, [camera, fov]);

  // Immediately halt ALL movement, keys, velocity & spray when Escape Menu opens (fixes running-in-place bug!)
  useEffect(() => {
    if (escapeMenuOpen) {
      keys.current = {};
      isDraggingLook.current = false;
      moveSpeedRef.current = 0;
      worldRefs.mobileInput.joyX = 0;
      worldRefs.mobileInput.joyY = 0;
      worldRefs.mobileInput.sprayingHeld = false;
      useGameStore.getState().setSprayingExtinguisher(false);
      if (bodyRef.current) {
        const v = bodyRef.current.linvel();
        bodyRef.current.setLinvel({ x: 0, y: v.y, z: 0 }, true);
      }
    }
  }, [escapeMenuOpen]);

  // Teleport physics capsule cleanly on spawn / new round / respawn
  useEffect(() => {
    const sp = useGameStore.getState().playerPos;
    if (bodyRef.current) {
      bodyRef.current.setTranslation({ x: sp[0], y: 1.02, z: sp[2] }, true);
      bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    yaw.current = Math.atan2(-sp[0], -sp[2]);
    pitch.current = 0;
    currentEyeHeight.current = STAND_EYE_HEIGHT;
    keys.current = {};
    moveSpeedRef.current = 0;
  }, [respawnNonce]);

  const performContextInteract = () => {
    const st = useGameStore.getState();
    if (!st.playerAlive) {
      st.cycleSpectateTarget(1);
      return;
    }

    // 1. Pick up Dropped Sheriff Gun (Innocent during active round)
    if (st.phase === 'playing' && st.droppedGun.active && st.playerRole === 'innocent') {
      const d = Math.hypot(
        st.playerPos[0] - st.droppedGun.position[0],
        st.playerPos[2] - st.droppedGun.position[2]
      );
      if (d < 2.4) {
        st.pickupDroppedGun();
        broadcastGunPickup(st.playerId, st.playerName);
        return;
      }
    }

    // 2. Pick up Fire Extinguisher (ONLY during active fire emergency!)
    if (st.fireAlarmActive && !st.hasExtinguisher) {
      for (const ext of FIRE_EXTINGUISHER_STATIONS) {
        const de = Math.hypot(st.playerPos[0] - ext.pos[0], st.playerPos[2] - ext.pos[2]);
        if (de < 2.8) {
          st.pickupExtinguisher();
          return;
        }
      }
    }
  };

  const performPrimaryAttack = () => {
    const st = useGameStore.getState();
    if (!st.playerAlive) return;

    // Direct crosshair click on the wall-mounted Fire Alarm box (NO hints, works in FPS/TPS even unarmed!)
    if (!st.fireAlarmActive) {
      const eye = new THREE.Vector3(st.playerPos[0], st.playerPos[1] + currentEyeHeight.current, st.playerPos[2]);
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch.current, yaw.current, 0, 'YXZ')).normalize();
      const alarmCenter = new THREE.Vector3(FIRE_ALARM_POS[0], FIRE_ALARM_POS[1], FIRE_ALARM_POS[2]);
      const toAlarm = alarmCenter.clone().sub(eye);
      const dist = toAlarm.length();
      if (dist < 4.5) {
        const proj = toAlarm.dot(dir);
        if (proj > 0.2) {
          const perpSq = Math.max(0, dist * dist - proj * proj);
          if (perpSq <= 0.28 * 0.28) {
            st.triggerFireAlarm(false);
            broadcastFireAlarm();
            return;
          }
        }
      }
    }

    if (st.activeSlot === 'extinguisher' && st.fireAlarmActive) {
      st.setSprayingExtinguisher(true);
      return;
    }
    if (st.phase !== 'playing' || !st.itemsUnlocked || !st.weaponEquipped || st.activeSlot !== 'weapon') return;
    const now = performance.now();
    if (now < st.attackCooldownUntil) return;

    const eye = new THREE.Vector3(st.playerPos[0], st.playerPos[1] + currentEyeHeight.current, st.playerPos[2]);
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch.current, yaw.current, 0, 'YXZ')).normalize();

    if (st.playerRole === 'murderer') {
      st.setAttackCooldown(680);
      slashProgress.current = 0.001;
      soundEngine.playKnifeSlash();

      let bestId: string | null = null;
      let bestDist = 2.45;
      for (const op of st.operatives) {
        if (!op.alive) continue;
        const targetCenter = new THREE.Vector3(op.position[0], op.crouching ? 0.78 : 1.15, op.position[2]);
        const toTarget = targetCenter.clone().sub(eye);
        const dist = toTarget.length();
        if (dist < bestDist) {
          const dot = toTarget.normalize().dot(dir);
          if (dot > 0.62) {
            bestDist = dist;
            bestId = op.id;
          }
        }
      }
      if (bestId) {
        st.eliminateTarget(bestId, st.playerName, 'knife', {
          onRoundOver: broadcastRoundOver,
        });
        broadcastElimination(bestId, st.playerName, 'knife');
      }
    } else if (st.playerRole === 'sheriff') {
      st.setAttackCooldown(1300);
      recoil.current = 1.0;
      muzzleFlashTimer.current = 0.075;
      soundEngine.playGunshot();

      const maxRange = 28;
      let hitOpId: string | null = null;
      let hitDist = maxRange;

      for (const op of st.operatives) {
        if (!op.alive) continue;
        const centerY = op.crouching ? 0.78 : 1.12;
        const opCenter = new THREE.Vector3(op.position[0], centerY, op.position[2]);
        const toOp = opCenter.clone().sub(eye);
        const proj = toOp.dot(dir);
        if (proj < 0.3 || proj > hitDist) continue;
        const closestPt = eye.clone().addScaledVector(dir, proj);
        const horizErr = Math.hypot(closestPt.x - op.position[0], closestPt.z - op.position[2]);
        const vertErr = Math.abs(closestPt.y - centerY);
        if (horizErr < 0.42 && vertErr < (op.crouching ? 0.62 : 0.85)) {
          hitDist = proj;
          hitOpId = op.id;
        }
      }

      const startTracer: [number, number, number] = [
        eye.x + dir.x * 0.45,
        eye.y - 0.08 + dir.y * 0.45,
        eye.z + dir.z * 0.45,
      ];
      const endPt = eye.clone().addScaledVector(dir, hitDist);
      const endTracer: [number, number, number] = [endPt.x, endPt.y, endPt.z];
      st.addTracer(startTracer, endTracer);
      broadcastShot(startTracer, endTracer);

      if (hitOpId) {
        st.eliminateTarget(hitOpId, st.playerName, 'gun', {
          onSelfEliminated: (selfId, reason) => broadcastElimination(selfId, reason, 'gun'),
          onRoundOver: broadcastRoundOver,
        });
        broadcastElimination(hitOpId, st.playerName, 'gun');
      }
    }
  };

  const performSecondaryThrow = () => {
    const st = useGameStore.getState();
    if (
      st.phase !== 'playing' ||
      !st.playerAlive ||
      !st.itemsUnlocked ||
      st.playerRole !== 'murderer' ||
      st.activeSlot !== 'weapon' ||
      !st.weaponEquipped
    ) {
      return;
    }
    const now = performance.now();
    if (now < st.throwCooldownUntil) return;

    st.setThrowCooldown(3000);
    slashProgress.current = 0.001;
    soundEngine.playKnifeSlash();

    const eye = new THREE.Vector3(st.playerPos[0], st.playerPos[1] + currentEyeHeight.current - 0.1, st.playerPos[2]);
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch.current, yaw.current, 0, 'YXZ')).normalize();
    const knifeOrigin: [number, number, number] = [
      eye.x + dir.x * 0.6,
      eye.y + dir.y * 0.6,
      eye.z + dir.z * 0.6,
    ];
    const knifeDir: [number, number, number] = [dir.x, dir.y, dir.z];
    st.spawnThrownKnife(knifeOrigin, knifeDir);
    broadcastKnifeThrow(knifeOrigin, knifeDir, st.playerId);
  };

  // Keyboard + Mouse Look + [1]/[2] Hotbar + [C] Crouch + [G] Free Cursor + [E]/[Q] Spectate & Interact
  useEffect(() => {
    const clearAllKeys = () => {
      keys.current = {};
      isDraggingLook.current = false;
      moveSpeedRef.current = 0;
      useGameStore.getState().setSprayingExtinguisher(false);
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
          window.setTimeout(() => {
            const cur = useGameStore.getState();
            if (!cur.escapeMenuOpen && !cur.freeCursor && !document.pointerLockElement) {
              safeRequestLock();
            }
          }, 180);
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

      if (e.code === 'Digit1') {
        st.toggleInventorySlot1();
      } else if (e.code === 'Digit2') {
        st.toggleInventorySlot2();
      } else if (e.code === 'KeyC') {
        if (st.playerAlive && st.sceneReady && st.phase !== 'blackout') {
          st.toggleCrouch();
        }
      } else if (e.code === 'Space') {
        if (st.playerCrouching) st.setPlayerCrouching(false);
      } else if (e.code === 'KeyV') {
        st.toggleCameraMode();
      } else if (e.code === 'KeyE') {
        performContextInteract();
      } else if (e.code === 'KeyQ') {
        if (!st.playerAlive) {
          st.cycleSpectateTarget(-1);
        }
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
        st.freeCursor
      ) {
        skipNextUnlockMenu.current = false;
        chatFocusBridge.skipNextUnlockMenu = false;
        return;
      }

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
          cur.freeCursor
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
      if (st.escapeMenuOpen || st.freeCursor) return;
      const sens = 0.0006 + st.mouseSensitivity * 0.00032;
      if (document.pointerLockElement === gl.domElement) {
        yaw.current -= e.movementX * sens;
        pitch.current = Math.max(-1.28, Math.min(1.28, pitch.current - e.movementY * sens));
      } else if (isDraggingLook.current) {
        const dx = e.clientX - lastDragPos.current.x;
        const dy = e.clientY - lastDragPos.current.y;
        lastDragPos.current = { x: e.clientX, y: e.clientY };
        yaw.current -= dx * (sens * 1.9);
        pitch.current = Math.max(-1.28, Math.min(1.28, pitch.current - dy * (sens * 1.9)));
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      isDraggingLook.current = false;
      if (e.button === 0) {
        useGameStore.getState().setSprayingExtinguisher(false);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const st = useGameStore.getState();
      if (st.escapeMenuOpen || !st.sceneReady || st.freeCursor) return;
      if ((e.target as HTMLElement) !== gl.domElement) return;

      if (document.pointerLockElement !== gl.domElement) {
        restoreFullscreenIfWanted();
        safeRequestLock();
        if (e.button === 0) {
          isDraggingLook.current = true;
          lastDragPos.current = { x: e.clientX, y: e.clientY };
          performPrimaryAttack();
        } else if (e.button === 2) {
          performSecondaryThrow();
        }
        return;
      }
      if (e.button === 0) performPrimaryAttack();
      if (e.button === 2) performSecondaryThrow();
    };

    const onContextMenu = (e: MouseEvent) => {
      if ((e.target as HTMLElement) === gl.domElement) e.preventDefault();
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
    window.addEventListener('contextmenu', onContextMenu);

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
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, [gl]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = useGameStore.getState();
    const body = bodyRef.current;
    if (!body) return;

    // 1. Consume accumulated Mobile Touch Look + Action Triggers cleanly at 60fps
    const mob = worldRefs.mobileInput;
    if (!st.escapeMenuOpen && st.sceneReady) {
      if (mob.lookDeltaX !== 0 || mob.lookDeltaY !== 0) {
        const touchSens = 0.0022 + st.mouseSensitivity * 0.00055;
        yaw.current -= mob.lookDeltaX * touchSens;
        pitch.current = Math.max(-1.28, Math.min(1.28, pitch.current - mob.lookDeltaY * touchSens));
        mob.lookDeltaX = 0;
        mob.lookDeltaY = 0;
      }
      if (mob.primaryQueued) {
        mob.primaryQueued = false;
        performPrimaryAttack();
      }
      if (mob.secondaryQueued) {
        mob.secondaryQueued = false;
        performSecondaryThrow();
      }
      if (mob.tapScreenPos) {
        const tap = mob.tapScreenPos;
        mob.tapScreenPos = null;
        // Raycast tap directly into 3D world so tapping the red Fire Alarm on phone/iPad pulls it cleanly!
        if (!st.fireAlarmActive && st.playerAlive) {
          const ndcX = (tap.x / window.innerWidth) * 2 - 1;
          const ndcY = -(tap.y / window.innerHeight) * 2 + 1;
          const tapRay = new THREE.Raycaster();
          tapRay.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
          const alarmCenter = new THREE.Vector3(FIRE_ALARM_POS[0], FIRE_ALARM_POS[1], FIRE_ALARM_POS[2]);
          const toAlarm = alarmCenter.clone().sub(tapRay.ray.origin);
          const dist = toAlarm.length();
          if (dist < 4.8) {
            const proj = toAlarm.dot(tapRay.ray.direction);
            if (proj > 0.2) {
              const perpSq = Math.max(0, dist * dist - proj * proj);
              if (perpSq <= 0.34 * 0.34) {
                st.triggerFireAlarm(false);
                broadcastFireAlarm();
              }
            }
          }
        }
      }
      if (st.activeSlot === 'extinguisher') {
        if (mob.sprayingHeld && !st.isSprayingExtinguisher) {
          st.setSprayingExtinguisher(true);
        }
      }
    }

    const trans = body.translation();
    const vel = body.linvel();
    const feetY = Math.max(0, trans.y - 0.88);

    if (trans.y < 0.2) {
      body.setTranslation({ x: 0.2, y: 1.05, z: 3.5 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }

    let moveX = 0;
    let moveZ = 0;
    const canMove = st.playerAlive && !st.escapeMenuOpen && st.sceneReady && st.phase !== 'blackout';

    if (canMove) {
      if (keys.current['KeyW'] || keys.current['ArrowUp']) moveZ -= 1;
      if (keys.current['KeyS'] || keys.current['ArrowDown']) moveZ += 1;
      if (keys.current['KeyA'] || keys.current['ArrowLeft']) moveX -= 1;
      if (keys.current['KeyD'] || keys.current['ArrowRight']) moveX += 1;

      // Blend Roblox-style Mobile Analog Thumbstick seamlessly!
      if (Math.abs(mob.joyX) > 0.04 || Math.abs(mob.joyY) > 0.04) {
        moveX += mob.joyX;
        moveZ -= mob.joyY; // joyY > 0 = forward (-Z)
      }
    }

    const sprinting = Boolean(keys.current['ShiftLeft'] || keys.current['ShiftRight'] || mob.sprintActive);
    const mag = Math.hypot(moveX, moveZ);
    if (canMove && sprinting && st.playerCrouching && mag > 0.08) {
      st.setPlayerCrouching(false);
    }
    const isCrouching = useGameStore.getState().playerCrouching;
    const targetSpeed = isCrouching ? CROUCH_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;

    let vx = 0;
    let vz = 0;
    if (mag > 0.02) {
      const clampedMag = Math.min(1, mag);
      const nx = (moveX / mag) * clampedMag;
      const nz = (moveZ / mag) * clampedMag;
      const sinY = Math.sin(yaw.current);
      const cosY = Math.cos(yaw.current);
      vx = (nx * cosY + nz * sinY) * targetSpeed;
      vz = (-nx * sinY + nz * cosY) * targetSpeed;
    }

    let vy = vel.y;
    const grounded = Math.abs(vel.y) < 0.15 && feetY < 0.18;
    const wantJump = Boolean(keys.current['Space'] || mob.jumpQueued);
    mob.jumpQueued = false;
    if (canMove && !isCrouching && wantJump && grounded) {
      vy = JUMP_IMPULSE;
    } else if (canMove && isCrouching && wantJump) {
      st.setPlayerCrouching(false);
    }

    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    const speedMag = canMove ? Math.hypot(vx, vz) : 0;
    moveSpeedRef.current = speedMag;

    st.setPlayerTransform([trans.x, feetY, trans.z], yaw.current, pitch.current);

    if (st.playerAlive && st.phase === 'playing') {
      for (const c of st.coins) {
        if (!c.collected) {
          const cd = Math.hypot(c.position[0] - trans.x, c.position[2] - trans.z);
          if (cd < 1.05) {
            st.collectCoin(c.id);
            broadcastCoinCollect(c.id);
          }
        }
      }
    }

    const targetEye = isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
    currentEyeHeight.current += (targetEye - currentEyeHeight.current) * Math.min(1, dt * 13);

    if (speedMag > 0.45 && grounded) {
      bobPhase.current += dt * (isCrouching ? 6.4 : sprinting ? 12.5 : 8.8);
      stepTimer.current += dt;
      const interval = isCrouching ? 0.68 : sprinting ? 0.34 : 0.48;
      if (stepTimer.current >= interval) {
        stepTimer.current = 0;
        if (!isCrouching) {
          const room = getRoomNameAt(trans.x, trans.z);
          const hardFloor = room.id === 'reception' || room.id === 'atrium' || room.id === 'break' || room.id === 'ceo';
          soundEngine.playFootstep(hardFloor);
        }
      }
    } else {
      bobPhase.current = 0;
    }

    const bobAmp = isCrouching ? 0.014 : 0.032;
    const bobOffset = speedMag > 0.45 && grounded ? Math.sin(bobPhase.current) * bobAmp : 0;
    const euler = new THREE.Euler(pitch.current, yaw.current, 0, 'YXZ');

    // SPECTATOR FOLLOW CAMERA when dead (Q = prev, E = next alive player!)
    if (!st.playerAlive) {
      const aliveOps = st.operatives.filter((o) => o.alive);
      let specTarget = aliveOps.find((o) => o.id === st.spectateTargetId) || aliveOps[0] || null;
      if (specTarget && specTarget.id !== st.spectateTargetId) {
        st.cycleSpectateTarget(1);
      }

      if (specTarget) {
        const focusPt = new THREE.Vector3(
          specTarget.position[0],
          specTarget.position[1] + (specTarget.crouching ? 1.05 : 1.48),
          specTarget.position[2]
        );
        const orbitBack = new THREE.Vector3(0, 0, 1).applyEuler(euler);
        const desired = focusPt.clone().addScaledVector(orbitBack, 2.55);
        desired.x = Math.max(-12.4, Math.min(12.4, desired.x));
        desired.z = Math.max(-8.4, Math.min(8.4, desired.z));
        desired.y = Math.max(0.55, Math.min(2.95, desired.y + 0.35));
        specCamPos.current.lerp(desired, Math.min(1, dt * 10));
        camera.position.copy(specCamPos.current);
        camera.lookAt(focusPt);
      } else {
        camera.position.set(trans.x, feetY + 0.5, trans.z);
        camera.quaternion.setFromEuler(euler);
      }
    } else if (st.cameraMode === 'fps') {
      const eyeY = feetY + currentEyeHeight.current + bobOffset;
      camera.position.set(trans.x, eyeY, trans.z);
      camera.quaternion.setFromEuler(euler);
    } else {
      const lookAnchor = new THREE.Vector3(trans.x, feetY + currentEyeHeight.current - 0.14, trans.z);
      const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler);
      const rightDir = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, yaw.current, 0));
      const desiredCam = lookAnchor
        .clone()
        .addScaledVector(backDir, 2.25)
        .addScaledVector(rightDir, 0.36);
      desiredCam.x = Math.max(-12.5, Math.min(12.5, desiredCam.x));
      desiredCam.z = Math.max(-8.5, Math.min(8.5, desiredCam.z));
      desiredCam.y = Math.max(0.45, Math.min(3.05, desiredCam.y));
      camera.position.lerp(desiredCam, Math.min(1, dt * 16));
      camera.quaternion.setFromEuler(euler);
    }

    recoil.current = Math.max(0, recoil.current - dt * 5.2);
    if (slashProgress.current > 0) {
      slashProgress.current += dt * 4.4;
      if (slashProgress.current >= 1) slashProgress.current = 0;
    }
    muzzleFlashTimer.current = Math.max(0, muzzleFlashTimer.current - dt);

    if (muzzleLightRef.current) {
      if (muzzleFlashTimer.current > 0) {
        muzzleLightRef.current.position.copy(camera.position);
        muzzleLightRef.current.position.addScaledVector(
          new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion),
          0.65
        );
        muzzleLightRef.current.intensity = 16;
      } else {
        muzzleLightRef.current.intensity = 0;
      }
    }

    if (viewmodelRef.current) {
      const holdingExt = st.activeSlot === 'extinguisher' && st.fireAlarmActive && st.hasExtinguisher;
      const holdingWeapon =
        st.activeSlot === 'weapon' &&
        st.itemsUnlocked &&
        st.weaponEquipped &&
        st.playerRole !== 'innocent' &&
        st.phase === 'playing';
      const showVM = st.cameraMode === 'fps' && st.playerAlive && (holdingExt || holdingWeapon);

      viewmodelRef.current.visible = showVM;
      if (showVM) {
        viewmodelRef.current.position.copy(camera.position);
        viewmodelRef.current.quaternion.copy(camera.quaternion);
        const swayX = Math.cos(bobPhase.current * 0.5) * 0.010;
        const swayY = Math.abs(Math.sin(bobPhase.current * 0.5)) * 0.010;
        const sCurve = slashProgress.current > 0 ? Math.sin(slashProgress.current * Math.PI) : 0;
        const sprayVib =
          holdingExt && st.isSprayingExtinguisher ? Math.sin(state.clock.elapsedTime * 55) * 0.005 : 0;

        viewmodelRef.current.translateX(0.24 + swayX - sCurve * 0.17 + sprayVib);
        viewmodelRef.current.translateY(-0.22 - swayY - recoil.current * 0.028 - sCurve * 0.06 + sprayVib);
        viewmodelRef.current.translateZ(-0.41 + recoil.current * 0.08 - sCurve * 0.14);

        if (!holdingExt && st.playerRole === 'murderer') {
          viewmodelRef.current.rotateX(-sCurve * 0.62);
          viewmodelRef.current.rotateY(sCurve * 0.42);
          viewmodelRef.current.rotateZ(sCurve * 0.46);
        } else if (!holdingExt) {
          viewmodelRef.current.rotateX(recoil.current * 0.30);
        }
      }
    }
  });

  const localOperative = useMemo(
    () => ({
      id: playerId,
      name: playerName,
      role: playerRole,
      isBot: false,
      alive: playerAlive,
      position: playerPos,
      yaw: yaw.current + Math.PI,
      speed: escapeMenuOpen ? 0 : moveSpeedRef.current,
      weaponEquipped: activeSlot === 'weapon' && itemsUnlocked && weaponEquipped,
      holdingExtinguisher: activeSlot === 'extinguisher',
      sprayingExtinguisher: isSprayingExtinguisher,
      crouching: playerCrouching,
      accessory: playerAccessory,
      suitAccent: '#38bdf8',
    }),
    [
      playerId,
      playerName,
      playerRole,
      playerAlive,
      playerPos,
      escapeMenuOpen,
      activeSlot,
      weaponEquipped,
      isSprayingExtinguisher,
      itemsUnlocked,
      playerCrouching,
      playerAccessory,
    ]
  );

  const showFpsExt = activeSlot === 'extinguisher';
  const showFpsKnife = !showFpsExt && playerRole === 'murderer';
  const showFpsGun = !showFpsExt && playerRole === 'sheriff';

  return (
    <>
      <RigidBody
        ref={bodyRef}
        colliders={false}
        mass={1}
        type="dynamic"
        position={[0.2, 1.02, 3.5]}
        enabledRotations={[false, false, false]}
        linearDamping={0.5}
      >
        {playerCrouching ? (
          <CapsuleCollider key="crouch" args={[0.24, 0.32]} position={[0, -0.32, 0]} />
        ) : (
          <CapsuleCollider key="stand" args={[0.56, 0.32]} position={[0, 0, 0]} />
        )}
      </RigidBody>

      {/* First-person realistic 3D Knife, Pistol, AND Photoscanned Fire Extinguisher (0ms stutter!) */}
      <group ref={viewmodelRef} visible={false}>
        <group visible={showFpsKnife}>
          <primitive object={viewKnife} position={[0.0, 0.02, 0.0]} rotation={[1.18, 0.22, 0.14]} scale={1.15} />
          <FPSRightHand mode="knife" />
        </group>

        <group visible={showFpsGun}>
          <primitive object={viewGun} position={[0.0, 0.028, -0.02]} rotation={[0.04, 0, 0]} scale={1.12} />
          <FPSRightHand mode="pistol" />
        </group>

        <group visible={showFpsExt}>
          <primitive object={viewExt} position={[0.0, -0.06, -0.02]} rotation={[0.08, Math.PI, 0]} scale={0.92} />
          <FPSRightHand mode="extinguisher" />
        </group>
      </group>

      {/* CRITICAL: Permanently visible root-level muzzle light (NEVER inside visible={false} group -> prevents NUM_POINT_LIGHTS shader recompile freeze!) */}
      <pointLight ref={muzzleLightRef} position={[0, -20, 0]} intensity={0} distance={7} color="#ffcf75" />

      {cameraMode === 'tps' && playerAlive && (
        <OperativeAvatar operative={localOperative} showLabel={false} />
      )}
    </>
  );
}
