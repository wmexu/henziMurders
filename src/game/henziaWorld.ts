import * as THREE from 'three';

/**
 * HENZIA — Deterministic 20 km x 20 km Open World Spatial Blueprint
 * Bounds: X in [-10000, +10000], Z in [-10000, +10000] (20 km x 20 km!)
 *
 * Biomes & Districts:
 *  - VICE BEACH & OCEAN DRIVE: x = 120, z = -2200..+2200 (palm boulevard, Art Deco hotels, golden beach)
 *  - DOWNTOWN HENZIA: x = -480..85, z = -950..+950 (dense skyscraper canyons, avenues, intersections)
 *  - HENZIA BAY BRIDGE: z = 0, x = 155..590 (sweeping cable-stayed coastal arch bridge over turquoise bay)
 *  - STARFISH ISLAND: x = 580..1020, z = -340..+340 (exclusive Miami island with luxury pool villas)
 *  - INTERSTATE 95 (20 km Ring Expressway): massive continuous 4-lane highway loop spanning +/-4600m!
 *  - VINEWOOD HILLS & REDWOOD COAST: sculpted rolling coastal mountains & canyon overlooks (x < -620)
 */

export const WORLD_HALF_SIZE = 10000; // 20 km total width/depth!
export const CHUNK_SIZE = 360;
export const BASE_CITY_Y = 1.6;
export const OCEAN_Y = 0.0;

export type SurfaceType = 'road' | 'highway' | 'bridge' | 'sidewalk' | 'sand' | 'hills' | 'water';

export type ModelKey =
  | 'tower_apex'
  | 'tower_ocean_condo'
  | 'tower_artdeco'
  | 'tower_corporate'
  | 'hotel_vice_pink'
  | 'hotel_vice_teal'
  | 'commercial_block'
  | 'parking_garage'
  | 'villa_luxury'
  | 'gas_station'
  | 'palm_tall'
  | 'palm_curved'
  | 'tree_coastal'
  | 'tree_poinciana'
  | 'planter_hedge'
  | 'utility_pole_cables'
  | 'billboard_diving'
  | 'billboard_realty'
  | 'barrier_construction'
  | 'bridge_pylon'
  | 'highway_gantry'
  | 'traffic_signal'
  | 'prop_street_lamp'
  | 'prop_barrier'
  | 'prop_chainlink_fence'
  | 'prop_trash_can'
  | 'prop_coastal_rocks'
  | 'prop_cafe_set'
  | 'prop_utility_box';

export interface Placement {
  id: string;
  model: ModelKey;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  colliderRadius?: number;
  colliderHalfW?: number;
  colliderHalfD?: number;
}

export interface HighwaySegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
  kind: 'avenue' | 'highway' | 'bridge';
}

export interface CheckpointDef {
  id: string;
  name: string;
  x: number;
  z: number;
  reward: number;
}

export interface MissionDef {
  id: string;
  title: string;
  subtitle: string;
  reward: number;
  checkpoints: CheckpointDef[];
}

// ============================================================================
// DETERMINISTIC PRNG
// ============================================================================
export function hash2D(x: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ============================================================================
// INTERSTATE 95 — 20 KM CLOSED RING LOOP + DOWNTOWN AVENUE GRID
// ============================================================================
export const DOWNTOWN_X_AVS = [-440, -320, -200, -80, 40, 120]; // x=120 is Ocean Drive!
export const DOWNTOWN_Z_STS = [-900, -720, -540, -360, -180, 0, 180, 360, 540, 720, 900];

// Interstate 95 loop waypoints (Total loop perimeter ≈ 19.8 km!)
export const INTERSTATE_RING_PTS: Array<[number, number]> = [
  [-560, -2400],
  [-560, 2400],
  [-920, 3800],
  [-2400, 4550],
  [-4500, 4200],
  [-5200, 2400],
  [-5200, 0],
  [-5200, -2400],
  [-4500, -4200],
  [-2400, -4550],
  [-920, -3800],
];

// Starfish Island scenic perimeter loop
export const ISLAND_RING_PTS: Array<[number, number]> = [
  [620, 0],
  [650, -190],
  [820, -230],
  [930, -120],
  [930, 120],
  [820, 230],
  [650, 190],
];

function buildLoopSegments(pts: Array<[number, number]>, width: number, kind: 'highway' | 'avenue'): HighwaySegment[] {
  const segs: HighwaySegment[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], width, kind });
  }
  return segs;
}

export const INTERSTATE_SEGMENTS: HighwaySegment[] = buildLoopSegments(INTERSTATE_RING_PTS, 26, 'highway');
export const ISLAND_SEGMENTS: HighwaySegment[] = buildLoopSegments(ISLAND_RING_PTS, 14, 'avenue');

