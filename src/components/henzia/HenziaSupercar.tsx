import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';

useGLTF.preload('/models/ferrari.glb', '/draco/');

export interface SupercarHandle {
  setPaint: (hex: string, metalness?: number, roughness?: number) => void;
  setTelemetry: (opts: {
    steerAngle: number;
    steeringWheelRad?: number;
    doorOpen?: number;
    doorOpenR?: number;
    wheelSpin: number;
    braking: boolean;
    reversing: boolean;
    lightsOn: boolean;
    nitroActive: boolean;
    pitch: number;
    roll: number;
    suspensionY: number;
  }) => void;
}

interface HenziaSupercarProps {
  paintHex: string;
  metalness?: number;
  roughness?: number;
  isHero?: boolean;
  scale?: number;
}

const LOCAL_Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Photorealistic Ferrari 458 Italia (`ferrari.glb`) with:
 * - True MeshPhysicalMaterial automotive clearcoat metallic paint
 * - Re-parented Front Steering Knuckles so front wheels steer Y AND spin X cleanly
 * - Dedicated Chassis Suspension Group so ONLY the body pitches smoothly on acceleration/braking
 *   while all 4 tires stay 100% planted flat on the asphalt (ZERO tractor/train bouncing!)
 * - Physically accurate Steering Wheel rotation around its true angled steering-column Y axis
 *   (with stationary steering_column detached so the wheel spins in a true circle, never tilts sideways!)
 */
