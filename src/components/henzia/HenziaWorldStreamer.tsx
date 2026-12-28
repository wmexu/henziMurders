import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CHUNK_SIZE, getChunkPlacements, ModelKey, Placement } from '../../game/henziaWorld';
import { henziaRefs } from '../../game/henziaRefs';
import { useGameStore } from '../../game/store';

const MODEL_PATHS: Record<ModelKey, string> = {
  tower_apex: '/models/henzia/tower_apex.glb',
  tower_ocean_condo: '/models/henzia/tower_ocean_condo.glb',
  tower_artdeco: '/models/henzia/tower_artdeco.glb',
  tower_corporate: '/models/henzia/tower_corporate.glb',
  hotel_vice_pink: '/models/henzia/hotel_vice_pink.glb',
  hotel_vice_teal: '/models/henzia/hotel_vice_teal.glb',
  commercial_block: '/models/henzia/commercial_block.glb',
  parking_garage: '/models/henzia/parking_garage.glb',
  villa_luxury: '/models/henzia/villa_luxury.glb',
  gas_station: '/models/henzia/gas_station.glb',
  palm_tall: '/models/henzia/palm_tall.glb',
  palm_curved: '/models/henzia/palm_curved.glb',
  tree_coastal: '/models/henzia/tree_coastal.glb',
  tree_poinciana: '/models/henzia/tree_poinciana.glb',
  planter_hedge: '/models/henzia/planter_hedge.glb',
  utility_pole_cables: '/models/henzia/utility_pole_cables.glb',
  billboard_diving: '/models/henzia/billboard_diving.glb',
  billboard_realty: '/models/henzia/billboard_realty.glb',
  barrier_construction: '/models/henzia/barrier_construction.glb',
  bridge_pylon: '/models/henzia/bridge_pylon.glb',
  highway_gantry: '/models/henzia/highway_gantry.glb',
  traffic_signal: '/models/henzia/traffic_signal.glb',
  prop_street_lamp: '/models/henzia/prop_street_lamp.glb',
  prop_barrier: '/models/henzia/prop_barrier.glb',
  prop_chainlink_fence: '/models/henzia/prop_chainlink_fence.glb',
  prop_trash_can: '/models/henzia/prop_trash_can.glb',
  prop_coastal_rocks: '/models/henzia/prop_coastal_rocks.glb',
  prop_cafe_set: '/models/henzia/prop_cafe_set.glb',
  prop_utility_box: '/models/henzia/prop_utility_box.glb',
};

const ALL_MODEL_KEYS = Object.keys(MODEL_PATHS) as ModelKey[];

// Preload all 31 Draco-compressed V2 Blender & Poly Haven models with local /draco/ decoder!
ALL_MODEL_KEYS.forEach((k) => useGLTF.preload(MODEL_PATHS[k], '/draco/'));

interface ExtractedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
  castShadow: boolean;
  receiveShadow: boolean;
}

/**
 * Renders every placement of a single GLB asset using GPU InstancedMesh!
 * Enforces crisp alpha-cutout shadows on botanical leaf cards & photoreal PBR balance!
 */
