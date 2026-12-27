import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { Operative } from '../game/types';
import { worldRefs } from '../game/worldRefs';

// NOTE: No top-level useGLTF.preload() so 3D models only download after entering a server!

interface OperativeAvatarProps {
  operative: Operative;
  showLabel?: boolean;
}

const THIGH_LEN = 0.44;
const SHIN_LEN = 0.46;
const SOLE_HEIGHT = 0.04;

export function OperativeAvatar({ operative, showLabel = true }: OperativeAvatarProps) {
  const { camera } = useThree();
  const { scene: charBase } = useGLTF('/models/character_agent.glb?v=4', '/draco/');
  const { scene: knifeBase } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const { scene: gunBase } = useGLTF('/models/weapon_gun.glb', '/draco/');
  const { scene: extBase } = useGLTF('/models/fire_extinguisher.glb', '/draco/');

  const rootRef = useRef<THREE.Group>(null);
  const labelAnchorRef = useRef<THREE.Group>(null);
  const nameBadgeRef = useRef<HTMLDivElement>(null);

  const smoothPos = useRef(new THREE.Vector3(...operative.position));
  const prevSmoothPos = useRef(new THREE.Vector3(...operative.position));
  const stillTimer = useRef(0);
  const smoothYaw = useRef(operative.yaw);
  const walkPhase = useRef(Math.random() * 10);
  const fallProgress = useRef(0);
  const crouchBlend = useRef(0);

  // Reusable zero-GC raycast vectors for Line-of-Sight wall occlusion!
  const losTimer = useRef(Math.random() * 0.08);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const tmpHeadPos = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpCamFwd = useMemo(() => new THREE.Vector3(), []);
  const tmpTargetV = useMemo(() => new THREE.Vector3(), []);

  // Clone articulated character cleanly with custom tie accent color per operative
  const { clonedChar, limbs } = useMemo(() => {
    const clone = charBase.clone(true);
    const accentColor = new THREE.Color(operative.suitAccent);

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
          if (mat.name.includes('Tie')) {
            mat.color.copy(accentColor);
          }
          if (mat.name.includes('Lens')) {
            mat.envMapIntensity = 2.4;
            mat.transparent = true;
            mat.depthWrite = false;
            mat.roughness = 0.04;
          }
          mesh.material = mat;
        }
      }
    });

    const findNode = (names: string[]) => {
      for (const n of names) {
        const hit = clone.getObjectByName(n);
        if (hit) return hit;
      }
      return undefined;
    };

    return {
      clonedChar: clone,
      limbs: {
        hips: findNode(['CharHips', 'Hips', 'Hips.001']),
        torso: findNode(['CharTorso', 'Torso']),
        head: findNode(['CharHead', 'Head', 'Head.001']),
        leftArm: findNode(['CharLeftArm', 'LeftArm']),
        rightArm: findNode(['CharRightArm', 'RightArm']),
        leftLeg: findNode(['CharLeftLeg', 'LeftLeg']),
        rightLeg: findNode(['CharRightLeg', 'RightLeg']),
        leftKnee: findNode(['CharLeftKnee', 'LeftKnee']),
        rightKnee: findNode(['CharRightKnee', 'RightKnee']),
        leftAnkle: findNode(['CharLeftAnkle', 'LeftAnkle']),
        rightAnkle: findNode(['CharRightAnkle', 'RightAnkle']),
        accFedora: findNode(['Acc_Fedora']),
        accGlassesBlack: findNode(['Acc_Glasses_Black']),
        accGlassesPink: findNode(['Acc_Glasses_Pink']),
        accScarfYellow: findNode(['Acc_Scarf_Yellow']),
        accScarfBlue: findNode(['Acc_Scarf_Blue']),
      },
    };
  }, [charBase, operative.suitAccent]);

  const knifeModel = useMemo(() => {
    const c = knifeBase.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    c.position.set(0.0, -0.62, 0.052);
    c.rotation.set(0.32, Math.PI, 0);
    c.scale.setScalar(1.18);
    c.visible = false;
    return c;
  }, [knifeBase]);

  const gunModel = useMemo(() => {
    const c = gunBase.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    c.position.set(0.0, -0.71, 0.042);
    c.rotation.set(-Math.PI / 2, 0, Math.PI);
    c.scale.setScalar(1.15);
    c.visible = false;
    return c;
  }, [gunBase]);

  const extinguisherModel = useMemo(() => {
    const c = extBase.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    c.position.set(0.0, -0.68, 0.01);
    c.rotation.set(Math.PI / 2, 0, 0);
    c.scale.setScalar(0.95);
    c.visible = false;
    return c;
  }, [extBase]);

  // Toggle exact deterministic accessory skin
  useEffect(() => {
    const acc = operative.accessory ?? 'none';
    if (limbs.accFedora) limbs.accFedora.visible = acc === 'fedora';
    if (limbs.accGlassesBlack) limbs.accGlassesBlack.visible = acc === 'glasses_black';
    if (limbs.accGlassesPink) limbs.accGlassesPink.visible = acc === 'glasses_pink';
    if (limbs.accScarfYellow) limbs.accScarfYellow.visible = acc === 'scarf_yellow';
    if (limbs.accScarfBlue) limbs.accScarfBlue.visible = acc === 'scarf_blue';
  }, [limbs, operative.accessory]);

  // Parent Knife, Pistol & Fire Extinguisher directly inside RightArm
  useEffect(() => {
    const arm = limbs.rightArm;
    if (!arm) return;
    arm.add(knifeModel);
    arm.add(gunModel);
    arm.add(extinguisherModel);
    return () => {
      arm.remove(knifeModel);
      arm.remove(gunModel);
      arm.remove(extinguisherModel);
    };
  }, [limbs.rightArm, knifeModel, gunModel, extinguisherModel]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const group = rootRef.current;
    if (!group) return;

    prevSmoothPos.current.copy(smoothPos.current);
    tmpTargetV.set(operative.position[0], operative.position[1], operative.position[2]);
    smoothPos.current.lerp(tmpTargetV, Math.min(1, dt * 14));
    group.position.copy(smoothPos.current);

    // Measure REAL spatial displacement so characters NEVER run in place when stopped or paused!
    const actualDispSpeed =
      dt > 0.0001
        ? Math.hypot(
            smoothPos.current.x - prevSmoothPos.current.x,
            smoothPos.current.z - prevSmoothPos.current.z
          ) / dt
        : 0;
    if (actualDispSpeed < 0.12 && operative.speed < 0.25) {
      stillTimer.current += dt;
    } else if (actualDispSpeed < 0.05) {
      stillTimer.current += dt;
    } else {
      stillTimer.current = 0;
    }
    const effectiveSpeed = stillTimer.current > 0.1 ? 0 : Math.min(operative.speed, Math.max(actualDispSpeed * 1.25, 0));

    let dYaw = operative.yaw - smoothYaw.current;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    smoothYaw.current += dYaw * Math.min(1, dt * 12);
    group.rotation.y = smoothYaw.current;

    const holdingExt = operative.alive && Boolean(operative.holdingExtinguisher);
    knifeModel.visible = operative.alive && !holdingExt && operative.weaponEquipped && operative.role === 'murderer';
    gunModel.visible = operative.alive && !holdingExt && operative.weaponEquipped && operative.role === 'sheriff';
    extinguisherModel.visible = holdingExt;

    if (!operative.alive) {
      fallProgress.current = Math.min(1, fallProgress.current + dt * 4.5);
      const ease = 1 - Math.pow(1 - fallProgress.current, 3);
      group.rotation.x = -ease * (Math.PI / 2);
      group.position.y = smoothPos.current.y + ease * 0.14;
      if (nameBadgeRef.current) nameBadgeRef.current.style.opacity = '0';
      return;
    } else {
      fallProgress.current = 0;
      group.rotation.x = 0;
    }

    // Smooth 3D crouch pose interpolation (2-bone analytical IK with shoes planted flat at Y = 0!)
    const targetCrouch = operative.crouching ? 1 : 0;
    crouchBlend.current += (targetCrouch - crouchBlend.current) * Math.min(1, dt * 13);
    const cb = crouchBlend.current;

    const moving = effectiveSpeed > 0.22;
    if (moving) {
      walkPhase.current += dt * (effectiveSpeed * 3.1);
    }

    const swing = moving ? Math.sin(walkPhase.current) : 0;
    const stride = swing * (0.55 - cb * 0.24);
    const armSwing = swing * (0.50 - cb * 0.22);

    const crouchStagger = moving ? 0 : cb * 0.14;
    const lThigh = -cb * 1.12 + stride - crouchStagger;
    const rThigh = -cb * 1.12 - stride + crouchStagger;
    const lKnee = cb * 1.94 + Math.max(0, -stride * 0.65);
    const rKnee = cb * 1.94 + Math.max(0, stride * 0.65);
    const lAnkle = -(lThigh + lKnee) * (0.35 + 0.65 * cb);
    const rAnkle = -(rThigh + rKnee) * (0.35 + 0.65 * cb);

    if (limbs.leftLeg) limbs.leftLeg.rotation.x = lThigh;
    if (limbs.rightLeg) limbs.rightLeg.rotation.x = rThigh;
    if (limbs.leftKnee) limbs.leftKnee.rotation.x = lKnee;
    if (limbs.rightKnee) limbs.rightKnee.rotation.x = rKnee;
    if (limbs.leftAnkle) limbs.leftAnkle.rotation.x = lAnkle;
    if (limbs.rightAnkle) limbs.rightAnkle.rotation.x = rAnkle;

    const dropL = THIGH_LEN * Math.cos(lThigh) + SHIN_LEN * Math.cos(lThigh + lKnee) + SOLE_HEIGHT;
    const dropR = THIGH_LEN * Math.cos(rThigh) + SHIN_LEN * Math.cos(rThigh + rKnee) + SOLE_HEIGHT;
    const plantedHipY = Math.max(0.46, Math.max(dropL, dropR));

    if (limbs.hips) {
      limbs.hips.position.y = plantedHipY;
      limbs.hips.rotation.x = 0;
    }

    if (limbs.torso) limbs.torso.rotation.x = cb * 0.34;
    if (limbs.head) limbs.head.rotation.x = -cb * 0.30;
    if (limbs.leftArm) limbs.leftArm.rotation.x = -armSwing - cb * 0.32;

    if (limbs.rightArm) {
      if (holdingExt) {
        limbs.rightArm.rotation.x = -1.32 - cb * 0.34;
      } else if (operative.weaponEquipped && operative.role === 'sheriff') {
        limbs.rightArm.rotation.x = -1.48 - cb * 0.34;
      } else if (operative.weaponEquipped && operative.role === 'murderer') {
        const slash = (operative.swingAnim ?? 0) * 0.95;
        limbs.rightArm.rotation.x = -1.08 - slash - cb * 0.30;
      } else {
        limbs.rightArm.rotation.x = armSwing - cb * 0.32;
      }
    }

    const headWorldY = plantedHipY + 1.06 - cb * 0.08;
    if (labelAnchorRef.current) {
      labelAnchorRef.current.position.y = headWorldY;
    }

    // Strict Line-of-Sight Wall/Object Occlusion for Nameplates (NEVER visible through walls or solid objects!)
    if (showLabel && nameBadgeRef.current) {
      losTimer.current += dt;
      if (losTimer.current >= 0.085) {
        losTimer.current = 0;
        tmpHeadPos.set(smoothPos.current.x, smoothPos.current.y + headWorldY - 0.38, smoothPos.current.z);
        tmpDir.copy(tmpHeadPos).sub(camera.position);
        const dist = tmpDir.length();

        let canSee = false;
        if (dist > 0.35 && dist < 22.0) {
          tmpDir.divideScalar(dist);
          camera.getWorldDirection(tmpCamFwd);
          if (tmpCamFwd.dot(tmpDir) > 0.12) {
            const occluders = worldRefs.occlusionMeshes;
            if (occluders.length === 0) {
              canSee = true;
            } else {
              raycaster.set(camera.position, tmpDir);
              raycaster.near = 0.2;
              raycaster.far = Math.max(0.25, dist - 0.32);
              const hits = raycaster.intersectObjects(occluders, false);
              canSee = hits.length === 0;
            }
          }
        }
        nameBadgeRef.current.style.opacity = canSee ? '1' : '0';
      }
    }
  });

  return (
    <group ref={rootRef} position={operative.position}>
      <primitive object={clonedChar} />

      {/* Strictly Line-of-Sight occluded overhead name badge (invisible behind walls/objects!) */}
      {showLabel && operative.alive && (
        <group ref={labelAnchorRef} position={[0, 2.02, 0]}>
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