export const HenziaSupercar = forwardRef<SupercarHandle, HenziaSupercarProps>(function HenziaSupercar(
  { paintHex, metalness = 0.84, roughness = 0.14, isHero = false, scale = 1.0 },
  ref
) {
  const gltf = useGLTF('/models/ferrari.glb', '/draco/');
  const fxTiltRef = useRef<THREE.Group>(null);
  const nitroFlameRef = useRef<THREE.Group>(null);
  const headlightLRef = useRef<THREE.SpotLight>(null);
  const headlightRRef = useRef<THREE.SpotLight>(null);
  const targetLRef = useRef<THREE.Object3D>(null);
  const targetRRef = useRef<THREE.Object3D>(null);
  const steerSpinQuatRef = useRef(new THREE.Quaternion());

  const rig = useMemo(() => {
    const clone = gltf.scene.clone(true);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(paintHex),
      metalness,
      roughness,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMapIntensity: 2.0,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0c1724'),
      metalness: 0.15,
      roughness: 0.04,
      transparent: true,
      opacity: 0.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.2,
    });

    const chromeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e8ecf2'),
      metalness: 0.98,
      roughness: 0.08,
      envMapIntensity: 2.0,
    });

    const taillightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7a0505'),
      emissive: new THREE.Color('#ff1414'),
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.2,
      toneMapped: false,
    });

    const headlightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eef6ff'),
      emissive: new THREE.Color('#e6f3ff'),
      emissiveIntensity: 5.0,
      roughness: 0.08,
      toneMapped: false,
    });

    const tireMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#141518'),
      roughness: 0.84,
      metalness: 0.04,
    });

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const n = (m.name || '').toLowerCase();
        // Performance: cast shadows ONLY from exterior body shell, door body & 4 tires (saves ~120k shadow tris/frame!)
        m.castShadow =
          n === 'body' ||
          n === 'door_fl_body' ||
          n === 'door_fr_body' ||
          n.startsWith('wheel') ||
          n.startsWith('tire');
        m.receiveShadow = true;
        const matName = (Array.isArray(m.material) ? m.material[0]?.name : m.material?.name) || '';
        if (matName === 'Body_Color') {
          m.material = bodyMat;
        } else if (matName === 'Glass_Gray') {
          m.material = glassMat;
        } else if (matName === 'metal_chrome') {
          m.material = chromeMat;
        } else if (matName === 'Taillight_Glass') {
          m.material = taillightMat;
        } else if (matName === 'Projector_Glass' || matName === 'Turn_Signal_LED') {
          m.material = headlightMat;
        } else if (matName === 'Tires') {
          m.material = tireMat;
        } else if (m.material && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const cloned = (m.material as THREE.MeshStandardMaterial).clone();
          cloned.envMapIntensity = 1.45;
          m.material = cloned;
        }
      }
    });

    const wheelFL = clone.getObjectByName('wheel_fl') || null;
    const wheelFR = clone.getObjectByName('wheel_fr') || null;
    const wheelRL = clone.getObjectByName('wheel_rl') || null;
    const wheelRR = clone.getObjectByName('wheel_rr') || null;
    const steeringWheel = clone.getObjectByName('steering_wheel') || null;
    const steeringColumn = clone.getObjectByName('steering_column') || null;
    const doorFL = clone.getObjectByName('door_fl') || null;
    const doorFR = clone.getObjectByName('door_fr') || null;

    // 1. Keep stationary steering_column detached from rotating steering_wheel so only the wheel rim spins!
    clone.updateMatrixWorld(true);
    if (steeringColumn && steeringWheel && steeringWheel.parent) {
      steeringWheel.parent.attach(steeringColumn);
    }

    // Store native glTF quaternion of steering_wheel (-110 deg X -> local +Y runs cleanly down the steering shaft!)
    const steeringWheelBaseQuat = steeringWheel ? steeringWheel.quaternion.clone() : new THREE.Quaternion();

    // 2. Rig Front Steering Knuckles so front wheels steer Y AND spin X cleanly with zero wobble
    const wrapSteeringKnuckle = (wheel: THREE.Object3D | null): THREE.Group | null => {
      if (!wheel || !wheel.parent) return null;
      const knuckle = new THREE.Group();
      knuckle.name = `${wheel.name}_knuckle`;
      knuckle.position.copy(wheel.position);
      wheel.parent.add(knuckle);
      wheel.position.set(0, 0, 0);
      knuckle.add(wheel);
      return knuckle;
    };

    const knuckleFL = wrapSteeringKnuckle(wheelFL);
    const knuckleFR = wrapSteeringKnuckle(wheelFR);

    // 3. Separate sprung chassis body from the 4 wheels so acceleration/braking pitch tilts ONLY the car body
    //    while all 4 wheels stay 100% planted on the asphalt!
    const rootNode = clone.getObjectByName('RootNode') || clone;
    const wheelSet = new Set<THREE.Object3D | null>([knuckleFL, knuckleFR, wheelFL, wheelFR, wheelRL, wheelRR]);
    const chassisPivot = new THREE.Group();
    chassisPivot.name = 'chassis_suspension_pivot';
    chassisPivot.position.set(0, 0.42, 0);
    rootNode.add(chassisPivot);
    chassisPivot.updateMatrixWorld(true);

    const sprungChildren = rootNode.children.filter((c) => c !== chassisPivot && !wheelSet.has(c));
    for (const child of sprungChildren) {
      chassisPivot.attach(child);
    }

    return {
      scene: clone,
      chassisPivot,
      bodyMat,
      taillightMat,
      headlightMat,
      wheelFL,
      wheelFR,
      wheelRL,
      wheelRR,
      knuckleFL,
      knuckleFR,
      steeringWheel,
      steeringWheelBaseQuat,
      doorFL,
      doorFR,
    };
  }, [gltf]);

  useEffect(() => {
    rig.bodyMat.color.set(paintHex);
    rig.bodyMat.metalness = metalness;
    rig.bodyMat.roughness = roughness;
  }, [paintHex, metalness, roughness, rig]);

  useEffect(() => {
    if (!isHero) return;
    if (headlightLRef.current && targetLRef.current) {
      headlightLRef.current.target = targetLRef.current;
    }
    if (headlightRRef.current && targetRRef.current) {
      headlightRRef.current.target = targetRRef.current;
    }
  }, [isHero]);

  useImperativeHandle(
    ref,
    () => ({
      setPaint: (hex: string, m?: number, r?: number) => {
        rig.bodyMat.color.set(hex);
        if (m !== undefined) rig.bodyMat.metalness = m;
        if (r !== undefined) rig.bodyMat.roughness = r;
        rig.bodyMat.needsUpdate = true;
      },
      setTelemetry: ({ steerAngle, steeringWheelRad, doorOpen, doorOpenR, wheelSpin, braking, reversing, lightsOn, nitroActive, pitch, roll }) => {
        if (rig.knuckleFL) rig.knuckleFL.rotation.y = steerAngle;
        if (rig.knuckleFR) rig.knuckleFR.rotation.y = steerAngle;
        if (rig.wheelFL) rig.wheelFL.rotation.x = wheelSpin;
        if (rig.wheelFR) rig.wheelFR.rotation.x = wheelSpin;
        if (rig.wheelRL) rig.wheelRL.rotation.x = wheelSpin;
        if (rig.wheelRR) rig.wheelRR.rotation.x = wheelSpin;

        // Real hinged Ferrari 458 Spider driver (FL) & passenger (FR) doors swing outward 60 deg around front A-pillar hinges!
        if (rig.doorFL && doorOpen !== undefined) {
          rig.doorFL.rotation.y = -doorOpen * 1.05;
        }
        if (rig.doorFR && doorOpenR !== undefined) {
          rig.doorFR.rotation.y = doorOpenR * 1.05;
        }

        // TRUE REAL-LIFE ±450-DEGREE STEERING WHEEL SPIN around its angled local Y steering-column axis!
        // Positive steeringWheelRad (left turn up to +2.5*PI = +450 deg) -> negative spin around local +Y (CCW from driver!)
        if (rig.steeringWheel) {
          const wheelTurnRad = -(steeringWheelRad !== undefined ? steeringWheelRad : steerAngle * 10.0);
          steerSpinQuatRef.current.setFromAxisAngle(LOCAL_Y_AXIS, wheelTurnRad);
          rig.steeringWheel.quaternion.copy(rig.steeringWheelBaseQuat).multiply(steerSpinQuatRef.current);
        }

        // Smooth acceleration squat / braking dive on sprung chassis body ONLY (tires stay 100% flat on road, ZERO vertical bounce!)
        rig.chassisPivot.rotation.x = pitch;
        rig.chassisPivot.rotation.z = roll;
        if (fxTiltRef.current) {
          fxTiltRef.current.rotation.x = pitch;
          fxTiltRef.current.rotation.z = roll;
        }

        if (reversing) {
          rig.taillightMat.emissive.set('#ffffff');
          rig.taillightMat.emissiveIntensity = 5.5;
        } else if (braking) {
          rig.taillightMat.emissive.set('#ff0d0d');
          rig.taillightMat.emissiveIntensity = 8.5;
        } else {
          rig.taillightMat.emissive.set('#ff1212');
          rig.taillightMat.emissiveIntensity = lightsOn ? 2.4 : 0.4;
        }
        rig.headlightMat.emissiveIntensity = lightsOn ? 6.2 : 0.25;

    const nearH = 0.04;
    if (isHero) {
      const spotInt = lightsOn ? 44 : 0;
      if (headlightLRef.current) headlightLRef.current.intensity = spotInt;
      if (headlightRRef.current) headlightRRef.current.intensity = spotInt;
      if (nitroFlameRef.current) {
        nitroFlameRef.current.visible = nitroActive;
        if (nitroActive) {
          const pulse = 0.85 + Math.random() * 0.45;
          nitroFlameRef.current.scale.set(1, 1, pulse);
        }
      }
      void nearH;
    }
      },
    }),
    [rig, isHero]
  );

  const underShadowTex = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 512;
    const ctx = cv.getContext('2d')!;
    const g = ctx.createRadialGradient(128, 256, 30, 128, 256, 128);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.52)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);
    return new THREE.CanvasTexture(cv);
  }, []);

  return (
    <group scale={scale}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0.1]} renderOrder={1}>
        <planeGeometry args={[2.75, 5.25]} />
        <meshBasicMaterial map={underShadowTex} transparent depthWrite={false} opacity={0.85} />
      </mesh>
      <primitive object={rig.scene} />

      {isHero && (
        <group ref={fxTiltRef}>
          <spotLight
            ref={headlightLRef}
            position={[-0.72, 0.72, -2.05]}
            angle={0.62}
            penumbra={0.85}
            distance={76}
            decay={1.55}
            intensity={44}
            color="#ffeed8"
          />
          <spotLight
            ref={headlightRRef}
            position={[0.72, 0.72, -2.05]}
            angle={0.62}
            penumbra={0.85}
            distance={76}
            decay={1.55}
            intensity={44}
            color="#ffeed8"
          />
          <object3D ref={targetLRef} position={[-1.8, -0.55, -42]} />
          <object3D ref={targetRRef} position={[1.8, -0.55, -42]} />

          <group ref={nitroFlameRef} position={[0, 0.34, 2.26]} visible={false}>
            {[-0.12, 0, 0.12].map((ex, i) => (
              <mesh key={i} position={[ex, 0, 0.38]} rotation={[Math.PI * 0.5, 0, 0]}>
                <coneGeometry args={[0.075, 0.85, 10]} />
                <meshBasicMaterial color="#38bdf8" transparent opacity={0.88} toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>
      )}
    </group>
  );
});
