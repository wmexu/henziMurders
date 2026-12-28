import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { CarModelKey } from '../../game/henziaWorld';

useGLTF.preload('/models/ferrari.glb', '/draco/');
useGLTF.preload('/models/car_g63.glb', '/draco/');
useGLTF.preload('/models/car_aventador.glb', '/draco/');
useGLTF.preload('/models/car_porsche918.glb', '/draco/');

export interface CarModelSpec {
  key: CarModelKey;
  url: string;
  label: string;
  wheelRadius: number;
  seatDriver: [number, number, number];
  seatPass: [number, number, number];
  doorOffsetX: number;
  chassisPivotY: number;
  headlightPos: [number, number, number];
  exhaustZ: number;
  exhaustY: number;
  shadowSize: [number, number];
}

export const CAR_MODEL_SPECS: Record<CarModelKey, CarModelSpec> = {
  ferrari: {
    key: 'ferrari',
    url: '/models/ferrari.glb',
    label: 'Ferrari 458 Spider',
    wheelRadius: 0.358,
    seatDriver: [-0.346, 0.0, -0.025],
    seatPass: [0.346, 0.0, -0.025],
    doorOffsetX: 1.58,
    chassisPivotY: 0.42,
    headlightPos: [0.72, 0.72, -2.05],
    exhaustZ: 2.26,
    exhaustY: 0.34,
    shadowSize: [2.75, 5.25],
  },
  g63: {
    key: 'g63',
    url: '/models/car_g63.glb',
    label: 'Mercedes-AMG G63',
    wheelRadius: 0.395,
    seatDriver: [-0.398, 0.49, -0.015],
    seatPass: [0.398, 0.49, -0.015],
    doorOffsetX: 1.72,
    chassisPivotY: 0.58,
    headlightPos: [0.76, 1.02, -2.32],
    exhaustZ: 2.38,
    exhaustY: 0.44,
    shadowSize: [2.95, 5.55],
  },
  aventador: {
    key: 'aventador',
    url: '/models/car_aventador.glb',
    label: 'Lamborghini Aventador',
    wheelRadius: 0.344,
    seatDriver: [-0.376, 0.0, -0.112],
    seatPass: [0.376, 0.0, -0.112],
    doorOffsetX: 1.70,
    chassisPivotY: 0.40,
    headlightPos: [0.78, 0.66, -2.25],
    exhaustZ: 2.36,
    exhaustY: 0.36,
    shadowSize: [2.95, 5.45],
  },
  porsche918: {
    key: 'porsche918',
    url: '/models/car_porsche918.glb',
    label: 'Porsche 918 Spyder',
    wheelRadius: 0.369,
    seatDriver: [-0.323, 0.0, -0.106],
    seatPass: [0.323, 0.0, -0.106],
    doorOffsetX: 1.72,
    chassisPivotY: 0.40,
    headlightPos: [0.76, 0.68, -2.18],
    exhaustZ: 2.28,
    exhaustY: 0.40,
    shadowSize: [3.05, 5.35],
  },
};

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
  modelKey?: CarModelKey;
  paintHex: string;
  metalness?: number;
  roughness?: number;
  isHero?: boolean;
  castShadows?: boolean;
  scale?: number;
}

const LOCAL_Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Universal Hyper-Realistic Automotive Clearcoat Supercar Rig (`ferrari`, `g63`, `aventador`, `porsche918`):
 * - True MeshPhysicalMaterial automotive clearcoat metallic paint across ALL 4 cars
 * - Front Steering Knuckles so front wheels steer Y AND spin X cleanly with zero wobble
 * - Sprung Chassis Suspension Pivot so ONLY the car body pitches/rolls on acceleration/braking/cornering
 * - Physically accurate ±450-degree Steering Wheel rotation around its exact angled steering column shaft
 * - Dual Hinged Front Doors (`door_fl`, `door_fr`) swinging outward 60 deg during boarding/exiting!
 */
