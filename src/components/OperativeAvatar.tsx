import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { AccessoryType, Operative } from '../game/types';
import { worldRefs } from '../game/worldRefs';

interface OperativeAvatarProps {
  operative: Operative;
  showLabel?: boolean;
  /** Locks character into seated Ferrari 458 cockpit using O(1) Blender-baked ±450° SteerSweep & DriveDoor clips! */
  drivingMode?: boolean;
  /** Zero-GC live callback returning current Ferrari steering wheel angle in radians (-2.5π .. +2.5π = -450° .. +450°) */
  getSteeringWheelRad?: () => number;
  /** Zero-GC live callback returning current Ferrari driver door open factor (0 = closed .. 1 = 60° open) */
  getDoorOpen?: () => number;
  /** Optional explicit clip override (e.g. during GTA VI door-opening / boarding / exiting transitions) */
  forcedAnimState?: AnimState | null;
  /** Optional uniform scale override (e.g. smooth 0.88 <-> 1.0 blend during cockpit entry/exit) */
  avatarScale?: number;
}

export type AnimState =
  | 'Idle'
  | 'Walk'
  | 'Jog'
  | 'Run'
  | 'CrouchIdle'
  | 'CrouchWalk'
  | 'JumpStart'
  | 'Fall'
  | 'JumpLand'
  | 'Death'
  | 'PistolAim'
  | 'KnifeSlash'
  | 'Drive'
  | 'SteerSweep'
  | 'DriveDoor'
  | 'PassengerSeat'
  | 'HeliPilot';

const ONE_SHOT_STATES = new Set<AnimState>(['JumpStart', 'JumpLand', 'Death', 'KnifeSlash']);
const MAX_WHEEL_RAD = Math.PI * 2.5; // Exactly ±450°

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Produces an authentic, grounded matte GTA VI streetwear hoodie shade from any player accent hex */
function computeStreetwearHoodieColor(accentHex: string): THREE.Color {
  const baseCharcoal = new THREE.Color('#30353e');
  const accent = new THREE.Color(accentHex || '#64748b');
  return baseCharcoal.lerp(accent, 0.36);
}

/** Lazy Murder Mystery weapon models mounted ONLY when a character actually holds a weapon/extinguisher */
function OperativeWeapons({
  hand,
  showKnife,
  showGun,
  showExt,
}: {
  hand: THREE.Object3D | null;
  showKnife: boolean;
  showGun: boolean;
  showExt: boolean;
}) {
  const { scene: knifeBase } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const { scene: gunBase } = useGLTF('/models/weapon_gun.glb', '/draco/');
  const { scene: extBase } = useGLTF('/models/fire_extinguisher.glb', '/draco/');

  const models = useMemo(() => {
    const k = knifeBase.clone(true);
    k.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
    k.position.set(0.015, 0.085, 0.025);
    k.rotation.set(Math.PI * 0.45, Math.PI, 0);
    k.scale.setScalar(1.05);

    const g = gunBase.clone(true);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
    g.position.set(0.012, 0.082, 0.042);
    g.rotation.set(0.08, Math.PI, 0);
    g.scale.setScalar(1.02);

    const e = extBase.clone(true);
    e.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
    e.position.set(0.02, 0.075, 0.055);
    e.rotation.set(Math.PI * 0.48, 0, 0);
    e.scale.setScalar(0.88);
    return { k, g, e };
  }, [knifeBase, gunBase, extBase]);

  useEffect(() => {
    if (!hand) return;
    hand.add(models.k, models.g, models.e);
    return () => {
      hand.remove(models.k, models.g, models.e);
    };
  }, [hand, models]);

  models.k.visible = showKnife;
  models.g.visible = showGun;
  models.e.visible = showExt;
  return null;
}