function InstancedGLBGroup({
  modelKey,
  placements,
  castShadow = true,
}: {
  modelKey: ModelKey;
  placements: Placement[];
  castShadow?: boolean;
}) {
  const gltf = useGLTF(MODEL_PATHS[modelKey], '/draco/');
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  const parts = useMemo<ExtractedPart[]>(() => {
    const out: ExtractedPart[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (!m.geometry) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const sm = mat as THREE.MeshStandardMaterial;
            const mName = sm.name || '';

            // 1. Alpha-cutout botanical leaf clusters (Live Oaks, Red Poinciana, Miami Hedges!)
            if (mName.includes('Foliage') || mName.includes('Leaf')) {
              sm.alphaTest = 0.40;
              sm.transparent = false;
              sm.depthWrite = true;
              sm.side = THREE.DoubleSide;
              sm.envMapIntensity = 0.45;
              sm.roughness = Math.max(0.55, sm.roughness);
              sm.needsUpdate = true;
            } else if (mName.includes('PalmFrond')) {
              sm.side = THREE.DoubleSide;
              sm.envMapIntensity = 0.50;
              sm.needsUpdate = true;
            } else if (sm.metalness > 0.35 || sm.roughness < 0.25) {
              // Reflective hurricane glass, car clearcoat & brushed aluminum
              sm.envMapIntensity = 1.35;
            } else {
              // Weathered matte concrete, stucco, brick & timber — never washed out by HDRI!
              sm.envMapIntensity = 0.58;
            }

            // Only crisp signal lamps / headlights should bypass tone mapping for night bloom
            if (mName.startsWith('Sig') && sm.emissive && (sm.emissive.r + sm.emissive.g + sm.emissive.b) > 0.25) {
              sm.toneMapped = false;
            }
          }
        });
        out.push({
          geometry: m.geometry,
          material: m.material,
          localMatrix: m.matrixWorld.clone(),
          castShadow,
          receiveShadow: true,
        });
      }
    });
    return out;
  }, [gltf, castShadow]);

  useEffect(() => {
    if (placements.length === 0 || parts.length === 0) return;
    const dummy = new THREE.Object3D();
    const finalMat = new THREE.Matrix4();

    parts.forEach((part, pIdx) => {
      const im = meshRefs.current[pIdx];
      if (!im) return;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        finalMat.multiplyMatrices(dummy.matrix, part.localMatrix);
        im.setMatrixAt(i, finalMat);
      }
      im.count = placements.length;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    });
  }, [placements, parts]);

  if (placements.length === 0 || parts.length === 0) return null;

  return (
    <>
      {parts.map((part, idx) => (
        <instancedMesh
          key={`${modelKey}_${idx}_${placements.length}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material as THREE.Material, placements.length]}
          castShadow={part.castShadow}
          receiveShadow={part.receiveShadow}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

export function HenziaWorldStreamer() {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setSceneReady = useGameStore((s) => s.setSceneReady);
  const [chunkCoord, setChunkCoord] = useState<[number, number]>([0, 0]);
  const lastChunkRef = useRef<[number, number]>([0, 0]);

  useEffect(() => {
    setSceneReady(true);
  }, [setSceneReady]);

  useFrame(() => {
    const cx = Math.floor(henziaRefs.focusPos.x / CHUNK_SIZE);
    const cz = Math.floor(henziaRefs.focusPos.z / CHUNK_SIZE);
    if (cx !== lastChunkRef.current[0] || cz !== lastChunkRef.current[1]) {
      lastChunkRef.current = [cx, cz];
      setChunkCoord([cx, cz]);
    }
  });

  const grouped = useMemo(() => {
    const map = new Map<ModelKey, Placement[]>();
    ALL_MODEL_KEYS.forEach((k) => map.set(k, []));

    const radius = graphicsQuality === 'balanced' ? 1 : 2;
    const seenChunks = new Set<string>();

    const addChunk = (cx: number, cz: number, skylineOnly = false) => {
      const key = `${cx},${cz}`;
      if (seenChunks.has(key)) return;
      seenChunks.add(key);
      const list = getChunkPlacements(cx, cz);
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (
          skylineOnly &&
          item.model !== 'tower_apex' &&
          item.model !== 'tower_ocean_condo' &&
          item.model !== 'tower_artdeco' &&
          item.model !== 'tower_corporate' &&
          item.model !== 'bridge_pylon'
        ) {
          continue;
        }
        map.get(item.model)?.push(item);
      }
    };

    const [ccx, ccz] = chunkCoord;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        addChunk(ccx + dx, ccz + dz, false);
      }
    }

    // Always render Downtown Skyline & Bay Bridge Pylons at long range!
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        addChunk(dx, dz, true);
      }
    }

    return map;
  }, [chunkCoord, graphicsQuality]);

  return (
    <group>
      {ALL_MODEL_KEYS.map((modelKey) => {
        const list = grouped.get(modelKey) || [];
        const heavyShadow =
          modelKey !== 'prop_utility_box' &&
          modelKey !== 'prop_cafe_set' &&
          modelKey !== 'prop_trash_can';
        return (
          <InstancedGLBGroup
            key={modelKey}
            modelKey={modelKey}
            placements={list}
            castShadow={heavyShadow}
          />
        );
      })}
    </group>
  );
}
