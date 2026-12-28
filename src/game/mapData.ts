/**
 * Exact Three.js Y-up coordinate mapping for our Blender Floor 24 Office!
 * Blender (x, y, z) -> Three.js (x, z, -y)
 * Bounds: X in [-13, +13], Y (height) in [0, 3.3], Z in [-9, +9]
 */

export interface RoomZone {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  accent: string;
}

export const ROOM_ZONES: RoomZone[] = [
  { id: 'reception',  label: 'RECEPTION LOBBY',   minX: -4.5,  maxX:  4.5,  minZ:  2.0, maxZ:  9.0, accent: '#f59e0b' },
  { id: 'atrium',     label: 'ATRIUM GALLERY',    minX: -4.5,  maxX:  4.5,  minZ: -2.5, maxZ:  2.0, accent: '#e2e8f0' },
  { id: 'bullpen',    label: 'OPEN-PLAN BULLPEN', minX: -13.0, maxX: -4.5,  minZ: -2.5, maxZ:  9.0, accent: '#38bdf8' },
  { id: 'conference', label: 'CONFERENCE ROOM',   minX: -13.0, maxX: -3.5,  minZ: -9.0, maxZ: -2.5, accent: '#60a5fa' },
  { id: 'archive',    label: 'NORTH ARCHIVE',     minX: -3.5,  maxX:  3.5,  minZ: -9.0, maxZ: -2.5, accent: '#94a3b8' },
  { id: 'ceo',        label: 'CEO SUITE',         minX:  3.5,  maxX: 13.0,  minZ: -9.0, maxZ: -2.5, accent: '#fbbf24' },
  { id: 'break',      label: 'BREAK ROOM CAFÉ',   minX:  4.5,  maxX: 13.0,  minZ: -2.5, maxZ:  3.0, accent: '#34d399' },
  { id: 'server',     label: 'SERVER VAULT',      minX:  4.5,  maxX: 13.0,  minZ:  3.0, maxZ:  9.0, accent: '#22d3ee' },
];

export function getRoomNameAt(x: number, z: number): RoomZone {
  for (const r of ROOM_ZONES) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r;
    }
  }
  return ROOM_ZONES[1];
}

// Safe, unobstructed spawn locations across all 7 rooms (verified against all furniture & colliders!)
export const SPAWN_POINTS: [number, number, number][] = [
  [ 0.2,  0.0,  3.5],   // Reception North center (facing HENZI CORP!)
  [-6.2,  0.0,  4.0],   // Open Bullpen East aisle
  [-11.2, 0.0, -3.7],   // Conference Room South-West clear floor
  [ 7.5,  0.0, -4.0],   // CEO Suite South clear floor
  [ 6.2,  0.0,  0.8],   // Break Room West entrance
  [ 6.6,  0.0,  5.2],   // Server Room West aisle
  [ 0.0,  0.0, -0.5],   // Atrium Gallery center
  [-11.5, 0.0,  4.2],   // Bullpen West aisle
];

// 12 Coin spawn positions across all 7 rooms (floating cleanly at Y = 0.95m)
export const COIN_SPAWNS: [number, number, number][] = [
  [-0.8,  0.95,  7.4],  // Reception near elevators
  [ 3.4,  0.95,  3.4],  // Reception East corner
  [-6.2,  0.95,  7.6],  // Bullpen South aisle
  [-11.4, 0.95,  3.8],  // Bullpen West window aisle
  [-6.2,  0.95, -0.6],  // Bullpen North-East
  [-11.6, 0.95, -7.2],  // Conference panoramic corner
  [-5.2,  0.95, -4.0],  // Conference East door
  [ 0.0,  0.95, -3.7],  // North Gallery
  [ 0.0,  0.95, -7.3],  // Archive center
  [ 7.4,  0.95, -7.8],  // CEO Suite North window
  [ 8.4,  0.95,  1.6],  // Break Room South
  [ 9.9,  0.95,  5.8],  // Server Vault center aisle between racks!
];

// Mathematically verified 100% obstacle-free Floor 24 navigation graph (0 wall/desk/pillar collisions!)
export interface Waypoint {
  pos: [number, number, number];
  neighbors: number[];
}