// Connector spurs linking Downtown cleanly to Interstate 95 & Ocean Drive North/South (ZERO overlap inside Downtown grid!)
export const CONNECTOR_SEGMENTS: HighwaySegment[] = [
  // Ocean Drive North & South coastal boulevard extensions (strictly outside Downtown z = -908.6..+908.6!)
  { ax: 120, az: -2400, bx: 120, bz: -908.6, width: 20.4, kind: 'avenue' },
  { ax: 120, az: 908.6, bx: 120, bz: 2400, width: 20.4, kind: 'avenue' },
  // Coastal Highway connecting Ocean Drive North/South into Interstate 95
  { ax: 110, az: -2400, bx: -547, bz: -2400, width: 22, kind: 'highway' },
  { ax: 110, az: 2400, bx: -547, bz: 2400, width: 22, kind: 'highway' },
  // West Downtown Cross-Town Connectors cleanly bridging from I-95 (-547) to Downtown West Edge (-448.6)!
  { ax: -547, az: 0, bx: -448.6, bz: 0, width: 17, kind: 'avenue' },
  { ax: -547, az: -540, bx: -448.6, bz: -540, width: 17, kind: 'avenue' },
  { ax: -547, az: 540, bx: -448.6, bz: 540, width: 17, kind: 'avenue' },
  // East approach from Ocean Drive (+130.2) to Bay Bridge abutment (+155)
  { ax: 130.2, az: 0, bx: 155, bz: 0, width: 20, kind: 'avenue' },
  // Henzia Bay Causeway & Bridge (x = 155 .. 625 along z = 0)
  { ax: 155, az: 0, bx: 625, bz: 0, width: 20, kind: 'bridge' },
];

function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

/** Smooth continuous Vinewood / Redwood Hills natural terrain height (before road flattening) */
function rawHillsElevation(x: number, z: number): number {
  // East of x = 140 transitions smoothly down into the Golden Sand Beach and Atlantic Ocean
  const coastT = smoothstep(138, 255, x);
  if (coastT >= 1) {
    // Check Starfish Island dome!
    const ix = (x - 785) / 215;
    const iz = z / 285;
    const ir = Math.hypot(ix, iz);
    if (ir < 1.25) {
      const islandMask = 1.0 - smoothstep(0.75, 1.22, ir);
      return -3.2 + islandMask * (5.9 + Math.sin(x * 0.015) * 0.45);
    }
    // Deep turquoise bay & open ocean floor
    return -3.2;
  }

  // Flat metropolitan coastal plain across Downtown Henzia & Ocean Drive (x: -600 .. +138, z: -2500 .. +2500)
  const westMountain = smoothstep(-640, -2100, x);
  const northSouthRidge = smoothstep(1450, 3200, Math.abs(z));
  const hillMask = Math.max(westMountain, northSouthRidge * 0.72);

  // Smooth multi-octave California coastal mountain folds (never jagged or spiky!)
  const h1 = (Math.sin(x * 0.0014 + 0.5) * Math.cos(z * 0.0012 - 0.3) + 1) * 0.5;
  const h2 = (Math.sin(x * 0.0031 - z * 0.0024) + 1) * 0.5;
  const h3 = (Math.cos(x * 0.0068 + z * 0.0055) + 1) * 0.5;
  const hillsY = BASE_CITY_Y + hillMask * (h1 * 56.0 + h2 * 26.0 + h3 * 8.5);

  // Blend cleanly down across the beach to ocean level
  return hillsY * (1 - coastT) + -3.2 * coastT;
}

/** Exact bridge arch profile over Henzia Bay shipping channel (x in [160, 615]) */
export function getBridgeElevation(x: number): number {
  const t = clamp((x - 160) / (615 - 160), 0, 1);
  // Smooth bell arch rising from 1.6m on mainland to 15.8m peak over bay and landing at 2.6m on Starfish Island
  const baseLine = BASE_CITY_Y * (1 - t) + 2.65 * t;
  const arch = Math.sin(t * Math.PI);
  return baseLine + arch * arch * 13.8;
}

export interface GroundSample {
  y: number;
  surface: SurfaceType;
}

/**
 * Exact continuous world height & surface query used by:
 * 1) Vehicle 4-wheel raycast/suspension solver (ZERO polygon-seam jitter at 310 km/h!)
 * 2) Terrain mesh builder
 * 3) Building & prop ground snapping
 */
export function sampleWorldGround(x: number, z: number): GroundSample {
  // 1. Check Henzia Bay Cable-Stayed Bridge Deck (highest priority over water!)
  if (x >= 152 && x <= 622 && Math.abs(z) <= 13.5) {
    return { y: getBridgeElevation(x), surface: 'bridge' };
  }

  // 2. Check Downtown Henzia Grid Streets (flat 1.60m asphalt!)
  if (x >= -465 && x <= 145 && z >= -930 && z <= 930) {
    for (let i = 0; i < DOWNTOWN_X_AVS.length; i++) {
      const halfW = DOWNTOWN_X_AVS[i] === 120 ? 10.5 : 8.5;
      if (Math.abs(x - DOWNTOWN_X_AVS[i]) <= halfW) {
        return { y: BASE_CITY_Y, surface: 'road' };
      }
    }
    for (let i = 0; i < DOWNTOWN_Z_STS.length; i++) {
      if (Math.abs(z - DOWNTOWN_Z_STS[i]) <= 8.5) {
        return { y: BASE_CITY_Y, surface: 'road' };
      }
    }
    return { y: BASE_CITY_Y + 0.14, surface: 'sidewalk' };
  }

  // 3. Check Ocean Drive North/South & Cross Connectors
  for (let i = 0; i < CONNECTOR_SEGMENTS.length; i++) {
    const seg = CONNECTOR_SEGMENTS[i];
    if (seg.kind === 'bridge') continue;
    const d2 = distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    const hw = seg.width * 0.5;
    if (d2 <= hw * hw) {
      return { y: BASE_CITY_Y, surface: seg.kind === 'highway' ? 'highway' : 'road' };
    }
  }

  // 4. Check Starfish Island perimeter drive
  if (x > 550 && x < 1050 && Math.abs(z) < 350) {
    for (let i = 0; i < ISLAND_SEGMENTS.length; i++) {
      const seg = ISLAND_SEGMENTS[i];
      const d2 = distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz);
      const hw = seg.width * 0.5;
      if (d2 <= hw * hw) {
        return { y: 2.65, surface: 'road' };
      }
    }
  }

  // 5. Check 20 km Interstate 95 Loop (smooth gently undulating expressway carved cleanly through the hills!)
  let minHwyDist = 1e9;
  for (let i = 0; i < INTERSTATE_SEGMENTS.length; i++) {
    const seg = INTERSTATE_SEGMENTS[i];
    const d = Math.sqrt(distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz));
    if (d < minHwyDist) minHwyDist = d;
  }

  const rawY = rawHillsElevation(x, z);
  // Highway elevation follows a gentler smoothed profile (max 24m coastal overlook grade!)
  const hwyTargetY = BASE_CITY_Y + smoothstep(-700, -4500, x) * (12.0 + Math.sin(z * 0.0009) * 7.5);

  if (minHwyDist <= 13.5) {
    return { y: hwyTargetY, surface: 'highway' };
  }

  // Smooth embankment blend from highway shoulder into surrounding terrain (over 45m)
  let finalY = rawY;
  if (minHwyDist < 58) {
    const blend = smoothstep(13.5, 58, minHwyDist);
    finalY = hwyTargetY * (1 - blend) + rawY * blend;
  }

  if (finalY <= OCEAN_Y + 0.08) {
    return { y: finalY, surface: 'water' };
  }
  if (x > 132 && finalY < 2.25) {
    return { y: finalY, surface: 'sand' };
  }
  return { y: finalY, surface: x < -500 || Math.abs(z) > 1000 ? 'hills' : 'sidewalk' };
}

