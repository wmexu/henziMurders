import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, useGLTF } from '@react-three/drei';
import { RigidBody } from '@react-three/rapier';
import { EffectComposer, N8AO, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useGameStore } from '../game/store';
import { FIRE_ALARM_POS } from '../game/mapData';
import { broadcastFireAlarm } from '../game/supabaseMultiplayer';
import { worldRefs } from '../game/worldRefs';

// NOTE: Intentionally NO top-level useGLTF.preload() so 3D assets only download AFTER joining a server!

interface ZoneLightDef {
  pos: [number, number, number];
  intensity: number;
  distance: number;
  decay: number;
  color: string;
}

const ZONE_LIGHTS: ZoneLightDef[] = [
  // Reception Lobby
  { pos: [1.8, 2.85, 7.2], intensity: 14, distance: 10, decay: 1.8, color: '#ffcf8c' },
  { pos: [-2.2, 2.85, 6.0], intensity: 12, distance: 10, decay: 1.8, color: '#ffe4bd' },
  // Atrium Gallery
  { pos: [0.0, 2.75, -0.2], intensity: 11, distance: 11, decay: 1.8, color: '#ffdfa8' },
  // Open-Plan Bullpen
  { pos: [-8.8, 2.95, 5.5], intensity: 14, distance: 12, decay: 1.8, color: '#eef5ff' },
  { pos: [-8.8, 2.95, 1.2], intensity: 14, distance: 12, decay: 1.8, color: '#eef5ff' },
  // Conference Room
  { pos: [-8.4, 2.45, -5.75], intensity: 16, distance: 11, decay: 1.8, color: '#ffdca6' },
  // Archive & North Gallery
  { pos: [0.0, 2.9, -5.8], intensity: 10, distance: 9, decay: 1.8, color: '#dce8ff' },
  // CEO Corner Suite
  { pos: [9.2, 2.85, -6.2], intensity: 15, distance: 11, decay: 1.8, color: '#ffd394' },
  { pos: [5.6, 2.85, -5.8], intensity: 10, distance: 9, decay: 1.8, color: '#ffe0b2' },
  // Break Room
  { pos: [9.2, 2.85, 0.2], intensity: 14, distance: 11, decay: 1.8, color: '#ffdfa8' },
  // Server Room
  { pos: [8.8, 2.85, 5.8], intensity: 14, distance: 10, decay: 1.8, color: '#38bdf8' },
  { pos: [6.5, 1.65, 7.6], intensity: 5, distance: 6, decay: 2.0, color: '#ffd494' },
];

const DISCO_PALETTE = [
  new THREE.Color('#ff1e8e'),
  new THREE.Color('#00e5ff'),
  new THREE.Color('#ffb703'),
  new THREE.Color('#9b5de5'),
  new THREE.Color('#00f5a0'),
];