/**
 * Photorealistic Scanned Human Character (`character_human.glb`, 52-bone humanoid SkinnedMesh):
 * - Real relaxed civilian GTA VI mocap (ReadyPlayerMe: Idle, Walk, Jog, Run, Crouch, Jump, Fall)
 * - ZERO-LAG O(1) Blender-baked ±450° Hand-Over-Hand `SteerSweep` & `DriveDoor` cockpit animations
 *   (ZERO runtime world-space IK, ZERO updateMatrixWorld spam, ZERO arm twisting/stretching!)
 */
export function OperativeAvatar({
  operative,
  showLabel = true,
  drivingMode = false,
  getSteeringWheelRad,
  getDoorOpen,
  forcedAnimState = null,
  avatarScale = 1,
}: OperativeAvatarProps) {
  const { camera } = useThree();
  const humanGltf = useGLTF('/models/character_human.glb', '/draco/');

  const rootRef = useRef<THREE.Group>(null);
  const labelAnchorRef = useRef<THREE.Group>(null);
  const nameBadgeRef = useRef<HTMLDivElement>(null);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Map<AnimState, THREE.AnimationAction>>(new Map());
  const activeStateRef = useRef<AnimState | null>(null);
  const lastAccentRef = useRef<string>(operative.suitAccent);
  const lastAccRef = useRef<AccessoryType>(operative.accessory ?? 'none');

  const smoothPos = useRef(new THREE.Vector3(...operative.position));
  const prevSmoothPos = useRef(new THREE.Vector3(...operative.position));
  const smoothYaw = useRef(operative.yaw);
  const stillTimer = useRef(0);
  const airTimeRef = useRef(0);
  const landTimerRef = useRef(0);
  const wasAirborneRef = useRef(false);
  const slashPlayedRef = useRef(false);

  const scratch = useMemo(
    () => ({
      headPos: new THREE.Vector3(),
      rayDir: new THREE.Vector3(),
      camFwd: new THREE.Vector3(),
      targetV: new THREE.Vector3(),
      boneWorld: new THREE.Vector3(),
      raycaster: new THREE.Raycaster(),
    }),
    []
  );
  const losTimer = useRef(Math.random() * 0.08);

  const { clonedChar, bones, hoodieMat, accessories } = useMemo(() => {
    const clone = cloneSkinned(humanGltf.scene);
    const hoodieTint = computeStreetwearHoodieColor(operative.suitAccent);
    let foundHoodieMat: THREE.MeshStandardMaterial | null = null;

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        // Performance: cast shadows ONLY from main silhouette (hoodie/pants & head/hands) — NOT brows/lashes/shoes!
        const n = mesh.name || '';
        mesh.castShadow = n === 'avaturn_look_0' || n === 'avaturn_body';
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        const processMat = (m: THREE.Material): THREE.Material => {
          if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
          const sm = (m as THREE.MeshStandardMaterial).clone();
          const mName = sm.name || '';
          if (mName === 'Hoodie_Fabric') {
            sm.color.copy(hoodieTint);
            sm.roughness = 0.88;
            sm.metalness = 0.0;
            sm.envMapIntensity = 0.35;
            foundHoodieMat = sm;
          } else if (mName === 'Pants_Denim') {
            sm.roughness = 0.86;
            sm.metalness = 0.0;
            sm.envMapIntensity = 0.32;
          } else if (mName.includes('body')) {
            sm.metalness = 0.0;
            sm.roughness = Math.max(0.50, sm.roughness);
            sm.envMapIntensity = 0.42;
          } else if (mName.includes('hair')) {
            sm.metalness = 0.0;
            sm.roughness = 0.80;
            sm.envMapIntensity = 0.30;
          } else if (mName.includes('Lens')) {
            sm.envMapIntensity = 2.0;
            sm.transparent = true;
            sm.opacity = 0.86;
            sm.roughness = 0.06;
          } else {
            sm.envMapIntensity = 0.48;
          }
          return sm;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(processMat);
        } else if (mesh.material) {
          mesh.material = processMat(mesh.material);
        }
      }
    });

    const findObj = (name: string) => clone.getObjectByName(name) || null;
    const accMap: Record<Exclude<AccessoryType, 'none'>, THREE.Object3D | null> = {
      fedora: findObj('Acc_Fedora'),
      glasses_black: findObj('Acc_Glasses_Black'),
      glasses_pink: findObj('Acc_Glasses_Pink'),
      scarf_yellow: findObj('Acc_Scarf_Yellow'),
      scarf_blue: findObj('Acc_Scarf_Blue'),
    };
    if (accMap.fedora) {
      accMap.fedora.position.set(0, 0.145, -0.008);
      accMap.fedora.rotation.set(-Math.PI / 2, 0, 0);
    }
    for (const g of [accMap.glasses_black, accMap.glasses_pink]) {
      if (g) {
        g.position.set(0, 0.068, 0.002);
        g.rotation.set(-Math.PI / 2, 0, 0);
      }
    }
    for (const sc of [accMap.scarf_yellow, accMap.scarf_blue]) {
      if (sc) {
        sc.position.set(0, 0.012, 0.0);
        sc.rotation.set(-Math.PI / 2, 0, 0);
      }
    }
    const initAcc = operative.accessory ?? 'none';
    if (accMap.fedora) accMap.fedora.visible = initAcc === 'fedora';
    if (accMap.glasses_black) accMap.glasses_black.visible = initAcc === 'glasses_black';
    if (accMap.glasses_pink) accMap.glasses_pink.visible = initAcc === 'glasses_pink';
    if (accMap.scarf_yellow) accMap.scarf_yellow.visible = initAcc === 'scarf_yellow';
    if (accMap.scarf_blue) accMap.scarf_blue.visible = initAcc === 'scarf_blue';

    return {
      clonedChar: clone,
      hoodieMat: foundHoodieMat as THREE.MeshStandardMaterial | null,
      bones: {
        head: findObj('Head'),
        rightHand: findObj('RightHand'),
      },
      accessories: accMap,
    };
  }, [humanGltf.scene]);

  const applyAccessoryVis = (acc: AccessoryType) => {
    if (accessories.fedora) accessories.fedora.visible = acc === 'fedora';
    if (accessories.glasses_black) accessories.glasses_black.visible = acc === 'glasses_black';
    if (accessories.glasses_pink) accessories.glasses_pink.visible = acc === 'glasses_pink';
    if (accessories.scarf_yellow) accessories.scarf_yellow.visible = acc === 'scarf_yellow';
    if (accessories.scarf_blue) accessories.scarf_blue.visible = acc === 'scarf_blue';
  };

  useEffect(() => {
    if (hoodieMat) {
      hoodieMat.color.copy(computeStreetwearHoodieColor(operative.suitAccent));
      lastAccentRef.current = operative.suitAccent;
    }
  }, [hoodieMat, operative.suitAccent]);

  useEffect(() => {
    const acc = operative.accessory ?? 'none';
    applyAccessoryVis(acc);
    lastAccRef.current = acc;
  }, [accessories, operative.accessory]);

  // 100% React 19 StrictMode-safe AnimationMixer lifecycle using useLayoutEffect + synchronous evaluation (ZERO T-pose!)
  useLayoutEffect(() => {
    const mx = new THREE.AnimationMixer(clonedChar);
    const map = new Map<AnimState, THREE.AnimationAction>();
    for (const clip of humanGltf.animations) {
      const name = clip.name as AnimState;
      const act = mx.clipAction(clip);
      if (ONE_SHOT_STATES.has(name) || name === 'SteerSweep' || name === 'DriveDoor') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      } else {
        act.setLoop(THREE.LoopRepeat, Infinity);
      }
      map.set(name, act);
    }
    mixerRef.current = mx;
    actionsRef.current = map;

    if (drivingMode) {
      const steerAct = map.get('SteerSweep') ?? map.get('Drive');
      const doorAct = map.get('DriveDoor');
      if (doorAct) {
        doorAct.reset().setEffectiveTimeScale(0).setEffectiveWeight(0).play();
      }
      if (steerAct) {
        const wRad = clamp(getSteeringWheelRad ? getSteeringWheelRad() : 0, -MAX_WHEEL_RAD, MAX_WHEEL_RAD);
        const u = (wRad / MAX_WHEEL_RAD) * 0.5 + 0.5;
        steerAct.reset().setEffectiveTimeScale(0).setEffectiveWeight(1).play();
        steerAct.time = u * steerAct.getClip().duration;
        activeStateRef.current = 'SteerSweep';
        mx.update(0);
      }
    } else {
      const startState: AnimState = forcedAnimState ?? 'Idle';
      const startAct = map.get(startState) ?? map.get('Idle');
      if (startAct) {
        startAct.reset().setEffectiveWeight(1).play();
        activeStateRef.current = startState;
        mx.update(0.016);
      }
    }

    return () => {
      mx.stopAllAction();
      mx.uncacheRoot(clonedChar);
      mixerRef.current = null;
      actionsRef.current = new Map();
      activeStateRef.current = null;
    };
  }, [clonedChar, humanGltf.animations, drivingMode]);

  const transitionTo = (next: AnimState, fadeSec = 0.16, forceRestart = false) => {
    const actions = actionsRef.current;
    if (activeStateRef.current === next && !forceRestart) return;
    const nextAct = actions.get(next);
    if (!nextAct) return;
    const prevAct = activeStateRef.current ? actions.get(activeStateRef.current) : undefined;
    nextAct.reset();
    nextAct.enabled = true;
    nextAct.paused = false;
    nextAct.setEffectiveTimeScale(1);
    nextAct.setEffectiveWeight(1);
    if (prevAct && prevAct !== nextAct) {
      prevAct.crossFadeTo(nextAct, fadeSec, false);
    } else {
      nextAct.fadeIn(fadeSec);
    }
    nextAct.play();
    activeStateRef.current = next;
  };

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const group = rootRef.current;
    const mixer = mixerRef.current;
    if (!group || !mixer) return;

    // Live style sync for mutable operative refs (ZERO React re-renders needed!)
    if (hoodieMat && operative.suitAccent !== lastAccentRef.current) {
      hoodieMat.color.copy(computeStreetwearHoodieColor(operative.suitAccent));
      lastAccentRef.current = operative.suitAccent;
    }
    const curAcc = operative.accessory ?? 'none';
    if (curAcc !== lastAccRef.current) {
      applyAccessoryVis(curAcc);
      lastAccRef.current = curAcc;
    }

    // ------------------------------------------------------------------------
    // 1. SEATED FERRARI 458 COCKPIT MODE — O(1) BLENDER-BAKED ±450° HAND-OVER-HAND!
    //    ZERO runtime IK, ZERO world-space lag at 350 km/h, ZERO twisted arms!
    // ------------------------------------------------------------------------
    if (drivingMode) {
      const actions = actionsRef.current;
      const doorOpen = clamp(getDoorOpen ? getDoorOpen() : 0, 0, 1);
      const steerAct = actions.get('SteerSweep');
      const doorAct = actions.get('DriveDoor');

      if (doorOpen > 0.015 && doorAct) {
        if (steerAct) steerAct.setEffectiveWeight(0);
        doorAct.enabled = true;
        doorAct.setEffectiveTimeScale(0);
        doorAct.setEffectiveWeight(1);
        doorAct.time = doorOpen * doorAct.getClip().duration;
        activeStateRef.current = 'DriveDoor';
      } else if (steerAct) {
        if (doorAct) doorAct.setEffectiveWeight(0);
        steerAct.enabled = true;
        steerAct.setEffectiveTimeScale(0);
        steerAct.setEffectiveWeight(1);
        const wheelRad = clamp(getSteeringWheelRad ? getSteeringWheelRad() : 0, -MAX_WHEEL_RAD, MAX_WHEEL_RAD);
        const u = (wheelRad / MAX_WHEEL_RAD) * 0.5 + 0.5;
        steerAct.time = u * steerAct.getClip().duration;
        activeStateRef.current = 'SteerSweep';
      }

      mixer.update(0);
      return;
    }

    // ------------------------------------------------------------------------
    // 2. ON-FOOT WORLD TRANSFORM & REAL CIVILIAN MOCAP STATE MACHINE
    // ------------------------------------------------------------------------
    prevSmoothPos.current.copy(smoothPos.current);
    scratch.targetV.set(operative.position[0], operative.position[1], operative.position[2]);
    const jumpDist = smoothPos.current.distanceTo(scratch.targetV);
    if (forcedAnimState || jumpDist > 4.0) {
      smoothPos.current.copy(scratch.targetV);
      smoothYaw.current = operative.yaw;
    } else {
      smoothPos.current.lerp(scratch.targetV, Math.min(1, dt * 16));
      let dYaw = operative.yaw - smoothYaw.current;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      smoothYaw.current += dYaw * Math.min(1, dt * 14);
    }
    group.position.copy(smoothPos.current);
    group.rotation.y = smoothYaw.current;

    if (forcedAnimState) {
      transitionTo(forcedAnimState, 0.18);
      mixer.update(dt);
      return;
    }

    const actualDispSpeed =
      dt > 0.0001
        ? Math.hypot(
            smoothPos.current.x - prevSmoothPos.current.x,
            smoothPos.current.z - prevSmoothPos.current.z
          ) / dt
        : 0;
    const actualVelY = dt > 0.0001 ? (smoothPos.current.y - prevSmoothPos.current.y) / dt : 0;

    if (actualDispSpeed < 0.12 && operative.speed < 0.25) {
      stillTimer.current += dt;
    } else if (actualDispSpeed < 0.05) {
      stillTimer.current += dt;
    } else {
      stillTimer.current = 0;
    }
    const effectiveSpeed = stillTimer.current > 0.1 ? 0 : Math.min(operative.speed, Math.max(actualDispSpeed * 1.25, 0));

    const reportedGrounded = operative.grounded;
    const vy = operative.velY !== undefined ? operative.velY : actualVelY;
    const isAirborne = reportedGrounded !== undefined ? !reportedGrounded : Math.abs(actualVelY) > 1.85;

    if (!operative.alive) {
      transitionTo('Death', 0.18);
      if (nameBadgeRef.current) nameBadgeRef.current.style.opacity = '0';
      mixer.update(dt);
      return;
    }

    const actions = actionsRef.current;

    if (isAirborne) {
      airTimeRef.current += dt;
      wasAirborneRef.current = true;
      landTimerRef.current = 0;

      if (vy > 1.25 && airTimeRef.current < 0.26) {
        transitionTo('JumpStart', 0.08);
      } else {
        transitionTo('Fall', 0.14);
      }
    } else {
      if (wasAirborneRef.current && airTimeRef.current > 0.22) {
        landTimerRef.current = effectiveSpeed > 2.2 ? 0.11 : 0.24;
      }
      wasAirborneRef.current = false;
      airTimeRef.current = 0;

      if (landTimerRef.current > 0) {
        landTimerRef.current = Math.max(0, landTimerRef.current - dt);
        transitionTo('JumpLand', 0.08);
      } else if (operative.weaponEquipped && operative.role === 'murderer' && (operative.swingAnim ?? 0) > 0.15) {
        if (!slashPlayedRef.current) {
          slashPlayedRef.current = true;
          transitionTo('KnifeSlash', 0.08, true);
        }
      } else {
        slashPlayedRef.current = false;

        if (operative.crouching) {
          if (effectiveSpeed > 0.22) {
            transitionTo('CrouchWalk', 0.16);
            const act = actions.get('CrouchWalk');
            if (act) act.setEffectiveTimeScale(clamp(effectiveSpeed / 1.8, 0.75, 1.45));
          } else {
            transitionTo('CrouchIdle', 0.18);
          }
        } else if (effectiveSpeed > 5.0) {
          transitionTo('Run', 0.16);
          const act = actions.get('Run');
          if (act) act.setEffectiveTimeScale(clamp(effectiveSpeed / 5.4, 0.85, 1.38));
        } else if (effectiveSpeed > 3.4) {
          transitionTo('Jog', 0.16);
          const act = actions.get('Jog');
          if (act) act.setEffectiveTimeScale(clamp(effectiveSpeed / 3.8, 0.85, 1.32));
        } else if (effectiveSpeed > 0.22) {
          transitionTo('Walk', 0.16);
          const act = actions.get('Walk');
          if (act) act.setEffectiveTimeScale(clamp(effectiveSpeed / 1.8, 0.75, 1.55));
        } else if (operative.weaponEquipped && operative.role === 'sheriff' && !operative.holdingExtinguisher) {
          transitionTo('PistolAim', 0.16);
        } else {
          transitionTo('Idle', 0.22);
        }
      }
    }

    mixer.update(dt);

    // Overhead nameplate tracking & LOS occlusion (Murder Mystery only)
    if (showLabel && nameBadgeRef.current) {
      let headLocalY = operative.crouching ? 1.38 : 1.94;
      if (bones.head) {
        bones.head.getWorldPosition(scratch.boneWorld);
        headLocalY = Math.max(0.85, scratch.boneWorld.y - smoothPos.current.y + 0.34);
      }
      if (labelAnchorRef.current) {
        labelAnchorRef.current.position.y = headLocalY;
      }

      losTimer.current += dt;
      if (losTimer.current >= 0.085) {
        losTimer.current = 0;
        scratch.headPos.set(smoothPos.current.x, smoothPos.current.y + headLocalY - 0.34, smoothPos.current.z);
        scratch.rayDir.copy(scratch.headPos).sub(camera.position);
        const dist = scratch.rayDir.length();

        let canSee = false;
        if (dist > 0.35 && dist < 22.0) {
          scratch.rayDir.divideScalar(dist);
          camera.getWorldDirection(scratch.camFwd);
          if (scratch.camFwd.dot(scratch.rayDir) > 0.12) {
            const occluders = worldRefs.occlusionMeshes;
            if (occluders.length === 0) {
              canSee = true;
            } else {
              scratch.raycaster.set(camera.position, scratch.rayDir);
              scratch.raycaster.near = 0.2;
              scratch.raycaster.far = Math.max(0.25, dist - 0.32);
              const hits = scratch.raycaster.intersectObjects(occluders, false);
              canSee = hits.length === 0;
            }
          }
        }
        nameBadgeRef.current.style.opacity = canSee ? '1' : '0';
      }
    }
  });

  const holdingExt = !drivingMode && operative.alive && Boolean(operative.holdingExtinguisher);
  const showKnife = !drivingMode && operative.alive && !holdingExt && operative.weaponEquipped && operative.role === 'murderer';
  const showGun = !drivingMode && operative.alive && !holdingExt && operative.weaponEquipped && operative.role === 'sheriff';
  const needsWeapons = showKnife || showGun || holdingExt;

  return (
    <group
      ref={rootRef}
      position={drivingMode ? [0, 0, 0] : operative.position}
      rotation={[0, drivingMode ? 0 : operative.yaw, 0]}
      scale={avatarScale}
    >
      <primitive object={clonedChar} />

      {needsWeapons && (
        <Suspense fallback={null}>
          <OperativeWeapons hand={bones.rightHand} showKnife={showKnife} showGun={showGun} showExt={holdingExt} />
        </Suspense>
      )}

      {showLabel && !drivingMode && operative.alive && (
        <group ref={labelAnchorRef} position={[0, 1.94, 0]}>
          <Html center zIndexRange={[10, 0]}>
            <div
              ref={nameBadgeRef}
              style={{
                padding: '3px 10px',
                borderRadius: '9999px',
                backgroundColor: 'rgba(18, 18, 20, 0.86)',
                color: '#ffffff',
                fontFamily: '"Geist", "Inter", -apple-system, sans-serif',
                fontSize: '11px',
                fontWeight: 500,
                letterSpacing: '-0.015em',
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
                opacity: 0,
                transition: 'opacity 100ms ease',
              }}
            >
              {operative.name}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
