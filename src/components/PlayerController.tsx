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
  broadcastGunPickup,
  broadcastKnifeThrow,
  broadcastShot,
} from '../game/supabaseMultiplayer';
import { getRoomNameAt } from '../game/mapData';
import { OperativeAvatar } from './OperativeAvatar';

const WALK_SPEED = 4.35;
const SPRINT_SPEED = 6.45;
const JUMP_IMPULSE = 6.2;
const EYE_HEIGHT = 1.62;

export function PlayerController() {
  const { camera, gl } = useThree();
  const bodyRef = useRef<RapierRigidBody>(null);
  const viewmodelRef = useRef<THREE.Group>(null);
  const muzzleLightRef = useRef<THREE.PointLight>(null);

  const phase = useGameStore((s) => s.phase);
  const playerRole = useGameStore((s) => s.playerRole);
  const playerAlive = useGameStore((s) => s.playerAlive);
  const weaponEquipped = useGameStore((s) => s.weaponEquipped);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const playerPos = useGameStore((s) => s.playerPos);
  const playerName = useGameStore((s) => s.playerName);
  const playerId = useGameStore((s) => s.playerId);

  const { scene: knifeGltf } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const { scene: gunGltf } = useGLTF('/models/weapon_gun.glb', '/draco/');

  const viewKnife = useMemo(() => knifeGltf.clone(true), [knifeGltf]);
  const viewGun = useMemo(() => gunGltf.clone(true), [gunGltf]);

  const keys = useRef<Record<string, boolean>>({});
  const isDraggingLook = useRef(false);
  const lastDragPos = useRef({ x: 0, y: 0 });
  const yaw = useRef(Math.PI);
  const pitch = useRef(0);
  const bobPhase = useRef(0);
  const stepTimer = useRef(0);
  const recoil = useRef(0);
  const slashAnim = useRef(0);
  const muzzleFlashTimer = useRef(0);
  const prevPhase = useRef(phase);
  const moveSpeedRef = useRef(0);

  // Teleport physics capsule to fresh spawn point whenever a new round begins!
  useEffect(() => {
    if ((phase === 'role_reveal' || phase === 'playing') && prevPhase.current !== phase && prevPhase.current !== 'role_reveal') {
      const sp = useGameStore.getState().playerPos;
      if (bodyRef.current) {
        bodyRef.current.setTranslation({ x: sp[0], y: 1.02, z: sp[2] }, true);
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      yaw.current = Math.atan2(-sp[0], -sp[2]); // Face center of office!
      pitch.current = 0;
    }
    prevPhase.current = phase;
  }, [phase]);

  // Keyboard + Mouse Look + Pointer Lock + Combat Input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      const st = useGameStore.getState();
      if (st.phase !== 'playing') return;

      if (e.code === 'KeyV') {
        st.toggleCameraMode();
      } else if (e.code === 'KeyQ' || e.code === 'Digit1') {
        st.toggleWeaponEquipped();
      } else if (e.code === 'KeyE') {
        // Pickup dropped Sheriff gun if nearby
        if (st.droppedGun.active && st.playerRole === 'innocent' && st.playerAlive) {
          const d = Math.hypot(
            st.playerPos[0] - st.droppedGun.position[0],
            st.playerPos[2] - st.droppedGun.position[2]
          );
          if (d < 2.2) {
            st.pickupDroppedGun();
            broadcastGunPickup(st.playerId, st.playerName);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === gl.domElement;
      useGameStore.getState().setPointerLocked(locked);
    };

    const onMouseMove = (e: MouseEvent) => {
      const st = useGameStore.getState();
      if (st.phase !== 'playing' && st.phase !== 'role_reveal') return;
      const sens = 0.0021;
      if (document.pointerLockElement === gl.domElement) {
        yaw.current -= e.movementX * sens;
        pitch.current = Math.max(-1.28, Math.min(1.28, pitch.current - e.movementY * sens));
      } else if (isDraggingLook.current) {
        const dx = e.clientX - lastDragPos.current.x;
        const dy = e.clientY - lastDragPos.current.y;
        lastDragPos.current = { x: e.clientX, y: e.clientY };
        yaw.current -= dx * 0.0045;
        pitch.current = Math.max(-1.28, Math.min(1.28, pitch.current - dy * 0.0045));
      }
    };

    const onMouseUp = () => {
      isDraggingLook.current = false;
    };

    const handlePrimaryAction = () => {
      const st = useGameStore.getState();
      if (st.phase !== 'playing' || !st.playerAlive || !st.weaponEquipped) return;
      const now = performance.now();
      if (now < st.attackCooldownUntil) return;

      const eye = new THREE.Vector3(st.playerPos[0], st.playerPos[1] + EYE_HEIGHT, st.playerPos[2]);
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch.current, yaw.current, 0, 'YXZ')).normalize();

      if (st.playerRole === 'murderer') {
        // Murderer Melee Tactical Knife Slash
        st.setAttackCooldown(750);
        slashAnim.current = 1.0;
        soundEngine.playKnifeSlash();

        // Check melee cone hit (range 2.45m)
        let bestId: string | null = null;
        let bestDist = 2.45;
        for (const op of st.operatives) {
          if (!op.alive) continue;
          const targetCenter = new THREE.Vector3(op.position[0], 1.15, op.position[2]);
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
          st.eliminateTarget(bestId, st.playerName, 'knife');
          broadcastElimination(bestId, st.playerName, 'knife');
        }
      } else if (st.playerRole === 'sheriff') {
        // Sheriff High-Impact Service Pistol Shot!
        st.setAttackCooldown(1350);
        recoil.current = 1.0;
        muzzleFlashTimer.current = 0.075;
        soundEngine.playGunshot();

        // Hitscan check against all alive operatives (up to 28m!)
        const maxRange = 28;
        let hitOpId: string | null = null;
        let hitDist = maxRange;

        for (const op of st.operatives) {
          if (!op.alive) continue;
          // Test against operative torso + head vertical capsule segment
          const opCenter = new THREE.Vector3(op.position[0], 1.12, op.position[2]);
          const toOp = opCenter.clone().sub(eye);
          const proj = toOp.dot(dir);
          if (proj < 0.3 || proj > hitDist) continue;
          const closestPt = eye.clone().addScaledVector(dir, proj);
          const horizErr = Math.hypot(closestPt.x - op.position[0], closestPt.z - op.position[2]);
          const vertErr = Math.abs(closestPt.y - 1.12);
          if (horizErr < 0.42 && vertErr < 0.85) {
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
          st.eliminateTarget(hitOpId, st.playerName, 'gun');
          broadcastElimination(hitOpId, st.playerName, 'gun');
        }
      }
    };

    const handleSecondaryAction = () => {
      const st = useGameStore.getState();
      if (st.phase !== 'playing' || !st.playerAlive || st.playerRole !== 'murderer' || !st.weaponEquipped) return;
      const now = performance.now();
      if (now < st.throwCooldownUntil) return;

      st.setThrowCooldown(3200);
      slashAnim.current = 1.0;
      soundEngine.playKnifeSlash();

      const eye = new THREE.Vector3(st.playerPos[0], st.playerPos[1] + EYE_HEIGHT - 0.1, st.playerPos[2]);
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

    const safeRequestLock = () => {
      try {
        const res = gl.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Gracefully allow play with drag-to-look if pointer lock is disallowed (e.g. iframe)
            useGameStore.getState().setPointerLocked(true);
          });
        }
      } catch {
        useGameStore.getState().setPointerLocked(true);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const st = useGameStore.getState();
      if (st.phase !== 'playing' && st.phase !== 'role_reveal') return;
      if (document.pointerLockElement !== gl.domElement) {
        if ((e.target as HTMLElement) === gl.domElement) {
          if (!st.pointerLocked) {
            safeRequestLock();
            return;
          }
          // Fallback drag-look when playing in non-pointerlock mode
          if (e.button === 0) {
            isDraggingLook.current = true;
            lastDragPos.current = { x: e.clientX, y: e.clientY };
            handlePrimaryAction();
          } else if (e.button === 2) {
            handleSecondaryAction();
          }
        }
        return;
      }
      if (e.button === 0) handlePrimaryAction();
      if (e.button === 2) handleSecondaryAction();
    };

    const onContextMenu = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, [gl]);

  // Main per-frame physics movement, cinematic menu showcase camera, viewmodel sway & coin checks!
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = useGameStore.getState();

    // 1. Cinematic Real-Time Architectural Showcase Camera while on Start Menu or Round Over!
    if (st.phase === 'menu' || st.phase === 'round_over') {
      const t = state.clock.elapsedTime;
      const seg = Math.floor(t / 9) % 3;
      const frac = (t % 9) / 9;
      let camPos: THREE.Vector3;
      let lookTarget: THREE.Vector3;

      if (seg === 0) {
        // Reception Lobby showcase gliding toward HENZI CORP & marble desk!
        camPos = new THREE.Vector3(-2.4 + frac * 2.2, 1.68, 2.7 + Math.sin(frac * Math.PI) * 0.4);
        lookTarget = new THREE.Vector3(1.5, 1.48, 8.2);
      } else if (seg === 1) {
        // Glass Conference Room overlooking Manhattan night skyline!
        camPos = new THREE.Vector3(-11.8 + frac * 1.4, 1.66, -3.2 - frac * 1.2);
        lookTarget = new THREE.Vector3(-5.2, 1.38, -6.7);
      } else {
        // CEO Corner Suite herringbone floor & skyline showcase!
        camPos = new THREE.Vector3(4.5 + frac * 1.4, 1.68, -3.4 - frac * 0.8);
        lookTarget = new THREE.Vector3(10.2, 1.32, -6.7);
      }
      camera.position.lerp(camPos, Math.min(1, dt * 2.2));
      camera.lookAt(lookTarget);
      if (viewmodelRef.current) viewmodelRef.current.visible = false;
      return;
    }

    // 2. Active First-Person / Third-Person Physics Controller
    const body = bodyRef.current;
    if (!body) return;

    const trans = body.translation();
    const vel = body.linvel();
    const feetY = Math.max(0, trans.y - 0.88);

    // Safety floor clamp in case of high-speed corner glitch
    if (trans.y < 0.2) {
      body.setTranslation({ x: 0.2, y: 1.05, z: 3.5 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }

    let moveX = 0;
    let moveZ = 0;
    const canMove = st.playerAlive && (st.phase === 'playing' || st.phase === 'role_reveal');

    if (canMove) {
      if (keys.current['KeyW'] || keys.current['ArrowUp']) moveZ -= 1;
      if (keys.current['KeyS'] || keys.current['ArrowDown']) moveZ += 1;
      if (keys.current['KeyA'] || keys.current['ArrowLeft']) moveX -= 1;
      if (keys.current['KeyD'] || keys.current['ArrowRight']) moveX += 1;
    }

    const sprinting = Boolean(keys.current['ShiftLeft'] || keys.current['ShiftRight']);
    const targetSpeed = sprinting ? SPRINT_SPEED : WALK_SPEED;
    const len = Math.hypot(moveX, moveZ);

    let vx = 0;
    let vz = 0;
    if (len > 0.01) {
      const nx = moveX / len;
      const nz = moveZ / len;
      const sinY = Math.sin(yaw.current);
      const cosY = Math.cos(yaw.current);
      vx = (nx * cosY + nz * sinY) * targetSpeed;
      vz = (-nx * sinY + nz * cosY) * targetSpeed;
    }

    let vy = vel.y;
    const grounded = Math.abs(vel.y) < 0.15 && feetY < 0.18;
    if (canMove && keys.current['Space'] && grounded) {
      vy = JUMP_IMPULSE;
    }

    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    const speedMag = Math.hypot(vx, vz);
    moveSpeedRef.current = speedMag;

    // Update store position for AI, coins, HUD room detector, and 20Hz Supabase broadcast
    st.setPlayerTransform([trans.x, feetY, trans.z], yaw.current, pitch.current);

    // Auto-collect nearby coins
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

    // Footstep sound & head bob
    if (speedMag > 0.5 && grounded) {
      bobPhase.current += dt * (sprinting ? 12.5 : 8.8);
      stepTimer.current += dt;
      const interval = sprinting ? 0.34 : 0.48;
      if (stepTimer.current >= interval) {
        stepTimer.current = 0;
        const room = getRoomNameAt(trans.x, trans.z);
        const hardFloor = room.id === 'reception' || room.id === 'atrium' || room.id === 'break' || room.id === 'ceo';
        soundEngine.playFootstep(hardFloor);
      }
    } else {
      bobPhase.current = 0;
    }

    // Camera Positioning (FPS or Third-Person Over-The-Shoulder!)
    const bobOffset = speedMag > 0.5 && grounded ? Math.sin(bobPhase.current) * 0.032 : 0;
    const euler = new THREE.Euler(pitch.current, yaw.current, 0, 'YXZ');

    if (st.cameraMode === 'fps' || !st.playerAlive) {
      const eyeY = st.playerAlive ? feetY + EYE_HEIGHT + bobOffset : feetY + 0.45;
      camera.position.set(trans.x, eyeY, trans.z);
      camera.quaternion.setFromEuler(euler);
    } else {
      // Smooth Third-Person over-the-shoulder view!
      const lookAnchor = new THREE.Vector3(trans.x, feetY + 1.48, trans.z);
      const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler);
      const rightDir = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, yaw.current, 0));
      const desiredCam = lookAnchor
        .clone()
        .addScaledVector(backDir, 2.25)
        .addScaledVector(rightDir, 0.36);
      // Clamp cleanly inside outer office walls so camera never clips outside glass!
      desiredCam.x = Math.max(-12.5, Math.min(12.5, desiredCam.x));
      desiredCam.z = Math.max(-8.5, Math.min(8.5, desiredCam.z));
      desiredCam.y = Math.max(0.45, Math.min(3.05, desiredCam.y));
      camera.position.lerp(desiredCam, Math.min(1, dt * 16));
      camera.quaternion.setFromEuler(euler);
    }

    // Animate First-Person 3D Viewmodel (Knife / Service Pistol) attached cleanly to camera!
    recoil.current = Math.max(0, recoil.current - dt * 5.2);
    slashAnim.current = Math.max(0, slashAnim.current - dt * 4.5);
    muzzleFlashTimer.current = Math.max(0, muzzleFlashTimer.current - dt);

    if (muzzleLightRef.current) {
      muzzleLightRef.current.intensity = muzzleFlashTimer.current > 0 ? 18 : 0;
    }

    if (viewmodelRef.current) {
      const showVM =
        st.cameraMode === 'fps' &&
        st.playerAlive &&
        st.weaponEquipped &&
        st.playerRole !== 'innocent' &&
        (st.phase === 'playing' || st.phase === 'role_reveal');

      viewmodelRef.current.visible = showVM;
      if (showVM) {
        viewmodelRef.current.position.copy(camera.position);
        viewmodelRef.current.quaternion.copy(camera.quaternion);
        const swayX = Math.cos(bobPhase.current * 0.5) * 0.012;
        const swayY = Math.abs(Math.sin(bobPhase.current * 0.5)) * 0.012;
        viewmodelRef.current.translateX(0.24 + swayX);
        viewmodelRef.current.translateY(-0.22 - swayY - recoil.current * 0.03);
        viewmodelRef.current.translateZ(-0.44 + recoil.current * 0.09 - slashAnim.current * 0.16);
        viewmodelRef.current.rotateX(recoil.current * 0.34 - slashAnim.current * 0.9);
        viewmodelRef.current.rotateY(slashAnim.current * 0.55);
      }
    }
  });

  // Render our own Corporate Agent character when in Third-Person mode (`V`)!
  const localOperative = useMemo(
    () => ({
      id: playerId,
      name: playerName,
      role: playerRole,
      isBot: false,
      alive: playerAlive,
      position: playerPos,
      yaw: yaw.current + Math.PI,
      speed: moveSpeedRef.current,
      weaponEquipped,
      suitAccent: playerRole === 'murderer' ? '#ef4444' : playerRole === 'sheriff' ? '#3b82f6' : '#f59e0b',
    }),
    [playerId, playerName, playerRole, playerAlive, playerPos, weaponEquipped]
  );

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
        <CapsuleCollider args={[0.56, 0.32]} />
      </RigidBody>

      {/* First-person realistic 3D weapon viewmodel */}
      <group ref={viewmodelRef} visible={false}>
        {playerRole === 'murderer' && (
          <primitive object={viewKnife} rotation={[0.18, Math.PI - 0.12, -0.18]} scale={1.15} />
        )}
        {playerRole === 'sheriff' && (
          <group>
            <primitive object={viewGun} rotation={[0.04, 0, 0]} scale={1.15} />
            <pointLight ref={muzzleLightRef} position={[0, 0.06, -0.35]} intensity={0} distance={7} color="#ffcf75" />
          </group>
        )}
      </group>

      {/* Third-person local agent model */}
      {cameraMode === 'tps' && (phase === 'playing' || phase === 'role_reveal') && (
        <OperativeAvatar operative={localOperative} showLabel={false} />
      )}
    </>
  );
}