export const HenziaSupercar = forwardRef<SupercarHandle, HenziaSupercarProps>(function HenziaSupercar(
  { modelKey = 'ferrari', paintHex, metalness = 0.84, roughness = 0.14, isHero = false, castShadows = true, scale = 1.0 },
  ref
) {
  const spec = CAR_MODEL_SPECS[modelKey] ?? CAR_MODEL_SPECS.ferrari;
  const gltf = useGLTF(spec.url, '/draco/');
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
      envMapIntensity: 2.05,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0c1724'),
      metalness: 0.15,
      roughness: 0.04,
      transparent: true,
      opacity: 0.58,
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

    const upgradeMaterial = (mat: THREE.Material): THREE.Material => {
      const matName = mat?.name || '';
      const ln = matName.toLowerCase();
      if (matName === 'Body_Color' || matName.startsWith('CarPaint_Body')) {
        return bodyMat;
      }
      if (matName === 'Glass_Gray' || matName.startsWith('CarGlass_Window')) {
        return glassMat;
      }
      if (matName === 'metal_chrome' || matName.startsWith('CarChrome_')) {
        return chromeMat;
      }
      if (matName === 'Taillight_Glass' || matName.startsWith('CarLight_Tail')) {
        return taillightMat;
      }
      if (
        matName === 'Projector_Glass' ||
        matName === 'Turn_Signal_LED' ||
        matName.startsWith('CarLight_Head')
      ) {
        return headlightMat;
      }
      if (matName === 'Tires' || matName.startsWith('CarTire_Rubber')) {
        return tireMat;
      }
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const cloned = (mat as THREE.MeshStandardMaterial).clone();
        cloned.envMapIntensity = ln.includes('carbon') ? 1.85 : 1.45;
        return cloned;
      }
      return mat;
    };

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const n = (m.name || '').toLowerCase();
        m.castShadow =
          castShadows &&
          (n === 'body' ||
            n === 'door_fl' ||
            n === 'door_fr' ||
            n === 'door_fl_body' ||
            n === 'door_fr_body' ||
            n.startsWith('wheel') ||
            n.startsWith('tire'));
        m.receiveShadow = true;

        if (Array.isArray(m.material)) {
          m.material = m.material.map(upgradeMaterial);
        } else if (m.material) {
          m.material = upgradeMaterial(m.material);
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

    clone.updateMatrixWorld(true);
    if (steeringColumn && steeringWheel && steeringWheel.parent) {
      steeringWheel.parent.attach(steeringColumn);
    }

    const steeringWheelBaseQuat = steeringWheel ? steeringWheel.quaternion.clone() : new THREE.Quaternion();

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

    const rootNode = clone.getObjectByName('RootNode') || clone;
    const wheelSet = new Set<THREE.Object3D | null>([knuckleFL, knuckleFR, wheelFL, wheelFR, wheelRL, wheelRR]);
    const chassisPivot = new THREE.Group();
    chassisPivot.name = 'chassis_suspension_pivot';
    chassisPivot.position.set(0, spec.chassisPivotY, 0);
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
  }, [gltf, spec.chassisPivotY, castShadows]);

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
      setTelemetry: ({
        steerAngle,
        steeringWheelRad,
        doorOpen,
        doorOpenR,
        wheelSpin,
        braking,
        reversing,
        lightsOn,
        nitroActive,
        pitch,
        roll,
      }) => {
        if (rig.knuckleFL) rig.knuckleFL.rotation.y = steerAngle;
        if (rig.knuckleFR) rig.knuckleFR.rotation.y = steerAngle;
        if (rig.wheelFL) rig.wheelFL.rotation.x = wheelSpin;
        if (rig.wheelFR) rig.wheelFR.rotation.x = wheelSpin;
        if (rig.wheelRL) rig.wheelRL.rotation.x = wheelSpin;
        if (rig.wheelRR) rig.wheelRR.rotation.x = wheelSpin;

        if (rig.doorFL && doorOpen !== undefined) {
          rig.doorFL.rotation.y = -doorOpen * 1.05;
        }
        if (rig.doorFR && doorOpenR !== undefined) {
          rig.doorFR.rotation.y = doorOpenR * 1.05;
        }

        if (rig.steeringWheel) {
          const wheelTurnRad = -(steeringWheelRad !== undefined ? steeringWheelRad : steerAngle * 10.0);
          steerSpinQuatRef.current.setFromAxisAngle(LOCAL_Y_AXIS, wheelTurnRad);
          rig.steeringWheel.quaternion.copy(rig.steeringWheelBaseQuat).multiply(steerSpinQuatRef.current);
        }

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
        <planeGeometry args={spec.shadowSize} />
        <meshBasicMaterial map={underShadowTex} transparent depthWrite={false} opacity={0.85} />
      </mesh>
      <primitive object={rig.scene} />

      {isHero && (
        <group ref={fxTiltRef}>
          <spotLight
            ref={headlightLRef}
            position={[-spec.headlightPos[0], spec.headlightPos[1], spec.headlightPos[2]]}
            angle={0.62}
            penumbra={0.85}
            distance={76}
            decay={1.55}
            intensity={44}
            color="#ffeed8"
          />
          <spotLight
            ref={headlightRRef}
            position={[spec.headlightPos[0], spec.headlightPos[1], spec.headlightPos[2]]}
            angle={0.62}
            penumbra={0.85}
            distance={76}
            decay={1.55}
            intensity={44}
            color="#ffeed8"
          />
          <object3D ref={targetLRef} position={[-1.8, -0.55, -42]} />
          <object3D ref={targetRRef} position={[1.8, -0.55, -42]} />

          <group ref={nitroFlameRef} position={[0, spec.exhaustY, spec.exhaustZ]} visible={false}>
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
