import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Environment, useGLTF } from '@react-three/drei';
import { RigidBody } from '@react-three/rapier';
import { EffectComposer, N8AO, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useGameStore } from '../game/store';

// Preload all Blender-exported GLBs with local Draco decoder for instant offline-safe spawn!
useGLTF.preload('/models/office_map.glb', '/draco/');
useGLTF.preload('/models/office_collider.glb', '/draco/');

export function OfficeWorld() {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const { scene: mapScene } = useGLTF('/models/office_map.glb', '/draco/');
  const { scene: colScene } = useGLTF('/models/office_collider.glb', '/draco/');

  // Enhance exported Blender PBR materials for crisp WebGL reflections, glass transparency & shadow casting
  const processedMap = useMemo(() => {
    const clone = mapScene.clone(true);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const name = mesh.name || '';
        const isGlass = name.includes('Glass') || name.includes('Frost') || name.includes('WaterCooler_Jug');
        const isSkyline = name.includes('Skyscraper') || name.includes('SkyBeacon');
        const isCeiling = name.includes('Ceiling') || name.includes('Troffer') || name.includes('CeilGrid');

        mesh.castShadow = !isGlass && !isSkyline && !isCeiling;
        mesh.receiveShadow = !isSkyline;

        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.isMeshStandardMaterial) {
          mat.envMapIntensity = isGlass ? 1.55 : 0.92;
          if (mat.emissive && (mat.emissive.r > 0.01 || mat.emissive.g > 0.01 || mat.emissive.b > 0.01)) {
            mat.toneMapped = false; // Lets Bloom pick up glowing LEDs, screens, EXIT signs, server racks!
          }
          if (isGlass) {
            mat.transparent = true;
            mat.depthWrite = false;
          }
          mat.needsUpdate = true;
        }
      }
    });
    return clone;
  }, [mapScene]);

  // Invisible clean collision geometry from COL_Map
  const invisibleCollider = useMemo(() => {
    const clone = colScene.clone(true);
    const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).material = hiddenMat;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    return clone;
  }, [colScene]);

  useEffect(() => {
    return () => {
      processedMap.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          (c as THREE.Mesh).geometry?.dispose();
        }
      });
    };
  }, [processedMap]);

  return (
    <>
      {/* Atmospheric dark night skyline background */}
      <color attach="background" args={['#050811']} />
      <fogExp2 attach="fog" args={['#060b16', 0.0085]} />

      {/* REAL Poly Haven CC0 HDRI Environment Map — essential so metal, glass, marble & walnut look alive! */}
      <Environment files="/hdri/unfinished_office_night_1k.hdr" environmentIntensity={0.68} />

      {/* Subtle architectural bounce hemisphere fill */}
      <hemisphereLight args={['#b8d0f5', '#2a221b', 0.38]} />

      {/* Primary Soft Shadow-Casting Key Light (2048px soft shadows with clean bias!) */}
      <directionalLight
        position={[-10, 14, -8]}
        intensity={0.95}
        color="#d8e6ff"
        castShadow
        shadow-mapSize={graphicsQuality === 'ultra' ? [2048, 2048] : [1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={1}
        shadow-camera-far={38}
      />

      {/* Zone-specific Architectural Mood Lights (Blender Y -> Three.js -Z!) */}
      {/* 1. Reception Lobby — Warm luxury gold on HENZI CORP wall & marble desk */}
      <pointLight position={[1.8, 2.85, 7.2]} intensity={14} distance={10} decay={1.8} color="#ffcf8c" />
      <pointLight position={[-2.2, 2.85, 6.0]} intensity={12} distance={10} decay={1.8} color="#ffe4bd" />

      {/* 2. Central Atrium Gallery — Warm overhead pendants */}
      <pointLight position={[0.0, 2.75, -0.2]} intensity={11} distance={11} decay={1.8} color="#ffdfa8" />

      {/* 3. Open-Plan Bullpen — Crisp clean architectural office light */}
      <pointLight position={[-8.8, 2.95, 5.5]} intensity={14} distance={12} decay={1.8} color="#eef5ff" />
      <pointLight position={[-8.8, 2.95, 1.2]} intensity={14} distance={12} decay={1.8} color="#eef5ff" />

      {/* 4. Glass-Walled Conference Room — Warm linear chandelier over walnut table */}
      <pointLight position={[-8.4, 2.45, -5.75]} intensity={16} distance={11} decay={1.8} color="#ffdca6" />

      {/* 5. Archive & North Gallery */}
      <pointLight position={[0.0, 2.9, -5.8]} intensity={10} distance={9} decay={1.8} color="#dce8ff" />

      {/* 6. CEO Corner Suite — Rich warm executive glow */}
      <pointLight position={[9.2, 2.85, -6.2]} intensity={15} distance={11} decay={1.8} color="#ffd394" />
      <pointLight position={[5.6, 2.85, -5.8]} intensity={10} distance={9} decay={1.8} color="#ffe0b2" />

      {/* 7. Break Room & Café — Warm welcoming pantry light */}
      <pointLight position={[9.2, 2.85, 0.2]} intensity={14} distance={11} decay={1.8} color="#ffdfa8" />

      {/* 8. Server Room & Security Vault — Dramatic cyber-thriller cyan glow! */}
      <pointLight position={[8.8, 2.85, 5.8]} intensity={14} distance={10} decay={1.8} color="#38bdf8" />
      <pointLight position={[6.5, 1.65, 7.6]} intensity={5} distance={6} decay={2.0} color="#ffd494" />

      {/* Visual Photorealistic 7-Room Office Map (zero physics overhead!) */}
      <primitive object={processedMap} />

      {/* Dedicated Snag-Free Physics Collision Hull via Rapier Trimesh! */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.4} restitution={0}>
        <primitive object={invisibleCollider} />
      </RigidBody>

      {/* AAA Post-Processing Pipeline: N8AO + Selective Bloom + Subtle Vignette + ACESFilmic ToneMapping */}
      <EffectComposer multisampling={graphicsQuality === 'ultra' ? 4 : 0}>
        {graphicsQuality === 'ultra' ? (
          <N8AO
            halfRes
            aoRadius={0.65}
            intensity={1.75}
            distanceFalloff={0.8}
            color="#070a12"
          />
        ) : (
          <></>
        )}
        <Bloom
          mipmapBlur
          luminanceThreshold={1.08}
          luminanceSmoothing={0.25}
          intensity={0.55}
        />
        <Vignette eskil={false} offset={0.22} darkness={0.48} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  );
}
