import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { henziaRefs } from '../../game/henziaRefs';
import { getWorldMapBuildings, sampleWorldGround } from '../../game/henziaWorld';

/**
 * Dense GTA VI 3D Wind-Swaying Grass System (ZERO big gaps!):
 * - Single GPU-instanced multi-blade curved grass tuft geometry (12 curved 3D blades per tuft = ~115,000 live 3D blades!)
 * - Streams continuously in a tight 68m radius ring around the player (dense 0.52m average blade spacing — ZERO bald gaps!)
 * - Strictly grows ONLY on natural grass/hills/parks/Starfish Island lawns & boulevard green strips
 *   (NEVER on roads, sidewalks, sand beach, helipads, water, or inside building footprints!)
 * - Custom vertex shader wind waves + ambient root occlusion + crisp sunlit tips!
 */

const TUFT_BUDGET = 9600;
const GRID_STEP = 0.92;   // Tight ~0.92m tuft grid where each 1.05m wide multi-blade tuft overlaps seamlessly (ZERO gaps!)
const STREAM_RADIUS = 58; // Dense carpet around player/car, smooth height fade at outer edge!

function createDenseGrassTuftGeometry(): THREE.BufferGeometry {
  // 14 organically splayed curved 3D blades per tuft (wider base -> tapered curved tip) -> dense seamless GTA VI grass!
  const bladeCount = 14;
  const segsPerBlade = 3;
  const vertsPerBlade = (segsPerBlade + 1) * 2;
  const trisPerBlade = segsPerBlade * 2;

  const positions = new Float32Array(bladeCount * vertsPerBlade * 3);
  const normals = new Float32Array(bladeCount * vertsPerBlade * 3);
  const colors = new Float32Array(bladeCount * vertsPerBlade * 3);
  const uvs = new Float32Array(bladeCount * vertsPerBlade * 2);
  const indices = new Uint16Array(bladeCount * trisPerBlade * 3);

  const hash = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  let vOff = 0;
  let iOff = 0;

  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + (hash(b * 3.1) - 0.5) * 0.45;
    const rad = Math.sqrt(hash(b * 7.7)) * 0.48;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;

    const faceAng = hash(b * 11.3) * Math.PI * 2;
    const rightX = Math.cos(faceAng);
    const rightZ = Math.sin(faceAng);
    const leanX = -rightZ;
    const leanZ = rightX;

    const bladeH = 0.24 + hash(b * 17.9) * 0.24;
    const baseW = 0.036 + hash(b * 23.3) * 0.022;
    const bend = 0.07 + hash(b * 29.1) * 0.14;
    const tint = 0.84 + hash(b * 41.7) * 0.30;

    const baseVertex = vOff;

    for (let s = 0; s <= segsPerBlade; s++) {
      const t = s / segsPerBlade;
      const w = baseW * (1 - t * 0.88);
      const y = bladeH * t;
      const curve = t * t * bend;
      const cx = bx + leanX * curve;
      const cz = bz + leanZ * curve;

      // Rich lush coastal turf gradient: deep shadowed olive root -> vibrant sunlit blade tip!
      const r = (0.14 + t * 0.24) * tint;
      const g = (0.26 + t * 0.34) * tint;
      const bl = (0.08 + t * 0.10) * tint;

      // Left & right vertex of blade cross-section
      for (let side = -1; side <= 1; side += 2) {
        const px = cx + rightX * w * side;
        const pz = cz + rightZ * w * side;
        positions[vOff * 3 + 0] = px;
        positions[vOff * 3 + 1] = y;
        positions[vOff * 3 + 2] = pz;

        normals[vOff * 3 + 0] = leanX * 0.35;
        normals[vOff * 3 + 1] = 0.92;
        normals[vOff * 3 + 2] = leanZ * 0.35;

        colors[vOff * 3 + 0] = r;
        colors[vOff * 3 + 1] = g;
        colors[vOff * 3 + 2] = bl;

        uvs[vOff * 2 + 0] = side < 0 ? 0 : 1;
        uvs[vOff * 2 + 1] = t;
        vOff++;
      }
    }

    for (let s = 0; s < segsPerBlade; s++) {
      const a = baseVertex + s * 2;
      const bV = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices[iOff++] = a;
      indices[iOff++] = bV;
      indices[iOff++] = c;
      indices[iOff++] = bV;
      indices[iOff++] = d;
      indices[iOff++] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Deterministic grass suitability test matching HenziaTerrainAndRoads exactly */
function isGrassSpot(wx: number, wz: number): { ok: boolean; y: number } {
  const g = sampleWorldGround(wx, wz);
  // 1. Primary green hills & parks (`surface === 'hills'`)
  if (g.surface === 'hills') {
    return { ok: true, y: g.y };
  }
  // 2. Starfish Island lush interior villa lawns (above golden beach sand elevation 2.35m, excluding roads!)
  if (wx > 580 && wx < 1010 && Math.abs(wz) < 310 && g.surface === 'sidewalk' && g.y >= 2.38) {
    return { ok: true, y: g.y };
  }
  // 3. Ocean Drive beachfront green verge / pocket park strip right beside boardwalk (138.6..142.2)
  if (wx >= 138.6 && wx <= 142.2 && Math.abs(wz) <= 2300 && g.surface === 'sidewalk') {
    return { ok: true, y: g.y };
  }
  return { ok: false, y: g.y };
}

export function HenziaGrass() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastCenterRef = useRef({ x: 1e9, z: 1e9 });
  const timeUniformRef = useRef({ value: 0 });
  const focusUniformRef = useRef({ value: new THREE.Vector3() });

  const buildings = useMemo(() => getWorldMapBuildings(), []);
  const geometry = useMemo(() => createDenseGrassTuftGeometry(), []);

  const material = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniformRef.current;
      shader.uniforms.uFocus = focusUniformRef.current;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform vec3 uFocus;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float distToPlayer = length(instWorld.xz - uFocus.xz);
           float edgeFade = 1.0 - smoothstep(${(STREAM_RADIUS - 14).toFixed(1)}, ${STREAM_RADIUS.toFixed(1)}, distToPlayer);
           transformed.y *= edgeFade;
           float tipMask = uv.y * uv.y;
           float gust = sin(uTime * 2.1 + instWorld.x * 0.22 + instWorld.z * 0.17) * 0.085
                      + sin(uTime * 3.7 + instWorld.x * 0.55 - instWorld.z * 0.42) * 0.032;
           transformed.x += gust * tipMask;
           transformed.z += gust * 0.65 * tipMask;`
        );
    };
    return mat;
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    timeUniformRef.current.value += dt;

    const fx = henziaRefs.focusPos.x;
    const fz = henziaRefs.focusPos.z;
    focusUniformRef.current.value.set(fx, henziaRefs.focusPos.y, fz);

    const mesh = meshRef.current;
    if (!mesh) return;

    // Re-stream dense grass patch cleanly whenever player moves > 7m!
    const moved = Math.hypot(fx - lastCenterRef.current.x, fz - lastCenterRef.current.z);
    if (moved < 7.0) return;

    const snapX = Math.round(fx / GRID_STEP) * GRID_STEP;
    const snapZ = Math.round(fz / GRID_STEP) * GRID_STEP;
    lastCenterRef.current.x = fx;
    lastCenterRef.current.z = fz;

    // Pre-filter nearby buildings within STREAM_RADIUS + 20m for ultra-fast O(1) footprint exclusion
    const nearBld: Array<{ x: number; z: number; hw: number; hd: number }> = [];
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (Math.abs(b.x - snapX) < STREAM_RADIUS + 25 && Math.abs(b.z - snapZ) < STREAM_RADIUS + 25) {
        nearBld.push({ x: b.x, z: b.z, hw: b.w * 0.5 + 1.4, hd: b.d * 0.5 + 1.4 });
      }
    }

    const rSq = STREAM_RADIUS * STREAM_RADIUS;
    const halfSteps = Math.floor(STREAM_RADIUS / GRID_STEP);
    let count = 0;

    for (let gx = -halfSteps; gx <= halfSteps && count < TUFT_BUDGET; gx++) {
      for (let gz = -halfSteps; gz <= halfSteps && count < TUFT_BUDGET; gz++) {
        const baseWx = snapX + gx * GRID_STEP;
        const baseWz = snapZ + gz * GRID_STEP;
        const dx = baseWx - snapX;
        const dz = baseWz - snapZ;
        if (dx * dx + dz * dz > rSq) continue;

        // Deterministic micro-jitter per world grid cell so blades NEVER flicker or pop when streaming!
        const cellX = Math.round(baseWx / GRID_STEP);
        const cellZ = Math.round(baseWz / GRID_STEP);
        const h1 = Math.sin(cellX * 12.9898 + cellZ * 78.233) * 43758.5453;
        const r1 = h1 - Math.floor(h1);
        const h2 = Math.sin(cellX * 39.3467 + cellZ * 11.135) * 43758.5453;
        const r2 = h2 - Math.floor(h2);

        const wx = baseWx + (r1 - 0.5) * GRID_STEP * 0.78;
        const wz = baseWz + (r2 - 0.5) * GRID_STEP * 0.78;

        const spot = isGrassSpot(wx, wz);
        if (!spot.ok) continue;

        // Exclude building interiors
        let insideBuilding = false;
        for (let bi = 0; bi < nearBld.length; bi++) {
          const b = nearBld[bi];
          if (Math.abs(wx - b.x) < b.hw && Math.abs(wz - b.z) < b.hd) {
            insideBuilding = true;
            break;
          }
        }
        if (insideBuilding) continue;

        const scaleXZ = 0.85 + r1 * 0.55;
        const scaleY = 0.75 + r2 * 0.65;
        dummy.position.set(wx, spot.y - 0.02, wz);
        dummy.rotation.set(0, r1 * Math.PI * 2, 0);
        dummy.scale.set(scaleXZ, scaleY, scaleXZ);
        dummy.updateMatrix();
        mesh.setMatrixAt(count++, dummy.matrix);
      }
    }

    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, TUFT_BUDGET]}
      frustumCulled={false}
      receiveShadow
    />
  );
}
