import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { Operative } from '../game/types';

useGLTF.preload('/models/character_agent.glb', '/draco/');
useGLTF.preload('/models/weapon_knife.glb', '/draco/');
useGLTF.preload('/models/weapon_gun.glb', '/draco/');

interface OperativeAvatarProps {
  operative: Operative;
  showLabel?: boolean;
}

export function OperativeAvatar({ operative, showLabel = true }: OperativeAvatarProps) {
  const { scene: charBase } = useGLTF('/models/character_agent.glb', '/draco/');
  const { scene: knifeBase } = useGLTF('/models/weapon_knife.glb', '/draco/');
  const { scene: gunBase } = useGLTF('/models/weapon_gun.glb', '/draco/');

  const rootRef = useRef<THREE.Group>(null);
  const smoothPos = useRef(new THREE.Vector3(...operative.position));
  const smoothYaw = useRef(operative.yaw);
  const walkPhase = useRef(Math.random() * 10);
  const fallProgress = useRef(0);

  // Clone character cleanly with custom tie accent color per operative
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
          mesh.material = mat;
        }
      }
    });

    return {
      clonedChar: clone,
      limbs: {
        hips: clone.getObjectByName('Hips'),
        head: clone.getObjectByName('Head'),
        leftArm: clone.getObjectByName('LeftArm'),
        rightArm: clone.getObjectByName('RightArm'),
        leftLeg: clone.getObjectByName('LeftLeg'),
        rightLeg: clone.getObjectByName('RightLeg'),
      },
    };
  }, [charBase, operative.suitAccent]);

  const knifeModel = useMemo(() => {
    const c = knifeBase.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
      }
    });
    return c;
  }, [knifeBase]);

  const gunModel = useMemo(() => {
    const c = gunBase.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
      }
    });
    return c;
  }, [gunBase]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const group = rootRef.current;
    if (!group) return;

    // Smooth lerp/slerp interpolation (essential for 20Hz Supabase Realtime & bots!)
    const targetV = new THREE.Vector3(...operative.position);
    smoothPos.current.lerp(targetV, Math.min(1, dt * 14));
    group.position.copy(smoothPos.current);

    let dYaw = operative.yaw - smoothYaw.current;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    smoothYaw.current += dYaw * Math.min(1, dt * 12);
    group.rotation.y = smoothYaw.current;

    if (!operative.alive) {
      fallProgress.current = Math.min(1, fallProgress.current + dt * 4.5);
      const ease = 1 - Math.pow(1 - fallProgress.current, 3);
      group.rotation.x = -ease * (Math.PI / 2);
      group.position.y = smoothPos.current.y + ease * 0.14;
      return;
    } else {
      fallProgress.current = 0;
      group.rotation.x = 0;
    }

    const moving = operative.speed > 0.25;
    if (moving) {
      walkPhase.current += dt * (operative.speed * 3.1);
    }

    const swing = moving ? Math.sin(walkPhase.current) : 0;
    const armSwing = swing * 0.52;
    const legSwing = swing * 0.62;

    if (limbs.leftLeg) limbs.leftLeg.rotation.x = legSwing;
    if (limbs.rightLeg) limbs.rightLeg.rotation.x = -legSwing;
    if (limbs.leftArm) limbs.leftArm.rotation.x = -armSwing;

    if (limbs.rightArm) {
      if (operative.weaponEquipped && operative.role === 'sheriff') {
        limbs.rightArm.rotation.x = -1.35; // Aiming pistol forward!
      } else if (operative.weaponEquipped && operative.role === 'murderer') {
        const slash = (operative.swingAnim ?? 0) * 1.1;
        limbs.rightArm.rotation.x = -0.85 - slash;
      } else {
        limbs.rightArm.rotation.x = armSwing;
      }
    }

    if (limbs.hips) {
      limbs.hips.position.y = 0.94 + (moving ? Math.abs(Math.sin(walkPhase.current)) * 0.035 : 0);
    }
  });

  const showKnife = operative.alive && operative.weaponEquipped && operative.role === 'murderer';
  const showGun = operative.alive && operative.weaponEquipped && operative.role === 'sheriff';

  return (
    <group ref={rootRef} position={operative.position}>
      <primitive object={clonedChar} />

      {/* Equipped 3D Knife or Service Pistol in right hand */}
      {showKnife && (
        <primitive
          object={knifeModel}
          position={[-0.25, 1.15, 0.42]}
          rotation={[0.25, Math.PI, 0]}
          scale={1.35}
        />
      )}
      {showGun && (
        <primitive
          object={gunModel}
          position={[-0.25, 1.32, 0.56]}
          rotation={[0, Math.PI, 0]}
          scale={1.25}
        />
      )}

      {/* Subtle clean overhead name badge matching pure-black Geist pill aesthetic */}
      {showLabel && operative.alive && (
        <Html position={[0, 2.02, 0]} center distanceFactor={10} sprite zIndexRange={[10, 0]}>
          <div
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
            }}
          >
            {operative.name}
          </div>
        </Html>
      )}
    </group>
  );
}