/** Computes analytical ground surface normal via finite differences for crisp car chassis tilt */
export function sampleWorldNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 1.25;
  const hL = sampleWorldGround(x - eps, z).y;
  const hR = sampleWorldGround(x + eps, z).y;
  const hD = sampleWorldGround(x, z - eps).y;
  const hU = sampleWorldGround(x, z + eps).y;
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export function getDistrictName(x: number, z: number): string {
  if (x >= 165 && x <= 605 && Math.abs(z) <= 55) return 'HENZIA BAY BRIDGE';
  if (x >= 560 && x <= 1060 && Math.abs(z) <= 360) return 'STARFISH ISLAND';
  if (x >= 132 && x <= 265 && Math.abs(z) <= 2500) return 'VICE BEACH';
  if (x >= 72 && x <= 145 && Math.abs(z) <= 2500) return 'OCEAN DRIVE';
  if (x >= -480 && x <= 85 && Math.abs(z) <= 960) return 'DOWNTOWN HENZIA';
  // Check proximity to Interstate 95
  for (let i = 0; i < INTERSTATE_SEGMENTS.length; i++) {
    const s = INTERSTATE_SEGMENTS[i];
    if (distToSegmentSq(x, z, s.ax, s.az, s.bx, s.bz) < 42 * 42) return 'INTERSTATE 95';
  }
  if (x < -1200) return 'VINEWOOD HILLS';
  if (z < -1200) return 'NORTH BAY HIGHLANDS';
  if (z > 1200) return 'SOUTH PALM COAST';
  return 'GREATER HENZIA';
}

// ============================================================================
// DETERMINISTIC CHUNK PLACEMENT GENERATOR (ZERO CUBES — 100% BLENDER GLB KIT!)
// ============================================================================
const chunkCache = new Map<string, Placement[]>();

function isClearOfRoads(x: number, z: number, margin: number): boolean {
  // Bridge corridor
  if (x >= 135 && x <= 640 && Math.abs(z) <= 20 + margin) return false;
  // Downtown grid
  if (x >= -480 && x <= 155 && Math.abs(z) <= 960) {
    for (const ax of DOWNTOWN_X_AVS) {
      if (Math.abs(x - ax) < (ax === 120 ? 11.5 : 9.5) + margin) return false;
    }
    for (const sz of DOWNTOWN_Z_STS) {
      if (Math.abs(z - sz) < 9.5 + margin) return false;
    }
  }
  for (const seg of CONNECTOR_SEGMENTS) {
    const r = seg.width * 0.5 + margin;
    if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) return false;
  }
  for (const seg of INTERSTATE_SEGMENTS) {
    const r = seg.width * 0.5 + margin;
    if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) return false;
  }
  if (x > 550 && x < 1050 && Math.abs(z) < 350) {
    for (const seg of ISLAND_SEGMENTS) {
      const r = seg.width * 0.5 + margin;
      if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) return false;
    }
  }
  return true;
}

