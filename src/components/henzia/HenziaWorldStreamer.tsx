import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useLoader } from '@react-three/fiber';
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

/**
 * GPU-Instanced Miami Urban Concrete Tree-Well Planter Pots with Dark Organic Soil (2 draw calls total!)
 * Automatically wraps EVERY sidewalk/avenue palm & urban shade tree in a grounded concrete city planter with soil,
 * while wild beach palms remain growing naturally out of golden beach sand!
 */
function UrbanPalmPlanterPots({ placements }: { placements: Placement[] }) {
  const [curbCol, curbNor] = useLoader(THREE.TextureLoader, [
    '/textures/henzia/concrete_curb_color.jpg',
    '/textures/henzia/concrete_curb_normal.jpg',
  ]);
  const rimRef = useRef<THREE.InstancedMesh>(null);
  const soilRef = useRef<THREE.InstancedMesh>(null);

  const { rimGeo, soilGeo, rimMat, soilMat } = useMemo(() => {
    // Stepped bevel-look square weathered concrete tree-well surround (2.26m x 2.26m, buried -0.26m down so it NEVER floats!)
    const rGeo = new THREE.BoxGeometry(2.26, 0.56, 2.26);
    rGeo.translate(0, 0.02, 0);
    // Recessed rich dark organic soil/mulch bed inside the concrete surround!
    const sGeo = new THREE.BoxGeometry(1.78, 0.14, 1.78);
    sGeo.translate(0, 0.27, 0);

    const cTex = curbCol.clone();
    cTex.wrapS = cTex.wrapT = THREE.RepeatWrapping;
    cTex.colorSpace = THREE.SRGBColorSpace;
    cTex.needsUpdate = true;

    const nTex = curbNor.clone();
    nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping;
    nTex.needsUpdate = true;

    // Procedural rich dark moist garden soil / bark mulch canvas texture!
    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 256;
    const sctx = sc.getContext('2d')!;
    sctx.fillStyle = '#31241a';
    sctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const px = (Math.imul(i, 73856093) >>> 0) % 256;
      const py = (Math.imul(i, 19349663) >>> 0) % 256;
      const v = (i % 3 === 0 ? 64 : i % 3 === 1 ? 36 : 22);
      sctx.fillStyle = `rgb(${v},${Math.round(v * 0.72)},${Math.round(v * 0.50)})`;
      sctx.fillRect(px, py, 3, 2);
    }
    const soilTex = new THREE.CanvasTexture(sc);
    soilTex.colorSpace = THREE.SRGBColorSpace;

    return {
      rimGeo: rGeo,
      soilGeo: sGeo,
      rimMat: new THREE.MeshStandardMaterial({
        map: cTex,
        normalMap: nTex,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: '#bfb9ae',
        roughness: 0.88,
        metalness: 0.01,
        envMapIntensity: 0.35,
      }),
      soilMat: new THREE.MeshStandardMaterial({
        map: soilTex,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.2,
      }),
    };
  }, [curbCol, curbNor]);

  useEffect(() => {
    if (placements.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      // Align square city planters neatly with street grid!
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      rimRef.current?.setMatrixAt(i, dummy.matrix);
      soilRef.current?.setMatrixAt(i, dummy.matrix);
    }
    if (rimRef.current) {
      rimRef.current.count = placements.length;
      rimRef.current.instanceMatrix.needsUpdate = true;
    }
    if (soilRef.current) {
      soilRef.current.count = placements.length;
      soilRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [placements]);

  if (placements.length === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`urban_pot_rim_${placements.length}`}
        ref={rimRef}
        args={[rimGeo, rimMat, placements.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        key={`urban_pot_soil_${placements.length}`}
        ref={soilRef}
        args={[soilGeo, soilMat, placements.length]}
        receiveShadow
        frustumCulled={false}
      />
    </group>
  );
}

/** Buried weathered-concrete foundation plinth under EVERY gas station so ZERO gas stations ever float! */
function GasStationFoundations({ placements }: { placements: Placement[] }) {
  const [curbCol] = useLoader(THREE.TextureLoader, ['/textures/henzia/concrete_curb_color.jpg']);
  const ref = useRef<THREE.InstancedMesh>(null);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BoxGeometry(30.4, 1.85, 24.4);
    g.translate(0, -0.84, 0);
    const t = curbCol.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 2);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return {
      geo: g,
      mat: new THREE.MeshStandardMaterial({
        map: t,
        color: '#a39e95',
        roughness: 0.90,
        metalness: 0.02,
        envMapIntensity: 0.3,
      }),
    };
  }, [curbCol]);

  useEffect(() => {
    if (placements.length === 0 || !ref.current) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    }
    ref.current.count = placements.length;
    ref.current.instanceMatrix.needsUpdate = true;
  }, [placements]);

  if (placements.length === 0) return null;
  return (
    <instancedMesh
      key={`gas_found_${placements.length}`}
      ref={ref}
      args={[geo, mat, placements.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
    />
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

  const { grouped, urbanPots } = useMemo(() => {
    const map = new Map<ModelKey, Placement[]>();
    ALL_MODEL_KEYS.forEach((k) => map.set(k, []));
    const pots: Placement[] = [];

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
        if (!skylineOnly && item.urbanPot) {
          pots.push(item);
        }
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

    return { grouped: map, urbanPots: pots };
  }, [chunkCoord, graphicsQuality]);

  const gasStations = grouped.get('gas_station') || [];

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
      <UrbanPalmPlanterPots placements={urbanPots} />
      <GasStationFoundations placements={gasStations} />
    </group>
  );
}