export function OfficeWorld() {
  const { gl, scene, camera } = useThree();
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const phase = useGameStore((s) => s.phase);
  const setSceneReady = useGameStore((s) => s.setSceneReady);

  const { scene: mapScene } = useGLTF('/models/office_map.glb', '/draco/');
  const { scene: colScene } = useGLTF('/models/office_collider.glb', '/draco/');

  const [postReady, setPostReady] = useState(false);

  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const fogRef = useRef<THREE.FogExp2>(null);
  const zoneLightRefs = useRef<(THREE.PointLight | null)[]>([]);
  const discoRefs = useRef<(THREE.PointLight | null)[]>([]);
  const fireHeatBlend = useRef(0);
  const normalFogColor = useMemo(() => new THREE.Color('#060b16'), []);
  const fireFogColor = useMemo(() => new THREE.Color('#3d1504'), []);
  const fireZoneColor = useMemo(() => new THREE.Color('#ff7020'), []);
  const fireHemiSky = useMemo(() => new THREE.Color('#ff8e3c'), []);
  const normalHemiSky = useMemo(() => new THREE.Color('#b8d0f5'), []);
  const zoneBaseColors = useMemo(() => ZONE_LIGHTS.map((z) => new THREE.Color(z.color)), []);

  const processedMap = useMemo(() => {
    const clone = mapScene.clone(true);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const name = mesh.name || '';

        // Mount Fire Alarm cleanly centered & flush on solid walnut pillar Col_Atrium_W SOUTH face (z=-2.226, facing +Z, ZERO glass!)
        if (name.includes('FireAlarm')) {
          mesh.position.set(FIRE_ALARM_POS[0], FIRE_ALARM_POS[1], FIRE_ALARM_POS[2]);
          mesh.rotation.set(0, 0, 0);
        }

        const isGlass = name.includes('Glass') || name.includes('Frost') || name.includes('WaterCooler_Jug');
        const isSkyline = name.includes('Skyscraper') || name.includes('SkyBeacon');
        const isCeiling = name.includes('Ceiling') || name.includes('Troffer') || name.includes('CeilGrid');

        mesh.castShadow = !isGlass && !isSkyline && !isCeiling;
        mesh.receiveShadow = !isSkyline;

        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.isMeshStandardMaterial) {
          mat.envMapIntensity = isGlass ? 1.55 : 0.92;
          if (mat.emissive && (mat.emissive.r > 0.01 || mat.emissive.g > 0.01 || mat.emissive.b > 0.01)) {
            mat.toneMapped = false;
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

  const invisibleCollider = useMemo(() => {
    const clone = colScene.clone(true);
    const hiddenMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    const occluders: THREE.Object3D[] = [];
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).material = hiddenMat;
        child.castShadow = false;
        child.receiveShadow = false;
        occluders.push(child);
      }
    });
    // Also populate fast LOS wall/object occluders for player nameplates!
    worldRefs.occlusionMeshes = occluders;
    return clone;
  }, [colScene]);

  // Staged non-blocking async shader compile + GPU texture pre-upload for ALL meshes (including hidden weapons/fires/smoke!)
  useEffect(() => {
    let cancelled = false;

    const warmup = async () => {
      // Yield 1 animation frame so geometry, viewmodels & pooled lights mount first
      await new Promise((r) => requestAnimationFrame(r));
      if (cancelled) return;

      // Temporarily unhide pooled meshes (weapons, extinguisher, fires, smoke) behind the opaque loading screen
      // so compileAsync compiles EVERY shader program AND initTexture uploads EVERY WebP texture upfront!
      const hiddenRestore: THREE.Object3D[] = [];
      scene.traverse((obj) => {
        if (!obj.visible && !(obj as THREE.Mesh).isMesh) {
          obj.visible = true;
          hiddenRestore.push(obj);
        } else if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (!mesh.visible) {
            mesh.visible = true;
            hiddenRestore.push(mesh);
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m) continue;
            const std = m as THREE.MeshStandardMaterial;
            if (std.map) gl.initTexture(std.map);
            if (std.normalMap) gl.initTexture(std.normalMap);
            if (std.roughnessMap) gl.initTexture(std.roughnessMap);
            if (std.metalnessMap) gl.initTexture(std.metalnessMap);
            if (std.emissiveMap) gl.initTexture(std.emissiveMap);
          }
        }
      });

      try {
        const anyGl = gl as unknown as {
          compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<void>;
        };
        if (typeof anyGl.compileAsync === 'function') {
          await anyGl.compileAsync(scene, camera);
        } else {
          gl.compile(scene, camera);
        }
      } catch {
        // Fallback smoothly if browser lacks KHR_parallel_shader_compile
      } finally {
        for (const obj of hiddenRestore) {
          obj.visible = false;
        }
      }

      if (cancelled) return;
      setPostReady(true);

      // Give postprocessing 2 frames to compile N8AO + Bloom cleanly behind the loading screen
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!cancelled) {
        setSceneReady(true);
      }
    };

    void warmup();

    return () => {
      cancelled = true;
      setSceneReady(false);
    };
  }, [gl, scene, camera, setSceneReady]);

  // Real-time Disco Party Lights, Pitch-Black Blackout, and Intense Orange Office Fire Heat Lighting!
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = useGameStore.getState();
    const stPhase = st.phase;
    const t = state.clock.elapsedTime;

    if (stPhase === 'blackout') {
      fireHeatBlend.current = 0;
      if (hemiRef.current) hemiRef.current.intensity = 0.01;
      if (dirRef.current) dirRef.current.intensity = 0.0;
      for (let i = 0; i < ZONE_LIGHTS.length; i++) {
        const l = zoneLightRefs.current[i];
        if (l) l.intensity = 0.0;
      }
      for (let i = 0; i < 3; i++) {
        const dl = discoRefs.current[i];
        if (dl) dl.intensity = 0.0;
      }
      return;
    }

    if (stPhase === 'disco_lobby' && !st.fireAlarmActive) {
      fireHeatBlend.current = 0;
      if (hemiRef.current) {
        hemiRef.current.color.copy(normalHemiSky);
        hemiRef.current.intensity = 0.16;
      }
      if (dirRef.current) dirRef.current.intensity = 0.22;
      if (fogRef.current) {
        fogRef.current.color.copy(normalFogColor);
        fogRef.current.density = 0.0085;
      }
      for (let i = 0; i < ZONE_LIGHTS.length; i++) {
        const l = zoneLightRefs.current[i];
        if (l) {
          l.color.copy(zoneBaseColors[i]);
          l.intensity = ZONE_LIGHTS[i].intensity * 0.28;
        }
      }
      const beat = 0.65 + 0.35 * Math.pow(Math.abs(Math.sin(t * 6.5)), 2);
      const positions: [number, number, number][] = [
        [Math.cos(t * 2.1) * 4.5, 2.7, 3.8 + Math.sin(t * 2.1) * 2.5],
        [-7.5 + Math.sin(t * 1.9) * 3.0, 2.7, 1.5 + Math.cos(t * 1.9) * 3.5],
        [7.0 + Math.cos(t * 2.4) * 3.0, 2.7, -1.5 + Math.sin(t * 2.4) * 3.5],
      ];
      for (let i = 0; i < 3; i++) {
        const dl = discoRefs.current[i];
        if (!dl) continue;
        const colorIdx = Math.floor(t * 2.4 + i * 2) % DISCO_PALETTE.length;
        dl.color.copy(DISCO_PALETTE[colorIdx]);
        dl.position.set(positions[i][0], positions[i][1], positions[i][2]);
        dl.intensity = 34 * beat;
      }
      return;
    }

    // Smoothly blend intense hot orange fire atmosphere across Floor 24 when fires are burning!
    const activeFires = st.fireAlarmActive ? st.fires.filter((f) => f.ignited && !f.extinguished) : [];
    const targetHeat = st.fireAlarmActive ? Math.min(1, 0.28 + (activeFires.length / 10) * 0.72) : 0;
    fireHeatBlend.current += (targetHeat - fireHeatBlend.current) * Math.min(1, dt * 2.2);
    const hb = fireHeatBlend.current;
    const flicker = 1.0 + hb * (0.14 * Math.sin(t * 11.5) + 0.08 * Math.cos(t * 19.3));

    if (hemiRef.current) {
      hemiRef.current.color.copy(normalHemiSky).lerp(fireHemiSky, hb);
      hemiRef.current.intensity = (0.38 + hb * 0.42) * flicker;
    }
    if (dirRef.current) {
      dirRef.current.intensity = 0.95 * (1 - hb * 0.45);
    }
    if (fogRef.current) {
      fogRef.current.color.copy(normalFogColor).lerp(fireFogColor, hb);
      fogRef.current.density = 0.0085 + hb * 0.017;
    }

    for (let i = 0; i < ZONE_LIGHTS.length; i++) {
      const l = zoneLightRefs.current[i];
      if (l) {
        l.color.copy(zoneBaseColors[i]).lerp(fireZoneColor, hb * 0.92);
        const zoneFlicker = 1.0 + hb * 0.18 * Math.sin(t * (9.5 + i * 0.7) + i);
        l.intensity = ZONE_LIGHTS[i].intensity * (1 + hb * 0.45) * zoneFlicker;
      }
    }

    // Repurpose our 3 permanently-mounted pooled pointLights as blazing dynamic orange firelights!
    for (let i = 0; i < 3; i++) {
      const dl = discoRefs.current[i];
      if (!dl) continue;
      if (hb > 0.02 && activeFires.length > 0) {
        const f = activeFires[i % activeFires.length];
        dl.color.set('#ff6a14');
        dl.position.set(f.position[0], 1.35 + Math.sin(t * 8 + i) * 0.12, f.position[2]);
        dl.intensity = (24 + 14 * Math.sin(t * 13 + i * 2)) * hb * (f.health / f.maxHealth);
      } else {
        dl.intensity = 0.0;
      }
    }
  });

  const envIntensity = phase === 'blackout' ? 0.015 : phase === 'disco_lobby' ? 0.25 : 0.68;

  return (
    <>
      <color attach="background" args={['#050811']} />
      <fogExp2 ref={fogRef} attach="fog" args={['#060b16', 0.0085]} />

      <Environment files="/hdri/unfinished_office_night_1k.hdr" environmentIntensity={envIntensity} />

      <hemisphereLight ref={hemiRef} args={['#b8d0f5', '#2a221b', 0.38]} />

      <directionalLight
        ref={dirRef}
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

      {/* Zone Architectural Lights */}
      {ZONE_LIGHTS.map((z, idx) => (
        <pointLight
          key={idx}
          ref={(el) => {
            zoneLightRefs.current[idx] = el;
          }}
          position={z.pos}
          intensity={z.intensity}
          distance={z.distance}
          decay={z.decay}
          color={z.color}
        />
      ))}

      {/* Permanently Mounted Pooled Disco Lights (intensity=0 during gameplay -> ZERO shader stutter!) */}
      {[0, 1, 2].map((idx) => (
        <pointLight
          key={`disco_${idx}`}
          ref={(el) => {
            discoRefs.current[idx] = el;
          }}
          position={[0, 2.7, 0]}
          intensity={0}
          distance={16}
          decay={1.6}
          color="#ff1e8e"
        />
      ))}

      <primitive object={processedMap} />

      {/* Direct click / tap target on the Fire Alarm switch (NO UI hints — just click/tap it directly!) */}
      <mesh
        position={[FIRE_ALARM_POS[0], FIRE_ALARM_POS[1], FIRE_ALARM_POS[2] + 0.03]}
        onPointerDown={(e) => {
          const st = useGameStore.getState();
          if (st.fireAlarmActive || !st.playerAlive || st.escapeMenuOpen) return;
          const dist = Math.hypot(
            st.playerPos[0] - FIRE_ALARM_POS[0],
            st.playerPos[2] - FIRE_ALARM_POS[2]
          );
          if (dist < 4.5) {
            e.stopPropagation();
            st.triggerFireAlarm(false);
            broadcastFireAlarm();
          }
        }}
      >
        <boxGeometry args={[0.24, 0.30, 0.14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <RigidBody type="fixed" colliders="trimesh" friction={0.4} restitution={0}>
        <primitive object={invisibleCollider} />
      </RigidBody>

      {postReady && (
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
          <Bloom mipmapBlur luminanceThreshold={1.08} luminanceSmoothing={0.25} intensity={0.55} />
          <Vignette eskil={false} offset={0.22} darkness={0.48} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </>
  );
}
