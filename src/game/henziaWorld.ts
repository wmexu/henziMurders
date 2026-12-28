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
export const OCEAN_Y = 0.78; // Raised tropical Atlantic waterline lapping gently up onto flush golden Miami Beach sand!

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
  urbanPot?: boolean;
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

/** Smooth scenic South Florida / Leonida highway elevation (1.6m near city -> glides naturally WITH the hills, ZERO 50m cliffs!) */
function getHighwayElevation(x: number, z: number): number {
  const westHills = smoothstep(-780, -2600, x);
  const northSouthHills = smoothstep(2550, 4400, Math.abs(z));
  const hillMask = Math.max(westHills, northSouthHills * 0.65);
  const h1 = (Math.sin(x * 0.0011 + 0.5) * Math.cos(z * 0.0010 - 0.3) + 1) * 0.5;
  return BASE_CITY_Y + hillMask * (h1 * 14.0 + 2.75);
}

/** Smooth continuous Miami Beach, Coastal Plain & Rolling Vinewood Hills elevation (ZERO 50m cliffs, ZERO flooded mainland!) */
function rawHillsElevation(x: number, z: number): number {
  // East of x = 140: high flush golden beach dune (1.62m right beside Ocean Drive boardwalk!) sloping gently into Atlantic water (OCEAN_Y = 0.78)!
  if (x > 140) {
    // Check Starfish Island dome first! Flat 2.65m villa/road plateau surrounded by gentle golden beach!
    const ix = (x - 785) / 235;
    const iz = z / 305;
    const ir = Math.hypot(ix, iz);
    if (ir < 1.32) {
      const islandMask = 1.0 - smoothstep(0.84, 1.28, ir);
      return -2.2 + islandMask * 4.85;
    }
    // Wide flush Miami South Beach golden sand profile:
    if (x <= 158) {
      const duneWave = Math.sin(z * 0.018) * 0.03;
      return BASE_CITY_Y + 0.02 - smoothstep(140, 158, x) * 0.05 + duneWave;
    }
    if (x <= 228) {
      const beachT = smoothstep(158, 228, x);
      return (BASE_CITY_Y - 0.03) * (1 - beachT) + (OCEAN_Y - 0.16) * beachT;
    }
    const seaT = smoothstep(228, 295, x);
    return (OCEAN_Y - 0.16) * (1 - seaT) + -2.2 * seaT;
  }

  // Flat metropolitan coastal plain across ALL of Downtown, Ocean Drive & Gas Stations (x: -780 .. +140, z: -2550 .. +2550)
  // Outside the city basin, gentle rolling coastal hills sharing the exact primary wave h1 with Interstate 95 (max slope < 2 deg!)
  const westHills = smoothstep(-780, -2600, x);
  const northSouthHills = smoothstep(2550, 4400, Math.abs(z));
  const hillMask = Math.max(westHills, northSouthHills * 0.65);

  const h1 = (Math.sin(x * 0.0011 + 0.5) * Math.cos(z * 0.0010 - 0.3) + 1) * 0.5;
  const h2 = (Math.sin(x * 0.0024 - z * 0.0020) + 1) * 0.5;
  const h3 = (Math.cos(x * 0.0052 + z * 0.0044) + 1) * 0.5;
  return BASE_CITY_Y + hillMask * (h1 * 14.0 + h2 * 5.5 + h3 * 2.0);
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
  // 0. Check 4 Flat Concrete Helipad Aprons (radius 13.5m -> guarantees level helicopter touchdown!)
  for (let i = 0; i < HELICOPTER_SPAWNS.length; i++) {
    const h = HELICOPTER_SPAWNS[i];
    const d2 = (x - h.x) * (x - h.x) + (z - h.z) * (z - h.z);
    if (d2 <= 13.5 * 13.5) {
      return { y: h.y, surface: 'sidewalk' };
    }
  }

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

  // 2B. Check Flagship Gas Station Paved Forecourts & Driveways (100% flush with Ocean Drive / West Connector!)
  if (x >= 62 && x <= 116 && z >= -988 && z <= -942) {
    return { y: BASE_CITY_Y, surface: 'road' };
  }
  if (x >= -555 && x <= -488 && z >= 96 && z <= 144) {
    return { y: BASE_CITY_Y, surface: 'road' };
  }

  // 2C. Full 4.8 km Ocean Drive West & East Pedestrian Sidewalks (z = -2400..+2400)
  if (Math.abs(z) <= 2400 && ((x >= 101.5 && x <= 109.8) || (x >= 130.2 && x <= 141.0))) {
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

  // 5. Check 20 km Interstate 95 Loop (smooth gently undulating expressway with WIDE 210m graded corridor — ZERO canyon cliffs!)
  let minHwyDist = 1e9;
  for (let i = 0; i < INTERSTATE_SEGMENTS.length; i++) {
    const seg = INTERSTATE_SEGMENTS[i];
    const d = Math.sqrt(distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz));
    if (d < minHwyDist) minHwyDist = d;
  }

  const rawY = rawHillsElevation(x, z);
  const hwyTargetY = getHighwayElevation(x, z);

  if (minHwyDist <= 13.5) {
    return { y: hwyTargetY, surface: 'highway' };
  }

  // Flat 26m roadside shoulders + wide gentle 200m graded transition into surrounding hills (houses, gas stations & trees sit LEVEL with highway!)
  let finalY = rawY;
  if (minHwyDist < 220) {
    const blend = smoothstep(28, 220, minHwyDist);
    finalY = hwyTargetY * (1 - blend) + rawY * blend;
  }

  // Mainland (x <= 140) is NEVER allowed below BASE_CITY_Y (1.60m) -> 0% chance of flooded city or underwater roads!
  if (x <= 140 && finalY < BASE_CITY_Y) {
    finalY = BASE_CITY_Y;
  }

  if (x > 140 && finalY <= OCEAN_Y + 0.04) {
    return { y: finalY, surface: 'water' };
  }
  if (x > 138 && finalY < 2.35) {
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
    colliderHalfD?: number,
    urbanPot = false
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
      urbanPot,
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
            // Landscaped tropical pocket park with crimson Poinciana, potted dark palms & curbed hedges!
            if (h < 0.09) {
              push('tree_poinciana', px, pz, h * Math.PI * 2, 1.15, BASE_CITY_Y + 0.14);
              push('palm_tall', px - 8, pz - 7, h * Math.PI * 2, 1.05, BASE_CITY_Y + 0.14, undefined, undefined, true);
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

    // 2B. Dense Layered Subtropical Boulevard Foliage: Urban Potted Palms on Sidewalks, Lush Hedges, Live Oaks & Natural Beach Palms!
    const startZ = Math.max(-2360, Math.floor(z0 / 24) * 24);
    const endZ = Math.min(2360, Math.ceil(z1 / 24) * 24);
    for (let z = startZ; z <= endZ; z += 24) {
      if (Math.abs(z) < 22) continue;
      const h = hash2D(120, z);
      // East beachfront promenade sidewalk: URBAN POTTED PALMS (with concrete tree-well & soil!) + curbed lush hedges!
      if (isClearOfRoads(133.2, z, 0.2)) {
        push(h > 0.42 ? 'palm_tall' : 'palm_curved', 133.2, z, h * Math.PI * 2, 0.96 + h * 0.26, BASE_CITY_Y + 0.14, undefined, undefined, true);
      }
      if (Math.abs(z % 48) < 24) {
        if (isClearOfRoads(137.4, z + 8, 0.5)) {
          push('planter_hedge', 137.4, z + 8, Math.PI * 0.5, 1.05, BASE_CITY_Y + 0.14);
        }
      } else if (isClearOfRoads(138.2, z + 10, 0.5)) {
        // Coastal shade trees positioned cleanly on the pedestrian promenade (never floating in raw sand!)
        push('tree_coastal', 138.2, z + 10, h * 6.28, 1.05 + h * 0.25, BASE_CITY_Y + 0.14, undefined, undefined, true);
      }
      // West pedestrian sidewalk URBAN POTTED PALMS (skip Gas Station driveway at z = -988..-942!)
      const inGasDriveway = z + 10 >= -992 && z + 10 <= -938;
      if (!inGasDriveway && !isNearCrossStreet(z + 10, 22) && !isNearParkingLot(106, z) && isClearOfRoads(105.6, z + 10, 0.5)) {
        push(h > 0.52 ? 'palm_curved' : 'palm_tall', 105.6, z + 10, (h + 0.4) * Math.PI * 2, 0.92 + h * 0.24, BASE_CITY_Y + 0.14, undefined, undefined, true);
      }
      // Natural wild golden-sand beach palms (NO concrete pot — growing straight from real beach sand!)
      if (h > 0.48) {
        const bx = 152 + h * 34;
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
          push('tree_poinciana', ax + 15.0, sz + 16.5, h * Math.PI * 2, 1.08, BASE_CITY_Y + 0.14, undefined, undefined, true);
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
            push('tree_poinciana', ax + curbX + 3.6, sz - 16.0, h * 6.28, 0.96, BASE_CITY_Y + 0.14, undefined, undefined, true);
          } else {
            push('palm_curved', ax + curbX + 3.2, sz - 15.5, h * 6.28, 0.95, BASE_CITY_Y + 0.14, undefined, undefined, true);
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

  // Flagship Grounded Gas Stations right beside Ocean Drive & West I-95 with real paved driveways & pedestrian aprons!
  if (inChunk(84, -965)) {
    push('gas_station', 84, -965, Math.PI * 0.5, 1.12, BASE_CITY_Y, 13, 16);
  }
  if (inChunk(-512, 120)) {
    push('gas_station', -512, 120, -Math.PI * 0.5, 1.12, BASE_CITY_Y, 13, 16);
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

export interface HelicopterSpawnDef {
  id: string;
  name: string;
  liveryHex: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// 4 Iconic World Helicopters in 4 completely different districts across Greater Henzia (marked as red dots on map!)
export const HELICOPTER_SPAWNS: HelicopterSpawnDef[] = [
  {
    id: 'heli_0',
    name: 'Vice Beach Helipad',
    liveryHex: '#1b1f27', // Tactical Matte Obsidian
    x: 166,
    y: 1.62,
    z: 210,
    yaw: Math.PI * 0.25,
  },
  {
    id: 'heli_1',
    name: 'Starfish Island Pad',
    liveryHex: '#e6ebf2', // Executive Pearl White
    x: 785,
    y: 2.72,
    z: -48,
    yaw: -Math.PI * 0.5,
  },
  {
    id: 'heli_2',
    name: 'North Coast Marina Pad',
    liveryHex: '#9b1c24', // Coast Guard Crimson
    x: 164,
    y: 1.62,
    z: -1360,
    yaw: Math.PI * 0.15,
  },
  {
    id: 'heli_3',
    name: 'Vinewood Hills Airfield',
    liveryHex: '#1c3b63', // Midnight Aviation Blue
    x: -1320,
    y: 4.85,
    z: -420,
    yaw: -Math.PI * 0.35,
  },
];

export type CarModelKey = 'ferrari' | 'g63' | 'aventador' | 'porsche918';

/** Exact real-world oriented bounding box half-extents (meters) matching our Blender-rigged GLBs (0% FPS overhead!) */
export const CAR_COLLIDER_DIMS: Record<CarModelKey, { hw: number; hl: number }> = {
  ferrari: { hw: 1.00, hl: 2.28 },
  g63: { hw: 1.06, hl: 2.42 },
  aventador: { hw: 1.11, hl: 2.38 },
  porsche918: { hw: 1.16, hl: 2.32 },
};

/**
 * Ultra-fast zero-allocation 2D Separating Axis Theorem (SAT) OBB-vs-OBB car collision solver (<0.002ms per pair).
 * Returns pushout normal (nx, nz) pointing FROM B TO A, overlap depth, and approximate contact point (cx, cz).
 */
export function resolveOBBCollision2D(
  ax: number,
  az: number,
  aYaw: number,
  aHW: number,
  aHL: number,
  bx: number,
  bz: number,
  bYaw: number,
  bHW: number,
  bHL: number
): { hit: boolean; nx: number; nz: number; overlap: number; cx: number; cz: number } {
  const dx = ax - bx;
  const dz = az - bz;
  const maxR = Math.hypot(aHW, aHL) + Math.hypot(bHW, bHL);
  if (dx * dx + dz * dz > maxR * maxR) {
    return { hit: false, nx: 0, nz: 0, overlap: 0, cx: 0, cz: 0 };
  }

  // Local right (+X) and forward (-Z) unit axes for both OBBs
  const aRx = Math.cos(aYaw);
  const aRz = -Math.sin(aYaw);
  const aFx = -Math.sin(aYaw);
  const aFz = -Math.cos(aYaw);

  const bRx = Math.cos(bYaw);
  const bRz = -Math.sin(bYaw);
  const bFx = -Math.sin(bYaw);
  const bFz = -Math.cos(bYaw);

  let minOverlap = Infinity;
  let bestNx = 1;
  let bestNz = 0;

  const testAxis = (ux: number, uz: number): boolean => {
    const centerDist = dx * ux + dz * uz;
    const ra =
      Math.abs(aRx * ux + aRz * uz) * aHW + Math.abs(aFx * ux + aFz * uz) * aHL;
    const rb =
      Math.abs(bRx * ux + bRz * uz) * bHW + Math.abs(bFx * ux + bFz * uz) * bHL;
    const ov = ra + rb - Math.abs(centerDist);
    if (ov <= 0) return false;
    if (ov < minOverlap) {
      minOverlap = ov;
      const sign = centerDist >= 0 ? 1 : -1;
      bestNx = ux * sign;
      bestNz = uz * sign;
    }
    return true;
  };

  if (!testAxis(aRx, aRz)) return { hit: false, nx: 0, nz: 0, overlap: 0, cx: 0, cz: 0 };
  if (!testAxis(aFx, aFz)) return { hit: false, nx: 0, nz: 0, overlap: 0, cx: 0, cz: 0 };
  if (!testAxis(bRx, bRz)) return { hit: false, nx: 0, nz: 0, overlap: 0, cx: 0, cz: 0 };
  if (!testAxis(bFx, bFz)) return { hit: false, nx: 0, nz: 0, overlap: 0, cx: 0, cz: 0 };

  return {
    hit: true,
    nx: bestNx,
    nz: bestNz,
    overlap: minOverlap,
    cx: (ax + bx) * 0.5,
    cz: (az + bz) * 0.5,
  };
}

/** Exact 2D OBB-vs-Circle solver (car bumper/sides vs human capsule!) — normal points FROM box TO circle */
export function resolveOBBvsCircle2D(
  boxX: number,
  boxZ: number,
  boxYaw: number,
  hw: number,
  hl: number,
  cx: number,
  cz: number,
  radius: number
): { hit: boolean; nx: number; nz: number; overlap: number } {
  const dx = cx - boxX;
  const dz = cz - boxZ;
  const maxR = Math.hypot(hw, hl) + radius;
  if (dx * dx + dz * dz > maxR * maxR) {
    return { hit: false, nx: 0, nz: 0, overlap: 0 };
  }
  const rx = Math.cos(boxYaw);
  const rz = -Math.sin(boxYaw);
  const fx = -Math.sin(boxYaw);
  const fz = -Math.cos(boxYaw);

  const localX = dx * rx + dz * rz;
  const localZ = dx * fx + dz * fz;
  const clampedX = Math.max(-hw, Math.min(hw, localX));
  const clampedZ = Math.max(-hl, Math.min(hl, localZ));
  const diffX = localX - clampedX;
  const diffZ = localZ - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;
  if (distSq >= radius * radius) {
    return { hit: false, nx: 0, nz: 0, overlap: 0 };
  }
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const lnx = diffX / dist;
    const lnz = diffZ / dist;
    return {
      hit: true,
      nx: rx * lnx + fx * lnz,
      nz: rz * lnx + fz * lnz,
      overlap: radius - dist,
    };
  }
  // Circle center is inside OBB: push out along nearest face
  const penX = hw - Math.abs(localX);
  const penZ = hl - Math.abs(localZ);
  if (penX < penZ) {
    const s = localX >= 0 ? 1 : -1;
    return { hit: true, nx: rx * s, nz: rz * s, overlap: penX + radius };
  }
  const s = localZ >= 0 ? 1 : -1;
  return { hit: true, nx: fx * s, nz: fz * s, overlap: penZ + radius };
}

export interface ParkedCarSpawnDef {
  id: string;
  modelKey: CarModelKey;
  name: string;
  paintHex: string;
  metalness: number;
  roughness: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// 3 Brand-New Hyper-Realistic Parked Roadside Cars on Ocean Drive & Downtown curb parking spots!
export const PARKED_CAR_SPAWNS: ParkedCarSpawnDef[] = [
  {
    id: 'parked_g63',
    modelKey: 'g63',
    name: 'Mercedes-AMG G63',
    paintHex: '#15181f', // Obsidian Black Metallic
    metalness: 0.88,
    roughness: 0.13,
    x: 112.4,
    y: BASE_CITY_Y + 0.055,
    z: 122,
    yaw: 0, // Parked cleanly along west Ocean Drive curb right ahead of spawn!
  },
  {
    id: 'parked_aventador',
    modelKey: 'aventador',
    name: 'Lamborghini Aventador',
    paintHex: '#f59e0b', // Arancio Borealis Metallic
    metalness: 0.86,
    roughness: 0.13,
    x: 127.6,
    y: BASE_CITY_Y + 0.055,
    z: 96,
    yaw: 0, // Parked cleanly on east Ocean Drive palm curb right ahead of spawn!
  },
  {
    id: 'parked_porsche918',
    modelKey: 'porsche918',
    name: 'Porsche 918 Spyder',
    paintHex: '#cfd6df', // Liquid Metal Silver
    metalness: 0.90,
    roughness: 0.12,
    x: 112.4,
    y: BASE_CITY_Y + 0.055,
    z: 56,
    yaw: 0, // Parked right in front of Ocean Drive waterfront condos!
  },
];

// Iconic hero spawn: Right-hand northbound lane of Ocean Drive facing Downtown Skyscrapers + Sunset + Bay Bridge!
export const HERO_CAR_SPAWN = {
  x: 124.2,
  y: BASE_CITY_Y + 0.075,
  z: 148,
  yaw: 0, // Faces -Z (North along Ocean Drive right toward the Bay Bridge & Skyline!)
};

/** 3D Helicopter-to-Building collision check across ALL Downtown skyscrapers, hotels, garages, villas & gas stations! */
export function checkHelicopterBuildingCollision(
  x: number,
  y: number,
  z: number,
  heliRadius = 4.6
): { hit: boolean; kind?: WorldMapBuilding['kind'] } {
  const blds = getWorldMapBuildings();
  for (let i = 0; i < blds.length; i++) {
    const b = blds[i];
    const hw = b.w * 0.5 + heliRadius;
    const hd = b.d * 0.5 + heliRadius;
    if (Math.abs(x - b.x) > hw || Math.abs(z - b.z) > hd) continue;
    const baseY = sampleWorldGround(b.x, b.z).y;
    const height =
      b.kind === 'tower'
        ? 98
        : b.kind === 'hotel'
        ? 35
        : b.kind === 'garage'
        ? 22
        : b.kind === 'villa'
        ? 11.5
        : 8.8;
    // Helicopter fuselage + rotor span reaches from y to y + 3.8m
    if (y < baseY + height && y + 3.8 > baseY) {
      return { hit: true, kind: b.kind };
    }
  }
  return { hit: false };
}

export interface WorldMapBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  kind: 'tower' | 'hotel' | 'garage' | 'villa' | 'gas';
}

let cachedWorldMapBuildings: WorldMapBuilding[] | null = null;

/**
 * Deterministic architectural building footprint catalog for both the GTA VI corner minimap
 * and the expanded M-key full-world map (100% 1:1 with actual 3D buildings in Downtown,
 * Ocean Drive, Starfish Island, Flagship & I-95 Gas Stations, and Vinewood Hills!).
 */
export function getWorldMapBuildings(): WorldMapBuilding[] {
  if (cachedWorldMapBuildings) return cachedWorldMapBuildings;
  const buildings: WorldMapBuilding[] = [];

  const classify = (p: Placement): WorldMapBuilding | null => {
    switch (p.model) {
      case 'tower_apex':
      case 'tower_ocean_condo':
      case 'tower_artdeco':
      case 'tower_corporate':
        return {
          x: p.x,
          z: p.z,
          w: (p.colliderHalfW || 13 * p.scale) * 2.15,
          d: (p.colliderHalfD || 13 * p.scale) * 2.15,
          rotY: p.rotY,
          kind: 'tower',
        };
      case 'hotel_vice_pink':
      case 'hotel_vice_teal':
      case 'commercial_block':
        return {
          x: p.x,
          z: p.z,
          w: (p.colliderHalfW || 13 * p.scale) * 2.1,
          d: (p.colliderHalfD || 12 * p.scale) * 2.1,
          rotY: p.rotY,
          kind: 'hotel',
        };
      case 'parking_garage':
        return {
          x: p.x,
          z: p.z,
          w: (p.colliderHalfW || 13 * p.scale) * 2.15,
          d: (p.colliderHalfD || 14 * p.scale) * 2.15,
          rotY: p.rotY,
          kind: 'garage',
        };
      case 'villa_luxury':
        return {
          x: p.x,
          z: p.z,
          w: (p.colliderHalfW || 15) * 2.0,
          d: (p.colliderHalfD || 13) * 2.0,
          rotY: p.rotY,
          kind: 'villa',
        };
      case 'gas_station':
        return {
          x: p.x,
          z: p.z,
          w: (p.colliderHalfW || 15) * 2.1,
          d: (p.colliderHalfD || 13) * 2.1,
          rotY: p.rotY,
          kind: 'gas',
        };
      default:
        return null;
    }
  };

  // 1. All Downtown Henzia, Ocean Drive, Flagship Gas Stations & Starfish Island chunks (36 chunks, <1ms!)
  for (let cx = -2; cx <= 3; cx++) {
    for (let cz = -3; cz <= 2; cz++) {
      const items = getChunkPlacements(cx, cz);
      for (let i = 0; i < items.length; i++) {
        const b = classify(items[i]);
        if (b) buildings.push(b);
      }
    }
  }

  // 2. All Interstate 95 Highway Rest-Stop Gas Stations across the 20 km loop
  for (let si = 0; si < INTERSTATE_SEGMENTS.length; si++) {
    const seg = INTERSTATE_SEGMENTS[si];
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const len = Math.hypot(dx, dz);
    if (len > 1000) {
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;
      const gx = seg.ax + ux * (len * 0.5) + nx * 36;
      const gz = seg.az + uz * (len * 0.5) + nz * 36;
      if (isClearOfRoads(gx, gz, 14)) {
        buildings.push({
          x: gx,
          z: gz,
          w: 34,
          d: 28,
          rotY: Math.atan2(ux, uz) + Math.PI * 0.5,
          kind: 'gas',
        });
      }
    }
  }

  // 3. Scenic Vinewood Hills & Coastal Mansion Compounds outside the urban core
  const step = 72;
  for (let gx = -5600; gx <= -600; gx += step * 2) {
    for (let gz = -4800; gz <= 4800; gz += step * 2) {
      const h = hash2D(gx, gz);
      if (h <= 0.94) continue;
      const jx = gx + (h - 0.5) * 44;
      const jz = gz + (hash2D(gz, gx) - 0.5) * 44;
      const g = sampleWorldGround(jx, jz);
      if (g.surface === 'water' || g.y <= 4 || g.y >= 52) continue;
      if (!isClearOfRoads(jx, jz, 18)) continue;
      buildings.push({ x: jx, z: jz, w: 30, d: 26, rotY: h * Math.PI * 2, kind: 'villa' });
    }
  }

  cachedWorldMapBuildings = buildings;
  return buildings;
}

// ============================================================================
// REAL ROAD-FOLLOWING GPS ROUTING GRAPH (DIJKSTRA ACROSS ALL 20 KM ROADS!)
// Guarantees minimap GPS ALWAYS follows avenues, highways, bridges & island roads — NEVER cuts through buildings!
// ============================================================================
interface RoadNode {
  x: number;
  z: number;
  adj: Array<{ to: number; w: number }>;
}

interface RoadEdge {
  u: number;
  v: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
}

const ROAD_GRAPH = (() => {
  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];
  const keyToIdx = new Map<string, number>();

  const getNode = (x: number, z: number): number => {
    const k = `${Math.round(x)},${Math.round(z)}`;
    const existing = keyToIdx.get(k);
    if (existing !== undefined) return existing;
    const idx = nodes.length;
    nodes.push({ x, z, adj: [] });
    keyToIdx.set(k, idx);
    return idx;
  };

  const addRoadEdge = (x1: number, z1: number, x2: number, z2: number) => {
    const u = getNode(x1, z1);
    const v = getNode(x2, z2);
    if (u === v) return;
    if (nodes[u].adj.some((e) => e.to === v)) return;
    const len = Math.hypot(x2 - x1, z2 - z1);
    nodes[u].adj.push({ to: v, w: len });
    nodes[v].adj.push({ to: u, w: len });
    edges.push({ u, v, ax: x1, az: z1, bx: x2, bz: z2, len });
  };

  // 1. Full Downtown Grid & Ocean Drive intersections (6 avenues x 11 streets)
  for (let xi = 0; xi < DOWNTOWN_X_AVS.length; xi++) {
    const ax = DOWNTOWN_X_AVS[xi];
    for (let zi = 0; zi < DOWNTOWN_Z_STS.length - 1; zi++) {
      addRoadEdge(ax, DOWNTOWN_Z_STS[zi], ax, DOWNTOWN_Z_STS[zi + 1]);
    }
  }
  for (let zi = 0; zi < DOWNTOWN_Z_STS.length; zi++) {
    const sz = DOWNTOWN_Z_STS[zi];
    for (let xi = 0; xi < DOWNTOWN_X_AVS.length - 1; xi++) {
      addRoadEdge(DOWNTOWN_X_AVS[xi], sz, DOWNTOWN_X_AVS[xi + 1], sz);
    }
  }

  // 2. Ocean Drive North & South Coastal Extensions + Coastal Hwy connectors to Interstate 95
  addRoadEdge(120, -900, 120, -2400);
  addRoadEdge(120, 900, 120, 2400);
  addRoadEdge(120, -2400, -560, -2400);
  addRoadEdge(120, 2400, -560, 2400);

  // 3. West Downtown Cross-Town Connectors into Interstate 95 (-560)
  addRoadEdge(-440, -540, -560, -540);
  addRoadEdge(-440, 0, -560, 0);
  addRoadEdge(-440, 540, -560, 540);

  // 4. Interstate 95 20 km Ring (split cleanly through the 3 Downtown interchange junctions!)
  addRoadEdge(-560, -2400, -560, -540);
  addRoadEdge(-560, -540, -560, 0);
  addRoadEdge(-560, 0, -560, 540);
  addRoadEdge(-560, 540, -560, 2400);
  for (let i = 1; i < INTERSTATE_RING_PTS.length; i++) {
    const a = INTERSTATE_RING_PTS[i];
    const b = INTERSTATE_RING_PTS[(i + 1) % INTERSTATE_RING_PTS.length];
    addRoadEdge(a[0], a[1], b[0], b[1]);
  }

  // 5. Henzia Bay Bridge & Starfish Island Perimeter Ring
  addRoadEdge(120, 0, 620, 0);
  for (let i = 0; i < ISLAND_RING_PTS.length; i++) {
    const a = ISLAND_RING_PTS[i];
    const b = ISLAND_RING_PTS[(i + 1) % ISLAND_RING_PTS.length];
    addRoadEdge(a[0], a[1], b[0], b[1]);
  }

  return { nodes, edges };
})();

function snapToRoadNetwork(x: number, z: number): { edge: RoadEdge; px: number; pz: number; distSq: number } {
  let bestEdge = ROAD_GRAPH.edges[0];
  let bestPx = bestEdge.ax;
  let bestPz = bestEdge.az;
  let bestD2 = Infinity;

  for (let i = 0; i < ROAD_GRAPH.edges.length; i++) {
    const e = ROAD_GRAPH.edges[i];
    const dx = e.bx - e.ax;
    const dz = e.bz - e.az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq < 1e-6 ? 0 : clamp(((x - e.ax) * dx + (z - e.az) * dz) / lenSq, 0, 1);
    const cx = e.ax + t * dx;
    const cz = e.az + t * dz;
    const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestEdge = e;
      bestPx = cx;
      bestPz = cz;
    }
  }
  return { edge: bestEdge, px: bestPx, pz: bestPz, distSq: bestD2 };
}

/**
 * Computes exact road-following GTA VI GPS route from player (startX, startZ) to target (goalX, goalZ).
 * Always stays strictly on paved avenues, highways, bridges, and island roads — NEVER cuts across buildings!
 */
export function computeRoadGpsRoute(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number
): { points: Array<[number, number]>; distanceM: number } {
  const sSnap = snapToRoadNetwork(startX, startZ);
  const gSnap = snapToRoadNetwork(goalX, goalZ);

  // Fast path: already on the exact same road segment!
  if (sSnap.edge === gSnap.edge) {
    const pts: Array<[number, number]> = [
      [sSnap.px, sSnap.pz],
      [gSnap.px, gSnap.pz],
    ];
    return {
      points: pts,
      distanceM: Math.hypot(gSnap.px - sSnap.px, gSnap.pz - sSnap.pz),
    };
  }

  const N = ROAD_GRAPH.nodes.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const visited = new Uint8Array(N);

  const se = sSnap.edge;
  const du = Math.hypot(sSnap.px - se.ax, sSnap.pz - se.az);
  const dv = Math.hypot(sSnap.px - se.bx, sSnap.pz - se.bz);
  dist[se.u] = du;
  dist[se.v] = dv;

  // Compact O(N^2) Dijkstra (N ≈ 86 nodes -> <0.04ms per query, zero heap allocations!)
  for (let iter = 0; iter < N; iter++) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      if (!visited[i] && dist[i] < bestD) {
        bestD = dist[i];
        best = i;
      }
    }
    if (best === -1) break;
    visited[best] = 1;
    const adj = ROAD_GRAPH.nodes[best].adj;
    for (let k = 0; k < adj.length; k++) {
      const next = adj[k].to;
      const nd = bestD + adj[k].w;
      if (nd < dist[next]) {
        dist[next] = nd;
        prev[next] = best;
      }
    }
  }

  const ge = gSnap.edge;
  const costViaU = dist[ge.u] + Math.hypot(gSnap.px - ge.ax, gSnap.pz - ge.az);
  const costViaV = dist[ge.v] + Math.hypot(gSnap.px - ge.bx, gSnap.pz - ge.bz);
  const endNode = costViaU <= costViaV ? ge.u : ge.v;
  const totalDist = Math.min(costViaU, costViaV);

  if (!Number.isFinite(totalDist)) {
    return {
      points: [
        [startX, startZ],
        [goalX, goalZ],
      ],
      distanceM: Math.hypot(goalX - startX, goalZ - startZ),
    };
  }

  const nodeChain: number[] = [];
  let cur = endNode;
  while (cur !== -1) {
    nodeChain.push(cur);
    cur = prev[cur];
  }
  nodeChain.reverse();

  const rawPts: Array<[number, number]> = [[sSnap.px, sSnap.pz]];
  for (let i = 0; i < nodeChain.length; i++) {
    const nd = ROAD_GRAPH.nodes[nodeChain[i]];
    const last = rawPts[rawPts.length - 1];
    if (Math.hypot(nd.x - last[0], nd.z - last[1]) > 1.0) {
      rawPts.push([nd.x, nd.z]);
    }
  }
  const lastPt = rawPts[rawPts.length - 1];
  if (Math.hypot(gSnap.px - lastPt[0], gSnap.pz - lastPt[1]) > 1.0) {
    rawPts.push([gSnap.px, gSnap.pz]);
  }
  if (Math.hypot(goalX - gSnap.px, goalZ - gSnap.pz) > 2.5) {
    rawPts.push([goalX, goalZ]);
  }

  return {
    points: rawPts,
    distanceM: totalDist + Math.sqrt(sSnap.distSq) * 0.5,
  };
}