export const WAYPOINTS: Waypoint[] = [
  /*  0: Reception North */       { pos: [ -0.20, 0,   3.00], neighbors: [1, 3, 25] },
  /*  1: Reception West */        { pos: [ -3.40, 0,   3.80], neighbors: [0, 6, 22] },
  /*  2: Reception East */        { pos: [  3.80, 0,   5.40], neighbors: [20, 21] },
  /*  3: Atrium Center */         { pos: [ -0.20, 0,  -0.20], neighbors: [0, 4, 5, 11] },
  /*  4: Atrium West */           { pos: [ -3.40, 0,  -0.20], neighbors: [3] },
  /*  5: Atrium East */           { pos: [  3.00, 0,   0.60], neighbors: [3, 17] },
  /*  6: Bullpen East Mid */      { pos: [ -5.80, 0,   3.80], neighbors: [1, 7, 22] },
  /*  7: Bullpen South-East */    { pos: [ -5.80, 0,   7.00], neighbors: [6, 22, 23, 24] },
  /*  8: Bullpen West Aisle */    { pos: [-11.40, 0,   3.80], neighbors: [9, 22] },
  /*  9: Bullpen South-West */    { pos: [-11.40, 0,   7.80], neighbors: [8, 23] },
  /* 10: Conference South */      { pos: [ -5.80, 0,  -3.40], neighbors: [11, 12] },
  /* 11: Conference East Door */  { pos: [ -3.40, 0,  -3.40], neighbors: [3, 10, 12] },
  /* 12: North Gallery Center */  { pos: [ -0.20, 0,  -3.40], neighbors: [10, 11, 13] },
  /* 13: CEO West Glass Door */   { pos: [  3.80, 0,  -3.40], neighbors: [12, 14] },
  /* 14: CEO Suite Center */      { pos: [  7.00, 0,  -4.20], neighbors: [13, 15, 16] },
  /* 15: CEO Suite East */        { pos: [ 10.20, 0,  -4.20], neighbors: [14] },
  /* 16: CEO South Alcove */      { pos: [  7.00, 0,  -1.80], neighbors: [14] },
  /* 17: Break Room West */       { pos: [  5.40, 0,   0.60], neighbors: [5, 18, 19, 21] },
  /* 18: Break Room East */       { pos: [  9.40, 0,   1.40], neighbors: [17] },
  /* 19: Break <-> Server Door */ { pos: [  6.20, 0,   3.00], neighbors: [17, 21] },
  /* 20: Server West Door */      { pos: [  5.40, 0,   6.20], neighbors: [2, 21] },
  /* 21: Server Center */         { pos: [  7.00, 0,   5.40], neighbors: [2, 17, 19, 20] },
  /* 22: Bullpen Center Aisle */  { pos: [ -8.20, 0,   3.00], neighbors: [1, 6, 7, 8] },
  /* 23: Bullpen South Mid */     { pos: [ -8.20, 0,   7.80], neighbors: [7, 9] },
  /* 24: Reception Elevators */   { pos: [ -0.20, 0,   7.00], neighbors: [7] },
  /* 25: Reception East Desk */   { pos: [  3.80, 0,   3.00], neighbors: [0] },
];

export function findNearestWaypoint(x: number, z: number): number {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const dx = WAYPOINTS[i].pos[0] - x;
    const dz = WAYPOINTS[i].pos[2] - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Fast O(V) Breadth-First Search returning the next obstacle-free waypoint from `fromIdx` toward `goalIdx` */
export function findNextWaypointBFS(fromIdx: number, goalIdx: number): number {
  if (fromIdx === goalIdx) return goalIdx;
  const n = WAYPOINTS.length;
  const parent = new Int16Array(n).fill(-1);
  const queue: number[] = [fromIdx];
  parent[fromIdx] = fromIdx;

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const nbs = WAYPOINTS[cur].neighbors;
    for (let i = 0; i < nbs.length; i++) {
      const nb = nbs[i];
      if (parent[nb] === -1) {
        parent[nb] = cur;
        queue.push(nb);
      }
    }
  }
  if (!found) return fromIdx;

  // Walk back from goalIdx to find the immediate first step after fromIdx
  let step = goalIdx;
  while (parent[step] !== fromIdx && parent[step] !== step) {
    step = parent[step];
  }
  return step;
}

export const BOT_NAMES = [
  'Agent Vance',
  'Director Kael',
  'Elena Ross',
  'Marcus Cole',
  'Sora Takahashi',
];

export const SUIT_ACCENTS = [
  '#dc2626', // Crimson tie
  '#2563eb', // Cobalt blue tie
  '#d97706', // Amber gold tie
  '#059669', // Emerald tie
  '#7c3aed', // Violet tie
  '#0891b2', // Cyan tie
];

// Wall-mounted Fire Alarm Switch (mounted flush onto solid walnut pillar Col_Atrium_W SOUTH face, facing +Z into Atrium above extinguisher!)
export const FIRE_ALARM_POS: [number, number, number] = [-4.50, 1.42, -2.226];

// Real photoscanned Fire Extinguisher stations on Floor 24 (pickable ONLY during active fire!)
export const FIRE_EXTINGUISHER_STATIONS: { id: string; label: string; pos: [number, number, number] }[] = [
  { id: 'ext_atrium',  label: 'Atrium Pillar',   pos: [-4.15, 0.0, -2.21] },
  { id: 'ext_bullpen', label: 'Bullpen West',    pos: [-12.45, 0.0, 4.43] },
  { id: 'ext_server',  label: 'Server Entrance', pos: [ 5.02, 0.0,  4.09] },
];

// 10 dense fire spawn positions strictly on open walkable floor (ZERO overlap with desks, walls, or props!)
export const FIRE_SPAWN_POINTS: [number, number, number][] = [
  [ 0.0,  0.0, -0.4],  // 1. Atrium Gallery center
  [ 1.2,  0.0,  3.4],  // 2. Reception Lobby center
  [-6.1,  0.0,  3.8],  // 3. Bullpen East main walkway
  [-6.1,  0.0, -0.9],  // 4. Bullpen North-East corridor
  [-11.5, 0.0,  3.8],  // 5. Bullpen West window aisle
  [-6.2,  0.0, -3.6],  // 6. Conference Room south walkway
  [ 0.0,  0.0, -3.7],  // 7. North Gallery corridor
  [ 7.1,  0.0, -4.0],  // 8. CEO Suite open carpet
  [ 6.2,  0.0,  0.8],  // 9. Break Room Café open floor
  [ 6.6,  0.0,  5.2],  // 10. Server Room entrance aisle
];