export function getChunkPlacements(cx: number, cz: number): Placement[] {
  const key = `${cx},${cz}`;
  const cached = chunkCache.get(key);
  if (cached) return cached;

  const list: Placement[] = [];
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  const x1 = x0 + CHUNK_SIZE;
  const z1 = z0 + CHUNK_SIZE;

  const inChunk = (x: number, z: number) => x >= x0 && x < x1 && z >= z0 && z < z1;
  let seq = 0;
  const push = (
    model: ModelKey,
    x: number,
    z: number,
    rotY: number,
    scale = 1,
    yOverride?: number,
    colliderHalfW?: number,
    colliderHalfD?: number
  ) => {
    if (!inChunk(x, z)) return;
    const g = sampleWorldGround(x, z);
    const y = yOverride !== undefined ? yOverride : g.y;
    list.push({
      id: `${key}_${seq++}`,
      model,
      x,
      y,
      z,
      rotY,
      scale,
      colliderHalfW,
      colliderHalfD,
    });
  };

  // --------------------------------------------------------------------------
  // 1. DOWNTOWN HENZIA SKYSCRAPER CANYONS & OCEAN DRIVE ART DECO STRIP
  // --------------------------------------------------------------------------
  const blockCols = [
    { xMin: -428, xMax: -332, zone: 'west_mid' },
    { xMin: -308, xMax: -212, zone: 'downtown_core' },
    { xMin: -188, xMax: -92, zone: 'downtown_core' },
    { xMin: -68, xMax: 28, zone: 'downtown_east' },
    { xMin: 52, xMax: 106, zone: 'ocean_drive' },
  ];

  const coreTowers: ModelKey[] = ['tower_apex', 'tower_ocean_condo', 'tower_artdeco', 'tower_corporate'];
  const midBuildings: ModelKey[] = ['commercial_block', 'parking_garage', 'tower_corporate', 'tower_ocean_condo', 'hotel_vice_pink', 'hotel_vice_teal'];

  // Flagship striped parking lot centers from HenziaTerrainAndRoads (kept clear of buildings for parked cars & billboards!)
  const lotCenters: Array<[number, number]> = [
    [95, 76],
    [95, -104],
    [95, 256],
    [-44, 88],
    [-44, -92],
    [-164, 88],
  ];
  const isNearParkingLot = (px: number, pz: number) =>
    lotCenters.some(([lx, lz]) => Math.abs(px - lx) < 22 && Math.abs(pz - lz) < 24);

  for (let zi = 0; zi < DOWNTOWN_Z_STS.length - 1; zi++) {
    const bz0 = DOWNTOWN_Z_STS[zi] + 12;
    const bz1 = DOWNTOWN_Z_STS[zi + 1] - 12;
    const bzMid = (bz0 + bz1) * 0.5;
    if (bz1 < z0 - 40 || bz0 > z1 + 40) continue;

    for (let ci = 0; ci < blockCols.length; ci++) {
      const col = blockCols[ci];
      if (col.xMax < x0 - 40 || col.xMin > x1 + 40) continue;
      const bxMid = (col.xMin + col.xMax) * 0.5;

      if (col.zone === 'ocean_drive') {
        // Real-life Miami Ocean Drive & Brickell Waterfront mix: Condos, Concrete Parking Garages, Weathered Art Deco Hotels & Corner Retail!
        const slotsZ = [bz0 + 26, bzMid, bz1 - 26];
        slotsZ.forEach((sz, si) => {
          // Leave flagship parking lot slots open for striped stalls + parked SUVs/box trucks + "OUT OF DEPTH" billboard!
          if (isNearParkingLot(bxMid + 10, sz)) return;
          const h = hash2D(zi * 13 + si, ci * 31 + 7);
          let model: ModelKey = si % 2 === 0 ? 'hotel_vice_pink' : 'hotel_vice_teal';
          // Hero Brickell parking garage entrance right near spawn (z ~ 116) like GTA VI Ref #1!
          if (Math.abs(sz - 142) < 22) {
            model = 'parking_garage';
          } else if (Math.abs(sz - 38) < 22) {
            model = 'tower_ocean_condo';
          } else if (h > 0.78) {
            model = 'tower_ocean_condo';
          } else if (h > 0.62) {
            model = 'commercial_block';
          } else if (h > 0.50) {
            model = 'parking_garage';
          }
          const sc = model === 'tower_ocean_condo' ? 0.96 + h * 0.20 : model === 'parking_garage' ? 1.05 : 1.0 + h * 0.12;
          const hw = model === 'tower_ocean_condo' ? 12 * sc : 13 * sc;
          const hd = model === 'parking_garage' ? 14 * sc : 12 * sc;
          push(model, bxMid + 2, sz, Math.PI * 0.5, sc, BASE_CITY_Y + 0.12, hw, hd);
          // Lush curbed sidewalk hedges, metal trash cans & cafe tables right along building frontage!
          if (si === 1 && model !== 'parking_garage') {
            push('prop_cafe_set', 105.0, sz - 8, Math.PI * 0.5, 1.35, BASE_CITY_Y + 0.14);
          } else {
            push('planter_hedge', 105.6, sz + (si === 0 ? 11 : -11), Math.PI * 0.5, 0.95, BASE_CITY_Y + 0.14);
          }
          if (h > 0.45) {
            push('prop_trash_can', 107.6, sz + 6, 0, 1.1, BASE_CITY_Y + 0.14);
          }
        });
      } else {
        // 2x3 architectural plots per Downtown block (Brickell high-rises, concrete garages, strip retail & landscaped Poinciana plazas!)
        const subXs = [col.xMin + 24, col.xMax - 24];
        const subZs = [bz0 + 28, bzMid, bz1 - 28];
        for (let sx = 0; sx < subXs.length; sx++) {
          for (let sz = 0; sz < subZs.length; sz++) {
            const px = subXs[sx];
            const pz = subZs[sz];
            if (isNearParkingLot(px, pz)) continue;
            const h = hash2D(Math.round(px), Math.round(pz));
            // Landscaped tropical pocket park with crimson Poinciana, dark palms & curbed hedges!
            if (h < 0.09) {
              push('tree_poinciana', px, pz, h * Math.PI * 2, 1.15, BASE_CITY_Y + 0.14);
              push('palm_tall', px - 8, pz - 7, h * Math.PI * 2, 1.05, BASE_CITY_Y + 0.14);
              push('planter_hedge', px + 7, pz + 6, Math.PI * 0.5, 1.0, BASE_CITY_Y + 0.14);
              continue;
            }
            const pool = col.zone === 'downtown_core' ? coreTowers : midBuildings;
            const model = pool[Math.floor(h * 997) % pool.length];
            const rotY = (Math.floor(h * 4) % 4) * (Math.PI * 0.5);
            const scale =
              model === 'tower_apex'
                ? 0.98 + h * 0.38
                : model === 'tower_artdeco'
                ? 0.95 + h * 0.34
                : model === 'commercial_block'
                ? 1.05 + h * 0.22
                : 0.94 + h * 0.28;
            push(model, px, pz, rotY, scale, BASE_CITY_Y + 0.12, 13 * scale, 13 * scale);
          }
        }
      }
    }
  }

  // Flagship Striped Parking Lots with Billboards & Curbed Tropical Hedges (ZERO fake parked vehicles!)
  for (let li = 0; li < lotCenters.length; li++) {
    const [lx, lz] = lotCenters[li];
    if (!inChunk(lx, lz)) continue;
    if (lx > 60) {
      push(li % 2 === 0 ? 'billboard_diving' : 'billboard_realty', lx - 6.0, lz - 11.5, 0.38, 1.0, BASE_CITY_Y + 0.14);
      push('planter_hedge', lx + 9.2, lz + 10.5, Math.PI * 0.5, 1.0, BASE_CITY_Y + 0.14);
    } else {
      push('billboard_realty', lx + 7.0, lz - 11.0, -0.35, 0.95, BASE_CITY_Y + 0.14);
    }
  }

  // --------------------------------------------------------------------------
  // 2. OCEAN DRIVE PALMS, CONTINUOUS OVERHEAD POWER LINES, HEDGES, POINCIANAS & BEACH
  // --------------------------------------------------------------------------
  const isNearCrossStreet = (z: number, pad = 16.5) =>
    DOWNTOWN_Z_STS.some((sz) => Math.abs(z - sz) < pad);

  if (x0 <= 240 && x1 >= 90) {
    // 2A. Unbroken 36m-span Wooden Utility Poles OFFSET BY +18m (pz = ..., -54, -18, +18, +54, ...)
    //     so EVERY SINGLE POLE sits strictly on the sidewalk behind the curb (NEVER in any road or crosswalk!)
    //     while sagging overhead black cables fly cleanly 10.5m ABOVE every intersection!
    const poleStartZ = Math.max(-2322, Math.floor((z0 - 18) / 36) * 36 + 18);
    const poleEndZ = Math.min(2322, Math.ceil((z1 - 18) / 36) * 36 + 18);
    for (let pz = poleStartZ; pz <= poleEndZ; pz += 36) {
      if (!isClearOfRoads(108.0, pz, 0.1) || isNearCrossStreet(pz, 15.0)) continue;
      push('utility_pole_cables', 108.0, pz, 0, 1.0, BASE_CITY_Y + 0.14);
    }

    // 2B. Dense Layered Subtropical Boulevard Foliage: Dark-Bark Palms, Lush Curbed Hedges & Live Oaks (ZERO road barriers!)
    const startZ = Math.max(-2360, Math.floor(z0 / 24) * 24);
    const endZ = Math.min(2360, Math.ceil(z1 / 24) * 24);
    for (let z = startZ; z <= endZ; z += 24) {
      if (Math.abs(z) < 22) continue;
      const h = hash2D(120, z);
      // East beachfront promenade: dark-bark palms + curbed lush green hedges + dark coastal oaks (strictly behind curb!)
      if (isClearOfRoads(132.8, z, 0.2)) {
        push(h > 0.42 ? 'palm_tall' : 'palm_curved', 132.8, z, h * Math.PI * 2, 0.96 + h * 0.26, BASE_CITY_Y + 0.14);
      }
      if (Math.abs(z % 48) < 24) {
        if (isClearOfRoads(137.0, z + 8, 0.5)) {
          push('planter_hedge', 137.0, z + 8, Math.PI * 0.5, 1.05, BASE_CITY_Y + 0.14);
        }
      } else if (isClearOfRoads(142.8, z + 10, 1.0)) {
        push('tree_coastal', 142.8, z + 10, h * 6.28, 1.15 + h * 0.35, BASE_CITY_Y - 0.1);
      }
      // West curb palms strictly off roads & driveways
      if (!isNearCrossStreet(z + 10, 22) && !isNearParkingLot(106, z) && isClearOfRoads(106.2, z + 10, 0.5)) {
        push(h > 0.52 ? 'palm_curved' : 'palm_tall', 106.2, z + 10, (h + 0.4) * Math.PI * 2, 0.92 + h * 0.24, BASE_CITY_Y + 0.14);
      }
      // Golden sand beach palms & coastal boulder clusters
      if (h > 0.50) {
        const bx = 152 + h * 26;
        push('palm_curved', bx, z + 6, h * 11.3, 0.88 + h * 0.34);
      }
      if (h < 0.20) {
        push('prop_coastal_rocks', 194 + h * 24, z, h * 6.2, 2.2 + h * 1.8);
      }
    }
  }

  // Downtown intersection traffic signals, continuous off-road power lines (+18m offset!), corner Poincianas & bushes!
  for (const ax of DOWNTOWN_X_AVS) {
    if (ax < x0 - 40 || ax > x1 + 40) continue;
    // Place ALL poles strictly ON the raised sidewalk behind the curb (ZERO poles on asphalt!)
    const curbX = ax === 120 ? 11.5 : 10.1;

    // Continuous 36m overhead power lines along West Downtown avenues — OFFSET BY +18m so poles NEVER land inside any intersection!
    if (ax < 120 && ax !== 40) {
      const pStart = Math.max(-882, Math.floor((z0 - 18) / 36) * 36 + 18);
      const pEnd = Math.min(882, Math.ceil((z1 - 18) / 36) * 36 + 18);
      for (let pz = pStart; pz <= pEnd; pz += 36) {
        const px = ax - curbX - 0.5;
        if (!isClearOfRoads(px, pz, 0.1) || isNearCrossStreet(pz, 15.0)) continue;
        push('utility_pole_cables', px, pz, 0, 1.0, BASE_CITY_Y + 0.14);
      }
    }

    for (const sz of DOWNTOWN_Z_STS) {
      if (sz < z0 - 40 || sz > z1 + 40) continue;
      const h = hash2D(ax, sz);
      if (ax < 120) {
        if (isClearOfRoads(ax - curbX, sz - 10.4, 0.1)) {
          push('traffic_signal', ax - curbX, sz - 10.4, 0, 1.02, BASE_CITY_Y + 0.14);
        }
        if (isClearOfRoads(ax + curbX, sz + 10.4, 0.1)) {
          push('traffic_signal', ax + curbX, sz + 10.4, Math.PI, 1.02, BASE_CITY_Y + 0.14);
        }
      } else {
        if (isClearOfRoads(ax + curbX + 0.4, sz - 10.6, 0.1)) {
          push('traffic_signal', ax + curbX + 0.4, sz - 10.6, Math.PI, 1.02, BASE_CITY_Y + 0.14);
        }
        if (isClearOfRoads(ax + 15.0, sz + 16.5, 0.5)) {
          push('tree_poinciana', ax + 15.0, sz + 16.5, h * Math.PI * 2, 1.08, BASE_CITY_Y + 0.14);
        }
        if (isClearOfRoads(ax - 15.0, sz + 16.5, 0.5)) {
          push('planter_hedge', ax - 15.0, sz + 16.5, 0, 1.0, BASE_CITY_Y + 0.14);
        }
      }
      if (isClearOfRoads(ax + curbX + 0.3, sz - 48, 0.1)) {
        push('prop_street_lamp', ax + curbX + 0.3, sz - 48, Math.PI, 1.0, BASE_CITY_Y + 0.14);
      }
      if (isClearOfRoads(ax - curbX - 0.3, sz + 48, 0.1)) {
        push('prop_street_lamp', ax - curbX - 0.3, sz + 48, 0, 1.0, BASE_CITY_Y + 0.14);
      }

      // Corner foliage clusters & real street clutter at EVERY Downtown intersection (strictly behind curbs!)
      if (ax < 120) {
        if (isClearOfRoads(ax + curbX + 3.6, sz - 16.0, 2.0)) {
          if (h > 0.55) {
            push('tree_poinciana', ax + curbX + 3.6, sz - 16.0, h * 6.28, 0.96, BASE_CITY_Y + 0.14);
          } else {
            push('palm_curved', ax + curbX + 3.2, sz - 15.5, h * 6.28, 0.95, BASE_CITY_Y + 0.14);
          }
        }
        if (isClearOfRoads(ax - curbX - 4.0, sz + 16.5, 2.0)) {
          push('planter_hedge', ax - curbX - 4.0, sz + 16.5, Math.PI * 0.5, 0.92, BASE_CITY_Y + 0.14);
        }
        if (isClearOfRoads(ax + curbX + 1.8, sz + 14.0, 1.2)) {
          push('prop_trash_can', ax + curbX + 1.8, sz + 14.0, 0, 1.1, BASE_CITY_Y + 0.14);
        }
        if (h > 0.40 && isClearOfRoads(ax + curbX + 2.0, sz - 20, 1.2)) {
          push('prop_utility_box', ax + curbX + 2.0, sz - 20, 0, 1.15, BASE_CITY_Y + 0.14);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3. HENZIA BAY CABLE-STAYED BRIDGE PYLONS & STARFISH ISLAND LUXURY VILLAS
  // --------------------------------------------------------------------------
  if (inChunk(310, 0)) {
    push('bridge_pylon', 310, 0, Math.PI * 0.5, 1.08, getBridgeElevation(310) - 2.2);
  }
  if (inChunk(470, 0)) {
    push('bridge_pylon', 470, 0, Math.PI * 0.5, 1.08, getBridgeElevation(470) - 2.2);
  }
  // Bridge cobra-head light poles leaning cleanly inward over the bay bridge deck!
  for (let bx = 185; bx <= 595; bx += 42) {
    const by = getBridgeElevation(bx);
    push('prop_street_lamp', bx, -11.2, -Math.PI * 0.5, 0.95, by);
    push('prop_street_lamp', bx, 11.2, Math.PI * 0.5, 0.95, by);
  }

  // Starfish Island — exclusive ring of luxury glowing-pool villas & swaying palms!
  const islandVillas: Array<[number, number, number]> = [
    [710, -150, Math.PI],
    [820, -170, Math.PI],
    [885, -70, -Math.PI * 0.5],
    [885, 70, -Math.PI * 0.5],
    [820, 170, 0],
    [710, 150, 0],
    [765, 0, Math.PI * 0.5],
  ];
  for (const [vx, vz, vrot] of islandVillas) {
    if (inChunk(vx, vz)) {
      push('villa_luxury', vx, vz, vrot, 1.25, undefined, 16, 14);
      push('palm_curved', vx + 16, vz + 14, vrot + 0.6, 1.1);
      push('palm_tall', vx - 15, vz - 13, vrot - 0.8, 1.15);
    }
  }

  // --------------------------------------------------------------------------
  // 4. INTERSTATE 95 (20 KM LOOP): GANTRIES, NEON GAS STATIONS, BARRIERS & TREES
  // --------------------------------------------------------------------------
  for (let si = 0; si < INTERSTATE_SEGMENTS.length; si++) {
    const seg = INTERSTATE_SEGMENTS[si];
    const minSx = Math.min(seg.ax, seg.bx) - 80;
    const maxSx = Math.max(seg.ax, seg.bx) + 80;
    const minSz = Math.min(seg.az, seg.bz) - 80;
    const maxSz = Math.max(seg.az, seg.bz) + 80;
    if (maxSx < x0 || minSx > x1 || maxSz < z0 || minSz > z1) continue;

    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const segYaw = Math.atan2(ux, uz);
    const poleYaw = Math.atan2(-ux, -uz); // Aligns -Z 36m cable span directly along segment direction!

    // Continuous 36m wooden utility poles + sagging overhead power lines + dense Florida roadside foliage wall
    // STRICTLY checked with isClearOfRoads so ZERO poles or fences EVER touch highway or connector asphalt!
    for (let dist = 54; dist < len - 54; dist += 36) {
      const px = seg.ax + ux * dist;
      const pz = seg.az + uz * dist;
      if (!inChunk(px, pz)) continue;
      const poleX = px - nx * 18.0;
      const poleZ = pz - nz * 18.0;
      if (isClearOfRoads(poleX, poleZ, 3.2)) {
        push('utility_pole_cables', poleX, poleZ, poleYaw, 1.05);
      }
      const h = hash2D(Math.round(px), Math.round(pz));
      const t1x = px + nx * (23 + h * 10);
      const t1z = pz + nz * (23 + h * 10);
      if (isClearOfRoads(t1x, t1z, 4.0)) {
        push(h > 0.35 ? 'tree_coastal' : 'palm_tall', t1x, t1z, h * 6.28, 1.25 + h * 0.45);
      }
      const t2x = px - nx * (25 + h * 10);
      const t2z = pz - nz * (25 + h * 10);
      if (isClearOfRoads(t2x, t2z, 4.0)) {
        push(h > 0.45 ? 'tree_coastal' : 'palm_curved', t2x, t2z, h * 4.1, 1.2 + h * 0.4);
      }
    }

    // Overhead highway gantries & roadside billboards strictly clear of all lanes/junctions (ZERO random road barriers!)
    for (let dist = 160; dist < len - 120; dist += 240) {
      const px = seg.ax + ux * dist;
      const pz = seg.az + uz * dist;
      if (!inChunk(px, pz)) continue;
      const idx = Math.floor(dist / 240);
      if (idx % 2 === 0) {
        if (isClearOfRoads(px + nx * 13.5, pz + nz * 13.5, 1.0) && isClearOfRoads(px - nx * 13.5, pz - nz * 13.5, 1.0)) {
          push('highway_gantry', px, pz, segYaw, 1.25);
        }
      } else {
        const bbX = px + nx * 24.0;
        const bbZ = pz + nz * 24.0;
        if (isClearOfRoads(bbX, bbZ, 5.0)) {
          const bbModel: ModelKey = idx % 4 === 1 ? 'billboard_diving' : 'billboard_realty';
          push(bbModel, bbX, bbZ, segYaw + (idx % 3 === 0 ? Math.PI + 0.25 : 0.25), 1.15);
        }
      }
    }

    // Place American Gas Station rest stops cleanly beside the highway!
    if (len > 1000) {
      const gx = seg.ax + ux * (len * 0.5) + nx * 36;
      const gz = seg.az + uz * (len * 0.5) + nz * 36;
      if (inChunk(gx, gz) && isClearOfRoads(gx, gz, 14)) {
        push('gas_station', gx, gz, segYaw + Math.PI * 0.5, 1.15, undefined, 16, 13);
      }
    }
  }

  // Flagship Gas Stations right near Downtown/Ocean Drive entrance!
  if (inChunk(64, -990)) {
    push('gas_station', 64, -990, 0, 1.18, BASE_CITY_Y, 16, 13);
  }
  if (inChunk(-510, 120)) {
    push('gas_station', -510, 120, Math.PI * 0.5, 1.18, BASE_CITY_Y, 16, 13);
  }

  // --------------------------------------------------------------------------
  // 5. VINEWOOD HILLS, REDWOOD COAST & OUTER SUBURBS (SCENIC TREES, VILLAS, ROCKS)
  // --------------------------------------------------------------------------
  const isOutsideCore = x1 < -470 || x0 > 150 || z1 < -950 || z0 > 950;
  if (isOutsideCore) {
    const step = 72;
    for (let gx = x0 + 24; gx < x1; gx += step) {
      for (let gz = z0 + 24; gz < z1; gz += step) {
        const h = hash2D(gx, gz);
        if (h < 0.42) continue;
        const jx = gx + (h - 0.5) * 44;
        const jz = gz + (hash2D(gz, gx) - 0.5) * 44;
        const g = sampleWorldGround(jx, jz);
        if (g.surface === 'water' || g.y < 1.2) continue;
        if (!isClearOfRoads(jx, jz, 18)) continue;

        if (h > 0.94 && g.y > 4 && g.y < 52 && Math.abs(jx) < 5800 && Math.abs(jz) < 5200) {
          // Luxury Vinewood hillside mansion overlooking the skyline!
          push('villa_luxury', jx, jz, h * Math.PI * 2, 1.15, g.y - 0.5, 15, 13);
        } else if (h > 0.86 && g.y > 2.5) {
          push('prop_coastal_rocks', jx, jz, h * 6.28, 2.0 + (h - 0.86) * 28, g.y - 0.4);
        } else if (jx > -450 && g.y < 12) {
          push(h > 0.68 ? 'palm_tall' : 'palm_curved', jx, jz, h * 6.28, 0.95 + (h - 0.42) * 0.8);
        } else {
          push('tree_coastal', jx, jz, h * 6.28, 1.15 + (h - 0.42) * 1.4, g.y - 0.3);
        }
      }
    }
  }

  // Cap cache size to keep RAM crisp during 20 km drives
  if (chunkCache.size > 220) {
    const firstKey = chunkCache.keys().next().value;
    if (firstKey) chunkCache.delete(firstKey);
  }
  chunkCache.set(key, list);
  return list;
}

/** Fast OBB/Circle collision resolution against nearby chunk buildings + bridge guardrails */
export function resolveWorldCollisions(
  x: number,
  z: number,
  radius: number
): { x: number; z: number; hit: boolean; nx: number; nz: number } {
  let outX = x;
  let outZ = z;
  let hit = false;
  let hitNx = 0;
  let hitNz = 0;

  // Keep player inside the 20 km x 20 km world border
  const limit = WORLD_HALF_SIZE - 150;
  if (outX < -limit) { outX = -limit; hit = true; hitNx = 1; }
  if (outX > limit) { outX = limit; hit = true; hitNx = -1; }
  if (outZ < -limit) { outZ = -limit; hit = true; hitNz = 1; }
  if (outZ > limit) { outZ = limit; hit = true; hitNz = -1; }

  // Bridge parapet guardrails so cars NEVER accidentally plunge off the bridge at 280 km/h!
  if (outX >= 165 && outX <= 610 && Math.abs(outZ) <= 14.5) {
    if (outZ > 9.4) { outZ = 9.4; hit = true; hitNz = -1; }
    if (outZ < -9.4) { outZ = -9.4; hit = true; hitNz = 1; }
  }

  const cx = Math.floor(outX / CHUNK_SIZE);
  const cz = Math.floor(outZ / CHUNK_SIZE);
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const items = getChunkPlacements(cx + ox, cz + oz);
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        if (!p.colliderHalfW || !p.colliderHalfD) continue;
        const hw = p.colliderHalfW + radius;
        const hd = p.colliderHalfD + radius;
        const dx = outX - p.x;
        const dz = outZ - p.z;
        if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
          const penX = hw - Math.abs(dx);
          const penZ = hd - Math.abs(dz);
          if (penX < penZ) {
            const s = dx >= 0 ? 1 : -1;
            outX += s * penX;
            hitNx = s;
            hitNz = 0;
          } else {
            const s = dz >= 0 ? 1 : -1;
            outZ += s * penZ;
            hitNx = 0;
            hitNz = s;
          }
          hit = true;
        }
      }
    }
  }
  return { x: outX, z: outZ, hit, nx: hitNx, nz: hitNz };
}

// ============================================================================
// RPG STREET RACE & GRAND TOUR MISSIONS ACROSS HENZIA
// ============================================================================
export const HENZIA_MISSIONS: MissionDef[] = [
  {
    id: 'vice_sunset_run',
    title: 'VICE SUNSET SPRINT',
    subtitle: 'Ocean Drive → Downtown Canyon → Bay Bridge → Starfish Island',
    reward: 12500,
    checkpoints: [
      { id: 'c1', name: 'Ocean Drive North', x: 120, z: -180, reward: 1200 },
      { id: 'c2', name: 'Apex Tower Avenue', x: -80, z: -180, reward: 1500 },
      { id: 'c3', name: 'Downtown Financial Core', x: -80, z: 0, reward: 1500 },
      { id: 'c4', name: 'Henzia Bay Bridge Summit', x: 390, z: 0, reward: 2500 },
      { id: 'c5', name: 'Starfish Island Mansions', x: 820, z: 225, reward: 3000 },
    ],
  },
  {
    id: 'interstate_20k',
    title: 'INTERSTATE 95 — 20KM GRAND TOUR',
    subtitle: 'Full high-speed loop around Greater Henzia & Vinewood Hills',
    reward: 35000,
    checkpoints: [
      { id: 'i1', name: 'I-95 North Entry', x: -560, z: -1200, reward: 3000 },
      { id: 'i2', name: 'North Bay Curve', x: -920, z: -3800, reward: 4000 },
      { id: 'i3', name: 'Vinewood Summit Straight', x: -4500, z: -4200, reward: 5000 },
      { id: 'i4', name: 'Redwood West Highway', x: -5200, z: 0, reward: 5000 },
      { id: 'i5', name: 'South Palm Expressway', x: -2400, z: 4550, reward: 5000 },
      { id: 'i6', name: 'Ocean Drive Finish', x: 120, z: 120, reward: 6000 },
    ],
  },
];

// Iconic hero spawn: Right-hand northbound lane of Ocean Drive facing Downtown Skyscrapers + Sunset + Bay Bridge!
export const HERO_CAR_SPAWN = {
  x: 124.2,
  y: BASE_CITY_Y + 0.075,
  z: 148,
  yaw: 0, // Faces -Z (North along Ocean Drive right toward the Bay Bridge & Skyline!)
};
